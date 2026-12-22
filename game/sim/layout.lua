-- What stands on and beside a route: hazards on the road, stalls, poles and the rest on the pavements.
-- Worked out once from the race's seed, so the rules and the graphics (and every player) agree on it.
local road, rules = require "sim.road", require "sim.rules"
local M = {}
local floor, abs = math.floor, math.abs
local unpack = unpack or table.unpack                       -- the server's Lua is newer

-- What stands along each route's pavements: { kind, share so far }, per side, with the gap between things in metres.
-- Marine Drive's right side is a grass verge by the railway and the sea.
local PETTAH = { { "stall", 0.24 }, { "cart", 0.42 }, { "chai", 0.56 }, { "gas", 0.63 }, { "pot", 0.69 }, { "lamp", 0.79 }, { "postbox", 0.85 }, { "halt", 0.91 }, { "palm", 0.96 }, { "shrine", 1 } }
local GALLE = { { "raintree", 0.28 }, { "lamp", 0.42 }, { "halt", 0.52 }, { "chai", 0.62 }, { "palm", 0.7 }, { "cart", 0.79 }, { "gas", 0.83 }, { "postbox", 0.9 }, { "pot", 0.95 }, { "shrine", 1 } }
local TOWN = { { "lamp", 0.18 }, { "chai", 0.34 }, { "cart", 0.48 }, { "palm", 0.62 }, { "stall", 0.72 }, { "halt", 0.82 }, { "gas", 0.89 }, { "pot", 0.95 }, { "shrine", 1 } }
local BEACH = { { "palm", 0.55 }, { "lamp", 0.72 }, { "cart", 0.88 }, { "chai", 1 } }
local SCENERY = {
	pettah = { [-1] = { PETTAH, 7, 16 }, [1] = { PETTAH, 7, 16 } },
	galle = { [-1] = { GALLE, 9, 21 }, [1] = { GALLE, 9, 21 } },
	marine = { [-1] = { TOWN, 9, 20 }, [1] = { BEACH, 14, 32 }, parked = true },
}
-- Small things that stand around another one: { kind, metres along, metres further from the road }
local GROUPS = {
	chai = { { "stool", 1.25, -0.25 }, { "stool", 1.75, 0.15 }, { "stool", -1.3, -0.1 } },
	gas = { { "gas", 0.38, 0.05 }, { "gas", 0.18, 0.36 } },
	pot = { { "pot", 0.7, 0.1 } },
}

function M.new(track, seed, traffic)
	local r = seed % 2147483646 + 1
	local function rnd() r = r * 16807 % 2147483647; return r / 2147483647 end
	local function range(a, b) return a + rnd() * (b - a) end
	local out = { hazards = {}, props = {} }
	local scenery = SCENERY[track.scenery]
	local function bend(s) return abs(road.curvature(track, s)) end

	local s = 160
	while s < track.length - 120 do
		local n = rnd()
		local kind = n < 0.4 and "pothole" or n < 0.6 and "dog" or "barrier"
		local lanes = rnd() < 0.7 and rules.T.ours or rules.T.oncoming
		-- nothing solid in the middle of a tight bend, where you can't see it coming
		if bend(s) > 0.009 then kind = "pothole" end
		out.hazards[#out.hazards + 1] = { kind = kind, s = s, x = lanes[floor(rnd() * 2) + 1] + range(-0.6, 0.6), look = rnd() }
		-- cones slant across the lane ahead of a barrier, on the side that lane's traffic comes from
		if kind == "barrier" then
			local b = out.hazards[#out.hazards]
			local dir, out_side = b.x < 0 and 1 or -1, b.x < 0 and -1 or 1
			for i = 0, 2 do out.hazards[#out.hazards + 1] = { kind = "cone", s = b.s - dir * (13 - i * 3.5), x = b.x + out_side * (0.8 - i * 0.8), look = 0 } end
		end
		s = s + range(55, 110) / traffic
	end
	s = 350
	while s < track.length - 150 do
		if bend(s) < 0.004 then out.hazards[#out.hazards + 1] = { kind = "bump", s = s, x = 0, look = 0 } end
		s = s + range(380, 520)
	end
	-- Short rows of parked cars along the left kerb
	local rows = {}
	if scenery.parked then
		s = 220
		while s < track.length - 150 do
			local n = floor(rnd() * 3) + 1
			if bend(s) < 0.008 and bend(s + n * 5.2) < 0.008 then
				for i = 0, n - 1 do out.hazards[#out.hazards + 1] = { kind = "parked", s = s + i * 5.2, x = -5.25, look = rnd() } end
				rows[#rows + 1] = { s - 3, s + n * 5.2 }
			end
			s = s + range(110, 260)
		end
	end
	table.sort(out.hazards, function(a, b) return a.s < b.s end)

	for side = -1, 1, 2 do
		local poles = {}
		s = side < 0 and -30 or -18
		while s < track.length + 200 do
			poles[#poles + 1] = s
			out.props[#out.props + 1] = { kind = "pole", side = side, s = s, x = side * rules.PROPS.pole.x, look = rnd() }
			s = s + range(24, 34)
		end
		s = side < 0 and -28 or -22
		local kinds, near, far = unpack(scenery[side])
		while s < track.length + 200 do
			local n, kind = rnd(), nil
			for _, k in ipairs(kinds) do if n <= k[2] then kind = k[1]; break end end
			if (kind == "halt" or kind == "shrine") and bend(s) > 0.004 then kind = "stall" end
			local clear = true
			for _, p in ipairs(poles) do if abs(p - s) < (rules.PROPS[kind].room or rules.PROPS[kind].hd) + 0.8 then clear = false end end
			if side < 0 and rules.PROPS[kind].x - rules.PROPS[kind].hw < 6.2 then
				for _, r in ipairs(rows) do if s > r[1] - 2.5 and s < r[2] + 2.5 then clear = false end end
			end
			if clear then
				local x = rules.PROPS[kind].x
				out.props[#out.props + 1] = { kind = kind, side = side, s = s, x = side * x, look = rnd() }
				for _, g in ipairs(GROUPS[kind] or {}) do
					out.props[#out.props + 1] = { kind = g[1], side = side, s = s + g[2], x = side * (rules.PROPS[g[1]].x + g[3]), look = rnd() }
				end
			end
			s = s + range(near, far)
		end
	end
	table.sort(out.props, function(a, b) return a.s < b.s end)
	return out
end

-- Index of the first entry at or beyond s (lists are sorted by s)
function M.from(list, s)
	local lo, hi = 1, #list + 1
	while lo < hi do local mid = floor((lo + hi) / 2); if list[mid].s < s then lo = mid + 1 else hi = mid end end
	return lo
end

return M
