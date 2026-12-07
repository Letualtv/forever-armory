-- Forever Armory: compañero en el juego de https://armory.bahiga.es
-- No sube nada: la web lee los personajes de la armería oficial de Blizzard.
-- El addon da el enlace de cualquier ficha, el nivel de objeto en el tooltip
-- y un botón en el minimapa.

local ADDON = ...
local BASE = "https://armory.bahiga.es"
local REGIONS = { [1] = "us", [2] = "kr", [3] = "eu", [4] = "tw" }

local isSecret = _G.issecretvalue
local function secret(v) return isSecret and isSecret(v) or false end

local function Print(msg)
  DEFAULT_CHAT_FRAME:AddMessage("|cffc5ad7fForever Armory|r: " .. msg)
end

local function Region()
  local r = GetCurrentRegion and GetCurrentRegion()
  return REGIONS[r] or "eu"
end

-- En Forever los personajes tienen nombre y apellido. UnitFullName devuelve
-- el apellido donde otras versiones devuelven el reino.
local function Slug(first, surname)
  if not first or first == "" or not surname or surname == "" then return nil end
  if secret(first) or secret(surname) then return nil end
  return (first .. "-" .. surname):lower():gsub("%s+", "-")
end

local function SlugForUnit(unit)
  if not unit or not UnitExists(unit) or not UnitIsPlayer(unit) then return nil end
  local first, second = UnitFullName(unit)
  if not second or second == "" then
    local _, s2 = UnitName(unit)
    second = s2
  end
  return Slug(first, second)
end

-- "Nombre Apellido" o "Nombre-Apellido" (listas de amigos y hermandad)
local function SlugForName(name)
  if not name or secret(name) then return nil end
  local first, surname = name:match("^([^%s%-]+)[%s%-]+(.+)$")
  return Slug(first, surname)
end

local function UrlFor(slug, anchor)
  return slug and (BASE .. "/c/" .. Region() .. "/" .. slug .. (anchor or "")) or nil
end

-- ---------- Ventana para copiar enlaces ----------
StaticPopupDialogs["FOREVER_ARMORY_LINK"] = {
  text = "%s\n|cff9d9d9dCtrl+C para copiar|r",
  button1 = CLOSE or "Cerrar",
  hasEditBox = true,
  editBoxWidth = 340,
  OnShow = function(self, data)
    local eb = self.editBox or self.EditBox or (self.GetEditBox and self:GetEditBox())
    if eb then eb:SetText(data or ""); eb:HighlightText(); eb:SetFocus() end
  end,
  EditBoxOnEnterPressed = function(self) self:GetParent():Hide() end,
  EditBoxOnEscapePressed = function(self) self:GetParent():Hide() end,
  timeout = 0, whileDead = true, hideOnEscape = true, preferredIndex = 3,
}

local function ShowLink(title, url)
  if not url then
    Print("No se ha podido saber el nombre y apellido de ese personaje.")
    return
  end
  StaticPopup_Show("FOREVER_ARMORY_LINK", title, nil, url)
end

local function ShowMyLink()
  local slug = SlugForUnit("player")
  ShowLink("Tu ficha en Forever Armory", UrlFor(slug))
end

local function ShowGuildLink()
  if not IsInGuild() then return Print("No estás en ninguna hermandad.") end
  ShowLink("Tu hermandad en Forever Armory", UrlFor(SlugForUnit("player"), "#hermandad"))
end

-- ---------- Menú de clic derecho en jugadores ----------
if Menu and Menu.ModifyMenu then
  local tags = { "MENU_UNIT_PLAYER", "MENU_UNIT_PARTY", "MENU_UNIT_RAID_PLAYER", "MENU_UNIT_TARGET",
    "MENU_UNIT_FOCUS", "MENU_UNIT_SELF", "MENU_UNIT_FRIEND", "MENU_UNIT_GUILD", "MENU_UNIT_COMMUNITIES_GUILD_MEMBER",
    "MENU_UNIT_ENEMY_PLAYER", "MENU_UNIT_CHAT_ROSTER" }
  for _, tag in ipairs(tags) do
    Menu.ModifyMenu(tag, function(_, root, ctx)
      local slug = (ctx and ctx.unit and SlugForUnit(ctx.unit)) or (ctx and SlugForName(ctx.name))
      if not slug then return end
      root:CreateDivider()
      root:CreateTitle("Forever Armory")
      root:CreateButton("Copiar enlace de la ficha", function()
        ShowLink((ctx.name or "Ficha") .. " en Forever Armory", UrlFor(slug))
      end)
    end)
  end
