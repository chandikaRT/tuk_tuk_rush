-- Numbers the race runs on. Tune here. (Most come from the web version.)
return {
	STEP = 1 / 60,
	T = {
		road_half = 5, wall = 5.7,     -- half the road's width, and how far out a tuk can get (clear of the shop awnings)
		 ours = { -3.75, -1.25 }, oncoming = { 1.25, 3.75 },
		brake = 16, drag = 0.4, kerb_drag = 6,
		turn = 1.5,                    -- fastest turn in radians per second, at low speed
		grip = 8,                      -- sideways grip in m/s²: at speed v the tightest turn is grip / v, so tight bends need braking
		steer_in = 5, steer_out = 8,   -- how fast the handlebar moves over and back, per second
		straighten = 1.8,              -- on straight road only, hands off the bars lines the tuk up again
		scrub = 0.16,                  -- speed lost to hard cornering
		half_w = 0.7, half_l = 1.2,    -- a tuk's half width and half length; r.s is its rear
		kick_time = 0.32, kick_hit = 0.13, kick_wait = 0.5, rival_kick_wait = 1.3,
		crash_time = 1.8, safe_time = 1.5,
		countdown = 3.4,
	},
	-- What a tuk can do. Garage upgrades change these (sim/garage.lua). kerb: share of the kerb's drag felt.
	STATS = { top = 24, accel = 9, armour = 1, kick = 1, reach = 2.7, springs = 1, grip = 1, kerb = 1 },
	VEHICLES = {
		bus = { w = 2.3, d = 10.5, speed = { 9, 13 } }, lorry = { w = 2.1, d = 8.4, speed = { 7, 10 } },
		van = { w = 1.8, d = 4.9, speed = { 12, 17 } }, batta = { w = 1.7, d = 4, speed = { 9, 13 } },
		car = { w = 1.8, d = 4, speed = { 12, 18 } }, tuk = { w = 1.5, d = 2.6, speed = { 8, 12 } },
		bike = { w = 0.7, d = 2, speed = { 12, 18 }, weave = 0.45 },   -- wanders this far in its lane and overtakes
	},
	TRAFFIC_MIX = { "car", "car", "car", "van", "van", "tuk", "tuk", "bus", "batta", "lorry", "bike", "bike", "bike" },
	HAZARDS = { pothole = { w = 1.8, d = 1.4 }, dog = { w = 1.2, d = 0.8 }, barrier = { w = 1.9, d = 0.4 }, bump = { w = 10, d = 0.8 },
		cone = { w = 0.36, d = 0.36 }, parked = { w = 1.8, d = 4 } },   -- parked: half up on the pavement
	-- Things on the pavement: distance from the road's middle, half size across and along.
	-- soft ones smash: you keep that share of your speed and take `hurt` damage. The rest stop you dead.
	PROPS = {
		palm = { x = 6.5, hw = 0.2, hd = 0.2 }, lamp = { x = 6.4, hw = 0.12, hd = 0.12 }, pole = { x = 6.4, hw = 0.15, hd = 0.15 },
		raintree = { x = 6.4, hw = 0.35, hd = 0.35 },
		halt = { x = 6.5, hw = 0.75, hd = 1.8 }, shrine = { x = 6.5, hw = 0.7, hd = 0.7 },
		cart = { x = 6.1, hw = 0.55, hd = 0.9, soft = 0.7, hurt = 4 }, stall = { x = 6.3, hw = 0.8, hd = 1.1, soft = 0.7, hurt = 4 }, postbox = { x = 6.1, hw = 0.25, hd = 0.25, soft = 0.7, hurt = 4 },
		chai = { x = 6.4, hw = 0.5, hd = 0.9, soft = 0.7, hurt = 4, room = 2.4 },   -- room: space it needs along the kerb, stools included
		stool = { x = 6, hw = 0.18, hd = 0.18, soft = 0.96, hurt = 0.5 }, pot = { x = 6, hw = 0.25, hd = 0.25, soft = 0.93, hurt = 1 },
		gas = { x = 6, hw = 0.15, hd = 0.15, soft = 0.88, hurt = 2 },
	},
	RIVALS = {
		{ name = "Kasun", skill = 0.97, aggro = 0.6 }, { name = "Nimal", skill = 0.93, aggro = 0.3 }, { name = "Fathima", skill = 1.0, aggro = 0.4 },
		{ name = "Ruwan", skill = 0.9, aggro = 0.8 }, { name = "Dilani", skill = 0.95, aggro = 0.5 }, { name = "Suresh", skill = 0.88, aggro = 0.7 },
		{ name = "Chaminda", skill = 0.92, aggro = 0.9 },
	},
	PRIZES = { 1000, 700, 500, 200, 100, 0, 0, 0 },
	KO_BONUS = 100,
}
