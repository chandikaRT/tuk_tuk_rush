-- Writes everything that changes during a race as a short line of whole numbers, and reads it back.
-- The server sends these to the players' games. Both sides start from the same M.new, so what never changes isn't sent.
local M = {}
local KINDS = { "bus", "lorry", "van", "batta", "car", "tuk", "bike" }
local KIND = {}
for i, k in ipairs(KINDS) do KIND[k] = i end
local EVENTS = { "kick", "hit", "wreck", "crash", "scrape", "bump", "thud", "smash", "cone", "dog", "barrier", "finish" }
local EVENT = {}
for i, k in ipairs(EVENTS) do EVENT[k] = i end
local PHASES = { "countdown", "race", "results" }
local floor, max, concat = math.floor, math.max, table.concat

-- Each field and how many steps to a unit
local TUK = { { "s", 1000 }, { "x", 1000 }, { "v", 1000 }, { "psi", 10000 }, { "bar", 1000 }, { "turning", 1000 }, { "shove", 1000 }, { "damage", 100 },
	{ "crash_t", 1000 }, { "safe_t", 1000 }, { "kick_t", 1000 }, { "kick_side", 1 }, { "kick_cd", 1000 }, { "wobble", 1000 }, { "hop", 1000 }, { "hop_v", 1000 },
	{ "pot_t", 1000 }, { "scrape_t", 1000 }, { "bump_t", 1000 }, { "kos", 1 }, { "top", 1000 } }
local TIMERS = { safe_t = true, kick_cd = true, pot_t = true, scrape_t = true, bump_t = true }   -- run on below zero for nothing
local CAR = { { "look", 10000 }, { "dir", 1 }, { "lane", 100 }, { "s", 1000 }, { "x", 1000 }, { "v", 1000 }, { "v0", 1000 }, { "lean", 100 } }

local function int(v) return string.format("%d", floor(v + 0.5)) end

function M.pack(st)
	local out = {}
	local phase = st.phase == "race" and 2 or st.phase == "results" and 3 or 1
	out[1] = concat({ int(st.tick), phase, int(st.count * 10000), int(st.t * 10000), int(st.seed), int(st.spawn_in * 10000), int(st.next_id), int((st.over or -1) * 1000) }, ",")
	out[2] = concat(st.order, ",")
	local l = {}
	for i, h in ipairs(st.layout.hazards) do if h.gone then l[#l + 1] = int(i * (h.away or 1)) end end
	out[3] = concat(l, ",")
	l = {}
	for i, p in ipairs(st.layout.props) do if p.gone then l[#l + 1] = int(i) end end
	out[4] = concat(l, ",")
	for _, r in ipairs(st.tuks) do
		local n = {}
		for i, f in ipairs(TUK) do local v = r[f[1]]; if TIMERS[f[1]] then v = max(v, -0.1) end; n[i] = int(v * f[2]) end
		local c = r.ctl or {}
		n[#n + 1] = int((r.wrecked and 1 or 0) + (r.finished and 2 or 0) + (c.gas and 4 or 0) + (c.brake and 8 or 0))
		n[#n + 1] = int((c.steer or 0) * 100)
		n[#n + 1] = int(r.fall or 0)
		n[#n + 1] = int((r.finish_t or 0) * 10000)
		out[#out + 1] = concat(n, ",")
	end
	for _, v in ipairs(st.traffic) do
		local n = { int(v.id), KIND[v.kind] }
		for _, f in ipairs(CAR) do n[#n + 1] = int((v[f[1]] or 0) * f[2]) end
		out[#out + 1] = concat(n, ",")
	end
	return concat(out, ";")
end

local function numbers(s) local n = {}; for v in s:gmatch("-?%d+") do n[#n + 1] = tonumber(v) end; return n end

-- Overwrites st with a packed line. The tables for tuks, hazards and props stay the same ones.
function M.unpack(st, line)
	local part = {}
	for p in (line .. ";"):gmatch("([^;]*);") do part[#part + 1] = numbers(p) end
	local h = part[1]
	st.tick, st.phase, st.count, st.t, st.seed, st.spawn_in, st.next_id = h[1], PHASES[h[2]], h[3] / 10000, h[4] / 10000, h[5], h[6] / 10000, h[7]
	st.over = h[8] >= 0 and h[8] / 1000 or nil
	st.order = part[2]
	for _, o in ipairs(st.layout.hazards) do o.gone = nil end
	for _, o in ipairs(st.layout.props) do o.gone = nil end
	for _, i in ipairs(part[3]) do local o = st.layout.hazards[math.abs(i)]; if o then o.gone, o.away = 0, i < 0 and -1 or 1 end end
	for _, i in ipairs(part[4]) do local o = st.layout.props[i]; if o then o.gone = 0 end end
	local at = 4
	for i, r in ipairs(st.tuks) do
		local n = part[at + i]
		for k, f in ipairs(TUK) do r[f[1]] = n[k] / f[2] end
		local k = #TUK
		local flags = n[k + 1]
		r.wrecked, r.finished = flags % 2 >= 1, flags % 4 >= 2
		r.ctl = { gas = flags % 8 >= 4, brake = flags % 16 >= 8, steer = n[k + 2] / 100 }
		r.fall, r.finish_t = n[k + 3] ~= 0 and n[k + 3] or nil, r.finished and n[k + 4] / 10000 or nil
	end
	at = at + #st.tuks
	st.traffic = {}
	for i = at + 1, #part do
		local n = part[i]
		if #n >= 10 then
			local v = { id = n[1], kind = KINDS[n[2]] }
			for k, f in ipairs(CAR) do v[f[1]] = n[k + 2] / f[2] end
			st.traffic[#st.traffic + 1] = v
		end
	end
end

-- Things that happened: kind, tuk, by, side, prop, hazard, speed. Beeps and the like aren't sent; every game makes its own.
function M.pack_event(e)
	if not EVENT[e.kind] then return end
	return concat({ EVENT[e.kind], int(e.id or 0), int(e.by or 0), int(e.side or 0), int(e.prop or 0), int(e.hazard or 0), int((e.v or 0) * 10) }, ",")
end
function M.unpack_event(s)
	local n = numbers(s)
	local function some(v) return v ~= 0 and v or nil end
	if not EVENTS[n[1] or 0] then return end
	return { kind = EVENTS[n[1]], id = some(n[2]), by = some(n[3]), side = some(n[4]), prop = some(n[5]), hazard = some(n[6]), v = n[7] / 10 }
end

return M
