-- Run from the game folder: luajit tests/run.lua [first seed] [last seed] [route]   (see tools/README.md)
package.path = "./?.lua;" .. package.path
local road, sim, tracks, rules = require "sim.road", require "sim.sim", require "data.tracks", require "sim.rules"
local failed = 0
local function check(name, ok, info) print((ok and "ok    " or "FAIL  ") .. name .. "  " .. (info or "")); if not ok then failed = failed + 1 end end
local route = tracks[arg[3] or "pettah"]
local tr = road.new(route)
local auto = function(st) return sim.autopilot(st, st.tuks[1]) end
local function alone(track) local st = sim.new(track or tr, { seed = 3, field = 1, countdown = 0 }); st.layout = { hazards = {}, props = {} }; st.spawn_in = 1e9; sim.step(st, {}); return st, st.tuks[1] end

-- The road
local tight = 0; for s = 0, tr.length do tight = math.max(tight, math.abs(road.curvature(tr, s))) end
check("track length", tr.length > 2400 and tr.length < 3400, tr.length .. " m, tightest radius " .. math.floor(1 / tight) .. " m")
local nearest = 1e9
for a = 0, tr.length, 10 do for b = a + 150, tr.length, 10 do
	local x1, z1 = road.to_world(tr, a, 0); local x2, z2 = road.to_world(tr, b, 0)
	nearest = math.min(nearest, math.sqrt((x1 - x2) ^ 2 + (z1 - z2) ^ 2))
end end
check("track keeps clear of itself", nearest > 60, "closest approach " .. math.floor(nearest) .. " m")

-- Driving
local function drive(ctl)
	local st, r = alone(); r.s, r.x = 0, -1.25
	local off
	while r.s < tr.length - 5 and st.t < 400 do sim.step(st, { ctl(st) }); if not off and math.abs(r.x) > 5 then off = r.s end end
	return off, st.t
end
local out = drive(function() return { gas = true } end)
check("without steering you go straight on, off the road", out and out < 250, "off after " .. math.floor(out or -1) .. " m")
local offc, tc = drive(auto)
check("a good driver stays on the road", not offc, string.format("%.0f s", tc))
local offw, tw = drive(function(st) local c = auto(st); c.gas, c.brake = true, false; return c end)
check("flat out leaves the road in a tight bend", offw or route ~= tracks.pettah, string.format("off at %d m, %.0f s", offw or -1, tw))

-- Crashes and damage
local st, r = alone(road.new({ { 2000, 0 } }))
r.s, r.x, r.v = 100, -1.25, 22
st.traffic[1] = { id = 1, kind = "car", dir = -1, lane = -1.25, x = -1.25, s = 130, v = -15, v0 = 15, look = 0 }
for _ = 1, 90 do sim.step(st, { { gas = true } }) end
check("head-on with a car is a crash", r.damage > 6 and r.crash_t > 0, string.format("damage %.0f", r.damage))
for _ = 1, 150 do sim.step(st, { { gas = true } }) end
check("then you're back on your wheels", r.crash_t == 0 and not r.wrecked and r.v > 1)
st, r = alone(road.new({ { 2000, 0 } }))
r.s, r.x, r.v = 100, -5.2, 20
st.layout.props = { { kind = "stall", side = -1, s = 110, x = -6.3 }, { kind = "pole", side = -1, s = 140, x = -6.4 } }
local smashed
for _ = 1, 60 do sim.step(st, { { gas = true } }); for _, e in ipairs(st.events) do if e.kind == "smash" then smashed = true end end end
check("stalls smash without stopping you", smashed and r.crash_t == 0 and r.v > 8)
r.x, r.psi, r.v = -5.9, 0, 15
for _ = 1, 120 do sim.step(st, { { gas = true } }); if r.crash_t > 0 then break end end
check("poles stop you", r.crash_t > 0)
st, r = alone(road.new({ { 2000, 0 } }))
r.s, r.x, r.v = 100, -3.75, 20
st.layout.hazards = { { kind = "cone", s = 108, x = -3.9 } }
local cone
for _ = 1, 40 do sim.step(st, { { gas = true } }); for _, e in ipairs(st.events) do if e.kind == "cone" then cone = e.hazard end end end
check("cones get knocked over and barely slow you", cone == 1 and r.crash_t == 0 and r.v > 17 and r.damage < 1)
st, r = alone(road.new({ { 2000, 0 } }))
r.s, r.x, r.v = 100, -5.5, 20
st.layout.props = { { kind = "gas", side = -1, s = 108, x = -6 }, { kind = "stool", side = -1, s = 109, x = -6 }, { kind = "pot", side = -1, s = 140, x = -7.2 } }
local hits = 0
for _ = 1, 60 do r.psi, r.x = 0, -5.5; sim.step(st, { { gas = true } }); for _, e in ipairs(st.events) do if e.kind == "smash" then hits = hits + 1 end end end
check("small things go flying, ones out of reach don't", hits == 2 and r.crash_t == 0 and not st.layout.props[3].gone, hits .. " hit")

