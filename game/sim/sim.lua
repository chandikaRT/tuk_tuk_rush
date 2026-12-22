-- Race simulation, proof-of-concept part: driving, bends and traffic. Pure Lua, fixed step.
-- State in, inputs in, state out: no engine calls, no clock, its own random numbers. The same start and the
-- same inputs always give the same race, which is what multiplayer needs.
-- The numbers are the web version's (game.js). Rivals' tactics, kicks, crashes and damage come next.
local road = require "sim.road"
local M = {}

M.STEP = 1 / 60
M.T = {
	road_half = 5, kerb = 7, ours = { -3.75, -1.25 }, oncoming = { 1.25, 3.75 },
	brake = 16, drag = 0.4, kerb_drag = 6,
	turn = 1.5,                -- fastest turn in radians per second, at low speed
	grip = 8,                  -- sideways grip in m/s²: at speed v the tightest turn is grip / v, so tight bends need braking
	steer_in = 5, steer_out = 8,   -- how fast the handlebar moves over and back, per second
	straighten = 1.8,          -- on straight road only, hands off the bars lines the tuk up again
	scrub = 0.16,              -- speed lost to hard cornering
}
M.VEHICLES = {
	bus = { w = 2.3, d = 11, speed = { 9, 13 } }, van = { w = 1.9, d = 4.8, speed = { 12, 17 } },
	car = { w = 1.8, d = 4.3, speed = { 12, 18 } }, tuk = { w = 1.5, d = 2.6, speed = { 8, 12 } },
}
local MIX = { "car", "car", "car", "van", "van", "tuk", "tuk", "bus" }
local T, abs, min, max, floor = M.T, math.abs, math.min, math.max, math.floor
local function clamp(v, a, b) return max(a, min(b, v)) end
local function sign(v) return v > 0 and 1 or v < 0 and -1 or 0 end

