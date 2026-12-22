-- Camera, controls, HUD, and drawing the tacklers the server sends.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local UserInputService = game:GetService("UserInputService")

local Config = require(ReplicatedStorage:WaitForChild("Shared"):WaitForChild("Config"))
local Act = ReplicatedStorage:WaitForChild("Act")
local State = ReplicatedStorage:WaitForChild("State")
local me = Players.LocalPlayer
local S = Config.STUDS

local function laneX(i)
	return (i - (Config.LANES + 1) / 2) * (Config.LANE_HALF * 2 + Config.LANE_GAP) * S
end

local function body()
	local c = me.Character
	return c, c and c:FindFirstChild("HumanoidRootPart"), c and c:FindFirstChildOfClass("Humanoid")
end

---------------------------------------------------------------- HUD
local gui = Instance.new("ScreenGui")
gui.Name = "Hud"
gui.ResetOnSpawn = false
gui.Parent = me:WaitForChild("PlayerGui")

local function make(class, props, parent)
	local x = Instance.new(class)
	for k, v in props do
		x[k] = v
	end
	x.Parent = parent or gui
	return x
end

local function round(x)
	make("UICorner", { CornerRadius = UDim.new(0, 8) }, x)
end

local navy, gold, white = Color3.fromRGB(14, 26, 48), Color3.fromRGB(255, 196, 40), Color3.new(1, 1, 1)
local top = make("TextLabel", {
	AnchorPoint = Vector2.new(0.5, 0),
	Position = UDim2.new(0.5, 0, 0, 8),
	Size = UDim2.new(0, 300, 0, 34),
	BackgroundColor3 = navy,
	TextColor3 = white,
	Font = Enum.Font.GothamBold,
	TextSize = 18,
	Text = "GRIDIRON 27",
})
round(top)
local msg = make("TextLabel", {
	AnchorPoint = Vector2.new(0.5, 0),
	Position = UDim2.new(0.5, 0, 0, 50),
	Size = UDim2.new(0.8, 0, 0, 44),
	BackgroundTransparency = 1,
	TextColor3 = gold,
	TextStrokeTransparency = 0.3,
	Font = Enum.Font.GothamBlack,
	TextScaled = true,
	Text = "Run it to the end zone",
})
local barBack = make("Frame", {
	AnchorPoint = Vector2.new(0.5, 1),
	Position = UDim2.new(0.5, 0, 1, -10),
	Size = UDim2.new(0, 180, 0, 10),
	BackgroundColor3 = navy,
})
local bar = make("Frame", { Size = UDim2.fromScale(1, 1), BackgroundColor3 = gold, BorderSizePixel = 0 }, barBack)

local function say(text)
	msg.Text = text
	msg.TextTransparency = 0
end

---------------------------------------------------------------- input
local sprinting = false
local function sprint(on)
	if on ~= sprinting then
		sprinting = on
		Act:FireServer("sprint", on)
	end
end

local side = 1 -- which way the next juke goes
local function move(name, dir)
	if dir then
		side = dir
	end
	Act:FireServer("move", name)
end

local KEYS = {
	[Enum.KeyCode.Q] = { "juke", -1 },
	[Enum.KeyCode.E] = { "juke", 1 },
	[Enum.KeyCode.R] = { "spin" },
	[Enum.KeyCode.F] = { "truck" },
	[Enum.KeyCode.C] = { "stiff" },
	[Enum.KeyCode.Space] = { "dive" },
	[Enum.KeyCode.ButtonL1] = { "juke", -1 },
	[Enum.KeyCode.ButtonR1] = { "juke", 1 },
	[Enum.KeyCode.ButtonX] = { "spin" },
	[Enum.KeyCode.ButtonY] = { "truck" },
	[Enum.KeyCode.ButtonB] = { "stiff" },
	[Enum.KeyCode.ButtonA] = { "dive" },
}
local SPRINT = { [Enum.KeyCode.LeftShift] = true, [Enum.KeyCode.ButtonR2] = true }

UserInputService.InputBegan:Connect(function(input, taken)
	if SPRINT[input.KeyCode] then
		sprint(true)
		return
	end
	local k = KEYS[input.KeyCode]
	-- the default jump binding takes Space and A; there is no jumping here
	if k and (not taken or k[1] == "dive") and not UserInputService:GetFocusedTextBox() then
		move(k[1], k[2])
	end
end)
UserInputService.InputEnded:Connect(function(input)
	if SPRINT[input.KeyCode] then
		sprint(false)
	end
end)

