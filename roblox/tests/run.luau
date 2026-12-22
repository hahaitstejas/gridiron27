-- lune run tests/run   (from the roblox/ folder)
local Rules = require("../src/shared/Rules")
local Play = require("../src/shared/Play")

local n = 0
local function check(name, ok)
	n += 1
	assert(ok, "FAILED: " .. name)
end

local d = Rules.newDrive()
check("short gain is a down", Rules.endPlay(d, 28) == "down" and d.down == 2 and d.yard == 28)
check("past the line is a first down", Rules.endPlay(d, 36) == "firstdown" and d.down == 1 and d.line == 46 and d.level == 1)
for _ = 1, 3 do
	Rules.endPlay(d, 36)
end
check("fourth failed down turns it over", Rules.endPlay(d, 36) == "turnover" and d.yard == 25 and d.level == 0)
check("touchdown counts", Rules.endPlay(d, 101) == "touchdown" and d.tds == 1 and d.best == 75)
check("safety", Rules.endPlay(d, -1) == "safety" and d.yard == 25)
check("saved best is kept", Rules.newDrive({ tds = 3, best = 40 }).best == 40)

local kept = Rules.merge({ best = 60, tds = 4 }, Rules.newDrive())
check("a fresh drive never overwrites a saved best", kept.best == 60 and kept.tds == 4)
check("first ever save", Rules.merge(nil, d).tds == 1)

-- run straight at one tackler and report the first contact
local function meet(opts)
	local p = Play.new(25, 0, 7)
	local t = p.tacklers[1]
	p.tacklers = { t }
	t.x, t.y, t.mass, t.speed = 0, 31, opts.mass or 230, 6
	local y = 25
	for step = 1, 300 do
		y += 8 / 60
		if opts.move and step == opts.at then
			Play.move(p, opts.move)
		end
		for _, e in Play.step(p, 0, y, 1 / 60) do
			return e.kind, p
		end
	end
	return "none", p
end

local function timed(move, want, mass)
	for at = 1, 60 do
		if meet({ move = move, at = at, mass = mass }) == want then
			return true
		end
	end
	return false
end

local kind, p1 = meet({ mass = 300 })
local _, p2 = meet({ mass = 180 })
check("a heavier man takes more balance", p1.balance < p2.balance)
check("a big man head-on ends it", kind == "tackled")
check("same inputs, same result", p1.balance == select(2, meet({ mass = 300 })).balance)
check("unknown move refused", not Play.move(p1, "fly") and not Play.move(p1, 5) and not Play.move(p1, nil))
local q = Play.new(25, 0, 3)
check("a move cannot be spammed", Play.move(q, "spin") and not Play.move(q, "spin"))
check("a timed spin beats him", timed("spin", "miss", 250))
check("a timed truck runs a small man over", timed("truck", "truck", 190))
check("more level = more tacklers", #Play.new(25, 5, 1).tacklers > #Play.new(25, 0, 1).tacklers)

-- standing still with several chasers: it always ends in a tackle, no errors
local s = Play.new(25, 5, 11)
local down = false
for _ = 1, 1200 do
	for _, e in Play.step(s, 0, 25, 1 / 60) do
		down = down or e.kind == "tackled"
	end
	if down then
		break
	end
end
check("a runner who stands still gets tackled", down)

print(n .. " checks passed")
