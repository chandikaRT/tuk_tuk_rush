-- Draws the street around the player: bending road surface, buildings, kerbside props and overhead banners.
-- Everything is placed in road space and turned to face along the curve.
local road = require "sim.road"
local catalog = require "data.catalog"
local M = {}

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
	return factory.create("/factories#" .. name, pos, rot, nil, scale)
end
M.spawn = spawn

function M.new(track, profile)
	local w = { track = track, profile = profile, chunks = {}, things = {}, building = { [-1] = -40, [1] = -40 }, prop = { [-1] = -30, [1] = -24 },
		pole = { [-1] = -30, [1] = -18 }, decor = 150, seed = 4711, made = 0, last = { [-1] = "", [1] = "" } }
	local function thing(name, s, x, y, len) w.things[#w.things + 1] = { id = spawn(name, M.place(track, s, x, y)), s = s + (len or 0) / 2 } end
	w.thing = thing
	thing("gantry_start", 3, 0)
	thing("gantry_finish", track.length, 0)
	w.things[#w.things].keep = true
	return w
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

function M.update(w, s)
	local track = w.track
	-- Road surface
	local first, last = floor((s - BEHIND) / CHUNK), floor((s + AHEAD) / CHUNK)
	for i, c in pairs(w.chunks) do
		if i < first or i > last then go.delete(c.id); resource.release(c.res); w.chunks[i] = nil end
	end
	for i = first, last do
		if not w.chunks[i] then
			-- A new piece each time: a reused one would keep its old bounding box and vanish
			w.made = w.made + 1
			local c = { res = resource.create_buffer("/street_chunk_" .. w.made .. ".bufferc", { buffer = build_chunk(track, i) }), id = factory.create("/game#chunk") }
			go.set(msg.url(nil, c.id, "mesh"), "vertices", c.res)
			w.chunks[i] = c
		end
	end
	-- Buildings and kerbside props, a few per frame so nothing stalls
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
		while w.pole[side] < s + AHEAD do
			w.thing(side < 0 and "pole_l0" or "pole_r0", w.pole[side], side * 5.7, 0.15); w.pole[side] = w.pole[side] + 24 + rnd(w) * 10
		end
		while w.prop[side] < s + AHEAD do
			local at, r = w.prop[side], rnd(w)
			local kind = r < 0.36 and "stall" or r < 0.58 and "cart" or r < 0.7 and "lamp" or r < 0.78 and "postbox" or r < 0.86 and "halt" or r < 0.94 and "palm" or "shrine"
			local found = {}
			for _, p in ipairs(catalog.prop) do if p.kind == kind and p.side == side then found[#found + 1] = p end end
			local p = found[floor(rnd(w) * #found) + 1]
			local clear = true
			for _, t in ipairs(w.things) do if t.pole == side and abs(t.s - at) < 2.2 then clear = false end end
			if clear then w.thing(p.name, at, side * p.x, 0.15) end
			w.prop[side] = at + 7 + rnd(w) * 9
		end
	end
	while w.decor < min(s + AHEAD, track.length - 60) do
		w.thing("banner_" .. floor(rnd(w) * 4), w.decor, 0); w.decor = w.decor + 200 + rnd(w) * 100
	end
	w.warm = true
	for i = #w.things, 1, -1 do
		local t = w.things[i]
		if t.s < s - BEHIND and not t.keep then go.delete(t.id); table.remove(w.things, i) end
	end
end

return M
