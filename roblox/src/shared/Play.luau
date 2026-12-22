-- One live play: the tacklers and what happens when they reach the runner. Pure (no Roblox calls, no dice):
-- the same inputs give the same result. x = across the lane, y = yard line.
local Config = require("./Config")

local Play = {}

local LUNGE_RANGE, LUNGE_TIME, LUNGE_BOOST = 2.2, 0.35, 1.25
local REACH = 1.1

local function len(x, y)
	return math.sqrt(x * x + y * y)
end

function Play.new(yard, level, seed)
	local rand = seed or 1
	local function r()
		rand = (rand * 48271) % 2147483647
		return rand / 2147483647
	end
	local n = 2 + math.min(level, 5)
	local speed = math.min(6.2 + level * 0.25, 8.3)
	local tacklers = {}
	for i = 1, n do
		tacklers[i] = {
			x = (r() * 2 - 1) * (Config.LANE_HALF - 2),
			y = yard + 8 + (i - 1) * 6 + r() * 4,
			vx = 0,
			vy = 0,
			mass = 190 + math.floor(r() * 100),
			speed = speed * (0.95 + r() * 0.1),
			state = "chase", -- chase | lunge | down
			t = 0,
			cd = 0,
		}
	end
	return {
		tacklers = tacklers,
		time = 0,
		balance = 1,
		move = nil, -- { name, t }
		cd = {},
		x = 0,
		y = yard,
		vx = 0,
		vy = 0,
	}
end

-- A move request from the runner. False if it isn't a move or it's too soon.
function Play.move(p, name)
	local m = type(name) == "string" and Config.MOVES[name]
	if not m or p.move or (p.cd[name] or 0) > p.time then
		return false
	end
	p.move = { name = name, t = 0 }
	p.cd[name] = p.time + m.cd
	return true
end

-- The runner and tackler `i` touch. Returns an event.
local function contact(p, t, i)
	local mass = Config.RUNNER_MASS
	local dx, dy = t.x - p.x, t.y - p.y
	local d = len(dx, dy)
	if d < 1e-3 then
		dx, dy, d = 0, 1, 1
	end
	dx, dy = dx / d, dy / d
	local speed = len(p.vx, p.vy)
	-- front = 1 when he is straight ahead of the way the runner is going
	local front = speed > 0.5 and (p.vx * dx + p.vy * dy) / speed or 0
	local closing = math.max(0, (p.vx - t.vx) * dx + (p.vy - t.vy) * dy)
	local move = p.move and p.move.name
	local tspeed = len(t.vx, t.vy)
	-- Either way he is out of the play for a moment: hanging on, or on the ground.
	t.state, t.t, t.cd = "down", 0, 0.8
	-- A spin rolls off a man in front or beside.
	if move == "spin" and front > -0.4 then
		return { kind = "miss", i = i }
	end
	if move == "stiff" and front > -0.3 and front < 0.85 and mass >= t.mass * 0.8 then
		p.balance -= 0.1
		return { kind = "stiffarm", i = i }
	end
	-- Weight times closing speed decides how much of the runner's balance it takes.
	local hit = 0.3 + 0.09 * closing * (t.mass / mass)
	if front < -0.2 then
		hit *= 0.8 -- chased down: less square
	end
	if t.lunged then
		hit += 0.2
	end
	if move == "truck" and front > 0.5 then
		if mass * speed >= t.mass * tspeed * 0.8 then
			p.balance -= hit * 0.35
			if p.balance > 0 then
				return { kind = "truck", i = i, push = hit * 0.35 }
			end
		else
			hit *= 1.3 -- lowered the shoulder into a bigger, faster man
			p.balance -= hit
		end
	else
		p.balance -= hit
	end
	if p.balance <= 0 then
		return { kind = "tackled", i = i, power = math.min(hit, 1.5), dx = -dx, dy = -dy }
	end
	return { kind = "broken", i = i, push = hit, dx = -dx, dy = -dy }
end

-- Advance by dt with the runner now at (x, y). Returns a list of events.
function Play.step(p, x, y, dt)
	local events = {}
	if dt <= 0 then
		return events
	end
	-- smoothed: a player's position reaches the server in uneven bursts
	local k = math.min(1, dt * 15)
	p.vx += ((x - p.x) / dt - p.vx) * k
	p.vy += ((y - p.y) / dt - p.vy) * k
	p.x, p.y = x, y
	p.time += dt
	p.balance = math.min(1, p.balance + dt * 0.35)
	if p.move then
		p.move.t += dt
		if p.move.t > Config.MOVES[p.move.name].dur then
			p.move = nil
		end
	end
	for i, t in p.tacklers do
		t.t += dt
		t.cd = math.max(0, t.cd - dt)
		if t.state == "down" then
			t.vx, t.vy = t.vx * 0.85, t.vy * 0.85
			if t.t > 1.6 then
				t.state, t.t, t.lunged = "chase", 0, false
			end
		elseif t.state == "lunge" then
			-- committed: he keeps the line he picked
			if t.t > LUNGE_TIME then
				t.state, t.t = "down", 0
				table.insert(events, { kind = "whiff", i = i })
			end
		else
			-- aim where the runner will be
			local near = len(x - t.x, y - t.y)
			local lead = math.min(0.6, near / 16)
			local ax, ay = x + p.vx * lead - t.x, y + p.vy * lead - t.y
			local d = len(ax, ay)
			if d > 1e-3 then
				local k = math.min(1, dt * 6)
				t.vx += (ax / d * t.speed - t.vx) * k
				t.vy += (ay / d * t.speed - t.vy) * k
			end
			if near < LUNGE_RANGE and t.cd <= 0 then
				local tx, ty = x + p.vx * 0.12 - t.x, y + p.vy * 0.12 - t.y
				local tm = len(tx, ty)
				if tm > 1e-3 then
					t.state, t.t, t.lunged = "lunge", 0, true
					t.vx, t.vy = tx / tm * t.speed * LUNGE_BOOST, ty / tm * t.speed * LUNGE_BOOST
				end
			end
		end
		t.x += t.vx * dt
		t.y += t.vy * dt
		if t.state ~= "down" and t.cd <= 0 and len(t.x - x, t.y - y) < REACH then
			local e = contact(p, t, i)
			table.insert(events, e)
			if e.kind == "tackled" then
				break
			end
		end
	end
	return events
end

return Play
