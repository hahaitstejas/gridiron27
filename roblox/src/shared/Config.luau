-- Every tuning number. Distances are yards unless the name says studs.
return {
	STUDS = 3, -- studs per yard
	LANES = 8,
	LANE_HALF = 12, -- half width of a lane
	LANE_GAP = 2,
	START_YARD = 25,
	JOG = 6.5,
	SPRINT = 8.5,
	STAMINA = 4, -- seconds of sprint
	RUNNER_MASS = 215,
	READY_TIME = 2,
	DEAD_TIME = 2.4,
	-- move name -> how long it works, how long before the next one
	MOVES = {
		juke = { dur = 0.35, cd = 1.0 },
		spin = { dur = 0.5, cd = 1.6 },
		truck = { dur = 0.5, cd = 1.4 },
		stiff = { dur = 0.45, cd = 1.2 },
		dive = { dur = 0.45, cd = 1.0 },
	},
}
