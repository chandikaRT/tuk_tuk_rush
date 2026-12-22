-- The race. Pure Lua, fixed step: state in, inputs in, state out. No engine calls, no clock, its own random
-- numbers, so the same start and the same inputs always give the same race (multiplayer depends on this).
-- What happened in a step is listed in st.events for the graphics and sound to react to.
local road, rules, layout, ai = require "sim.road", require "sim.rules", require "sim.layout", require "sim.ai"
local M = {}
local T, VEHICLES, HAZARDS, PROPS = rules.T, rules.VEHICLES, rules.HAZARDS, rules.PROPS
M.STEP, M.T, M.VEHICLES = rules.STEP, T, VEHICLES
local abs, min, max, floor, sin, cos = math.abs, math.min, math.max, math.floor, math.sin, math.cos
local function clamp(v, a, b) return max(a, min(b, v)) end
local function sign(v) return v > 0 and 1 or v < 0 and -1 or 0 end

-- Park-Miller generator kept in the state (math.random differs between platforms)
local function rnd(st) st.seed = st.seed * 16807 % 2147483647; return st.seed / 2147483647 end
local function range(st, a, b) return a + rnd(st) * (b - a) end
local function pick(st, t) return t[floor(rnd(st) * #t) + 1] end
local function event(st, kind, r, more) more = more or {}; more.kind = kind; more.id = r and r.id; st.events[#st.events + 1] = more end

-- opts: seed, humans = { [1] = {name, stats} ... }, skill (rivals' speed), traffic, oncoming (how busy), field (tuks in the race)
-- Humans are tuks 1..n; rivals fill the rest. Humans start together at the back (one alone starts sixth).
function M.new(track, opts)
	local seed = (opts.seed or 1) % 2147483646 + 1
	local st = { track = track, seed = seed, tick = 0, t = 0, phase = "countdown", count = opts.countdown or T.countdown,
		tuks = {}, traffic = {}, spawn_in = 2, next_id = 1, events = {}, order = {}, finish = track.length,
		busy = opts.traffic or 1.15, oncoming = opts.oncoming or 0.9 }
	st.layout = layout.new(track, seed, st.busy)
	local humans, field = opts.humans or { {} }, opts.field or 8
	local slot = field >= 6 and min(5, field - #humans) or 0
	for i = 1, field do
		local h, rv = humans[i], rules.RIVALS[(i - #humans - 1) % #rules.RIVALS + 1]
		local place = h and slot + i - 1 or i - #humans - 1
		if not h and place >= slot then place = place + #humans end
		place = place % field
		local stats = {}
		for k, v in pairs(rules.STATS) do stats[k] = h and h.stats and h.stats[k] or v end
		if not h then
			stats.top = rules.STATS.top * (opts.skill or 0.97) * rv.skill * range(st, 0.98, 1.03)
			stats.accel, stats.armour = rules.STATS.accel * range(st, 0.9, 1.05), 1.2
		end
		st.tuks[i] = { id = i, name = h and (h.name or "YOU") or rv.name, human = h ~= nil, aggro = h and 0 or rv.aggro, stats = stats,
			top = stats.top, s = -floor(place / 2) * 5 - 3, x = place % 2 == 1 and -1.25 or -3.75,
			v = 0, psi = 0, bar = 0, turning = 0, shove = 0, damage = 0, crash_t = 0, safe_t = 0, kick_t = 0, kick_side = 1, kick_cd = 0,
			wobble = 0, hop = 0, hop_v = 0, pot_t = 0, scrape_t = 0, bump_t = 0, kos = 0, ctl = {} }
	end
	return st
end

function M.turn_limit(r) return min(T.turn, T.grip * r.stats.grip / max(r.v, 1)) end

-- ----- Damage -----
local function wreck(st, r, by)
	if r.wrecked then return end
	r.wrecked, r.crash_t, r.kick_t, r.damage = true, 0, 0, max(r.damage, 100)
	r.fall = r.fall or sign(r.x) ~= 0 and sign(r.x) or 1
	event(st, "wreck", r, { by = by and by.id })
	if by then by.kos = by.kos + 1 end
end
local function hurt(st, r, dmg, by)
	if r.wrecked or r.finished then return end
	r.damage = r.damage + dmg / r.stats.armour
	if r.damage >= 100 then wreck(st, r, by) end
end
local function crash(st, r, dmg)
	r.crash_t, r.kick_t, r.fall = T.crash_time, 0, sign(r.x) ~= 0 and sign(r.x) or 1
	event(st, "crash", r, { v = r.v })
	hurt(st, r, dmg)
end

-- After a crash the driver sets the tuk back on its wheels in a clear spot on our side
local function respawn(st, r)
	r.v, r.psi, r.bar, r.shove, r.safe_t = 0, 0, 0, 0, T.safe_time
	for _, x in ipairs({ clamp(r.x, -4.2, -0.9), -3.75, -1.25, -2.5, -4.2 }) do
		local clear = true
		for _, v in ipairs(st.traffic) do
			local vt = VEHICLES[v.kind]
			if abs(v.x - x) < vt.w / 2 + 1 and abs(v.s - r.s) < vt.d / 2 + 14 then clear = false end
		end
		if clear then r.x = x; return end
	end
	r.x = -4.2
end

-- ----- Kicks -----
local function start_kick(st, r, side)
	if r.kick_cd > 0 or r.kick_t > 0 or r.crash_t > 0 or r.wrecked or r.finished then return end
	r.kick_t, r.kick_side, r.kick_cd = 1e-6, side, r.human and T.kick_wait or T.rival_kick_wait
	event(st, "kick", r)
end
-- The tuk a kick to that side would land on, if any
function M.kick_target(st, r, side)
	local best, near
	for _, t in ipairs(st.tuks) do
		if t ~= r and t.crash_t <= 0 and not t.wrecked and not t.finished then
			local dx = (t.x - r.x) * side
			if abs(t.s - r.s) < 1.8 and dx > 0.6 and dx < r.stats.reach and (not near or dx < near) then best, near = t, dx end
		end
	end
	return best
end
local function land_kick(st, r)
	local t = M.kick_target(st, r, r.kick_side)
	if not t then return end
	local dmg = r.human and range(st, 16, 22) * r.stats.kick or t.human and range(st, 5, 8) or range(st, 1, 3)
	t.shove, t.v, t.wobble = t.shove + r.kick_side * 4.5, t.v * 0.92, 0.5
	event(st, "hit", t, { by = r.id, side = r.kick_side })
	hurt(st, t, dmg, r)
end

-- ----- Driving -----
local function drive(st, r, ctl, dt)
	r.kick_cd, r.safe_t, r.pot_t, r.scrape_t, r.bump_t = r.kick_cd - dt, r.safe_t - dt, r.pot_t - dt, r.scrape_t - dt, r.bump_t - dt
	r.wobble = max(0, r.wobble - dt)
	if r.hop > 0 or r.hop_v > 0 then
		r.hop_v = r.hop_v - 30 * dt; r.hop = max(0, r.hop + r.hop_v * dt)
		if r.hop == 0 then r.hop_v = 0 end
	end
	local k = road.curvature(st.track, r.s)
	if r.wrecked or r.crash_t > 0 then
		-- Sliding on its side
		r.v = max(0, r.v - 20 * dt)
		local along = r.v * cos(r.psi) * dt / (1 - k * r.x)
		r.s, r.x, r.psi = r.s + along, clamp(r.x + r.v * sin(r.psi) * dt, -T.wall, T.wall), r.psi - k * along
		if not r.wrecked then r.crash_t = r.crash_t - dt; if r.crash_t <= 0 then r.crash_t = 0; respawn(st, r) end end
		return
	end
	if ctl.gas then r.v = r.v + r.stats.accel * (1 - r.v / r.top) * dt end
	if ctl.brake then r.v = r.v - T.brake * dt end
	r.v = r.v - T.drag * dt
	if abs(r.x) > T.road_half - 0.3 then r.v = r.v - T.kerb_drag * r.stats.kerb * dt end
	r.v = clamp(r.v, 0, r.top * 1.05)
	-- Steering turns the tuk itself: psi is its heading compared with the road's (positive = pointing right).
	local want = clamp(ctl.steer or 0, -1, 1)
	local rate = (abs(want) < abs(r.bar) or sign(want) ~= sign(r.bar)) and T.steer_out or T.steer_in
	r.bar = r.bar + clamp(want - r.bar, -rate * dt, rate * dt)
	r.turning = r.bar * M.turn_limit(r) * clamp(r.v / 4, 0, 1)
	if want == 0 and abs(k) < 0.002 then r.turning = r.turning - r.psi * T.straighten end
	r.v = max(0, r.v - abs(r.turning) * r.v * T.scrub * dt)
	-- Drive where the tuk points. The road turns away underneath it; nobody follows a bend without steering.
	local along = r.v * cos(r.psi) * dt / (1 - k * r.x)
	r.s, r.x = r.s + along, r.x + (r.v * sin(r.psi) + r.shove) * dt
	r.shove = r.shove * math.exp(-5 * dt)
	r.psi = clamp(r.psi + r.turning * dt - k * along, -1.2, 1.2)
	-- Shopfronts: scrape along them, losing speed for how squarely you hit
	local lim = T.wall
	if abs(r.x) > lim then
		r.x = sign(r.x) * lim
		if sign(r.psi) == sign(r.x) then
			if r.scrape_t <= 0 and r.v > 5 then hurt(st, r, 1.5); r.scrape_t = 0.4; event(st, "scrape", r, { side = sign(r.x) }) end
			r.v = r.v * (1 - 0.8 * abs(sin(r.psi)))
			r.psi, r.bar = -sign(r.x) * 0.06, 0
		end
	end
	if ctl.kick and ctl.kick ~= 0 then start_kick(st, r, ctl.kick) end
	if r.kick_t > 0 then
		local before = r.kick_t
		r.kick_t = r.kick_t + dt
		if before < T.kick_hit and r.kick_t >= T.kick_hit then land_kick(st, r) end
		if r.kick_t >= T.kick_time then r.kick_t = 0 end
	end
end

-- ----- Collisions -----
-- Half size of a tuk across and along the road, given which way it points
local function reach_of(r)
	local c, s = cos(r.psi), abs(sin(r.psi))
	return T.half_w * c + T.half_l * s, T.half_l * c + T.half_w * s
end

local function collide(st, r)
	if r.wrecked or r.crash_t > 0 then return end
	local hw, hl = reach_of(r)
	local mid = r.s + T.half_l
	if r.safe_t <= 0 and not r.finished then
		for _, v in ipairs(st.traffic) do
			local vt = VEHICLES[v.kind]
			local ox, os = hw + vt.w / 2 - abs(r.x - v.x), hl + vt.d / 2 - abs(mid - v.s)
			if ox > 0 and os > 0 then
				local away = sign(r.x - v.x) ~= 0 and sign(r.x - v.x) or -1
				local rel = r.v * cos(r.psi) - v.v
				if ox < 0.5 then                                                    -- side scrape
					r.x, r.shove = r.x + away * ox * 0.5, away * 3
					if sign(r.psi) == -away then r.psi = r.psi * 0.4 end
					if r.scrape_t <= 0 then hurt(st, r, 1.5); r.v = r.v * 0.95; r.scrape_t = 0.4; event(st, "scrape", r, { side = -away }) end
				elseif v.dir > 0 and mid > v.s then                                 -- traffic runs into our back
					v.v = min(v.v, r.v); v.s = mid - hl - vt.d / 2 - 0.05
				elseif rel > 7 or v.dir < 0 then crash(st, r, clamp(rel * 0.38, 5, 12)); return
				else                                                                -- nudge the one in front
					r.v = max(0, v.v - 1); r.s = v.s - vt.d / 2 - hl - T.half_l - 0.05
					if r.scrape_t <= 0 then hurt(st, r, 2); r.scrape_t = 0.4; event(st, "bump", r) end
				end
			end
		end
		local hz = st.layout.hazards
		for i = layout.from(hz, mid - 4), #hz do
			local h = hz[i]
			if h.s > mid + 4 then break end
			local ht = HAZARDS[h.kind]
			if not h.gone and hw + ht.w / 2 > abs(r.x - h.x) and hl + ht.d / 2 > abs(mid - h.s) then
				local su = r.stats.springs
				if h.kind == "pothole" then
					if r.pot_t <= 0 then
						r.v, r.pot_t, r.hop_v = r.v * (1 - 0.15 * su), 0.6, 3 * su
						event(st, "thud", r); hurt(st, r, 2 * su)
					end
				elseif h.kind == "bump" then
					if r.bump_t <= 0 and r.v > 15 then r.v, r.bump_t, r.hop_v = r.v * (1 - 0.07 * su), 0.6, 6 * (0.4 + 0.6 * su); event(st, "thud", r) end
				elseif h.kind == "parked" then
					local overlap, away = hw + ht.w / 2 - abs(r.x - h.x), sign(r.x - h.x) ~= 0 and sign(r.x - h.x) or 1
					if overlap < 0.55 or r.v < 7 then                                 -- brushed past it
						r.x, r.shove = r.x + away * overlap * 0.6, away * 2.5
						if sign(r.psi) == -away then r.psi = r.psi * 0.3 end
						if r.scrape_t <= 0 then hurt(st, r, 1.5); r.v = r.v * 0.94; r.scrape_t = 0.4; event(st, "scrape", r, { side = -away }) end
					else crash(st, r, 9); r.x = r.x + away * 0.8; return end
				elseif h.kind == "cone" then
					h.gone, h.away = st.t, sign(h.x - r.x) ~= 0 and sign(h.x - r.x) or 1
					event(st, "cone", r, { hazard = i, v = r.v })
					r.v = r.v * 0.94; hurt(st, r, 0.5)
				else
					h.gone, h.away = st.t, sign(h.x - r.x) ~= 0 and sign(h.x - r.x) or 1
					event(st, h.kind, r, { hazard = i })
					crash(st, r, h.kind == "dog" and 8 or 10); return
				end
			end
		end
		if abs(r.x) + hw > 5.4 then
			local ps = st.layout.props
			for i = layout.from(ps, mid - 4), #ps do
				local p = ps[i]
				if p.s > mid + 4 then break end
				local f = PROPS[p.kind]
				if not p.gone and p.side == sign(r.x) and abs(r.x) + hw > abs(p.x) - f.hw and hl + f.hd > abs(mid - p.s) then
					if f.soft then
						p.gone, p.v = st.t, r.v
						event(st, "smash", r, { prop = i })
						r.v = r.v * f.soft; hurt(st, r, f.hurt)
					elseif r.v > 9 then crash(st, r, 10); r.x = r.x - sign(r.x) * 0.8; return
					else                                                            -- slow: bounce off
						r.v, r.x, r.psi = r.v * 0.5, sign(r.x) * (abs(p.x) - f.hw - hw - 0.05), -sign(r.x) * 0.15
					end
				end
			end
		end
	end
	for _, o in ipairs(st.tuks) do
		if o.id > r.id and not o.wrecked and o.crash_t <= 0 then
			local dx, ds = o.x - r.x, o.s - r.s
			if abs(dx) < T.half_w * 2 and abs(ds) < T.half_l * 2 then
				if abs(ds) < 1.7 then                                               -- side by side: shoulder each other apart
					local d = sign(dx) ~= 0 and sign(dx) or 1
					local push = T.half_w * 2 - abs(dx)
					r.x, o.x = r.x - d * push / 2, o.x + d * push / 2
					r.shove, o.shove = clamp(r.shove - d * 1.2, -4, 4), clamp(o.shove + d * 1.2, -4, 4)
					if r.scrape_t <= 0 then
						r.scrape_t, o.scrape_t = 0.4, 0.4
						hurt(st, r, 0.5); hurt(st, o, 0.5); event(st, "scrape", r, { side = d })
					end
				else                                                                -- tucked in behind
					local back, front = r, o
					if ds < 0 then back, front = o, r end
					back.v, back.s = min(back.v, front.v), front.s - T.half_l * 2 - 0.02
				end
			end
		end
	end
end

-- ----- Traffic -----
local function clear_lane(st, me, x)
	for _, o in ipairs(st.traffic) do if o ~= me and abs(o.x - x) < 1.6 and abs(o.s - me.s) < 18 then return false end end
	return true
end
local function traffic(st, dt, from, to)
	st.spawn_in = st.spawn_in - dt
	if st.spawn_in <= 0 and #st.traffic < 24 then
		st.spawn_in = range(st, 0.5, 1.3) / st.busy
		local kind, dir = pick(st, rules.TRAFFIC_MIX), rnd(st) < st.oncoming * 0.45 and -1 or 1
		local v = { id = st.next_id, kind = kind, look = rnd(st), dir = dir, lane = pick(st, dir > 0 and T.ours or T.oncoming), s = to + range(st, 150, 185) }
		v.x = v.lane
		local sp = VEHICLES[kind].speed
		v.v0 = range(st, sp[1], sp[2]); v.v = v.v0 * dir
		if clear_lane(st, v, v.x) then st.traffic[#st.traffic + 1] = v; st.next_id = st.next_id + 1 end
	end
	local hz = st.layout.hazards
	for i = #st.traffic, 1, -1 do
		local v = st.traffic[i]
		local vt, want, dodge = VEHICLES[v.kind], v.v0, 0
		-- slow for tight bends
		local k = abs(road.curvature(st.track, v.s + v.dir * 12))
		if k > 0.001 then want = min(want, math.sqrt(4.5 / k)) end
		for _, o in ipairs(st.traffic) do
			if o ~= v and o.dir == v.dir and abs(o.x - v.x) < 1.6 then
				local gap = (o.s - v.s) * v.dir - (VEHICLES[o.kind].d + vt.d) / 2
				if gap > 0 and gap < 14 then
					want = min(want, abs(o.v) * (gap < 6 and 0.8 or 1))
					-- bikes don't wait behind anyone if the next lane is free
					if vt.weave and abs(o.v) < v.v0 - 1 then
						local lanes = v.dir > 0 and T.ours or T.oncoming
						local other = lanes[1] == v.lane and lanes[2] or lanes[1]
						if clear_lane(st, v, other) then v.lane = other end
					end
				end
			end
		end
		-- a barrier or dog ahead: change lanes if there's room, otherwise slow down and edge round it
		local a, b = v.s - 40, v.s + 40
		for n = layout.from(hz, a), #hz do
			local h = hz[n]
			if h.s > b then break end
			if h.kind == "cone" and not h.gone and abs(h.x - v.x) < (HAZARDS.cone.w + vt.w) / 2 and abs(h.s - v.s) < (HAZARDS.cone.d + vt.d) / 2 then
				h.gone, h.away = st.t, h.x < v.x and -1 or 1                       -- traffic knocks cones over too
				event(st, "cone", nil, { hazard = n, v = abs(v.v) })
			end
			if h.kind == "parked" and v.dir > 0 and abs(h.s - v.s) < vt.d / 2 + 14 then     -- steer out a little to pass parked cars
				local need = HAZARDS.parked.w / 2 + vt.w / 2 + 0.15 - abs(h.x - v.lane)
				if need > 0 then dodge = max(dodge, need) end
			end
			if (h.kind == "dog" or h.kind == "barrier") and not h.gone then
				local need = HAZARDS[h.kind].w / 2 + vt.w / 2
				local gap = (h.s - v.s) * v.dir - vt.d / 2
				if abs(h.x - v.lane) < need and gap > -vt.d and gap < 25 then
					local lanes = v.dir > 0 and T.ours or T.oncoming
					local other = lanes[1] == v.lane and lanes[2] or lanes[1]
					if gap > 4 and abs(h.x - other) > need and clear_lane(st, v, other) then v.lane = other
					else dodge = (v.lane >= h.x and 1 or -1) * (need - abs(h.x - v.lane) + 0.2); want = min(want, 5) end
				end
			end
		end
		if vt.weave and dodge == 0 then dodge = math.sin(st.t * 1.1 + v.look * 6.3) * vt.weave end
		local now = abs(v.v)
		v.v = v.dir * (now + clamp(want - now, -10 * dt, 4 * dt))
		local side = clamp(v.lane + dodge - v.x, -2 * dt, 2 * dt)
		v.x, v.lean = v.x + side, side / dt
		v.s = v.s + v.v * dt / (1 - road.curvature(st.track, v.s) * v.x)
		if v.s < from - 45 or v.s > to + 260 then table.remove(st.traffic, i) end
	end
end

-- ----- Standings -----
-- Everyone in race order: finished first, then by distance, wrecks last.
function M.standings(st)
	local l = {}
	for i, r in ipairs(st.tuks) do l[i] = r end
	table.sort(l, function(a, b)
		if a.finished ~= b.finished then return a.finished and true or false end
		if a.finished then return a.finish_t < b.finish_t or a.finish_t == b.finish_t and a.id < b.id end
		if a.wrecked ~= b.wrecked then return not a.wrecked end
		if a.s ~= b.s then return a.s > b.s end
		return a.id < b.id
	end)
	return l
end
function M.position(st, r) for i, o in ipairs(M.standings(st)) do if o == r then return i end end end
-- Prize money, knock-out bonus and the repair bill
function M.payout(st, r)
	local pos = M.position(st, r)
	local prize = r.wrecked and 0 or rules.PRIZES[pos] or 0
	local ko, repair = r.kos * rules.KO_BONUS, floor(min(r.damage, 100) * 4 + 0.5) + (r.wrecked and 250 or 0)
	return { pos = pos, out = r.wrecked, prize = prize, kos = r.kos, ko = ko, repair = repair, net = prize + ko - repair, qualified = not r.wrecked and pos <= 3 }
end

-- inputs[i] = { gas, brake, steer = -1..1, kick = -1 | 1 | nil } for human i. Missing inputs mean hands off.
function M.step(st, inputs)
	local dt = M.STEP
	st.tick, st.events = st.tick + 1, {}
	if st.phase == "countdown" then
		local before = math.ceil(st.count - 0.4)
		st.count = st.count - dt
		local now = math.ceil(st.count - 0.4)
		if now ~= before and now >= 1 and now <= 3 then event(st, "beep") end
		if st.count <= 0 then st.phase = "race"; event(st, "go") end
		return
	end
	st.t = st.t + dt
	local lo, hi, racing = 1e9, -1e9, false
	for i, r in ipairs(st.tuks) do
		if r.human and not r.finished then r.ctl = inputs[i] or {}
		-- rivals (and anyone past the line) think 20 times a second, taking turns
		elseif (st.tick + r.id) % 3 == 0 then r.ctl = ai.think(M, st, r, rnd) else r.ctl.kick = nil end
	end
	for _, r in ipairs(st.tuks) do
		drive(st, r, r.ctl, dt)
		if r.human then lo, hi = min(lo, r.s), max(hi, r.s) end
	end
	if hi < lo then lo, hi = st.tuks[1].s, st.tuks[1].s end
	traffic(st, dt, lo, hi)
	for _, r in ipairs(st.tuks) do collide(st, r) end
	for _, r in ipairs(st.tuks) do
		if not r.finished and not r.wrecked and r.s + T.half_l * 2 >= st.finish then
			st.order[#st.order + 1] = r.id
			r.finished, r.finish_t = true, st.t
			event(st, "finish", r, { pos = #st.order })
		end
		if r.human and not r.finished and not r.wrecked then racing = true end
	end
	-- The race is over a moment after the last human finishes or is wrecked
	if not racing then
		st.over = (st.over or 0) + dt
		if st.phase == "race" and st.over > 2.5 then st.phase = "results"; event(st, "results") end
	end
end

M.autopilot = function(st, r) return ai.think(M, st, r) end
return M
