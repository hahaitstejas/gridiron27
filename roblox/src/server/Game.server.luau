-- The server owns downs, yards, scores and the tacklers. A client only walks its own character and asks for moves.
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local DataStoreService = game:GetService("DataStoreService")

local Shared = ReplicatedStorage:WaitForChild("Shared")
local Config = require(Shared:WaitForChild("Config"))
local Rules = require(Shared:WaitForChild("Rules"))
local Play = require(Shared:WaitForChild("Play"))
local Field = require(script.Parent:WaitForChild("Field"))

local S = Config.STUDS

local Act = Instance.new("RemoteEvent")
Act.Name = "Act"
Act.Parent = ReplicatedStorage
local State = Instance.new("RemoteEvent")
State.Name = "State"
State.Parent = ReplicatedStorage

Field.build()

-- saved bests; in Studio this needs "Enable Studio Access to API Services", and the game runs fine without it
local store
pcall(function()
	store = DataStoreService:GetDataStore("bests_v1")
end)

local function load(plr)
	if not store then
		return nil
	end
	local ok, data = pcall(store.GetAsync, store, tostring(plr.UserId))
	return ok and data or nil
end

local function save(plr, drive)
	if not store then
		return
	end
	local ok, err = pcall(store.UpdateAsync, store, tostring(plr.UserId), function(old)
		return Rules.merge(old, drive)
	end)
	if not ok then
		warn("save failed: " .. tostring(err))
	end
end

local runners = {} -- [Player] = runner
local lanes = {} -- [i] = Player
local seed = 1

local function partOf(char, a, b)
	return char:FindFirstChild(a) or char:FindFirstChild(b)
end

local function welded(to, size, offset, color, shape, name)
	local p = Instance.new("Part")
	p.Name = name
	p.Size = size
	p.Color = color
	p.Material = Enum.Material.SmoothPlastic
	if shape then
		p.Shape = shape
	end
	p.CanCollide = false
	p.CanQuery = false
	p.Massless = true
	p.CFrame = to.CFrame * offset
	local w = Instance.new("WeldConstraint")
	w.Part0, w.Part1 = to, p
	w.Parent = p
	p.Parent = to.Parent
	return p
end

local function dress(char)
	local torso = partOf(char, "UpperTorso", "Torso")
	local head = char:FindFirstChild("Head")
	local hand = partOf(char, "RightHand", "Right Arm")
	local gold, navy = Color3.fromRGB(255, 196, 40), Color3.fromRGB(20, 42, 74)
	if torso then
		welded(torso, torso.Size + Vector3.new(0.5, 0.2, 0.4), CFrame.new(0, 0.1, 0), navy, nil, "Jersey")
		welded(torso, Vector3.new(torso.Size.X + 1.4, 0.55, torso.Size.Z + 0.5), CFrame.new(0, torso.Size.Y / 2, 0), navy, nil, "Pads")
	end
	if head then
		welded(head, Vector3.new(1.75, 1.75, 1.75), CFrame.new(0, 0.2, 0.1), gold, Enum.PartType.Ball, "Helmet")
		welded(head, Vector3.new(1.3, 0.15, 0.15), CFrame.new(0, -0.15, -0.85), navy, nil, "Mask")
	end
	if hand then
		local ball = welded(hand, Vector3.new(0.8, 0.8, 1.4), CFrame.new(0, -hand.Size.Y / 2, -0.3), Color3.fromRGB(120, 66, 32), nil, "Ball")
		local mesh = Instance.new("SpecialMesh")
		mesh.MeshType = Enum.MeshType.Sphere
		mesh.Parent = ball
	end
end

