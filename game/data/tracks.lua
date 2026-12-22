-- Each route's bends: { length in m, turn in degrees (right = positive) }.
-- Buildings still follow the real street's order and frontages; the bends are invented for the racing.
return {
	order = { "galle", "marine", "pettah" },      -- as offered on the menu, easiest first
	-- skill: rivals' speed; traffic: how busy; oncoming: how much of it comes at you (all around 1).
	-- scenery: what stands along it (sim/layout.lua, render/street.lua).
	galle = {
		name = "Galle Road", about = "Wide and leafy, gentle bends", scenery = "galle", skill = 0.95, traffic = 0.75, oncoming = 0.5,
		{ 160, 0 }, { 140, 24 }, { 120, 0 }, { 150, -32 }, { 160, 0 }, { 130, 30 }, { 90, 0 }, { 130, -26 },
		{ 200, 0 }, { 140, 38 }, { 100, 0 }, { 140, -42 }, { 180, 0 }, { 120, 28 }, { 60, 0 }, { 120, -28 },
		{ 160, 0 }, { 150, 36 }, { 120, 0 },
	},
	marine = {
		name = "Marine Drive", about = "Long sweeps by the sea, parked cars", scenery = "marine", skill = 0.98, traffic = 0.85, oncoming = 0.55,
		{ 140, 0 }, { 170, -38 }, { 60, 0 }, { 160, 44 }, { 80, 0 }, { 110, -36 }, { 110, 36 }, { 150, 0 },
		{ 180, 58 }, { 70, 0 }, { 170, -62 }, { 120, 0 }, { 100, 34 }, { 100, -40 }, { 100, 34 }, { 170, 0 },
		{ 150, -50 }, { 60, 0 }, { 140, 46 }, { 110, 0 }, { 120, -44 }, { 120, 40 }, { 150, 0 },
	},
	pettah = {
		name = "Pettah", about = "Tight, twisty and full of stalls", scenery = "pettah", skill = 1.0, traffic = 0.85, oncoming = 0.6,
		{ 110, 0 }, { 90, 28 }, { 50, 0 }, { 100, -45 }, { 40, 0 }, { 90, 52 }, { 70, 0 },
		{ 70, -38 }, { 70, 42 }, { 120, 0 }, { 110, -80 }, { 60, 0 }, { 90, 40 }, { 90, -34 },
		{ 160, 0 }, { 80, 50 }, { 80, -50 }, { 60, 0 }, { 120, 75 }, { 90, 0 }, { 90, -30 },
		{ 140, 0 }, { 75, -44 }, { 75, 44 }, { 75, -44 }, { 180, 0 }, { 100, 60 }, { 60, 0 }, { 110, -40 }, { 125, 0 },
	},
}
