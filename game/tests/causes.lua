-- Where damage comes from, averaged per tuk per race: luajit tests/causes.lua 1 8
package.path = "./?.lua;" .. package.path
local road, sim, tracks = require "sim.road", require "sim.sim", require "data.tracks"
local route = tracks[arg[3] or "pettah"]
local tr = road.new(route)
local sum, n = { me = {}, rival = {} }, tonumber(arg[2]) - tonumber(arg[1]) + 1
local bends = { me = 0, rival = 0, crashes = 0 }
for seed = arg[1], arg[2] do
	local st = sim.new(tr, { seed = seed, countdown = 0, skill = route.skill, traffic = route.traffic, oncoming = route.oncoming })
	local was = {}
	while st.phase ~= "results" and st.t < 400 do
		for i, r in ipairs(st.tuks) do was[i] = r.damage end
		sim.step(st, { sim.autopilot(st, st.tuks[1]) })
		for i, r in ipairs(st.tuks) do
			local d = r.damage - was[i]
			if d > 0 then
				local why = "other"
				for _, e in ipairs(st.events) do if e.id == i and e.kind ~= "wreck" and e.kind ~= "kick" then why = e.kind; if why == "crash" and (e.kind) then break end end end
				if why == "crash" then
					local prop, haz = math.abs(r.x) > 4.2, false
					for _, h in ipairs(st.layout.hazards) do if h.gone == st.t then haz = h.kind end end
					why = haz and "crash " .. haz or prop and "crash kerbside" or r.x > 0 and "crash oncoming side" or "crash own side"
				end
				local who = sum[i == 1 and "me" or "rival"]
				who[why] = (who[why] or 0) + d
			end
		end
	end
end
for who, t in pairs(sum) do
	local l = {}
	for k, v in pairs(t) do l[#l + 1] = { k, v / n / (who == "me" and 1 or 7) } end
	table.sort(l, function(a, b) return a[2] > b[2] end)
	io.write(who, ": "); for _, e in ipairs(l) do io.write(string.format("%s %.0f, ", e[1], e[2])) end; print()
end
