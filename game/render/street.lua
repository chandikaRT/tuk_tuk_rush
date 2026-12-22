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

local made = 0                            -- counts on through every race: old names are only free a frame later
local function build_chunk(track, index)
	local rows = CHUNK / ROW
	local n = #STRIPS * rows * 6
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
	for _, c in ipairs(STRIPS) do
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

-- A model placed at (s, x) facing along the road; flip turns it round
function M.place(track, s, x, y, flip)
	local wx, wz, h = road.to_world(track, s, x)
	return vmath.vector3(wx, y or 0, wz), vmath.quat_rotation_y(-h + (flip and math.pi or 0))
end

local function spawn(name, pos, rot, scale)
	return factory.create((IN_PACK[name] and "/packs#" or "/factories#") .. name, pos, rot, nil, scale)
end
M.spawn = spawn

function M.new(track, profile, layout, from)
	local w = { track = track, profile = profile, layout = layout, chunks = {}, things = {}, flying = {}, hazard = {}, prop = {},
		building = { [-1] = from - 40, [1] = from - 40 }, next_hazard = 1, next_prop = 1, decor = 150, seed = 4711, last = { [-1] = "", [1] = "" } }
	w.thing = function(name, s, x, y, len)
		local t = { id = spawn(name, M.place(track, s, x, y)), s = s + (len or 0) / 2 }
		w.things[#w.things + 1] = t
		return t
	end
	w.thing("gantry_start", 0, 0)
	w.thing("gantry_finish", track.length, 0).keep = true
	return w
end

-- Clears the street away (before another race)
function M.delete(w)
	for _, t in ipairs(w.things) do go.delete(t.id) end
	for _, f in ipairs(w.flying) do go.delete(f.id) end
	for _, c in pairs(w.chunks) do go.delete(c.id); resource.release(c.res) end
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

local function rnd(w) w.seed = w.seed * 16807 % 2147483647; return w.seed / 2147483647 end

-- What stands at s metres on this side of the real street (OpenStreetMap). Short streets loop, swapping sides.
local function real_at(w, side, s)
	local p = w.profile
	local lap = floor(s / p.length)
	local at = s - lap * p.length
	local key = (side < 0) ~= (lap % 2 == 1)
	for _, l in ipairs(p.landmarks) do
		if (l.side < 0) == key and at <= l.s and l.s < at + 14 then return l.kind == "buddhist" and "temple" or l.kind, 0, 99 end
	end
	for _, e in ipairs(key and p.left or p.right) do
		if at >= e[1] and at < e[1] + e[2] then return e[4], e[3], e[1] + e[2] - at end
		if e[1] > at then return nil, 0, e[1] - at end
	end
	return nil, 0, p.length - at
end

local function choose(w, side, s)
	local kind, floors, room = real_at(w, side, s)
	local mapped = kind ~= nil
	if not mapped then local r = rnd(w); kind = r < 0.68 and "shop" or r < 0.9 and "colonial" or "kade" end
	local best, score
	for _ = 1, 2 do
		for _, b in ipairs(catalog.building) do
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
		if i < first or i > last then go.delete(c.id); resource.release(c.res); w.chunks[i] = nil end
	end
	for i = first, last do
		if not w.chunks[i] then
			-- A new piece each time: a reused one would keep its old bounding box and vanish
			made = made + 1
			local c = { res = resource.create_buffer("/street_chunk_" .. made .. ".bufferc", { buffer = build_chunk(track, i) }), id = factory.create("/game#chunk") }
			go.set(msg.url(nil, c.id, "mesh"), "vertices", c.res)
			w.chunks[i] = c
		end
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
			w.hazard[i] = w.thing(h.kind == "dog" and "dog_" .. floor(h.look * 4) .. "_sleep" or h.kind, h.s, h.x)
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
			w.prop[i] = w.thing(found[floor(p.look * #found) + 1], p.s, p.x, 0.15)
		end
		w.next_prop = i + 1
	end
	while w.decor < min(s + AHEAD, track.length - 60) do
		w.thing("banner_" .. floor(rnd(w) * 4), w.decor, 0); w.decor = w.decor + 200 + rnd(w) * 100
	end
	w.warm = true
	for i = #w.things, 1, -1 do
		local t = w.things[i]
		if t.s < s - BEHIND and not t.keep then go.delete(t.id); t.deleted = true; table.remove(w.things, i) end
	end
end

return M