end

-- ---------- Nivel de objeto en el tooltip ----------
local ilvlCache = {}          -- guid -> { value, time }
local CACHE_TTL = 600
local pendingGUID, lastInspect = nil, 0

local function AverageItemLevel(unit)
  local total, n = 0, 0
  for slot = 1, 18 do
    if slot ~= 4 then         -- la camisa no cuenta (igual que en la web)
      local link = GetInventoryItemLink(unit, slot)
      if link then
        local il = C_Item and C_Item.GetDetailedItemLevelInfo and C_Item.GetDetailedItemLevelInfo(link)
        if not il then il = select(4, GetItemInfo(link)) end
        if il and il > 0 then total = total + il; n = n + 1 end
      end
    end
  end
  if n == 0 then return nil end
  return total / n
end

local function AddLine(tt, value)
  tt:AddDoubleLine("Nivel de objeto", string.format("%.1f", value), 0.77, 0.68, 0.5, 1, 1, 1)
  tt:Show()
end

local function OnTooltipUnit(tt)
  if tt ~= GameTooltip or InCombatLockdown() then return end
  local _, unit = tt:GetUnit()
  if not unit or secret(unit) or not UnitIsPlayer(unit) then return end
  local guid = UnitGUID(unit)
  if not guid or secret(guid) then return end
  if UnitIsUnit(unit, "player") then
    local v = AverageItemLevel("player")
    if v then AddLine(tt, v) end
    return
  end
  local hit = ilvlCache[guid]
  if hit and GetTime() - hit.time < CACHE_TTL then
    AddLine(tt, hit.value)
    return
  end
  -- Inspección: solo fuera de combate, sin la ventana de inspeccionar abierta y como mucho cada 1,5 s
  if CanInspect(unit) and not (InspectFrame and InspectFrame:IsShown()) and GetTime() - lastInspect > 1.5 then
    pendingGUID, lastInspect = guid, GetTime()
    NotifyInspect(unit)
  end
end

if TooltipDataProcessor and Enum and Enum.TooltipDataType then
  TooltipDataProcessor.AddTooltipPostCall(Enum.TooltipDataType.Unit, OnTooltipUnit)
else
  GameTooltip:HookScript("OnTooltipSetUnit", OnTooltipUnit)
end

-- ---------- Botón del minimapa ----------
local db
local button = CreateFrame("Button", "ForeverArmoryMinimapButton", Minimap)
button:SetSize(31, 31)
button:SetFrameStrata("MEDIUM")
button:SetFrameLevel(8)
button:RegisterForClicks("AnyUp")
button:RegisterForDrag("LeftButton")
button:SetHighlightTexture("Interface\\Minimap\\UI-Minimap-ZoomButton-Highlight")

local bg = button:CreateTexture(nil, "BACKGROUND")
bg:SetSize(20, 20)
bg:SetTexture("Interface\\Minimap\\UI-Minimap-Background")
bg:SetPoint("TOPLEFT", 7, -5)

local icon = button:CreateTexture(nil, "ARTWORK")
icon:SetSize(20, 20)
icon:SetTexture("Interface\\AddOns\\ForeverArmory\\media\\icon")
icon:SetPoint("TOPLEFT", 6, -6)

local border = button:CreateTexture(nil, "OVERLAY")
border:SetSize(53, 53)
border:SetTexture("Interface\\Minimap\\MiniMap-TrackingBorder")
border:SetPoint("TOPLEFT")

local function PlaceButton()
  local a = math.rad(db.minimap.angle or 215)
  local r = (Minimap:GetWidth() / 2) + 5
  button:ClearAllPoints()
  button:SetPoint("CENTER", Minimap, "CENTER", math.cos(a) * r, math.sin(a) * r)
  button:SetShown(not db.minimap.hide)