-- swap every joint for a ball socket (and back)
local function ragdoll(char)
	local made = {}
	for _, j in char:GetDescendants() do
		local a0, a1
		if j:IsA("Motor6D") and j.Part0 and j.Part1 and j.Part0.Name ~= "HumanoidRootPart" then
			a0, a1 = Instance.new("Attachment"), Instance.new("Attachment")
			a0.CFrame, a1.CFrame = j.C0, j.C1
			a0.Parent, a1.Parent = j.Part0, j.Part1
			table.insert(made, a0)
			table.insert(made, a1)
		elseif j.ClassName == "AnimationConstraint" and j.Name ~= "Root" then
			a0, a1 = j.Attachment0, j.Attachment1
		end
		if a0 and a1 then
			local s = Instance.new("BallSocketConstraint")
			s.Attachment0, s.Attachment1 = a0, a1
			s.LimitsEnabled = true
			s.UpperAngle = 60
			s.Parent = a0.Parent
			table.insert(made, s)
			local limb = a1.Parent
			local hit = welded(limb, limb.Size * 0.7, CFrame.identity, limb.Color, nil, "Hit")
			hit.Transparency = 1
			hit.CanCollide = true
			table.insert(made, hit)
			j.Enabled = false
			table.insert(made, j)
		end
	end
	return function()
		for _, x in made do
			if x:IsA("Motor6D") or x.ClassName == "AnimationConstraint" then
				x.Enabled = true
			else
				x:Destroy()
			end
		end
	end
end

local function hud(plr, r, msg)
	local d = r.drive
	State:FireClient(plr, "hud", {
		down = d.down,
		toGo = math.max(1, math.ceil(d.line - d.yard)),
		goal = d.line >= 100,
		yard = math.floor(d.yard),
		best = d.best,
		tds = d.tds,
		msg = msg,
	})
	local stats = plr:FindFirstChild("leaderstats")
	if stats then
		stats.Drive.Value = d.best
		stats.TDs.Value = d.tds
	end
end

local function alive(plr)
	local char = plr.Character
	local root = char and char:FindFirstChild("HumanoidRootPart")
	local hum = char and char:FindFirstChildOfClass("Humanoid")
	if root and hum and hum.Health > 0 then
		return char, root, hum
	end
	return nil
end

local function setReady(plr, r)
	local char, root, hum = alive(plr)
	if not char then
		return
	end
	if r.unragdoll then
		r.unragdoll()
		r.unragdoll = nil
		State:FireClient(plr, "up")
	end
	hum.WalkSpeed = 0
	root.AssemblyLinearVelocity = Vector3.zero
	local pos = Vector3.new(Field.laneX(r.lane), (if hum.RigType == Enum.HumanoidRigType.R6 then 2 else hum.HipHeight) + root.Size.Y / 2 + 0.5, -r.drive.yard * S)
	char:PivotTo(CFrame.lookAt(pos, pos + Vector3.new(0, 0, -1)))
	seed += 7919
	r.play = Play.new(r.drive.yard, r.drive.level, seed % 2147483000 + 1)
	r.phase, r.t = "ready", 0
	hud(plr, r)
end

local TEXT = {
	touchdown = "TOUCHDOWN!",
	firstdown = "FIRST DOWN",
	turnover = "TURNOVER ON DOWNS",
	safety = "SAFETY",
}

local function endPlay(plr, r, spot, why)
	local result = Rules.endPlay(r.drive, spot)
	r.phase, r.t = "dead", 0
	hud(plr, r, TEXT[result] or why)
	if result ~= "down" then
		task.spawn(save, plr, r.drive)
	end
end

local function liveStep(plr, r, dt)
	local char, root, hum = alive(plr)
	if not char then
		return
	end
	local p = r.play
	-- a speed cheat gets no farther than a fast man could
	local tx = (root.Position.X - Field.laneX(r.lane)) / S
	local ty = -root.Position.Z / S
	r.budget = math.min(r.budget + 16 * dt, 3)
	local dx, dy = tx - p.x, ty - p.y
	local d = math.sqrt(dx * dx + dy * dy)
	if d > r.budget then
		dx, dy, d = dx / d * r.budget, dy / d * r.budget, r.budget
	end
	r.budget -= d
	local x, y = p.x + dx, p.y + dy

	if r.sprint and r.stamina > 0 then
		r.stamina = math.max(0, r.stamina - dt)
	else
		r.stamina = math.min(Config.STAMINA, r.stamina + dt * 0.5)
	end
	local speed = if r.sprint and r.stamina > 0 then Config.SPRINT else Config.JOG
	r.slow = math.max(0, r.slow - dt)
	hum.WalkSpeed = speed * S * (if r.slow > 0 then 0.6 else 1)

	local diving = p.move and p.move.name == "dive"
	local events = Play.step(p, x, y, dt)
	for _, e in events do
		if e.kind == "tackled" then
			r.unragdoll = ragdoll(char)
			hum.WalkSpeed = 0
			State:FireClient(plr, "down", { x = e.dx, y = e.dy, power = e.power })
			endPlay(plr, r, y, "TACKLED")
			return
		elseif e.kind == "broken" or e.kind == "truck" then
			r.slow = 0.35
		end
		State:FireClient(plr, "event", e.kind)
	end
	if y >= 100 then
		endPlay(plr, r, y)
	elseif y <= 0 then
		endPlay(plr, r, y)
	elseif math.abs(x) > Config.LANE_HALF then
		endPlay(plr, r, y, "OUT OF BOUNDS")
	elseif diving and not p.move then
		endPlay(plr, r, y + 1, "DOWN")
	end
