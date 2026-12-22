-- Draws the street around the player: bending road surface, buildings, overhead banners, and the hazards and
-- kerbside things that sim/layout.lua placed (including smashing them when the race says so).
-- Everything is placed in road space and turned to face along the curve.
local road = require "sim.road"
local catalog = require "data.catalog"
local M = {}

-- Models from the downloaded prop pack (tools/packs.mjs): which one to use for each kind, per side
local PACK = { chai = { [-1] = { "chai_l" }, [1] = { "chai_r" } }, stool = { "stool_0", "stool_1", "stool_2" }, gas = { "gas" }, pot = { "pot" }, cone = { "cone" } }
local IN_PACK = {}
for _, n in ipairs({ "chai_l", "chai_r", "stool_0", "stool_1", "stool_2", "gas", "pot", "cone" }) do IN_PACK[n] = true end

local AHEAD, BEHIND = 190, 24
local CHUNK, ROW = 48, 3                 -- the road surface is built in 48 m pieces with a row of corners every 3 m
local POS, NOR, UV, AABB = hash("position"), hash("normal"), hash("texcoord0"), hash("AABB")
local floor, max, min, abs = math.floor, math.max, math.min, math.abs

-- The street's cross-section, left to right: x1, y1, x2, y2, texture column 1, 2 (pixels in street.png)
local STRIPS = {
	{ -50, -0.02, -7.3, -0.02, 8, 56 },
	{ -7.3, 0.15, -5.3, 0.15, 64, 191 }, { -5.3, 0.15, -5, 0.15, 194, 222 }, { -5, 0.15, -5, 0, 226, 238 },
	{ -5, 0, 5, 0, 241, 1023 },
	{ 5, 0, 5, 0.15, 238, 226 }, { 5, 0.15, 5.3, 0.15, 222, 194 }, { 5.3, 0.15, 7.3, 0.15, 191, 64 },
	{ 7.3, -0.02, 50, -0.02, 56, 8 },
}
-- Marine Drive's right side instead (coast.png): grass, the coast railway, boulders down to the sea
local LAND = { unpack(STRIPS, 1, 7) }
local COAST = { { 5.3, 0.15, 7.3, 0.15, 2, 254 }, { 7.3, 0.15, 7.3, 0.02, 244, 254 }, { 7.3, 0.02, 12.6, 0.02, 258, 766 }, { 12.6, 0.02, 13.4, 0.35, 770, 830 }, { 13.4, 0.35, 17, -0.9, 830, 1022 } }

