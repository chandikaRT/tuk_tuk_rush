-- How a rival drives and fights. Also used as the autopilot for testing, and for humans past the finish line.
local road, rules, layout = require "sim.road", require "sim.rules", require "sim.layout"
local M = {}
local T, VEHICLES, HAZARDS = rules.T, rules.VEHICLES, rules.HAZARDS
local abs, min, max = math.abs, math.min, math.max
local function clamp(v, a, b) return max(a, min(b, v)) end
local LINES = { -4.2, -3.2, -2.2, -1.2, -0.2, 0.9, 2, 3.1, 4.1 }

-- rnd is only passed for rivals inside the race step, so an outside caller can't disturb the race's random numbers
function M.think(sim, st, r, rnd)
	if r.wrecked or r.crash_t > 0 then return {} end
	local track, s = st.track, r.s + T.half_l * 2           -- its nose
	-- Stay near the players: those far behind push harder, those far ahead ease off
	local foe, lead
	for _, t in ipairs(st.tuks) do
		if t.human and t ~= r and not t.finished then
			if not lead or t.s > lead then lead = t.s end
			if not t.wrecked and t.crash_t <= 0 and (not foe or abs(t.s - r.s) < abs(foe.s - r.s)) then foe = t end
		end
	end
	if not r.human then r.top = r.stats.top * (1 + (lead and clamp((lead - r.s) / 350, -0.1, 0.12) or 0)) end

	-- Fastest speed that still lets it brake in time for every bend in view
	local vmax = r.finished and 6 or 99
	for d = 0, 70, 7 do
		local k = abs(road.curvature(track, r.s + d))
		if k > 0.001 then vmax = min(vmax, math.sqrt(0.72 * T.grip * r.stats.grip / k + 18 * d)) end
	end

	-- What's in the way: { from, to, x, half width, cost, closing speed }
	local seen, n = {}, 0
	local look = 24 + r.v * 1.6
	for _, v in ipairs(st.traffic) do
		local vt = VEHICLES[v.kind]
		local gap = v.s - vt.d / 2 - s
		if gap > -vt.d - 3 and gap < look * 2 then
			local ttc = max(0, gap) / max(1, r.v - v.v)
			if ttc < (v.dir < 0 and 5.5 or 4.2) then n = n + 1; seen[n] = { v.x, vt.w / 2 + 1, 12 * max(0, 1 - ttc / 4.2) + (v.dir < 0 and 16 or 0) } end
			-- only lift when about to run into its back; otherwise keep the speed up and go round
			if v.dir > 0 and gap > 0 and gap < 2 + (r.v - v.v) * 0.7 and abs(v.x - r.x) < vt.w / 2 + 0.8 then vmax = min(vmax, v.v) end
		end
	end
	local hz = st.layout.hazards
	for i = layout.from(hz, r.s), #hz do
		local h = hz[i]
		local gap = h.s - s
		if gap > look then break end
		if h.kind ~= "bump" and not h.gone then n = n + 1; seen[n] = { h.x, HAZARDS[h.kind].w / 2 + 0.95, (h.kind == "pothole" and 3 or h.kind == "cone" and 2 or 11) * (1 - max(0, gap) / look) } end
	end
	for _, o in ipairs(st.tuks) do
		local gap = o.s - r.s
		if o ~= r and gap > 0 and gap < 9 and (o.v < r.v or o.crash_t > 0 or o.wrecked) then n = n + 1; seen[n] = { o.x, 1.5, 3 } end
	end

	-- Looking for a fight: come alongside the nearest player
	local beside
	if foe and r.aggro > 0.45 and abs(foe.s - r.s) < 18 and not r.finished then beside = foe.x - (foe.x > r.x and 1 or -1) * 1.7 end
	local best, cost
	for _, x in ipairs(LINES) do
		local c = abs(x - r.x) * 0.25 + (x > 0 and 1.3 or x > -0.5 and 0.6 or 0) + abs(x + 1.25 + (r.id % 3) * 1.1) * 0.08
		if beside then c = c + abs(x - beside) * 0.5 end
		for i = 1, n do local o = seen[i]; if abs(x - o[1]) < o[2] then c = c + o[3] end end
		if not cost or c < cost then best, cost = x, c end
	end

	-- Aim at a point down the chosen line, plus the turn the bend itself needs
	local k = road.curvature(track, r.s + r.v * 0.12)
	local aim = clamp(math.atan2(best - r.x, 7 + r.v * 0.55), -0.3, 0.3)
	local need = k * r.v + (aim - r.psi) * 3
	local kick
	if r.kick_cd <= 0 and not r.finished and st.t > 3 then       -- no kicking on the grid
		for side = -1, 1, 2 do
			local t = sim.kick_target(st, r, side)
			if t and abs(t.s - r.s) < 1.4 and (not rnd or rnd(st) < r.aggro * 0.05 * (t.human and 1.2 or 0.08)) then kick = side; break end
		end
	end
	return { gas = r.v < vmax, brake = r.v > vmax + 1.5, steer = clamp(need / sim.turn_limit(r), -1, 1), kick = kick }
end

return M
