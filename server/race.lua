-- Runs the online races with the game's own rules (game/sim). Called by index.mjs; everything goes in and out as text.
math.atan2 = math.atan2 or math.atan          -- the rules are written for the game's Lua 5.1
local road, sim, wire, squeeze, tracks = require "sim.road", require "sim.sim", require "sim.wire", require "sim.squeeze", require "data.tracks"
local M, races = {}, {}
local LONGEST = tonumber(LONGEST_RACE) or 360                            -- seconds; then the race ends for everyone still out there
local QUIET, GONE = 45, 300                    -- ticks without news from a player: let go of the controls, then autopilot

function M.start(id, seed, names, route)
	local t = tracks[route]
	local humans = {}
	for n in (names .. "\n"):gmatch("([^\n]*)\n") do humans[#humans + 1] = { name = n } end
	local st = sim.new(road.new(t), { seed = seed, humans = humans, skill = t.skill, traffic = t.traffic, oncoming = t.oncoming })
	local r = { st = st, players = {}, events = {} }
	for i = 1, #humans do r.players[i] = { now = {}, coming = {}, heard = 0 } end
	races[id] = r
end

-- What a player is doing from a given step on. Late news counts from the next step.
function M.input(id, i, tick, gas, brake, steer, kick)
	local p = races[id] and races[id].players[i]
	if not p then return 0 end
	local st = races[id].st
	p.heard, p.away = st.tick, nil
	local slack = tick - st.tick - 1
	if #p.coming < 60 and slack < 240 then p.coming[#p.coming + 1] = { tick = tick, gas = gas, brake = brake, steer = math.max(-1, math.min(1, steer)), kick = kick ~= 0 and (kick < 0 and -1 or 1) or nil } end
	return slack
end
function M.leave(id, i) local p = races[id] and races[id].players[i]; if p then p.away = true end end

function M.advance(id, steps)
	local r = races[id]
	local st = r.st
	for _ = 1, steps do
		local inputs = {}
		for i, p in ipairs(r.players) do
			local kick
			while p.coming[1] and p.coming[1].tick <= st.tick + 1 do p.now = table.remove(p.coming, 1); kick = p.now.kick or kick end
			local quiet = st.tick - p.heard
			if p.away or quiet > GONE then inputs[i] = sim.autopilot(st, st.tuks[i])
			elseif quiet > QUIET then inputs[i] = {}
			else inputs[i] = { gas = p.now.gas, brake = p.now.brake, steer = p.now.steer, kick = kick } end
		end
		sim.step(st, inputs)
		for _, e in ipairs(st.events) do r.events[#r.events + 1] = wire.pack_event(e) end
		if st.t > LONGEST then st.phase = "results" end
	end
	return st.phase
end

function M.snapshot(id)
	local r = races[id]
	local line = wire.pack(r.st)
	local s = (r.line and squeeze.pack(r.line, line) or line) .. "|" .. table.concat(r.events, ";")
	r.line, r.events = line, {}
	return s
end
-- The last line in full, for someone coming back: the next ones build on it
function M.whole(id) return races[id].line or "" end
function M.stop(id) races[id] = nil end
return M