if UserInputService.TouchEnabled then
	local function button(text, x, y)
		local b = make("TextButton", {
			AnchorPoint = Vector2.new(1, 1),
			Position = UDim2.new(1, x, 1, y),
			Size = UDim2.fromOffset(62, 62),
			BackgroundColor3 = navy,
			BackgroundTransparency = 0.25,
			TextColor3 = white,
			Font = Enum.Font.GothamBold,
			TextSize = 13,
			Text = text,
		})
		make("UICorner", { CornerRadius = UDim.new(1, 0) }, b)
		return b
	end
	local run = button("SPRINT", -16, -16)
	run.InputBegan:Connect(function(i)
		if i.UserInputType == Enum.UserInputType.Touch then
			sprint(true)
			i.Changed:Connect(function()
				if i.UserInputState == Enum.UserInputState.End then
					sprint(false)
				end
			end)
		end
	end)
	local list = {
		{ "DIVE", -86, -16, "dive" },
		{ "TRUCK", -16, -86, "truck" },
		{ "STIFF", -86, -86, "stiff" },
		{ "SPIN", -156, -16, "spin" },
		{ "JUKE ▶", -16, -156, "juke", 1 },
		{ "◀ JUKE", -86, -156, "juke", -1 },
	}
	for _, v in list do
		button(v[1], v[2], v[3]).Activated:Connect(function()
			move(v[4], v[5])
		end)
	end
end

---------------------------------------------------------------- tacklers
local folder = Instance.new("Folder")
folder.Name = "Tacklers"
folder.Parent = workspace
local lanes = {} -- [lane] = list of models

-- part name, size, offset from the torso, joint height (from the torso centre), colour
local RIG = {
	{ "torso", Vector3.new(2.2, 2, 1.2), Vector3.new(0, 0, 0), nil, "jersey" },
	{ "head", Vector3.new(1.5, 1.5, 1.5), Vector3.new(0, 1.75, 0), 1, "helmet" },
	{ "armL", Vector3.new(0.8, 2, 0.8), Vector3.new(-1.55, 0, 0), 0.9, "jersey" },
	{ "armR", Vector3.new(0.8, 2, 0.8), Vector3.new(1.55, 0, 0), 0.9, "jersey" },
	{ "legL", Vector3.new(0.9, 2.2, 0.9), Vector3.new(-0.55, -2.1, 0), -1, "pants" },
	{ "legR", Vector3.new(0.9, 2.2, 0.9), Vector3.new(0.55, -2.1, 0), -1, "pants" },
}
local COLORS = {
	jersey = Color3.fromRGB(235, 235, 235),
	helmet = Color3.fromRGB(170, 30, 40),
	pants = Color3.fromRGB(40, 40, 48),
}
local HIP = 3.2 -- torso centre above the ground

local function newTackler(mass)
	local m = { parts = {}, pos = nil, phase = 0, loose = false }
	local model = Instance.new("Model")
	local wide = 0.85 + (mass - 190) / 100 * 0.35
	for _, spec in RIG do
		local name, size, offset, joint, color = spec[1], spec[2], spec[3], spec[4], spec[5]
		local p = Instance.new("Part")
		p.Name = name
		p.Size = Vector3.new(size.X * wide, size.Y, size.Z * wide)
		p.Color = COLORS[color]
		p.Material = Enum.Material.SmoothPlastic
		if name == "head" then
			p.Shape = Enum.PartType.Ball
			p.Size = size
		end
		p.Anchored = true
		p.CanCollide = false
		p.CanQuery = false
		p.Parent = model
		local off = Vector3.new(offset.X * wide, offset.Y, offset.Z)
		m.parts[name] = { part = p, off = off, joint = joint }
		if joint then
			local torso = m.parts.torso.part
			local at = Vector3.new(off.X, joint, 0)
			local a0 = Instance.new("Attachment")
			a0.Position = at
			a0.Parent = torso
			local a1 = Instance.new("Attachment")
			a1.Position = at - off
			a1.Parent = p
			local s = Instance.new("BallSocketConstraint")
			s.Attachment0, s.Attachment1 = a0, a1
			s.LimitsEnabled = true
			s.UpperAngle = if name == "head" then 30 else 90
			s.Parent = p
		end
	end
	model.Parent = folder
	m.model = model
	return m
end

local function setLoose(m, on, vel)
	m.loose = on
	for _, p in m.parts do
		p.part.Anchored = not on
		p.part.CanCollide = on
		if on then
			p.part.AssemblyLinearVelocity = vel
		end
	end
end

local function drawTackler(m, dt)
	local d = m.data
	local x, y, vx, vy, state = d[1], d[2], d[3], d[4], d[5]
	local target = Vector3.new(m.laneX + x * S, HIP, -y * S)
	if state == "down" then
		if not m.loose then
			setLoose(m, true, Vector3.new(vx * S, 4, -vy * S))
		end
		return
	end
	if m.loose then
		m.pos = m.parts.torso.part.Position
		setLoose(m, false)
	end
	-- glide toward where the server says he is (plus a little ahead for the trip here)
	local ahead = target + Vector3.new(vx * S, 0, -vy * S) * 0.05
	m.pos = if m.pos then m.pos:Lerp(ahead, math.min(1, dt * 15)) else target
	local speed = math.sqrt(vx * vx + vy * vy)
	if speed > 0.3 then
		m.face = math.atan2(-vx, vy)
	end
	local lean = if state == "lunge" then -1.0 else -math.min(speed, 8) * 0.03
	m.phase += dt * speed * 2
	local root = CFrame.new(m.pos) * CFrame.Angles(0, m.face or math.pi, 0) * CFrame.Angles(lean, 0, 0)
	for name, p in m.parts do
		local cf = root * CFrame.new(p.off)
		if name == "legL" or name == "legR" or name == "armL" or name == "armR" then
			local sign = if name == "legL" or name == "armR" then 1 else -1
			local swing = if state == "lunge" and p.off.Y > -1 then 2.2 else math.sin(m.phase) * sign * math.min(1, speed / 6)
			local at = Vector3.new(p.off.X, p.joint, 0)
			cf = root * CFrame.new(at) * CFrame.Angles(swing, 0, 0) * CFrame.new(p.off - at)
		end
		p.part.CFrame = cf
	end