r.s, r.x, r.v, r.psi = 200, -4.1, 20, 0
st.layout.hazards = { { kind = "parked", s = 206, x = -5.25 } }
for _ = 1, 30 do sim.step(st, { { gas = true } }) end
check("clipping a parked car only scrapes", r.crash_t == 0 and r.damage < 12 and r.x > -4.1)
r.s, r.x, r.v, r.psi = 200, -5.2, 20, 0
for _ = 1, 20 do sim.step(st, { { gas = true } }) end
check("hitting one squarely is a crash", r.crash_t > 0)
for _ = 1, 60 * 6 do sim.step(st, { { gas = true } }) end
check("and you get away from it", r.crash_t == 0 and r.s > 215)

-- Kicks: a rival alongside goes out after enough of them, and it counts as yours
st = sim.new(road.new({ { 5000, 0 } }), { seed = 5, field = 2, countdown = 0 }); st.layout = { hazards = {}, props = {} }; st.spawn_in = 1e9; sim.step(st, {})
local a, b = st.tuks[1], st.tuks[2]
local kicks = 0
for _ = 1, 60 * 20 do
	if not b.wrecked then b.s, b.x, b.v, a.x = a.s, a.x + 1.9, a.v, -2.5; a.psi, b.psi = 0, 0 end
	sim.step(st, { { gas = true, kick = 1 } })
	for _, e in ipairs(st.events) do if e.kind == "hit" and e.by == 1 then kicks = kicks + 1 end end
end
check("kicks knock a rival out", b.wrecked and a.kos == 1 and kicks >= 5 and kicks <= 7, kicks .. " kicks")

-- Whole races, several at once if the shell runs this with different seeds
local from, to = tonumber(arg[1]) or 1, tonumber(arg[2]) or 6
local function race(seed, humans)
	local st = sim.new(tr, { seed = seed, humans = humans, countdown = 0, skill = route.skill, traffic = route.traffic, oncoming = route.oncoming })
	local n, stuck, still, t0 = 0, 0, 0, os.clock()
	while st.phase ~= "results" and n < 60 * 420 do
		local inp = {}
		for i, r in ipairs(st.tuks) do if r.human then inp[i] = sim.autopilot(st, r) end end
		sim.step(st, inp); n = n + 1
		for _, r in ipairs(st.tuks) do if r.x ~= r.x or math.abs(r.x) > 7 then error("tuk off the map") end end
		still = (st.tuks[1].v < 1 and st.tuks[1].crash_t <= 0 and not st.tuks[1].wrecked) and still + 1 or 0; stuck = math.max(stuck, still / 60)
	end
	return st, stuck, (os.clock() - t0) / n * 1000
end
local a1, a2 = race(from), race(from)
check("same seed, same race", a1.seed == a2.seed and a1.tuks[1].damage == a2.tuks[1].damage and a1.tuks[4].s == a2.tuks[4].s and a1.t == a2.t)
local places, wrecks, kos, crashed = {}, 0, 0, 0
for seed = from, to do
	local st, stuck, ms = race(seed)
	local p = sim.payout(st, st.tuks[1])
	local out, done = 0, 0
	for i = 2, 8 do if st.tuks[i].wrecked then out = out + 1 end; if st.tuks[i].finished then done = done + 1 end end
	places[#places + 1] = p.out and "out" or p.pos
	check("race " .. seed, st.phase == "results" and stuck < 6, string.format("%s, %.0f s, damage %.0f, knockouts %d, rivals out %d, rivals home %d, Rs %d, longest halt %.1f s, %.3f ms a step", p.out and "wrecked" or "place " .. p.pos, st.t, st.tuks[1].damage, p.kos, out, done, p.net, stuck, ms))
end
local two = race(from + 100, { { name = "A" }, { name = "B" } })
check("two human players", two.phase == "results" and (two.tuks[2].finished or two.tuks[2].wrecked))
-- Upgrades
local garage = require "sim.garage"
local full, total = {}, 0
for i, u in ipairs(garage.UPGRADES) do
	check(u.name, garage.effect({}, i) ~= select(2, garage.effect({}, i)), garage.effect({}, i) .. "  >  " .. select(2, garage.effect({}, i)))
	full[u.id] = garage.LEVELS; for _, c in ipairs(u.costs) do total = total + c end
end
check("nothing left to buy when full", garage.cost(full, 1) == nil and select(2, garage.effect(full, 1)) == nil, "everything costs Rs " .. total)
for _, set in ipairs({ { "half", 2 }, { "full", 5 } }) do
	local levels = {}; for _, u in ipairs(garage.UPGRADES) do levels[u.id] = set[2] end
	local wins, out, t = 0, 0, 0
	for seed = from, to do
		local st = race(seed, { { stats = garage.stats(levels) } })
		if st.tuks[1].wrecked then out = out + 1 elseif sim.position(st, st.tuks[1]) == 1 then wins = wins + 1 end
		t = t + (st.tuks[1].finish_t or 0)
	end
	print(string.format("with %s upgrades: won %d of %d, wrecked %d", set[1], wins, to - from + 1, out))
end
print("places: " .. table.concat(places, " "))
os.exit(failed == 0 and 0 or 1)
