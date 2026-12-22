-- What stands on and beside a route: hazards on the road, stalls, poles and the rest on the pavements.
-- Worked out once from the race's seed, so the rules and the graphics (and every player) agree on it.
local road, rules = require "sim.road", require "sim.rules"
local M = {}
local floor, abs = math.floor, math.abs

local KERBSIDE = { { "stall", 0.36 }, { "cart", 0.58 }, { "lamp", 0.7 }, { "postbox", 0.78 }, { "halt", 0.86 }, { "palm", 0.94 }, { "shrine", 1 } }

function M.new(track, seed, traffic)
	local r = seed % 2147483646 + 1
	local function rnd() r = r * 16807 % 2147483647; return r / 2147483647 end
	local function range(a, b) return a + rnd() * (b - a) end
	local out = { hazards = {}, props = {} }
	local function bend(s) return abs(road.curvature(track, s)) end

	local s = 160
	while s < track.length - 120 do
		local n = rnd()
		local kind = n < 0.4 and "pothole" or n < 0.6 and "dog" or "barrier"
		local lanes = rnd() < 0.7 and rules.T.ours or rules.T.oncoming
		-- nothing solid in the middle of a tight bend, where you can't see it coming
		if bend(s) > 0.009 then kind = "pothole" end
		out.hazards[#out.hazards + 1] = { kind = kind, s = s, x = lanes[floor(rnd() * 2) + 1] + range(-0.6, 0.6), look = rnd() }
		s = s + range(55, 110) / traffic
	end
	s = 350
	while s < track.length - 150 do
		if bend(s) < 0.004 then out.hazards[#out.hazards + 1] = { kind = "bump", s = s, x = 0, look = 0 } end
		s = s + range(380, 520)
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
		while s < track.length + 200 do
			local n, kind = rnd(), nil
			for _, k in ipairs(KERBSIDE) do if n <= k[2] then kind = k[1]; break end end
			if (kind == "halt" or kind == "shrine") and bend(s) > 0.004 then kind = "stall" end
			local clear = true
			for _, p in ipairs(poles) do if abs(p - s) < rules.PROPS[kind].hd + 0.8 then clear = false end end
			if clear then out.props[#out.props + 1] = { kind = kind, side = side, s = s, x = side * rules.PROPS[kind].x, look = rnd() } end
			s = s + range(7, 16)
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