end

local function clearLane(i)
	for _, m in lanes[i] or {} do
		m.model:Destroy()
	end
	lanes[i] = nil
end

local function snap(i, list)
	local set = lanes[i] or {}
	lanes[i] = set
	for n, data in list do
		local m = set[n]
		if not m or m.mass ~= data[6] then
			if m then
				m.model:Destroy()
			end
			m = newTackler(data[6])
			m.mass, m.laneX = data[6], laneX(i)
			set[n] = m
		end
		m.data = data
	end
	for n = #set, #list + 1, -1 do
		set[n].model:Destroy()
		set[n] = nil
	end
end

---------------------------------------------------------------- server messages
local burst -- the move being played: { name, t, side }
local ORDINAL = { "1st", "2nd", "3rd", "4th" }
local CALLS = { broken = "BROKE IT!", truck = "TRUCKED HIM!", stiffarm = "STIFF ARM!", miss = "SPUN OFF!", whiff = "HE MISSED!" }

State.OnClientEvent:Connect(function(kind, a, b)
	if kind == "snap" then
		snap(a, b)
	elseif kind == "gone" then
		clearLane(a)
	elseif kind == "stamina" then
		bar.Size = UDim2.fromScale(a, 1)
	elseif kind == "go" then
		say("GO!")
	elseif kind == "hud" then
		local where = if a.yard < 50 then "Own " .. a.yard elseif a.yard > 50 then "Their " .. (100 - a.yard) else "Midfield"
		top.Text = `{ORDINAL[a.down] or "1st"} & {if a.goal then "Goal" else a.toGo}  ·  {where}  ·  Best {a.best}  ·  TD {a.tds}`
		if a.msg then
			say(a.msg)
		end
	elseif kind == "event" then
		if CALLS[a] then
			say(CALLS[a])
		end
	elseif kind == "move" then
		local _, root = body()
		if root then
			burst = { name = a, t = 0, side = side }
		end
	elseif kind == "down" then
		burst = nil
		local _, root, hum = body()
		if root and hum then
			hum:ChangeState(Enum.HumanoidStateType.Physics)
			root.AssemblyLinearVelocity = Vector3.new(a.x * 18 * a.power, 10, -a.y * 18 * a.power)
			root.AssemblyAngularVelocity = Vector3.new(-6 * a.y, 0, -6 * a.x)
		end
	elseif kind == "up" then
		local _, _, hum = body()
		if hum then
			hum:ChangeState(Enum.HumanoidStateType.GettingUp)
		end
	end
end)

---------------------------------------------------------------- every frame
local function step(dt)
	local camera = workspace.CurrentCamera
	local char, root, hum = body()
	for _, set in lanes do
		for _, m in set do
			drawTackler(m, dt)
		end
	end
	msg.TextTransparency = math.min(1, msg.TextTransparency + dt * 0.5)
	msg.TextStrokeTransparency = 0.3 + msg.TextTransparency * 0.7
	if not root then
		return
	end
	if burst then
		burst.t += dt
		local dur = Config.MOVES[burst.name].dur
		local shift = Vector3.zero
		if burst.name == "juke" then
			shift = Vector3.new(burst.side * 14, 0, 0)
		elseif burst.name == "dive" then
			shift = Vector3.new(0, 0, -12)
		end
		local turn = if burst.name == "spin" then math.pi * 2 / dur * dt else 0
		hum.AutoRotate = burst.name ~= "spin"
		char:PivotTo((char:GetPivot() + shift * dt) * CFrame.Angles(0, turn, 0))
		if burst.t >= dur then
			hum.AutoRotate = true
			burst = nil
		end
	end
	-- behind the runner, looking downfield, so "forward" on any controller is toward the end zone
	local home = laneX(me:GetAttribute("Lane") or 1)
	local x = home + (root.Position.X - home) * 0.7
	camera.CameraType = Enum.CameraType.Scriptable
	local want = CFrame.lookAt(Vector3.new(x, 17, root.Position.Z + 24), Vector3.new(x, 2, root.Position.Z - 14))
	camera.CFrame = if (camera.CFrame.Position - want.Position).Magnitude > 60 then want else camera.CFrame:Lerp(want, math.min(1, dt * 10))
end

RunService:BindToRenderStep("gridiron", Enum.RenderPriority.Camera.Value + 1, step)
