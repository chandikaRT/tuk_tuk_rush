-- The road as a curve. Pure Lua: no engine calls, so a server or a test can run it.
--
-- Everything in the race is placed in "road space":
--   s  metres along the centre line from the start line
--   x  metres across the road (negative = left, the side we drive on)
-- The road bends by turning its heading as s grows. to_world() is only needed for drawing.
-- World axes: x right, y up, and the road sets off towards -z.
local M = {}

local STEP = 1                         -- the centre line is sampled every metre
local sin, cos, pi, floor = math.sin, math.cos, math.pi, math.floor

-- sections: list of { length in m, turn in degrees (right is positive, 0 = straight) }
-- Bends ease in and out, so the tightest point is halfway through.
function M.new(sections)
	local r = { scenery = sections.scenery or "pettah", px = {}, pz = {}, h = {}, k = {}, length = 0 }
	local h, x, z, n = 0, 0, 0, 0
	r.px[0], r.pz[0], r.h[0], r.k[0] = 0, 0, 0, 0
	for _, sec in ipairs(sections) do
		local len, turn = sec[1], (sec[2] or 0) * pi / 180
		for i = 1, floor(len / STEP) do
			local k = turn / len * (1 - cos(2 * pi * (i - 0.5) * STEP / len))
			local mid = h + k * STEP / 2
			x, z, h, n = x + sin(mid) * STEP, z - cos(mid) * STEP, h + k * STEP, n + 1
			r.px[n], r.pz[n], r.h[n], r.k[n] = x, z, h, k
		end
	end
	r.length, r.n = n * STEP, n
	return r
end

-- Heading in radians (0 = towards -z, positive = turned right). Straight beyond both ends.
function M.heading(r, s)
	if s <= 0 then return r.h[0] elseif s >= r.length then return r.h[r.n] end
	local i = floor(s / STEP); local f = s / STEP - i
	return r.h[i] + (r.h[i + 1] - r.h[i]) * f
end

-- Curvature in 1/m: positive bends right; 1/curvature is the bend's radius.
function M.curvature(r, s)
	if s <= 0 or s >= r.length then return 0 end
	return r.k[floor(s / STEP) + 1]
end

-- World x, z and heading of a point in road space.
function M.to_world(r, s, x)
	local px, pz, h
	if s <= 0 then
		h = r.h[0]; px, pz = r.px[0] + sin(h) * s, r.pz[0] - cos(h) * s
	elseif s >= r.length then
		h = r.h[r.n]; local d = s - r.length; px, pz = r.px[r.n] + sin(h) * d, r.pz[r.n] - cos(h) * d
	else
		local i = floor(s / STEP); local f = s / STEP - i
		px, pz = r.px[i] + (r.px[i + 1] - r.px[i]) * f, r.pz[i] + (r.pz[i + 1] - r.pz[i]) * f
		h = r.h[i] + (r.h[i + 1] - r.h[i]) * f
	end
	return px + cos(h) * x, pz + sin(h) * x, h
end

return M
