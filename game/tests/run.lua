-- Run from the game folder: luajit tests/run.lua   (Defold ships luajit; see tools/README.md)
package.path = "./?.lua;" .. package.path
local road, sim, tracks = require "sim.road", require "sim.sim", require "data.tracks"
local function check(name, ok, info) print((ok and "ok    " or "FAIL  ") .. name .. "  " .. (info or "")); if not ok then os.exit(1) end end

local tr = road.new(tracks.pettah)
local tight = 0; for s = 0, tr.length do tight = math.max(tight, math.abs(road.curvature(tr, s))) end
check("track length", tr.length > 2600 and tr.length < 3400, tr.length .. " m, tightest radius " .. math.floor(1 / tight) .. " m")
-- The centre line must not cross itself: the street would run through buildings
local nearest = 1e9
for a = 0, tr.length, 10 do for b = a + 150, tr.length, 10 do
	local x1, z1 = road.to_world(tr, a, 0); local x2, z2 = road.to_world(tr, b, 0)
	nearest = math.min(nearest, math.sqrt((x1 - x2) ^ 2 + (z1 - z2) ^ 2))
end end
check("track keeps clear of itself", nearest > 60, "closest approach " .. math.floor(nearest) .. " m")
local x0, z0 = road.to_world(tr, 499.99, 3); local x1, z1 = road.to_world(tr, 500.01, 3)
check("no jumps along the curve", math.abs(x1 - x0) + math.abs(z1 - z0) < 0.05)

local function race(seed, ctl)
	local st, steps, off = sim.new(tr, seed), 0, 0
	while st.tuks[1].s < tr.length and steps < 60 * 400 do
		sim.step(st, { ctl(st) }); steps = steps + 1
		if math.abs(st.tuks[1].x) > 4.9 then off = off + 1 end
	end
	return st, steps / 60, off / steps
end
local auto = function(st) return sim.autopilot(st, st.tuks[1]) end
local a, ta, off = race(7, auto)
local b = race(7, auto)
check("same seed, same race", a.tuks[1].x == b.tuks[1].x and a.tuks[5].s == b.tuks[5].s and a.seed == b.seed)
check("autopilot finishes on the road", ta < 250 and off < 0.05, string.format("%.0f s, %.1f%% on the pavement", ta, off * 100))
-- Bends must punish carelessness: hold the gas without steering and you leave the road; steer flat out and you run wide
local function widest(ctl)
	local st, worst, out = sim.new(tr, 7, 1), 0, nil
	st.tuks[1].x, st.spawn_in = -1.25, 1e9          -- alone, no traffic
	while st.tuks[1].s < tr.length do
		sim.step(st, { ctl(st) }); worst = math.max(worst, math.abs(st.tuks[1].x + 2.45))
		if not out and math.abs(st.tuks[1].x) > 5 then out = st.tuks[1].s end
	end
	return worst, out, st.t
end
local _, out = widest(function() return { gas = true, steer = 0 } end)
check("not steering puts you off the road", out and out < 400, "off after " .. math.floor(out or -1) .. " m")
local careful, _, tc = widest(auto)
local wild, _, tw = widest(function(st) local c = auto(st); c.gas, c.brake = true, false; return c end)
check("flat out runs wider than slowing down", wild > careful + 0.5, string.format("%.1f m wide in %.0f s, against %.1f m in %.0f s", wild, tw, careful, tc))