end

Act.OnServerEvent:Connect(function(plr, what, arg)
	local r = runners[plr]
	if not r then
		return
	end
	if what == "sprint" then
		r.sprint = arg == true
	elseif what == "move" and r.phase == "live" and Play.move(r.play, arg) then
		State:FireClient(plr, "move", arg)
	end
end)

local function join(plr)
	local lane
	for i = 1, Config.LANES do
		if not lanes[i] then
			lane = i
			break
		end
	end
	if not lane then
		plr:Kick("This server is full, try again.")
		return
	end
	lanes[lane] = plr
	local r = {
		lane = lane,
		drive = Rules.newDrive(),
		phase = "wait",
		t = 0,
		budget = 0,
		slow = 0,
		stamina = Config.STAMINA,
		sprint = false,
	}
	runners[plr] = r

	local stats = Instance.new("Folder")
	stats.Name = "leaderstats"
	for _, name in { "Drive", "TDs" } do
		local v = Instance.new("IntValue")
		v.Name = name
		v.Parent = stats
	end
	stats.Parent = plr
	plr:SetAttribute("Lane", lane)

	local function onChar(char)
		local hum = char:WaitForChild("Humanoid", 10)
		if not hum or not char:WaitForChild("HumanoidRootPart", 10) then
			return
		end
		hum.BreakJointsOnDeath = false
		hum.RequiresNeck = false
		hum.UseJumpPower = true
		hum.JumpPower = 0
		if not plr:HasAppearanceLoaded() then
			plr.CharacterAppearanceLoaded:Wait()
		end
		task.wait() -- let Roblox finish placing him at the spawn first
		if plr.Character ~= char then
			return
		end
		r.unragdoll = nil
		dress(char)
		setReady(plr, r)
	end
	plr.CharacterAdded:Connect(onChar)
	if plr.Character then
		task.spawn(onChar, plr.Character)
	end

	task.spawn(function()
		local data = load(plr)
		if data and runners[plr] == r then
			r.drive.best = math.max(r.drive.best, data.best or 0)
			r.drive.tds += data.tds or 0
			hud(plr, r)
		end
	end)
end
Players.PlayerAdded:Connect(join)
for _, plr in Players:GetPlayers() do -- in Studio the first player can be in before this script runs
	task.spawn(join, plr)
end

Players.PlayerRemoving:Connect(function(plr)
	local r = runners[plr]
	if r then
		runners[plr] = nil
		lanes[r.lane] = nil
		State:FireAllClients("gone", r.lane)
		save(plr, r.drive)
	end
end)

game:BindToClose(function()
	for plr, r in runners do
		save(plr, r.drive)
	end
end)

local snapT = 0
RunService.Heartbeat:Connect(function(dt)
	dt = math.min(dt, 0.1)
	for plr, r in runners do
		r.t += dt
		if r.phase == "ready" then
			if r.t >= Config.READY_TIME and alive(plr) then
				r.phase, r.t, r.budget, r.slow, r.stamina = "live", 0, 1, 0, Config.STAMINA
				State:FireClient(plr, "go")
			end
		elseif r.phase == "live" then
			liveStep(plr, r, dt)
		elseif r.phase == "dead" then
			-- tacklers finish their fall
			Play.step(r.play, r.play.x, r.play.y, dt)
			if r.t >= Config.DEAD_TIME then
				setReady(plr, r)
			end
		end
	end
	snapT += dt
	if snapT >= 0.05 then
		snapT = 0
		for plr, r in runners do
			if r.play then
				local list = {}
				for i, t in r.play.tacklers do
					list[i] = { t.x, t.y, t.vx, t.vy, t.state, t.mass }
				end
				State:FireAllClients("snap", r.lane, list)
				State:FireClient(plr, "stamina", r.stamina / Config.STAMINA)
			end
		end
	end
end)
