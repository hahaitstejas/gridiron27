-- Down and distance for one runner's drive. Pure: no Roblox calls, tested in tests/run.luau.
local Config = require("./Config")

local Rules = {}

function Rules.newDrive(stats)
	return {
		yard = Config.START_YARD,
		down = 1,
		line = Config.START_YARD + 10,
		level = 0,
		tds = stats and stats.tds or 0,
		best = stats and stats.best or 0,
	}
end

-- spot = yard line where the play ended (0 = own goal, 100 = the goal being attacked).
-- Returns what happened; `d` is updated in place.
function Rules.endPlay(d, spot)
	d.best = math.max(d.best, math.floor(math.min(spot, 100) - Config.START_YARD))
	local function restart()
		d.yard, d.down, d.line = Config.START_YARD, 1, Config.START_YARD + 10
	end
	if spot >= 100 then
		d.tds += 1
		d.level += 2
		restart()
		return "touchdown"
	end
	if spot <= 0 then
		d.level = 0
		restart()
		return "safety"
	end
	if spot >= d.line then
		d.yard, d.down, d.line = spot, 1, math.min(spot + 10, 100)
		d.level += 1
		return "firstdown"
	end
	d.yard = spot
	d.down += 1
	if d.down > 4 then
		d.level = 0
		restart()
		return "turnover"
	end
	return "down"
end

-- What to save: never lower than what is already saved, so a failed load can't wipe anything.
function Rules.merge(old, drive)
	old = old or {}
	return { best = math.max(old.best or 0, drive.best), tds = math.max(old.tds or 0, drive.tds) }
end

return Rules
