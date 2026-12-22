-- What the race sounds like. Reacts to the race's events and follows the tuks; decides nothing.
-- The sounds themselves are made by tools/sounds.mjs.
local rules = require "sim.rules"
local M = { muted = false }
local abs, min, max, random = math.abs, math.min, math.max, math.random
local function clamp(v, a, b) return max(a, min(b, v)) end

-- How loud each kind of sound is, and its files. gap = seconds before the same kind may sound again.
local SOUNDS = {
	hit = { 0.95, "hit_1", "hit_2", "hit_3", "hit_4" }, whoosh = { 0.4, "whoosh" }, scrape = { 0.4, "scrape_1", "scrape_2", "scrape_3", gap = 0.25 },
	crash = { 1, "crash_1", "crash_2", "crash_3" }, crunch = { 0.6, "crunch_1", "crunch_2" }, glass = { 0.5, "glass_1", "glass_2" },
	smash = { 0.95, "smash_1" }, clang = { 0.7, "clang_1", "clang_2" }, thud = { 0.7, "thud_1", "thud_2", "thud_3" },
	knock = { 0.5, "hit_1", "hit_3" }, skid = { 0.3, "skid_1", "skid_2", "skid_3" }, pass = { 0.55, "pass_1", "pass_2", gap = 0.25 },
	horn_tuk = { 0.4, "horn_tuk_1", "horn_tuk_2", "horn_tuk_3" }, horn_car = { 0.45, "horn_car" }, horn_van = { 0.45, "horn_car" }, horn_bus = { 0.55, "horn_bus_1", "horn_bus_2" },
	yelp = { 0.5, "yelp" }, beep = { 0.5, "beep" }, go = { 0.6, "go" }, finish = { 0.8, "finish" }, cash = { 0.8, "cash" }, click = { 0.5, "click" },
}
-- Our engine's three loops and the revs (pops per second) each was made at
local LAYERS = { { "idle", 26 }, { "mid", 52 }, { "high", 92 } }
local IDLE, TOP = 26, 100
-- Speeds in m/s where the gears change: revs drop back at each one, like the real thing
local GEARS = { 0, 6, 12, 18, 27 }

