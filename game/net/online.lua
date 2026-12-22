-- An online race as this player's game sees it. The server's race is the real one; this runs the same rules a little
-- ahead of it, so your own controls answer at once. Ten times a second the server says how things really are:
-- take that over, replay what you pressed since then, and glide away whatever difference is left.
-- No engine calls here, so server/test.mjs can try it with bad connections.
local sim, wire, squeeze = require "sim.sim", require "sim.wire", require "sim.squeeze"
local M = {}
local floor, abs, min, max = math.floor, math.abs, math.min, math.max
local SPARE = 3                 -- steps our controls should arrive before the server needs them
local REPLAY = 90               -- never replay more than this many steps

-- st: a new race made like the server's; slot: which tuk is ours; send: a function that sends a line
function M.new(st, slot, send)
	return { st = st, slot = slot, send = send, now = { steer = 0 }, past = {}, acc = 0, rate = 1, sent = -99, early = {}, out = {}, worst = 0, fixes = 0, moved = 0 }
end

-- A line from the server: s | how early our controls were | the race | what happened
function M.receive(o, line)
	local slack, race, events = line:match("^s|([^|]*)|([^|]*)|(.*)$")
	race = race and squeeze.unpack(o.line, race)
	if not race then return end
	o.line = race
	slack = tonumber(slack)
	-- Run faster when our controls arrive late, slower when they arrive needlessly early
	if slack then o.rate = 1 + max(-0.08, min(0.25, (SPARE - slack) * 0.015)) else o.rate = 1 end
	o.slack, o.news = slack, race
	for s in events:gmatch("[^;]+") do
		local e = wire.unpack_event(s)
		if e then
			-- Already shown when our own game saw it coming?
			local key = e.kind .. (e.id or 0)
			local n = o.early[key]
			if n and n[1] and o.st.tick - n[1] < 90 then table.remove(n, 1)
			else o.early[key] = nil; o.out[#o.out + 1] = e end
		end
	end
end

-- Whose events we show at once instead of waiting for the server: what we do, and what happens to us
local function ours(o, e)
	if e.kind == "hit" then return e.by == o.slot end
	return e.id == o.slot and e.kind ~= "wreck" and e.kind ~= "finish"
end

local function step(o, n)
	local st, inputs = o.st, {}
	for i, r in ipairs(st.tuks) do if r.human then inputs[i] = i == o.slot and (o.past[n] or {}) or r.ctl end end
	sim.step(st, inputs)
end

local function where(r) return r.s + (r.os or 0), r.x + (r.ox or 0), (r.psi or 0) + (r.op or 0) end
local function glide(r, s, x, psi)
	r.os, r.ox, r.op = s - r.s, x - r.x, psi - (r.psi or 0)
	if abs(r.os) > 9 or abs(r.ox) > 3 then r.os, r.ox, r.op = nil, nil, nil end    -- too far to glide: just be there
end

local function catch_up(o)
	local st, here = o.st, o.st.tick
	local tuks, cars = {}, {}
	for i, r in ipairs(st.tuks) do tuks[i] = { where(r) } end
	for _, v in ipairs(st.traffic) do cars[v.id] = { where(v) } end
	wire.unpack(st, o.news); o.news = nil
	local from = st.tick
	if here > from and here - from <= REPLAY then for n = from + 1, here do step(o, n) end end
	for i, r in ipairs(st.tuks) do glide(r, unpack(tuks[i])) end
	for _, v in ipairs(st.traffic) do if cars[v.id] then glide(v, unpack(cars[v.id])); v.op = nil end end
	for n in pairs(o.past) do if n < from - 2 then o.past[n] = nil end end
	local me = st.tuks[o.slot]
	local d = me.os and math.sqrt(me.os ^ 2 + me.ox ^ 2) or 9
	o.fixes, o.moved, o.worst = o.fixes + 1, o.moved + d, max(o.worst, d)
end

-- Runs our race on by dt seconds. ctl: gas, brake, steer, kick. Returns what happened; o.acc is the part-step left over.
function M.advance(o, dt, ctl)
	local st = o.st
	if o.news then catch_up(o) end
	local k = math.exp(-9 * dt)
	for _, l in ipairs({ st.tuks, st.traffic }) do for _, r in ipairs(l) do if r.os then r.os, r.ox, r.op = r.os * k, r.ox * k, r.op and r.op * k end end end
	o.kick = ctl.kick or o.kick
	o.acc = o.acc + dt * o.rate
	while o.acc >= sim.STEP do
		o.acc = o.acc - sim.STEP
		local n = st.tick + 1
		if n % 2 == 0 then                       -- controls change on even steps, and are sent when they do
			local c = { gas = ctl.gas or false, brake = ctl.brake or false, steer = floor((ctl.steer or 0) * 100 + 0.5) / 100 }
			local kick = o.kick
			o.kick = nil
			if kick or c.gas ~= o.now.gas or c.brake ~= o.now.brake or c.steer ~= o.now.steer or n - o.sent >= 6 then
				o.send(string.format("i,%d,%d,%d,%.2f,%d", n, c.gas and 1 or 0, c.brake and 1 or 0, c.steer, kick or 0))
				o.sent = n
			end
			o.now = c
			o.past[n] = { gas = c.gas, brake = c.brake, steer = c.steer, kick = kick }
		else o.past[n] = o.now end
		step(o, n)
		for _, e in ipairs(st.events) do
			if e.kind == "beep" or e.kind == "go" then o.out[#o.out + 1] = e
			elseif ours(o, e) then
				local key = e.kind .. (e.id or 0)
				o.early[key] = o.early[key] or {}
				table.insert(o.early[key], n)
				o.out[#o.out + 1] = e
			end
		end
	end
	if st.phase == "results" and not o.over then o.over = true; o.out[#o.out + 1] = { kind = "results" } end
	local out = o.out
	o.out = {}
	return out
end

return M