end

local function OnDragUpdate()
  local mx, my = Minimap:GetCenter()
  local px, py = GetCursorPosition()
  local scale = Minimap:GetEffectiveScale()
  db.minimap.angle = math.deg(math.atan2(py / scale - my, px / scale - mx))
  PlaceButton()
end

button:SetScript("OnDragStart", function(self) self:SetScript("OnUpdate", OnDragUpdate) end)
button:SetScript("OnDragStop", function(self) self:SetScript("OnUpdate", nil) end)
button:SetScript("OnClick", function(_, mouse)
  if mouse == "RightButton" then ShowGuildLink() else ShowMyLink() end
end)
button:SetScript("OnEnter", function(self)
  GameTooltip:SetOwner(self, "ANCHOR_LEFT")
  GameTooltip:AddLine("Forever Armory", 0.89, 0.81, 0.64)
  GameTooltip:AddLine("Clic: enlace de tu ficha", 1, 1, 1)
  GameTooltip:AddLine("Clic derecho: enlace de tu hermandad", 1, 1, 1)
  GameTooltip:AddLine("Arrastra para moverlo · /farm ocultar", 0.6, 0.6, 0.6)
  GameTooltip:Show()
end)
button:SetScript("OnLeave", GameTooltip_Hide)

-- Menú de addons (botón de la brújula en clientes modernos)
function ForeverArmory_OnAddonCompartmentClick(_, mouse)
  if mouse == "RightButton" then ShowGuildLink() else ShowMyLink() end
end

-- ---------- Eventos ----------
local f = CreateFrame("Frame")
f:RegisterEvent("ADDON_LOADED")
f:RegisterEvent("INSPECT_READY")
f:SetScript("OnEvent", function(_, event, arg)
  if event == "ADDON_LOADED" and arg == ADDON then
    ForeverArmoryDB = ForeverArmoryDB or {}
    db = ForeverArmoryDB
    -- Limpia los datos de la versión que subía capturas (ya no se usan)
    db.characters, db.trees, db.guilds, db.public, db.private, db.noticed = nil, nil, nil, nil, nil, nil
    db.minimap = db.minimap or {}
    PlaceButton()
  elseif event == "INSPECT_READY" and arg and arg == pendingGUID then
    pendingGUID = nil
    local unit = (UnitGUID("mouseover") == arg and "mouseover") or (UnitGUID("target") == arg and "target") or nil
    if unit then
      local v = AverageItemLevel(unit)
      if v then
        ilvlCache[arg] = { value = v, time = GetTime() }
        if GameTooltip:IsShown() then
          local _, ttUnit = GameTooltip:GetUnit()
          if ttUnit and UnitGUID(ttUnit) == arg then AddLine(GameTooltip, v) end
        end
      end
    end
    if not (InspectFrame and InspectFrame:IsShown()) then ClearInspectPlayer() end
  end
end)

-- ---------- Comandos ----------
SLASH_FOREVERARMORY1 = "/farm"
SLASH_FOREVERARMORY2 = "/foreverarmory"
SlashCmdList["FOREVERARMORY"] = function(msg)
  local cmd = (msg or ""):lower():match("^(%S*)")
  if cmd == "hermandad" then
    ShowGuildLink()
  elseif cmd == "objetivo" then
    local slug = SlugForUnit("target")
    ShowLink((UnitName("target") or "Objetivo") .. " en Forever Armory", UrlFor(slug))
  elseif cmd == "ocultar" or cmd == "minimapa" or cmd == "mostrar" then
    db.minimap.hide = (cmd == "ocultar") or (cmd == "minimapa" and not db.minimap.hide)
    PlaceButton()
    Print(db.minimap.hide and "Botón del minimapa oculto. /farm mostrar para volver a verlo." or "Botón del minimapa visible.")
  elseif cmd == "ayuda" or cmd == "help" then
    Print("/farm: tu ficha · /farm hermandad · /farm objetivo · /farm ocultar | mostrar")
  else
    ShowMyLink()
  end
end