local last, clock = {}, 0
function M.play(kind, gain, pan, speed)
	local d = SOUNDS[kind]
	if clock - (last[kind] or -1) < (d.gap or 0.05) then return end
	gain = d[1] * (gain or 1)
	if gain < 0.02 then return end
	last[kind] = clock
	sound.play("/audio#" .. d[random(2, #d)], { gain = min(1, gain), pan = clamp(pan or 0, -1, 1), speed = (speed or 1) * (0.94 + random() * 0.12) })
end

-- How loud and how far to the side something at (s, x) is for the player
local function heard(me, s, x)
	local ds, dx = s - me.s, x - me.x
	local d = math.sqrt(ds * ds + dx * dx)
	return 1 / (1 + (d / 11) ^ 2), clamp(dx / (abs(ds) * 0.7 + 3), -0.8, 0.8)
end

local SMASH = { postbox = { "clang", 1, 0.8 }, gas = { "clang", 1, 1.1 }, pot = { "glass", 1, 0.75 }, stool = { "knock", 1, 1.5 } }
function M.event(st, me, e)
	local k, r = e.kind, e.id and st.tuks[e.id]
	local gain, pan = 1, 0
	if r and r ~= me then gain, pan = heard(me, r.s, r.x); gain = gain * 0.8 end
	if k == "beep" or k == "go" then M.play(k)
	elseif k == "kick" then M.play("whoosh", gain, pan)
	elseif k == "hit" then
		if e.by == me.id then gain = 1 end
		M.play("hit", gain, pan)
	elseif k == "scrape" then M.play("scrape", gain, pan ~= 0 and pan or (e.side or 0) * 0.5)
	elseif k == "bump" then M.play("crunch", gain, pan)
	elseif k == "crash" then M.play("crash", gain, pan)
	elseif k == "wreck" then M.play("crash", gain, pan, 0.8); M.play("glass", gain, pan)
	elseif k == "thud" then M.play("thud", gain, pan)
	elseif k == "smash" then
		local p = st.layout.props[e.prop]
		local s = SMASH[p.kind]
		if s then M.play(s[1], gain * s[2], pan, s[3]) else M.play("smash", gain, pan); if p.kind == "chai" then M.play("glass", gain * 0.8, pan) end end
	elseif k == "cone" then
		local h = st.layout.hazards[e.hazard]
		local g, p = heard(me, h.s, h.x)
		M.play("knock", g * 0.8, p, 1.4)
	elseif k == "dog" then M.play("yelp", gain, pan)
	elseif k == "barrier" then M.play("smash", gain, pan, 1.1)
	elseif k == "finish" and r == me then M.play("finish")
	elseif k == "results" and not me.wrecked then
		for pos, id in ipairs(st.order) do if id == me.id and (rules.PRIZES[pos] or 0) > 0 then M.play("cash") end end
	end
end

local now = {}                                  -- what each loop is set to, moved smoothly
local function loop(id, gain, speed, dt, pan)
	local n = now[id]
	if not n then n = { 0, speed }; now[id] = n; sound.play("/audio#" .. id, { gain = 0 }) end
	n[1] = n[1] + (gain - n[1]) * (1 - math.exp(-9 * dt))
	n[2] = n[2] + (speed - n[2]) * (1 - math.exp(-12 * dt))
	sound.set_gain("/audio#" .. id, n[1])          -- setting the gain property doesn't reach a loop already playing
	go.set("/audio#" .. id, "speed", n[2])
	if pan then sound.set_pan("/audio#" .. id, pan) end
end

function M.revs(v, gas)
	local g = 1
	while GEARS[g + 2] and v > GEARS[g + 1] do g = g + 1 end
	local a, b = GEARS[g], GEARS[g + 1]
	local low = g == 1 and IDLE or 48 + g * 3
	return low + (TOP - 12 + g * 3 - low) * min(1, (v - a) / (b - a)) + (gas and v < 2 and 14 or 0)
end

local function engines(st, me, on, dt)
	local ctl = me.ctl or {}
	local down = me.crash_t > 0
	local revs = down and IDLE or M.revs(me.v, ctl.gas)
	if ctl.gas and st.phase == "countdown" then revs = 60 end
	local loud = (not on or me.wrecked) and 0 or down and 0.25 or ctl.gas and 0.5 or 0.32
	-- Crossfade between the two loops made at the nearest revs
	for i, l in ipairs(LAYERS) do
		local under, over = LAYERS[i - 1], LAYERS[i + 1]
		local w = revs <= l[2] and (under and clamp((revs - under[2]) / (l[2] - under[2]), 0, 1) or 1) or (over and clamp((over[2] - revs) / (over[2] - l[2]), 0, 1) or 1)
		loop(l[1], loud * math.sqrt(w), revs / l[2], dt)
	end
	-- The two nearest rivals
	local near = {}
	for _, r in ipairs(st.tuks) do if r ~= me and not r.wrecked then near[#near + 1] = r end end
	table.sort(near, function(a, b) return abs(a.s - me.s) < abs(b.s - me.s) end)
	for i = 1, 2 do
		local r = near[i]
		local g, p = 0, 0
		if r and on then g, p = heard(me, r.s, r.x) end
		loop("other_" .. i, g * 0.28, r and M.revs(r.v, true) / 52 * (0.93 + r.id * 0.025) or 1, dt, p)
	end
end

local HORN = { bus = "horn_bus", lorry = "horn_bus", van = "horn_van", car = "horn_car", batta = "horn_car", tuk = "horn_tuk", bike = "horn_tuk" }
local far_horn, skid_in, passed, honked, race = 3, 0, {}, {}, nil
-- screen: menu, race, pause or results
function M.update(st, me, screen, dt)
	clock = clock + dt
	if screen == "race" and race ~= st then          -- the first number of the countdown
		race, passed, honked = st, {}, {}
		if st.phase == "countdown" then M.play("beep") end
	end
	local racing = screen == "race" and st.phase ~= "countdown"
	engines(st, me, screen == "race" or screen == "results", dt)
	loop("street", screen == "pause" and 0.12 or 0.4, 1, dt)
	if screen == "pause" then return end
	far_horn = far_horn - dt
	if far_horn <= 0 then
		far_horn = 3 + random() * 6
		M.play(random() < 0.7 and "horn_tuk" or random() < 0.6 and "horn_car" or "horn_bus", 0.12 + random() * 0.18, random() * 1.6 - 0.8)
	end
	if not racing then return end
	local up = me.crash_t <= 0 and not me.wrecked
	-- Tyres: braking hard, or cornering at the limit
	skid_in = skid_in - dt
	local edge = abs(me.turning or 0) * me.v / (rules.T.grip * me.stats.grip)
	local braking = me.ctl and me.ctl.brake and me.v > 12
	if up and skid_in <= 0 and (braking or edge > 0.93 and me.v > 13) then
		skid_in = 1.8
		M.play("skid", braking and 1 or 0.7, 0)
	end
	for _, v in ipairs(st.traffic) do
		local gap, closing = v.s - me.s, me.v - v.v
		if gap > 0 and closing > 8 then
			local t = gap / closing
			local _, p = heard(me, me.s + 4, v.x)
			-- Oncoming drivers lean on the horn when you're in their way
			if v.dir < 0 and up and not honked[v.id] and t < 1.7 and t > 0.3 and abs(v.x - me.x) < 1.9 then
				honked[v.id] = true
				M.play(HORN[v.kind], 1, p * 0.5)
			end
			local big = v.kind == "bus" or v.kind == "lorry"
			if closing > 14 and t < 0.9 and not passed[v.id] and up then passed[v.id] = true; M.play("pass", big and 1 or v.kind == "bike" and 0.45 or 0.7, p, big and 0.85 or v.kind == "bike" and 1.35 or 1.05) end
		end
	end
end

function M.mute(on)
	M.muted = on
	sound.set_group_gain("master", on and 0 or 1)
end

return M
