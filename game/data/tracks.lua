-- Each route's bends: { length in m, turn in degrees (right = positive) }.
-- Buildings still follow the real street's order and frontages; the bends are invented for the racing.
return {
	pettah = {
		-- How hard it is: rivals' speed, how busy the road is, and how much of the traffic is oncoming (all around 1).
		-- Eased while it's the only route; it should end up the hardest (traffic 1.15, oncoming 0.9).
		name = "Pettah", skill = 1.0, traffic = 0.85, oncoming = 0.6,
		{ 110, 0 }, { 90, 28 }, { 50, 0 }, { 100, -45 }, { 40, 0 }, { 90, 52 }, { 70, 0 },
		{ 70, -38 }, { 70, 42 }, { 120, 0 }, { 110, -80 }, { 60, 0 }, { 90, 40 }, { 90, -34 },
		{ 160, 0 }, { 80, 50 }, { 80, -50 }, { 60, 0 }, { 120, 75 }, { 90, 0 }, { 90, -30 },
		{ 140, 0 }, { 75, -44 }, { 75, 44 }, { 75, -44 }, { 180, 0 }, { 100, 60 }, { 60, 0 }, { 110, -40 }, { 125, 0 },
	},
}
