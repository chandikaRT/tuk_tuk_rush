-- What prize money buys: six upgrades with five levels each. Only for races against the computer;
-- with friends everyone drives the same tuk. apply() changes a copy of rules.STATS.
local rules = require "sim.rules"
local M = { LEVELS = 5 }

M.UPGRADES = {
	{ id = "engine", name = "Engine bore-up", about = "Higher top speed", costs = { 300, 600, 1000, 1600, 2500 },
		apply = function(s, l) s.top = s.top + 1.2 * l end,
		show = function(s) return string.format("Top speed %.0f km/h", s.top * 3.6) end },
	{ id = "exhaust", name = "Tuned exhaust", about = "Faster off the line", costs = { 250, 500, 850, 1300, 2000 },
		apply = function(s, l) s.accel = s.accel + 1.1 * l end,
		show = function(s) return string.format("0\226\128\14760 km/h in %.1f s", -s.top / s.accel * math.log(1 - 60 / 3.6 / s.top)) end },
	{ id = "tyres", name = "Grippy tyres", about = "Faster bends, less kerb drag", costs = { 200, 400, 700, 1100, 1700 },
		apply = function(s, l) s.grip = s.grip + 0.08 * l; s.kerb = s.kerb * (1 - 0.12 * l) end,
		show = function(s) return string.format("Grip %.0f%%", s.grip * 100) end },
	{ id = "body", name = "Steel panels", about = "Less damage from everything", costs = { 300, 650, 1100, 1700, 2600 },
		apply = function(s, l) s.armour = s.armour + 0.18 * l end,
		show = function(s) return string.format("%.0f%% less damage", (1 - 1 / s.armour) * 100) end },
	{ id = "springs", name = "Heavy-duty springs", about = "Potholes and bumps hurt less", costs = { 150, 300, 550, 900, 1400 },
		apply = function(s, l) s.springs = 1 - 0.17 * l end,
		show = function(s) return string.format("Pothole hits %.0f%%", s.springs * 100) end },
	{ id = "kick", name = "Steel-toe slippers", about = "Harder, longer kicks", costs = { 250, 500, 850, 1300, 2000 },
		apply = function(s, l) s.kick = s.kick + 0.15 * l; s.reach = s.reach + 0.12 * l end,
		show = function(s) return string.format("Kick %.0f%% \194\183 %.1f m", s.kick * 100, s.reach) end },
}

-- levels: { engine = 2, ... } → what the tuk can do
function M.stats(levels)
	local s = {}
	for k, v in pairs(rules.STATS) do s[k] = v end
	for _, u in ipairs(M.UPGRADES) do u.apply(s, math.max(0, math.min(M.LEVELS, levels[u.id] or 0))) end
	return s
end
-- The next level's price, or nil when there is none
function M.cost(levels, i) return M.UPGRADES[i].costs[(levels[M.UPGRADES[i].id] or 0) + 1] end
-- What it does now, and after one more level
function M.effect(levels, i)
	local u, more = M.UPGRADES[i], {}
	for k, v in pairs(levels) do more[k] = v end
	more[u.id] = (more[u.id] or 0) + 1
	return u.show(M.stats(levels)), M.cost(levels, i) and u.show(M.stats(more)) or nil
end
return M