-- What fills the gaps between mapped buildings: { kind, share so far }. sea: no buildings on the right.
local ROUTES = {
	pettah = { fill = { { "shop", 0.68 }, { "colonial", 0.9 }, { "kade", 1 } } },
	galle = { fill = { { "shop", 0.42 }, { "modern", 0.57 }, { "tower", 0.69 }, { "house", 0.8 }, { "construction", 0.86 }, { "colonial", 0.94 }, { "kade", 1 } } },
	marine = { sea = true, fill = { { "shop", 0.55 }, { "kade", 0.7 }, { "house", 0.8 }, { "modern", 0.88 }, { "tower", 0.93 }, { "colonial", 1 } } },
}
local CARS = {}
for _, c in ipairs(catalog.vehicle) do if c.kind == "car" then CARS[#CARS + 1] = c.name end end

local made = 0                            -- counts on through every race: old names are only free a frame later
local function build_chunk(track, index, strips)
	local rows = CHUNK / ROW
	local n = #strips * rows * 6
	local buf = buffer.create(n, {
		{ name = POS, type = buffer.VALUE_TYPE_FLOAT32, count = 3 },
		{ name = NOR, type = buffer.VALUE_TYPE_FLOAT32, count = 3 },
		{ name = UV, type = buffer.VALUE_TYPE_FLOAT32, count = 2 } })
	local p, q, t = buffer.get_stream(buf, POS), buffer.get_stream(buf, NOR), buffer.get_stream(buf, UV)
	local i, lo, hi = 0, { 1e9, -1, 1e9 }, { -1e9, 1, -1e9 }
	local s0 = index * CHUNK
	local function put(s, x, y, u, nx, ny)
		local wx, wz, h = road.to_world(track, s, x)
		local a, b = i * 3, i * 2
		p[a + 1], p[a + 2], p[a + 3] = wx, y, wz
		q[a + 1], q[a + 2], q[a + 3] = nx * math.cos(h), ny, nx * math.sin(h)
		t[b + 1], t[b + 2] = u / 1024, s / 16
		lo[1], lo[3], hi[1], hi[3] = min(lo[1], wx), min(lo[3], wz), max(hi[1], wx), max(hi[3], wz)
		i = i + 1
	end
	for _, c in ipairs(strips) do
		local x1, y1, x2, y2, u1, u2 = unpack(c)
		local len = math.sqrt((x2 - x1) ^ 2 + (y2 - y1) ^ 2)
		local nx, ny = -(y2 - y1) / len, (x2 - x1) / len
		for r = 0, rows - 1 do
			local a, b = s0 + r * ROW, s0 + (r + 1) * ROW
			put(a, x1, y1, u1, nx, ny); put(a, x2, y2, u2, nx, ny); put(b, x2, y2, u2, nx, ny)
			put(a, x1, y1, u1, nx, ny); put(b, x2, y2, u2, nx, ny); put(b, x1, y1, u1, nx, ny)
		end
	end
	buffer.set_metadata(buf, AABB, { lo[1], lo[2], lo[3], hi[1], hi[2], hi[3] }, buffer.VALUE_TYPE_FLOAT32)
	return buf
end

-- Wires from one pole to the next (three, sagging), and now and then one across the road. Poles are { s, x }.
local TOP, SEGMENTS = 8.1, 9
local function build_wires(track, from, to, across)
	local lines = {}
	local function point(s, x) local wx, wz = road.to_world(track, s, x); return wx, wz end
	for _, dx in ipairs({ -0.8, 0, 0.8 }) do
		local x1, z1 = point(from.s, from.x + dx); local x2, z2 = point(to.s, to.x + dx)
		lines[#lines + 1] = { x1, z1, x2, z2, 0.55 + abs(dx) * 0.1 }
	end
	if across then local x1, z1 = point(from.s, from.x); local x2, z2 = point(from.s + 3, -from.x); lines[4] = { x1, z1, x2, z2, 1.1 } end
	local buf = buffer.create(#lines * SEGMENTS * 6, {
		{ name = POS, type = buffer.VALUE_TYPE_FLOAT32, count = 3 }, { name = NOR, type = buffer.VALUE_TYPE_FLOAT32, count = 3 }, { name = UV, type = buffer.VALUE_TYPE_FLOAT32, count = 2 } })
	local p, q, t = buffer.get_stream(buf, POS), buffer.get_stream(buf, NOR), buffer.get_stream(buf, UV)
	local i, lo, hi = 0, { 1e9, TOP - 2, 1e9 }, { -1e9, TOP + 0.2, -1e9 }
	for _, l in ipairs(lines) do
		local function at(k) local f = k / SEGMENTS; return l[1] + (l[3] - l[1]) * f, TOP - l[5] * 4 * f * (1 - f), l[2] + (l[4] - l[2]) * f end
		local function put(k, edge)
			local x, y, z = at(k)
			local ax, ay, az = at(k - 0.5); local bx, by, bz = at(k + 0.5)
			local a, b = i * 3, i * 2
			p[a + 1], p[a + 2], p[a + 3] = x, y, z
			q[a + 1], q[a + 2], q[a + 3] = bx - ax, by - ay, bz - az
			t[b + 1], t[b + 2] = edge, 0
			lo[1], lo[3], hi[1], hi[3] = min(lo[1], x), min(lo[3], z), max(hi[1], x), max(hi[3], z)
			i = i + 1
		end
		for k = 0, SEGMENTS - 1 do put(k, -1); put(k, 1); put(k + 1, 1); put(k, -1); put(k + 1, 1); put(k + 1, -1) end
	end
	buffer.set_metadata(buf, AABB, { lo[1], lo[2], lo[3], hi[1], hi[2], hi[3] }, buffer.VALUE_TYPE_FLOAT32)
	return buf
end

-- A model placed at (s, x) facing along the road; flip turns it round
function M.place(track, s, x, y, flip)
	local wx, wz, h = road.to_world(track, s, x)
	return vmath.vector3(wx, y or 0, wz), vmath.quat_rotation_y(-h + (flip and math.pi or 0))
end

local function spawn(name, pos, rot, scale)
	return factory.create((IN_PACK[name] and "/packs#" or "/factories#") .. name, pos, rot, nil, scale)
end
M.spawn = spawn

-- Keeps this route's own models in memory and lets the others go
local loaded
local function load_route(route)
	if loaded == route then return end
	for _, l in pairs({ catalog.building, catalog.decor }) do for _, b in ipairs(l) do
		local url = "/factories#" .. b.name
		if b.route == route then factory.load(url, function() end) elseif b.route and b.route == loaded then factory.unload(url) end
	end end
	loaded = route
end

function M.new(track, profile, layout, from)
	local route = track.scenery
	load_route(route)
	local w = { wires = {}, route = route, look = ROUTES[route], buildings = {}, track = track, profile = profile, layout = layout, chunks = {}, things = {}, flying = {}, hazard = {}, prop = {},
		building = { [-1] = from - 40, [1] = from - 40 }, next_hazard = 1, next_prop = 1, decor = 150, seed = 4711, last = { [-1] = "", [1] = "" } }
	w.thing = function(name, s, x, y, len)
		local t = { id = spawn(name, M.place(track, s, x, y)), s = s + (len or 0) / 2 }
		w.things[#w.things + 1] = t
		return t
	end
	for _, b in ipairs(catalog.building) do if b.route == route then w.buildings[#w.buildings + 1] = b end end
	if w.look.sea then w.building[1] = math.huge; w.sea = spawn("sea", nil, nil, 600) end
	local own = route == "pettah" and "" or "_" .. route
	w.thing("gantry_start" .. own, 0, 0)
	w.thing("gantry_finish" .. own, track.length, 0).keep = true
	return w
end

-- Clears the street away (before another race)
function M.delete(w)
	for _, t in ipairs(w.things) do go.delete(t.id) end
	for _, f in ipairs(w.flying) do go.delete(f.id) end
	for _, l in ipairs(w.wires) do go.delete(l.id); resource.release(l.res) end
	for _, c in pairs(w.chunks) do for _, p in ipairs(c) do go.delete(p.id); resource.release(p.res) end end
	if w.sea then go.delete(w.sea) end
end

local function let_go(w, t) for i, o in ipairs(w.things) do if o == t then table.remove(w.things, i); return end end end

-- Something was hit: send it flying. away is the side it goes to, v how fast it was hit.
local function fling(w, t, s, x, away, v)
	let_go(w, t)
	local h = road.heading(w.track, s)
	local out, on = away * (2 + v * 0.1), v * 0.45
	w.flying[#w.flying + 1] = { id = t.id, t = 0, spin = -away * 5, turn = 2.5,
		v = vmath.vector3(math.cos(h) * out + math.sin(h) * on, 4 + v * 0.08, math.sin(h) * out - math.cos(h) * on) }
end
function M.smash(w, i, v)
	local t, p = w.prop[i], w.layout.props[i]
	-- others can hit things far behind us that have been cleared away already
	if t then w.prop[i] = nil end
	if t and not t.deleted then fling(w, t, p.s, p.x, p.side, v) end
end
function M.hit_hazard(w, i, v)
	local t, h = w.hazard[i], w.layout.hazards[i]
	if not t then return end
	w.hazard[i] = nil
	if t.deleted then return end
	if h.kind == "barrier" or h.kind == "cone" then fling(w, t, h.s, h.x, h.away, v) return end
	-- the dog wakes up and runs for the kerb
	let_go(w, t); go.delete(t.id)
	local pos, rot = M.place(w.track, h.s, h.x)
	w.flying[#w.flying + 1] = { id = spawn("dog_" .. floor(h.look * 4) .. "_run", pos, rot), t = 0, dog = true, s = h.s, x = h.x, away = h.away }
end

local function animate(w, dt)
	for i = #w.flying, 1, -1 do
		local f = w.flying[i]
		f.t = f.t + dt
		if f.dog then
			f.x = f.x + f.away * 6 * dt
			local pos, rot = M.place(w.track, f.s, f.x, abs(math.sin(f.t * 16)) * 0.18)
			go.set_position(pos, f.id); go.set_rotation(rot, f.id)
		else
			f.v.y = f.v.y - 14 * dt
			local pos = go.get_position(f.id) + f.v * dt
			if pos.y < 0.05 then pos.y = 0.05; f.v = vmath.vector3(f.v.x * 0.5, abs(f.v.y) * 0.25, f.v.z * 0.5); f.spin = f.spin * 0.4; f.turn = f.turn * 0.4 end
			go.set_position(pos, f.id)
			go.set_rotation(vmath.quat_rotation_y(f.turn * dt) * go.get_rotation(f.id) * vmath.quat_rotation_z(f.spin * dt), f.id)
		end
		if f.t > (f.dog and 1.6 or 2.2) then go.delete(f.id); table.remove(w.flying, i) end
	end
end

local NAMED = { buddhist = "temple", church = "colonial" }      -- how the map calls them
local function rnd(w) w.seed = w.seed * 16807 % 2147483647; return w.seed / 2147483647 end

-- What stands at s metres on this side of the real street (OpenStreetMap). Short streets loop, swapping sides.
local function real_at(w, side, s)
	local p = w.profile
	local lap = floor(s / p.length)
	local at = s - lap * p.length
	local key = (side < 0) ~= (lap % 2 == 1)
	for _, l in ipairs(p.landmarks) do
		if (l.side < 0) == key and at <= l.s and l.s < at + 14 then return NAMED[l.kind] or l.kind, 0, 99 end
	end
	for _, e in ipairs(key and p.left or p.right) do
		if at >= e[1] and at < e[1] + e[2] then return NAMED[e[4]] or e[4], e[3], e[1] + e[2] - at end
		if e[1] > at then return nil, 0, e[1] - at end
	end
	return nil, 0, p.length - at
end

local function choose(w, side, s)
	local kind, floors, room = real_at(w, side, s)
	local mapped = kind ~= nil
	if not mapped then
		local r = rnd(w)
		for _, f in ipairs(w.look.fill) do if r <= f[2] then kind = f[1]; break end end
	elseif kind == "shop" and floors >= 7 and w.route ~= "pettah" then kind = rnd(w) < 0.5 and "tower" or "modern" end
	local best, score
	for _ = 1, 2 do
		for _, b in ipairs(w.buildings) do
			if b.side == side and b.kind == kind then
				-- the best fit for the real frontage and floors, with some chance, and never the same twice running
				local c = rnd(w) * 5 + (b.name == w.last[side] and 50 or 0)
				if b.len > room + 0.5 then c = c + 20 + b.len - room elseif mapped then c = c + (room < 14 and room - b.len or 0) end
				if floors > 0 then c = c + abs(b.floors - floors) * 2 end
				if not best or c < score then best, score = b, c end
			end
		end
		if best then break end
		kind = "shop"
	end
	w.last[side] = best.name
	return best
end

function M.update(w, s, dt)
	animate(w, dt)
	local track = w.track
	-- Road surface
	local first, last = floor((s - BEHIND) / CHUNK), floor((s + AHEAD) / CHUNK)
	for i, c in pairs(w.chunks) do
		if i < first or i > last then for _, p in ipairs(c) do go.delete(p.id); resource.release(p.res) end; w.chunks[i] = nil end
	end
	for i = first, last do
		if not w.chunks[i] then
			-- A new piece each time: a reused one would keep its old bounding box and vanish
			local c = {}
			for k, strips in ipairs(w.look.sea and { LAND, COAST } or { STRIPS }) do
				made = made + 1
				local p = { res = resource.create_buffer("/street_chunk_" .. made .. ".bufferc", { buffer = build_chunk(track, i, strips) }), id = factory.create(k == 2 and "/game#coast" or "/game#chunk") }
				go.set(msg.url(nil, p.id, "mesh"), "vertices", p.res)
				c[k] = p
			end
			w.chunks[i] = c
		end
	end
	if w.sea then
		-- One big sheet of water that comes along; its waves stay put in the world and drift slowly in
		local x, z = road.to_world(track, s, 0)
		w.clock = (w.clock or 0) + dt
		go.set_position(vmath.vector3(x, -0.6, z), w.sea)
		go.set(msg.url(nil, w.sea, "model"), "drift", vmath.vector4(w.clock * 0.012 % 1, w.clock * 0.007 % 1, 0, 0))
	end
	-- Buildings, a few per frame so nothing stalls
	local budget = w.warm and 3 or 1000
	for side = -1, 1, 2 do
		while w.building[side] < s + AHEAD and budget > 0 do
			local at = w.building[side]
			local b = choose(w, side, at)
			-- the fronts stand 7.3 m from the centre line, so on the inside of a bend they use up more road
			local len = b.len / max(0.6, 1 - road.curvature(track, at + b.len / 2) * side * 7.3)
			w.thing(b.name, at + len / 2, 0, 0, len)
			w.building[side] = at + len + 0.05
			budget = budget - 1
		end
	end
	-- Hazards and kerbside things, from the race's own layout
	local hz, ps = w.layout.hazards, w.layout.props
	while hz[w.next_hazard] and hz[w.next_hazard].s < s + AHEAD do
		local i = w.next_hazard
		local h = hz[i]
		if h.s > s - BEHIND and not h.gone then
			w.hazard[i] = w.thing(h.kind == "dog" and "dog_" .. floor(h.look * 4) .. "_sleep" or h.kind == "parked" and CARS[floor(h.look * #CARS) + 1] or h.kind, h.s, h.x, h.kind == "parked" and 0.06 or 0)
		end
		w.next_hazard = i + 1
	end
	while ps[w.next_prop] and ps[w.next_prop].s < s + AHEAD do
		local i = w.next_prop
		local p = ps[i]
		if p.s > s - BEHIND and not p.gone then
			local found = PACK[p.kind]
			if found then if p.kind == "chai" then found = found[p.side] end
			else
				found = {}
				for _, c in ipairs(catalog.prop) do if c.kind == p.kind and c.side == p.side then found[#found + 1] = c.name end end
			end
			if p.kind == "pole" then
				local to
				for k = i + 1, #ps do if ps[k].kind == "pole" and ps[k].side == p.side then to = ps[k]; break end end
				if to then
					made = made + 1
					local l = { s = to.s, res = resource.create_buffer("/street_chunk_" .. made .. ".bufferc", { buffer = build_wires(track, p, to, p.look < 0.3 and not w.look.sea) }), id = factory.create("/game#wire") }
					go.set(msg.url(nil, l.id, "mesh"), "vertices", l.res)
					w.wires[#w.wires + 1] = l
				end
			end
			w.prop[i] = w.thing(found[floor(p.look * #found) + 1], p.s, p.x, 0.15)
		end
		w.next_prop = i + 1
	end
	while w.decor < min(s + AHEAD, track.length - 60) do
		w.thing("banner_" .. floor(rnd(w) * 4), w.decor, 0); w.decor = w.decor + 200 + rnd(w) * 100
	end
	w.warm = true
	for i = #w.wires, 1, -1 do local l = w.wires[i]; if l.s < s - BEHIND then go.delete(l.id); resource.release(l.res); table.remove(w.wires, i) end end
	for i = #w.things, 1, -1 do
		local t = w.things[i]
		if t.s < s - BEHIND and not t.keep then go.delete(t.id); t.deleted = true; table.remove(w.things, i) end
	end
end

return M
