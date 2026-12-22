-- The line the server sends: luajit tests/wire.lua. A game that reads it and carries on must stay with the server.
package.path = "./?.lua;" .. package.path
local road, sim, wire, tracks = require "sim.road", require "sim.sim", require "sim.wire", require "data.tracks"
local t, failed = tracks.pettah, 0
local function check(name, ok, info) print((ok and "ok    " or "FAIL  ") .. name .. "  " .. (info or "")); if not ok then failed = failed + 1 end end
local function new(n) local h = {}; for i = 1, n do h[i] = { name = "P" .. i } end; return sim.new(road.new(t), { seed = 9, humans = h, skill = t.skill, traffic = t.traffic, oncoming = t.oncoming }) end
for n = 1, 8 do
	local st, clash = new(n), false
	for i, a in ipairs(st.tuks) do for j = i + 1, #st.tuks do local b = st.tuks[j]; if a.s == b.s and a.x == b.x then clash = true end end end
	check("everyone has a place on the grid with " .. n .. (n == 1 and " player" or " players"), not clash)
end
local a, b = new(3), new(3)
local squeeze = require "sim.squeeze"
local size, most, off, gone, small, exact, last, got = 0, 0, 0, true, 0, true, nil, nil
for tick = 1, 60 * 90 do
	local i = {}
	for k = 1, 3 do i[k] = sim.autopilot(a, a.tuks[k]) end
	sim.step(a, i)
	if tick % 6 == 0 then
		local line = wire.pack(a)
		size, most = size + #line, math.max(most, #line)
		local sent = last and squeeze.pack(last, line) or line
		got = squeeze.unpack(got, sent)
		if got ~= line then exact = false end
		small, last = small + #sent, line
		wire.unpack(b, line)
		-- the game carries on for a quarter of a second with the same controls and should end up in the same place
		if tick % 600 == 0 then
			local c = new(3); wire.unpack(c, line)
			local d = new(3); wire.unpack(d, line)
			for _ = 1, 15 do sim.step(c, i); sim.step(d, i) end
			for k = 1, 8 do off = math.max(off, math.abs(c.tuks[k].s - d.tuks[k].s)) end
		end
		for k = 1, 8 do off = math.max(off, math.abs(a.tuks[k].s - b.tuks[k].s), math.abs(a.tuks[k].x - b.tuks[k].x)) end
		for k, h in ipairs(a.layout.hazards) do if (h.gone ~= nil) ~= (b.layout.hazards[k].gone ~= nil) then gone = false end end
	end
end
check("reading gives back what was written", off < 0.002 and gone and #a.traffic == #b.traffic, string.format("largest difference %.4f m, %d vehicles", off, #b.traffic))
check("sending only changes gives the same line", exact, string.format("%d bytes instead of %d on average", small / 900, size / 900))
print(string.format("average line %d bytes, longest %d", size / 900, most))
local e = wire.unpack_event(wire.pack_event({ kind = "hit", id = 3, by = 1, side = -1 }))
check("events", e.kind == "hit" and e.id == 3 and e.by == 1 and e.side == -1 and wire.pack_event({ kind = "beep" }) == nil)
os.exit(failed == 0 and 0 or 1)