-- Park-Miller generator kept in the state (math.random differs between platforms)
local function rnd(st) st.seed = st.seed * 16807 % 2147483647; return st.seed / 2147483647 end
local function range(st, a, b) return a + rnd(st) * (b - a) end
local function pick(st, t) return t[floor(rnd(st) * #t) + 1] end

function M.new(track, seed, racers)
	local st = { track = track, seed = seed or 1, t = 0, tuks = {}, traffic = {}, spawn_in = 1, next_id = 1 }
	for i = 1, racers or 8 do
		st.tuks[i] = { id = i, s = -floor((i - 1) / 2) * 5 - 2, x = i % 2 == 1 and -1.25 or -3.75, v = 0, psi = 0, bar = 0, turning = 0,
			top = i == 1 and 24 or 24 * range(st, 0.84, 0.97), accel = 9 }
	end
	return st
end

local function drive(st, r, ctl, dt)
	if ctl.gas then r.v = r.v + r.accel * (1 - r.v / r.top) * dt end
	if ctl.brake then r.v = r.v - T.brake * dt end
	r.v = r.v - T.drag * dt
	if abs(r.x) > T.road_half - 0.3 then r.v = r.v - T.kerb_drag * dt end
	r.v = clamp(r.v, 0, r.top * 1.05)
	-- Steering turns the tuk itself: psi is its heading compared with the road's (positive = pointing right).
	local want = clamp(ctl.steer or 0, -1, 1)
	local rate = (abs(want) < abs(r.bar) or sign(want) ~= sign(r.bar)) and T.steer_out or T.steer_in
	r.bar = r.bar + clamp(want - r.bar, -rate * dt, rate * dt)
	local limit = M.turn_limit(r.v)
	r.turning = r.bar * limit * clamp(r.v / 4, 0, 1)
	local k = road.curvature(st.track, r.s)
	if want == 0 and abs(k) < 0.002 then r.turning = r.turning - r.psi * T.straighten end
	r.v = max(0, r.v - abs(r.turning) * r.v * T.scrub * dt)
	-- Drive where the tuk points. The road turns away underneath it; nobody follows a bend without steering.
	local along = r.v * math.cos(r.psi) * dt / (1 - k * r.x)
	r.s, r.x = r.s + along, r.x + r.v * math.sin(r.psi) * dt
	r.psi = clamp(r.psi + r.turning * dt - k * along, -1.2, 1.2)
	-- Shopfronts: scrape along them, losing speed for how squarely you hit
	local lim = T.kerb - 0.9
	if abs(r.x) > lim then
		r.x = sign(r.x) * lim
		if sign(r.psi) == sign(r.x) then
			r.v = r.v * (1 - 0.8 * abs(math.sin(r.psi)))
			r.psi = -sign(r.x) * 0.06
			r.bar = 0
		end
	end
end

function M.turn_limit(v) return min(T.turn, T.grip / max(v, 1)) end

-- Simple driver for the other tuks (and the player's autopilot): hold a line, overtake, lift for tight bends.
function M.autopilot(st, r)
	-- Fastest speed now that still lets us brake in time for every bend in view
	local vmax = 99
	for d = 0, 70, 5 do
		local k = abs(road.curvature(st.track, r.s + d))
		if k > 0.001 then vmax = min(vmax, math.sqrt(0.72 * T.grip / k + 2 * 9 * d)) end
	end
	local best, cost = r.x, 1e9
	for lane = -4, 4, 1 do
		local c = abs(lane - r.x) * 0.25 + (lane > 0 and 2 or 0) + abs(lane + 1.25 + (r.id % 3) * 1.2) * 0.12
		for _, v in ipairs(st.traffic) do
			local vt = M.VEHICLES[v.kind]
			local gap = v.s - r.s - vt.d / 2
			if abs(v.x - lane) < vt.w / 2 + 1 and gap > -vt.d - 2 then
				local ttc = max(0, gap) / max(1, r.v - v.v)
				if ttc < 4 then c = c + 12 * (1 - ttc / 4) + (v.dir < 0 and 8 or 0) end
			end
		end
		for _, o in ipairs(st.tuks) do
			local gap = o.s - r.s
			if o ~= r and abs(o.x - lane) < 1.6 and gap > -2 and gap < 9 then c = c + 3 end
		end
		if c < cost then best, cost = lane, c end
	end
	-- Aim at a point down the chosen lane, plus the turn the bend itself needs
	local ahead = 7 + r.v * 0.55
	local k = road.curvature(st.track, r.s + r.v * 0.12)
	local aim = clamp(math.atan2(best - r.x, ahead), -0.3, 0.3)
	local need = k * r.v + (aim - r.psi) * 3
	return { gas = r.v < vmax, brake = r.v > vmax + 1.5, steer = clamp(need / M.turn_limit(r.v), -1, 1) }
end

local function traffic(st, dt, from, to)
	st.spawn_in = st.spawn_in - dt
	if st.spawn_in <= 0 and #st.traffic < 24 then
		st.spawn_in = range(st, 0.45, 1.1)
		local kind, dir = pick(st, MIX), rnd(st) < 0.4 and -1 or 1
		local x, s = pick(st, dir > 0 and T.ours or T.oncoming), to + range(st, 150, 185)
		local free = true
		for _, v in ipairs(st.traffic) do if abs(v.x - x) < 1.6 and abs(v.s - s) < 18 then free = false end end
		if free then
			local sp = M.VEHICLES[kind].speed
			local v0 = range(st, sp[1], sp[2])
			st.traffic[#st.traffic + 1] = { id = st.next_id, kind = kind, look = rnd(st), dir = dir, x = x, s = s, v = v0 * dir, v0 = v0 }
			st.next_id = st.next_id + 1
		end
	end
	for i = #st.traffic, 1, -1 do
		local v = st.traffic[i]
		local want = v.v0
		for _, o in ipairs(st.traffic) do
			if o ~= v and o.dir == v.dir and abs(o.x - v.x) < 1.6 then
				local gap = (o.s - v.s) * v.dir - (M.VEHICLES[o.kind].d + M.VEHICLES[v.kind].d) / 2
				if gap > 0 and gap < 14 then want = min(want, abs(o.v) * (gap < 6 and 0.8 or 1)) end
			end
		end
		local now = abs(v.v)
		v.v = v.dir * (now + clamp(want - now, -10 * dt, 4 * dt))
		v.s = v.s + v.v * dt
		if v.s < from - 40 or v.s > to + 260 then table.remove(st.traffic, i) end
	end
end

-- inputs[i] = { gas, brake, steer } for tuk i; tuks without inputs drive themselves.
function M.step(st, inputs)
	local dt, lo, hi = M.STEP, 1e9, -1e9
	st.t = st.t + dt
	for i, r in ipairs(st.tuks) do drive(st, r, inputs[i] or M.autopilot(st, r), dt) end
	-- Traffic lives around the people playing
	for i, r in ipairs(st.tuks) do if inputs[i] then lo, hi = min(lo, r.s), max(hi, r.s) end end
	if hi < lo then lo, hi = st.tuks[1].s, st.tuks[1].s end
	traffic(st, dt, lo, hi)
end

return M
