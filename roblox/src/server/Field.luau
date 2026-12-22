-- Builds the field in code: one strip per lane. World: x = across, -z = downfield, 3 studs a yard.
local Config = require(game:GetService("ReplicatedStorage"):WaitForChild("Shared"):WaitForChild("Config"))

local S = Config.STUDS
local Field = {}

function Field.laneX(i)
	return (i - (Config.LANES + 1) / 2) * (Config.LANE_HALF * 2 + Config.LANE_GAP) * S
end

local function part(parent, size, pos, color, mat)
	local p = Instance.new("Part")
	p.Anchored = true
	p.Size = size
	p.Position = pos
	p.Color = color
	p.Material = mat or Enum.Material.SmoothPlastic
	p.TopSurface = Enum.SurfaceType.Smooth
	p.Parent = parent
	return p
end

local function paint(parent, size, pos, color)
	local p = part(parent, size, pos, color)
	p.CanCollide = false
	p.CanQuery = false
	return p
end

local function topText(p, text, color)
	local g = Instance.new("SurfaceGui")
	g.Face = Enum.NormalId.Top
	g.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
	g.PixelsPerStud = 20
	g.Parent = p
	local l = Instance.new("TextLabel")
	l.Size = UDim2.fromScale(1, 1)
	l.BackgroundTransparency = 1
	l.Font = Enum.Font.GothamBlack
	l.TextScaled = true
	l.TextColor3 = color
	l.Text = text
	l.Parent = g
end

function Field.build()
	local folder = Instance.new("Folder")
	folder.Name = "Field"
	folder.Parent = workspace
	local white = Color3.fromRGB(235, 235, 235)
	local total = Config.LANES * (Config.LANE_HALF * 2 + Config.LANE_GAP) * S
	-- the floor under everything, top at y = 0
	part(folder, Vector3.new(total + 60, 4, 130 * S), Vector3.new(0, -2, -50 * S), Color3.fromRGB(48, 108, 54), Enum.Material.Grass)
	local w = Config.LANE_HALF * 2 * S
	for i = 1, Config.LANES do
		local x = Field.laneX(i)
		for yd = 0, 90, 10 do
			if yd % 20 == 0 then
				paint(folder, Vector3.new(w, 0.1, 10 * S), Vector3.new(x, 0.02, -(yd + 5) * S), Color3.fromRGB(60, 128, 66))
			end
		end
		for yd = 0, 100, 5 do
			paint(folder, Vector3.new(w, 0.1, 0.4), Vector3.new(x, 0.09, -yd * S), white)
		end
		for yd = 10, 90, 10 do
			local n = paint(folder, Vector3.new(9, 0.1, 6), Vector3.new(x - w / 2 + 7, 0.12, -yd * S), white)
			n.Transparency = 1
			topText(n, tostring(if yd <= 50 then yd else 100 - yd), white)
		end
		for _, side in { -1, 1 } do
			paint(folder, Vector3.new(0.8, 0.1, 120 * S), Vector3.new(x + side * w / 2, 0.11, -50 * S), white)
		end
		for _, z in { 5, -105 } do
			local zone = paint(folder, Vector3.new(w - 1, 0.1, 10 * S - 1), Vector3.new(x, 0.1, z * S), Color3.fromRGB(20, 42, 74))
			topText(zone, "GRIDIRON 27", Color3.fromRGB(255, 196, 40))
		end
		-- goal posts at the end being attacked
		local yellow = Color3.fromRGB(255, 204, 0)
		local gz = -110 * S
		part(folder, Vector3.new(1, 10, 1), Vector3.new(x, 5, gz), yellow)
		part(folder, Vector3.new(19, 1, 1), Vector3.new(x, 10, gz), yellow)
		for _, side in { -9, 9 } do
			part(folder, Vector3.new(1, 24, 1), Vector3.new(x + side, 22, gz), yellow)
		end
	end
end

return Field
