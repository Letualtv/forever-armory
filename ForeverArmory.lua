-- Forever Armory: compañero en el juego de https://armory.bahiga.es
-- No sube nada: la web lee los personajes de la armería oficial de Blizzard.
-- El addon da el enlace de cualquier ficha, el nivel de objeto en el tooltip
-- y un botón en el minimapa.

local ADDON = ...
local BASE = "https://armory.bahiga.es"
local REGIONS = { [1] = "us", [2] = "kr", [3] = "eu", [4] = "tw" }

local isSecret = _G.issecretvalue
local db                      -- ForeverArmoryDB, se asigna en ADDON_LOADED
local function secret(v) return isSecret and isSecret(v) or false end

-- Valor normal o nil si el juego lo ha protegido (en instancias algunos datos de unidades son "secretos")
local L = ForeverArmoryL
local function clean(v) if v == nil or secret(v) then return nil end return v end
local function GUIDOf(unit) return clean(UnitGUID(unit)) end
local function NameOf(unit) return clean((UnitName(unit))) end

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
  -- gsub devuelve también el número de cambios: los paréntesis se quedan solo con el texto
  local slug = (first .. "-" .. surname):lower():gsub("%s+", "-")
  return slug
end

local function SlugForUnit(unit)
  if not unit or not UnitExists(unit) or not UnitIsPlayer(unit) then return nil end
  local first, second = UnitFullName(unit)
  first, second = clean(first), clean(second)
  if not second or second == "" then
    local _, s2 = UnitName(unit)
    second = clean(s2)
  end
  if not first or not second then return nil end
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
  text = "%s\n|cff9d9d9d" .. L(L("Ctrl+C para copiar")) .. "|r",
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
    Print(L("No se ha podido saber el nombre y apellido de ese personaje."))
    return
  end
  StaticPopup_Show("FOREVER_ARMORY_LINK", title, nil, url)
end

local function ShowMyLink()
  local slug = SlugForUnit("player")
  ShowLink(L("%s en Forever Armory", L("Tu ficha")), UrlFor(slug))
end

local function ShowGuildLink()
  if not IsInGuild() then return Print(L("No estás en ninguna hermandad.")) end
  ShowLink(L("%s en Forever Armory", L("Tu hermandad")), UrlFor(SlugForUnit("player"), "#hermandad"))
end

-- ---------- Menú de clic derecho en jugadores ----------
if Menu and Menu.ModifyMenu then
  -- Los nombres de menú que no existan en este cliente simplemente no se usan
  local tags = { "MENU_UNIT_PLAYER", "MENU_UNIT_PARTY", "MENU_UNIT_RAID_PLAYER", "MENU_UNIT_RAID", "MENU_UNIT_TARGET",
    "MENU_UNIT_FOCUS", "MENU_UNIT_SELF", "MENU_UNIT_FRIEND", "MENU_UNIT_FRIEND_OFFLINE", "MENU_UNIT_GUILD",
    "MENU_UNIT_GUILD_OFFLINE", "MENU_UNIT_COMMUNITIES_GUILD_MEMBER", "MENU_UNIT_COMMUNITIES_WOW_MEMBER",
    "MENU_UNIT_COMMUNITIES_MEMBER", "MENU_UNIT_ENEMY_PLAYER", "MENU_UNIT_CHAT_ROSTER", "MENU_UNIT_RECENT_ALLY",
    "MENU_UNIT_RECENT_ALLIES", "MENU_UNIT_PVP_SCOREBOARD", "MENU_UNIT_WORLD_STATE_SCORE", "MENU_UNIT_ARENAENEMY",
    "MENU_UNIT_BN_FRIEND", "MENU_LFG_FRAME_SEARCH_ENTRY", "MENU_LFG_FRAME_MEMBER_APPLY" }
  -- Nombre del personaje según el menú (unidad, nombre, amigo de Battle.net, grupo del buscador...)
  local function NameFromContext(ctx)
    if not ctx then return nil end
    if ctx.unit then local slug = SlugForUnit(ctx.unit); if slug then return slug end end
    local slug = SlugForName(ctx.name) or SlugForName(ctx.chatTarget)
    if slug then return slug end
    if ctx.bnetIDAccount and C_BattleNet and C_BattleNet.GetAccountInfoByID then
      local info = C_BattleNet.GetAccountInfoByID(ctx.bnetIDAccount)
      local g = info and info.gameAccountInfo
      if g and g.characterName then return SlugForName(g.characterName .. (g.realmName and (" " .. g.realmName) or "")) end
    end
    return nil
  end
  for _, tag in ipairs(tags) do
    Menu.ModifyMenu(tag, function(_, root, ctx)
      local slug = NameFromContext(ctx)
      if not slug then return end
      root:CreateDivider()
      root:CreateTitle("Forever Armory")
      root:CreateButton(L("Copiar enlace de la ficha"), function()
        ShowLink(L("%s en Forever Armory", (ctx and ctx.name and not secret(ctx.name)) and ctx.name or L("Ficha")), UrlFor(slug))
      end)
    end)
  end
end

-- ---------- Nivel de objeto en el tooltip ----------
local ilvlCache = {}          -- guid -> { value, time }
local CACHE_TTL = 600
local pendingGUID, pendingUnit, lastInspect = nil, nil, 0

-- En este cliente GetItemInfo ya no es global: está en C_Item
local ItemInfo = (C_Item and C_Item.GetItemInfo) or GetItemInfo
local ItemLevelOf = (C_Item and C_Item.GetDetailedItemLevelInfo) or GetDetailedItemLevelInfo

local function AverageItemLevel(unit)
  local total, n = 0, 0
  for slot = 1, 18 do
    if slot ~= 4 then         -- la camisa no cuenta (igual que en la web)
      local link = clean(GetInventoryItemLink(unit, slot))
      -- "[]" = objeto aún sin cargar en la caché del cliente: se salta
      if link and link ~= "[]" then
        local il = ItemLevelOf and clean(ItemLevelOf(link))
        if not il and ItemInfo then il = clean((select(4, ItemInfo(link)))) end
        if il and il > 0 then total = total + il; n = n + 1 end
      end
    end
  end
  if n == 0 then return nil end
  return total / n
end

-- Las funciones de especialización cambiaron de sitio entre versiones: se busca la que exista
local SI = C_SpecializationInfo or {}
local GetSpec = SI.GetSpecialization or GetSpecialization
local GetSpecInfo = SI.GetSpecializationInfo or GetSpecializationInfo
local GetSpecByID = GetSpecializationInfoByID or SI.GetSpecializationInfoByID
local GetInspectSpec = SI.GetInspectSpecialization or GetInspectSpecialization

local function PlayerSpecID()
  if PlayerUtil and PlayerUtil.GetCurrentSpecID then
    local ok, id = pcall(PlayerUtil.GetCurrentSpecID)
    if ok and id and id > 0 then return id end
  end
  if GetSpec and GetSpecInfo then
    local i = GetSpec()
    if i and i > 0 then
      local id = GetSpecInfo(i)
      if id and id > 0 then return id end
    end
  end
end

-- Rama con más puntos según el árbol de talentos (WoW Forever)
local nodeSpec
local function TalentSpec(isInspect)
  if not (C_Traits and C_Traits.GetConfigInfo and ForeverArmoryTalents) then return end
  if not nodeSpec then
    nodeSpec = {}
    for _, specs in pairs(ForeverArmoryTalents) do
      for _, sp in ipairs(specs) do
        for _, id in ipairs(sp[2]) do nodeSpec[id] = sp[1] end
      end
    end
  end
  local cfgID
  if isInspect then
    cfgID = Constants and Constants.TraitConsts and Constants.TraitConsts.INSPECT_TRAIT_CONFIG_ID or -1
  else
    cfgID = C_ClassTalents and C_ClassTalents.GetActiveConfigID and C_ClassTalents.GetActiveConfigID()
  end
  if not cfgID then return end
  local ok, cfg = pcall(C_Traits.GetConfigInfo, cfgID)
  if not ok or not cfg or not cfg.treeIDs then return end
  local pts = {}
  for _, treeID in ipairs(cfg.treeIDs) do
    for _, nodeID in ipairs(C_Traits.GetTreeNodes(treeID) or {}) do
      local spec = nodeSpec[nodeID]
      if spec then
        local okN, n = pcall(C_Traits.GetNodeInfo, cfgID, nodeID)
        local r = okN and n and clean(n.ranksPurchased) or 0
        if r > 0 then pts[spec] = (pts[spec] or 0) + r end
      end
    end
  end
  local best, bestPts = nil, 0
  for spec, p in pairs(pts) do if p > bestPts then best, bestPts = spec, p end end
  return best
end

local function SpecName(unit)
  local className = clean((UnitClass(unit)))
  local function ok(name)
    name = clean(name)
    return name and name ~= "" and name ~= className and name or nil
  end
  local isPlayer = UnitIsUnit(unit, "player")
  -- 1) Especializaciones modernas
  local id
  if isPlayer then
    id = PlayerSpecID()
  elseif GetInspectSpec then
    id = clean(GetInspectSpec(unit))
  end
  if id and id > 0 and GetSpecByID then
    local name = ok(select(2, GetSpecByID(id)))
    if name then return name end
  end
  -- 2) WoW Forever: rama con más puntos en el árbol de talentos
  local fromTree = ok(TalentSpec(not isPlayer))
  if fromTree then return fromTree end
  -- 3) Talentos clásicos: la rama con más puntos
  if GetNumTalentTabs and GetTalentTabInfo then
    local inspect = not isPlayer
    local best, bestPts = nil, 0
    for tab = 1, (GetNumTalentTabs(inspect) or 0) do
      local r = { pcall(GetTalentTabInfo, tab, inspect) }
      if r[1] then
        -- Según la versión el orden cambia: buscamos el nombre (texto) y los puntos (número)
        local name, pts
        for k = 2, #r do
          local v = r[k]
          if type(v) == "string" and not name and not v:find("\\") then name = v end
          if type(v) == "number" and k > 3 and v <= 100 and (not pts) and v > 0 then pts = v end
        end
        if name and pts and pts > bestPts then best, bestPts = name, pts end
      end
    end
    if ok(best) then return best end
  end
  return nil
end

local function AddLine(tt, value, spec)
  tt:AddDoubleLine(L("Nivel de objeto"), string.format("%.1f", value), 0.77, 0.68, 0.5, 1, 1, 1)
  if spec then tt:AddDoubleLine(L("Especialización"), spec, 0.77, 0.68, 0.5, 1, 1, 1) end
  tt:Show()
end

local function OnTooltipUnit(tt)
  if tt ~= GameTooltip or InCombatLockdown() then return end
  local _, unit = tt:GetUnit()
  if not unit or secret(unit) or not UnitIsPlayer(unit) then return end
  local guid = GUIDOf(unit)
  if not guid then return end
  if UnitIsUnit(unit, "player") then
    local v = AverageItemLevel("player")
    if v then AddLine(tt, v, SpecName("player")) end
    return
  end
  local hit = ilvlCache[guid]
  if hit and GetTime() - hit.time < CACHE_TTL then
    AddLine(tt, hit.value, hit.spec)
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

-- ---------- Nivel de objeto en tu ficha de personaje y en la de inspeccionar ----------
local function FrameLabel(parent, key)
  if not parent then return end
  local fs = parent[key]
  if not fs then
    fs = parent:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
    fs:SetPoint("BOTTOM", parent, "BOTTOM", 0, 12)
    fs:SetTextColor(0.89, 0.81, 0.64)
    parent[key] = fs
  end
  return fs
end

local function UpdateCharacterLabel()
  local frame = PaperDollFrame or CharacterFrame
  if not frame or not frame:IsShown() then return end
  local v = AverageItemLevel("player")
  local fs = FrameLabel(frame, "ForeverArmoryILvl")
  if fs then fs:SetText(v and L("Nivel de objeto") .. string.format(" %.1f", v) or "") end
end

local function UpdateInspectLabel(v)
  if not InspectFrame or not InspectFrame:IsShown() then return end
  local fs = FrameLabel(InspectPaperDollFrame or InspectFrame, "ForeverArmoryILvl")
  if fs then fs:SetText(v and L("Nivel de objeto") .. string.format(" %.1f", v) or "") end
end

-- ---------- Bloqueos semanales de banda de la hermandad ----------
-- Cada miembro con el addon comparte sus bloqueos por el canal de hermandad.
local PREFIX = "FARM"
local guildData = {}          -- "Nombre" -> { ilvl, time, locks = { {name, diff, done, total, reset} } }
local lastSent, refreshGuildPanel = 0, nil

local function ShortName(full)
  return (full or ""):match("^([^%-]+)") or full
end

local function MyLockouts()
  local list = {}
  for i = 1, (GetNumSavedInstances and GetNumSavedInstances() or 0) do
    local name, _, reset, _, locked, extended, _, isRaid, _, diffName, total, done = GetSavedInstanceInfo(i)
    if (locked or extended) and isRaid and reset and reset > 0 then
      list[#list + 1] = { name = name, diff = diffName or "", done = done or 0, total = total or 0, reset = time() + reset }
    end
  end
  return list
end

local function Send(msg)
  if not IsInGuild() or not C_ChatInfo then return end
  pcall(C_ChatInfo.SendAddonMessage, PREFIX, msg, "GUILD")
end

local function Broadcast(force)
  if not IsInGuild() then return end
  if not force and GetTime() - lastSent < 30 then return end
  lastSent = GetTime()
  local v = AverageItemLevel("player")
  Send("I\t" .. (v and string.format("%.1f", v) or "0"))
  local locks = MyLockouts()
  if #locks == 0 then Send("N") end
  for _, l in ipairs(locks) do
    Send(table.concat({ "L", l.name, l.diff, l.done, l.total, l.reset }, "\t"))
  end
end

-- Aviso en el chat cuando un compañero ha mejorado su equipo o tiene una banda nueva desde la última vez
local announced = {}
local function CheckChanges(who, row)
  if not db or announced[who] or who == NameOf("player") then return end
  db.seen = db.seen or {}
  local before = db.seen[who]
  local locks = {}
  for _, l in ipairs(row.locks or {}) do locks[#locks + 1] = l.name .. " " .. l.diff end
  table.sort(locks)
  local now = { ilvl = row.ilvl or 0, locks = table.concat(locks, ", ") }
  db.seen[who] = now
  if not before then return end
  local parts = {}
  if now.ilvl >= (before.ilvl or 0) + 1 then parts[#parts + 1] = L("nivel de objeto %.1f (antes %.1f)", now.ilvl, before.ilvl or 0) end
  if now.locks ~= "" and now.locks ~= (before.locks or "") then parts[#parts + 1] = L("bandas: ") .. now.locks end
  if #parts > 0 then
    announced[who] = true
    Print("|cffffffff" .. who .. "|r · " .. table.concat(parts, " · "))
  end
end

-- Quién no tiene bloqueo en cada banda que alguien de la hermandad ya ha pisado esta semana
local function FreeLines(filter)
  local now, raids, out = time(), {}, {}
  for _, row in pairs(guildData) do
    for _, l in ipairs(row.locks or {}) do
      if l.reset > now then raids[l.name] = true end
    end
  end
  if filter and filter ~= "" then raids = { [filter] = true } end
  for raid in pairs(raids) do
    local free = {}
    for name, row in pairs(guildData) do
      local locked = false
      for _, l in ipairs(row.locks or {}) do
        if l.reset > now and l.name:lower():find(raid:lower(), 1, true) then locked = true end
      end
      if not locked then free[#free + 1] = name end
    end
    table.sort(free)
    out[#out + 1] = string.format("|cffc5ad7f%s|r %s: %s", raid, L("libres"), #free > 0 and table.concat(free, ", ") or L("nadie"))
  end
  table.sort(out)
  return out
end

local function OnAddonMessage(text, sender)
  local who = ShortName(sender)
  local kind, a, b, c, d, e = strsplit("\t", text or "")
  if kind == "Q" then
    if who ~= NameOf("player") then C_Timer.After(math.random() * 4, function() Broadcast(true) end) end
    return
  end
  local row = guildData[who] or { locks = {} }
  guildData[who] = row
  row.time = time()
  if kind == "I" then
    row.ilvl = tonumber(a)
    row.locks = {}              -- llega primero: empieza una lista nueva
  elseif kind == "L" then
    row.locks[#row.locks + 1] = { name = a, diff = b, done = tonumber(c) or 0, total = tonumber(d) or 0, reset = tonumber(e) or 0 }
  end
  -- Se revisa un poco después, cuando ya han llegado todos sus bloqueos
  if kind == "I" then C_Timer.After(5, function() if guildData[who] then CheckChanges(who, guildData[who]) end end) end
  if refreshGuildPanel then refreshGuildPanel() end
end

-- Pega en el chat de grupo o banda el enlace de cada miembro (uno por línea, con pausa para no saturar)
local function PostGroupLinks()
  if not IsInGroup() then return Print(L("No estás en grupo.")) end
  local channel = IsInRaid() and "RAID" or "PARTY"
  if IsInGroup(LE_PARTY_CATEGORY_INSTANCE) and not IsInGroup(LE_PARTY_CATEGORY_HOME) then channel = "INSTANCE_CHAT" end
  local units = { "player" }
  if IsInRaid() then for i = 1, GetNumGroupMembers() do units[#units + 1] = "raid" .. i end
  else for i = 1, GetNumSubgroupMembers() do units[#units + 1] = "party" .. i end end
  local seen, n = {}, 0
  for _, unit in ipairs(units) do
    local name = UnitExists(unit) and NameOf(unit)
    local slug = name and not seen[name] and SlugForUnit(unit)
    if slug then
      seen[name] = true
      n = n + 1
      local line = name .. ": " .. UrlFor(slug)
      C_Timer.After(n * 0.4, function() SendChatMessage(line, channel) end)
    end
  end
end

-- ---------- Ventana: tu ficha, hermandad, objetivo y grupo ----------
-- Diseño: cabecera con tu personaje y nivel de objeto, una fila de accesos con icono,
-- el grupo como cuadrícula de iconos de clase y los bloqueos como barras de progreso.
local SAND = { 0.77, 0.68, 0.5 }
local CLASS_TEX = "Interface\\TargetingFrame\\UI-Classes-Circles"
local BACKDROP = { bgFile = "Interface\\Buttons\\WHITE8x8", edgeFile = "Interface\\Buttons\\WHITE8x8", edgeSize = 1 }

local function Panel(frame)
  frame:SetBackdrop(BACKDROP)
  frame:SetBackdropColor(0.08, 0.066, 0.05, 0.97)
  frame:SetBackdropBorderColor(SAND[1], SAND[2], SAND[3], 0.45)
end

local function ClassColor(cls)
  local c = cls and RAID_CLASS_COLORS and RAID_CLASS_COLORS[cls]
  return c and c.r or 1, c and c.g or 1, c and c.b or 1
end

local function SetClassIcon(tex, cls)
  local tc = cls and CLASS_ICON_TCOORDS and CLASS_ICON_TCOORDS[cls]
  if tc then
    tex:SetTexture(CLASS_TEX); tex:SetTexCoord(unpack(tc))
  else
    tex:SetTexture("Interface\\Icons\\INV_Misc_QuestionMark"); tex:SetTexCoord(0.08, 0.92, 0.08, 0.92)
  end
end

local function Tip(frame, title, text)
  frame:SetScript("OnEnter", function(self)
    GameTooltip:SetOwner(self, "ANCHOR_TOP")
    GameTooltip:AddLine(title, 1, 1, 1)
    if text then GameTooltip:AddLine(text, SAND[1], SAND[2], SAND[3], true) end
    GameTooltip:Show()
  end)
  frame:SetScript("OnLeave", GameTooltip_Hide)
end

-- Clases de la hermandad para pintar los iconos del panel de bloqueos
local guildClass = {}
local function ReadGuildRoster()
  if not GetNumGuildMembers then return end
  for i = 1, GetNumGuildMembers() do
    local name, _, _, _, _, _, _, _, _, _, cls = GetGuildRosterInfo(i)
    name = clean(name)
    if name then guildClass[ShortName(name)] = clean(cls) end
  end
end

local win
local function MakeWindow()
  win = CreateFrame("Frame", "ForeverArmoryFrame", UIParent, "BackdropTemplate")
  win:SetSize(300, 240)
  win:SetPoint("CENTER")
  win:SetFrameStrata("DIALOG")
  win:SetMovable(true); win:EnableMouse(true); win:RegisterForDrag("LeftButton")
  win:SetScript("OnDragStart", win.StartMoving)
  win:SetScript("OnDragStop", win.StopMovingOrSizing)
  win:SetClampedToScreen(true)
  Panel(win)
  tinsert(UISpecialFrames, "ForeverArmoryFrame")

  local close = CreateFrame("Button", nil, win, "UIPanelCloseButton")
  close:SetSize(24, 24); close:SetPoint("TOPRIGHT", -2, -2)
  close:SetScript("OnClick", function() win:Hide() end)

  -- Cabecera: retrato, nombre, especialización y nivel de objeto en grande
  local portrait = win:CreateTexture(nil, "ARTWORK")
  portrait:SetSize(44, 44); portrait:SetPoint("TOPLEFT", 12, -12)
  local ring = win:CreateTexture(nil, "OVERLAY")
  -- Aro propio en alta resolución (el del minimapa se pixela al agrandarlo)
  ring:ClearAllPoints(); ring:SetSize(54, 54); ring:SetPoint("CENTER", portrait, "CENTER")
  ring:SetTexture("Interface\\AddOns\\ForeverArmory\\media\\ring")
  local name = win:CreateFontString(nil, "OVERLAY", "GameFontNormalLarge")
  name:SetPoint("TOPLEFT", portrait, "TOPRIGHT", 10, -4); name:SetJustifyH("LEFT"); name:SetWidth(140); name:SetWordWrap(false)
  local sub = win:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  sub:SetPoint("TOPLEFT", name, "BOTTOMLEFT", 0, -3); sub:SetJustifyH("LEFT")
  local il = win:CreateFontString(nil, "OVERLAY", "GameFontNormalHuge")
  il:SetPoint("TOPRIGHT", -34, -16); il:SetTextColor(0.89, 0.81, 0.64)
  local ilLabel = win:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  ilLabel:SetPoint("TOPRIGHT", il, "BOTTOMRIGHT", 0, -1); ilLabel:SetText(L("nivel obj."))

  local function RefreshHeader()
    SetPortraitTexture(portrait, "player")
    local _, cls = UnitClass("player")
    name:SetText(NameOf("player") or "")
    name:SetTextColor(ClassColor(clean(cls)))
    local spec = SpecName("player")
    sub:SetText((spec and (spec .. " · ") or "") .. L("Nivel %s", UnitLevel("player") or "?"))
    local v = AverageItemLevel("player")
    il:SetText(v and string.format("%.1f", v) or "—")
  end

  -- Enlace para copiar: solo aparece cuando eliges algo
  local copy = CreateFrame("Frame", nil, win)
  copy:SetPoint("BOTTOMLEFT", 10, 10); copy:SetPoint("BOTTOMRIGHT", -10, 10); copy:SetHeight(40)
  local label = copy:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  label:SetPoint("TOPLEFT", 4, 0)
  local hint = copy:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  hint:SetPoint("TOPRIGHT", -4, 0); hint:SetText(L("Ctrl+C para copiar"))
  local box = CreateFrame("EditBox", nil, copy, "InputBoxTemplate")
  box:SetPoint("BOTTOMLEFT", 8, 0); box:SetPoint("BOTTOMRIGHT", -4, 0); box:SetHeight(22); box:SetAutoFocus(false)
  box:SetScript("OnEscapePressed", function(self) self:ClearFocus(); win:Hide() end)
  box:SetScript("OnEditFocusGained", function(self) self:HighlightText() end)
  copy:Hide()
  local function Resize()
    local rows = win.groupRows or 0
    local h = 156 + (rows > 0 and rows * 60 or 22) + (copy:IsShown() and 50 or 6)
    win:SetHeight(h)
    if win.gp then win.gp:SetHeight(math.max(h, 300)) end
  end
  win.Resize = Resize
  local function Select(text, url)
    if not url then return Print(L("No se ha podido saber el nombre y apellido de %s.", text)) end
    label:SetText(text)
    copy:Show(); Resize()
    box:SetText(url); box:SetFocus(); box:HighlightText()
  end

  -- Fila de accesos: icono grande + palabra corta; la explicación va en el tooltip
  local x = 13
  local function Tile(iconPath, text, tipText, fn)
    local b = CreateFrame("Button", nil, win, "BackdropTemplate")
    b:SetSize(50, 50); b:SetPoint("TOPLEFT", x, -68)
    b:SetBackdrop(BACKDROP); b:SetBackdropColor(0, 0, 0, 0.35); b:SetBackdropBorderColor(SAND[1], SAND[2], SAND[3], 0.35)
    local t = b:CreateTexture(nil, "ARTWORK")
    t:SetPoint("TOPLEFT", 3, -3); t:SetPoint("BOTTOMRIGHT", -3, 3)
    t:SetTexture(iconPath); t:SetTexCoord(0.08, 0.92, 0.08, 0.92)
    b:SetHighlightTexture("Interface\\Buttons\\ButtonHilight-Square", "ADD")
    b:SetPushedTexture("Interface\\Buttons\\UI-Quickslot-Depress")
    local l = b:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    l:SetPoint("TOP", b, "BOTTOM", 0, -3); l:SetText(text)
    local font = l:GetFont()
    if font then l:SetFont(font, 9, "") end
    l:SetWidth(66); l:SetWordWrap(false)
    Tip(b, text, tipText)
    b:SetScript("OnClick", fn)
    x = x + 56
    return b
  end
  Tile("Interface\\Icons\\INV_Misc_Book_09", L("Ficha"), L("Copiar el enlace de tu ficha."),
    function() Select(L("Tu ficha"), UrlFor(SlugForUnit("player"))) end)
  Tile("Interface\\Icons\\Ability_Hunter_SniperShot", L("Objetivo"), L("Copiar la ficha del jugador seleccionado."), function()
    if not UnitIsPlayer("target") then return Print(L("Selecciona a un jugador.")) end
    Select(NameOf("target") or L("Objetivo"), UrlFor(SlugForUnit("target")))
  end)
  Tile("Interface\\Icons\\INV_Shirt_GuildTabard_01", L("Hermandad"), L("Copiar el enlace de tu hermandad: miembros, ranking y progreso."), function()
    if not IsInGuild() then return Print(L("No estás en ninguna hermandad.")) end
    Select(L("Tu hermandad"), UrlFor(SlugForUnit("player"), "#hermandad"))
  end)
  Tile("Interface\\Icons\\INV_Misc_Key_03", L("Bloqueos"), L("Bandas de la semana de tu hermandad y quién está libre.\nAtajo: Mayús + clic en el minimapa."),
    function() win.ToggleGuild() end)
  Tile("Interface\\Icons\\INV_Misc_Note_01", L("Compartir"), L("Escribe en el chat del grupo el enlace de la ficha de cada miembro."), PostGroupLinks)

  -- Grupo: iconos de clase con nombre y nivel de objeto si lo conocemos
  local gTitle = win:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  gTitle:SetPoint("TOPLEFT", 14, -140); gTitle:SetTextColor(SAND[1], SAND[2], SAND[3])
  local gEmpty = win:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  gEmpty:SetPoint("TOPLEFT", 14, -160); gEmpty:SetText(L("No estás en grupo."))
  local tiles = {}
  local function MemberTile(i)
    local b = tiles[i]
    if b then return b end
    b = CreateFrame("Button", nil, win)
    b:SetSize(52, 56)
    local col, row = (i - 1) % 5, math.floor((i - 1) / 5)
    b:SetPoint("TOPLEFT", 12 + col * 56, -156 - row * 60)
    b.icon = b:CreateTexture(nil, "ARTWORK"); b.icon:SetSize(30, 30); b.icon:SetPoint("TOP", 0, -2)
    b:SetHighlightTexture("Interface\\Buttons\\ButtonHilight-Square", "ADD")
    b:GetHighlightTexture():ClearAllPoints(); b:GetHighlightTexture():SetAllPoints(b.icon)
    b.name = b:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
    b.name:SetPoint("TOP", b.icon, "BOTTOM", 0, -2); b.name:SetWidth(54); b.name:SetWordWrap(false)
    b.il = b:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
    b.il:SetPoint("TOP", b.name, "BOTTOM", 0, -1)
    tiles[i] = b
    return b
  end
  function win:RefreshGroup()
    for _, b in ipairs(tiles) do b:Hide() end
    local units = {}
    if IsInRaid() then for i = 1, GetNumGroupMembers() do units[#units + 1] = "raid" .. i end
    else for i = 1, GetNumSubgroupMembers() do units[#units + 1] = "party" .. i end end
    local shown = 0
    for _, unit in ipairs(units) do
      if shown >= 10 then break end
      if UnitExists(unit) and not UnitIsUnit(unit, "player") then
        shown = shown + 1
        local b = MemberTile(shown)
        local nm = NameOf(unit) or "?"
        local _, cls = UnitClass(unit)
        cls = clean(cls)
        SetClassIcon(b.icon, cls)
        b.name:SetText(nm); b.name:SetTextColor(ClassColor(cls))
        local guid = GUIDOf(unit)
        local hit = guid and ilvlCache[guid]
        b.il:SetText(hit and string.format("%.0f", hit.value) or "")
        Tip(b, nm, L("Clic para copiar su ficha.") .. (hit and hit.spec and ("\n" .. hit.spec) or ""))
        b:SetScript("OnClick", function() Select(nm, UrlFor(SlugForUnit(unit))) end)
        b:Show()
      end
    end
    local total = #units
    gTitle:SetText(total > 0 and string.format("%s · %d", L("GRUPO"), total + 1) or L("GRUPO"))
    gEmpty:SetShown(shown == 0)
    self.groupRows = math.ceil(shown / 5)
    Resize()
    -- Inspecciona en orden a los que aún no tienen nivel de objeto (fuera de combate)
    self.tried = self.tried or {}
    if not InCombatLockdown() and (not pendingGUID or GetTime() - lastInspect > 3) and not (InspectFrame and InspectFrame:IsShown()) then
      for _, unit in ipairs(units) do
        local guid = GUIDOf(unit)
        if guid and not ilvlCache[guid] and (self.tried[guid] or 0) < 2 and CanInspect(unit) and UnitIsConnected(unit) and CheckInteractDistance(unit, 1) then
          if GetTime() - lastInspect > 1.5 then
            pendingGUID, pendingUnit, lastInspect = guid, unit, GetTime()
            self.tried[guid] = (self.tried[guid] or 0) + 1
            NotifyInspect(unit)
          end
          C_Timer.After(1.7, function() if self:IsShown() then self:RefreshGroup() end end)
          break
        end
      end
    end
  end

  -- Panel lateral: bloqueos con barras y quién está libre
  local gp = CreateFrame("Frame", nil, win, "BackdropTemplate")
  gp:SetSize(300, 340); gp:SetPoint("TOPLEFT", win, "TOPRIGHT", 6, 0)
  Panel(gp)
  local gt = gp:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  gt:SetPoint("TOPLEFT", 14, -14); gt:SetText(L("Bandas de la semana")); gt:SetTextColor(0.89, 0.81, 0.64)
  local refresh = CreateFrame("Button", nil, gp)
  refresh:SetSize(20, 20); refresh:SetPoint("TOPRIGHT", -10, -10)
  refresh:SetNormalTexture("Interface\\Buttons\\UI-RefreshButton")
  refresh:SetHighlightTexture("Interface\\Buttons\\ButtonHilight-Square", "ADD")
  Tip(refresh, L("Actualizar"), L("Pide los bloqueos a los compañeros conectados con el addon."))
  refresh:SetScript("OnClick", function() Send("Q"); Broadcast(true) end)

  local scroll = CreateFrame("ScrollFrame", nil, gp, "UIPanelScrollFrameTemplate")
  scroll:SetPoint("TOPLEFT", 10, -40); scroll:SetPoint("BOTTOMRIGHT", -30, 44)
  win.gp = gp; gp:SetHeight(math.max(win:GetHeight(), 300))

  -- Botón para dar a conocer el addon en la hermandad (como mucho una vez cada 10 minutos)
  local tell = CreateFrame("Button", nil, gp, "UIPanelButtonTemplate")
  tell:SetSize(276, 24); tell:SetPoint("BOTTOM", 0, 12); tell:SetText(L("Avisar a la hermandad"))
  Tip(tell, L("Avisar a la hermandad"), L("Escribe en el chat de hermandad dónde conseguir el addon, para que más compañeros aparezcan aquí."))
  tell:SetScript("OnClick", function()
    if not IsInGuild() then return Print(L("No estás en ninguna hermandad.")) end
    if db and db.lastTell and time() - db.lastTell < 600 then return Print(L("Ya avisaste hace poco.")) end
    if db then db.lastTell = time() end
    SendChatMessage(L("MENSAJE_HERMANDAD"), "GUILD")
  end)
  local body = CreateFrame("Frame", nil, scroll); body:SetSize(258, 10)
  scroll:SetScrollChild(body)
  local empty = body:CreateFontString(nil, "OVERLAY", "GameFontDisableSmall")
  empty:SetPoint("TOPLEFT", 4, -4); empty:SetWidth(250); empty:SetJustifyH("LEFT")
  empty:SetText(L("Nadie ha respondido todavía. Solo aparecen los compañeros que tienen el addon."))

  local pool, used = {}, 0
  local function Get(kind)
    used = used + 1
    local f = pool[used]
    if not f then
      f = CreateFrame("Frame", nil, body)
      f.icon = f:CreateTexture(nil, "ARTWORK")
      f.text = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall"); f.text:SetJustifyH("LEFT")
      f.right = f:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall"); f.right:SetJustifyH("RIGHT")
      f.bar = CreateFrame("StatusBar", nil, f)
      f.bar:SetStatusBarTexture("Interface\\TargetingFrame\\UI-StatusBar")
      f.bar.bg = f.bar:CreateTexture(nil, "BACKGROUND"); f.bar.bg:SetAllPoints(); f.bar.bg:SetColorTexture(1, 1, 1, 0.08)
      pool[used] = f
    end
    f:ClearAllPoints(); f.icon:ClearAllPoints(); f.text:ClearAllPoints(); f.right:ClearAllPoints(); f.bar:ClearAllPoints()
    f.icon:Hide(); f.bar:Hide(); f.right:SetText(""); f.text:SetText("")
    f:Show()
    return f
  end

  refreshGuildPanel = function()
    if not gp:IsShown() then return end
    for _, f in ipairs(pool) do f:Hide() end
    used = 0
    local y, now = 0, time()
    local names = {}
    for n in pairs(guildData) do names[#names + 1] = n end
    table.sort(names, function(a, b) return (guildData[a].ilvl or 0) > (guildData[b].ilvl or 0) end)
    empty:SetShown(#names == 0)

    -- Quién está libre en cada banda
    local raids = {}
    for _, row in pairs(guildData) do
      for _, l in ipairs(row.locks or {}) do if l.reset > now then raids[l.name] = true end end
    end
    for raid in pairs(raids) do
      local free = {}
      for n, row in pairs(guildData) do
        local locked = false
        for _, l in ipairs(row.locks or {}) do if l.reset > now and l.name == raid then locked = true end end
        if not locked then
          local r, g, b = ClassColor(guildClass[n])
          free[#free + 1] = string.format("|cff%02x%02x%02x%s|r", r * 255, g * 255, b * 255, n)
        end
      end
      local f = Get()
      f:SetPoint("TOPLEFT", 0, -y); f:SetSize(258, 30)
      f.text:SetPoint("TOPLEFT", 4, 0); f.text:SetWidth(250)
      f.text:SetText("|cffc5ad7f" .. raid .. "|r  |cff9d9d9d" .. L("libres") .. "|r\n" .. (#free > 0 and table.concat(free, "  ") or "|cff7f7f7f" .. L("nadie") .. "|r"))
      local h = f.text:GetStringHeight() + 8
      f:SetHeight(h); y = y + h
    end
    if next(raids) then y = y + 4 end

    -- Cada compañero con sus barras de progreso
    for _, n in ipairs(names) do
      local row = guildData[n]
      local f = Get()
      f:SetPoint("TOPLEFT", 0, -y); f:SetSize(258, 22)
      f.icon:SetSize(18, 18); f.icon:SetPoint("LEFT", 2, 0); SetClassIcon(f.icon, guildClass[n]); f.icon:Show()
      f.text:SetPoint("LEFT", f.icon, "RIGHT", 6, 0); f.text:SetText(n); f.text:SetTextColor(ClassColor(guildClass[n]))
      f.right:SetPoint("RIGHT", -4, 0); f.right:SetText(row.ilvl and row.ilvl > 0 and string.format("%.1f", row.ilvl) or "")
      y = y + 22
      local any = false
      for _, l in ipairs(row.locks or {}) do
        if l.reset > now then
          any = true
          local b = Get()
          b:SetPoint("TOPLEFT", 0, -y); b:SetSize(258, 16)
          b.bar:SetPoint("LEFT", 28, 0); b.bar:SetSize(110, 6)
          b.bar:SetMinMaxValues(0, math.max(1, l.total)); b.bar:SetValue(l.done)
          local full = l.total > 0 and l.done >= l.total
          b.bar:SetStatusBarColor(full and 0.29 or SAND[1], full and 0.87 or SAND[2], full and 0.5 or SAND[3])
          b.bar:Show()
          b.text:SetPoint("LEFT", b.bar, "RIGHT", 6, 0); b.text:SetWidth(120); b.text:SetWordWrap(false)
          b.text:SetText(l.name); b.text:SetTextColor(0.85, 0.85, 0.85)
          b.right:SetPoint("RIGHT", -4, 0); b.right:SetText(string.format("%d/%d", l.done, l.total))
          y = y + 16
        end
      end
      if not any then
        local b = Get()
        b:SetPoint("TOPLEFT", 0, -y); b:SetSize(258, 14)
        b.text:SetPoint("LEFT", 28, 0); b.text:SetText(L("Libre esta semana")); b.text:SetTextColor(0.5, 0.5, 0.5)
        y = y + 14
      end
      y = y + 6
    end
    body:SetHeight(math.max(10, y))
    -- La barra de desplazamiento solo aparece si hace falta
    local sb = scroll.ScrollBar or _G[(scroll:GetName() or "") .. "ScrollBar"]
    if sb then sb:SetShown(y > scroll:GetHeight()) end
  end
  gp:SetScript("OnShow", refreshGuildPanel)
  gp:Hide()
  function win.ToggleGuild()
    if not IsInGuild() then return Print(L("No estás en ninguna hermandad.")) end
    gp:SetShown(not gp:IsShown())
    if gp:IsShown() then
      if C_GuildInfo and C_GuildInfo.GuildRoster then C_GuildInfo.GuildRoster() elseif GuildRoster then GuildRoster() end
      ReadGuildRoster()
      if RequestRaidInfo then RequestRaidInfo() end
      Send("Q"); Broadcast(true)
    end
  end

  win:SetScript("OnShow", function(self)
    copy:Hide()
    RefreshHeader()
    self:RefreshGroup()
  end)
  win:Hide()
end

local function ToggleWindow()
  if not win then MakeWindow() end
  win:SetShown(not win:IsShown())
end

-- ---------- Botón del minimapa ----------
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
  if IsShiftKeyDown() then
    if not win then MakeWindow() end
    win:Show(); win.ToggleGuild()
  elseif mouse == "RightButton" then ShowMyLink() else ToggleWindow() end
end)
button:SetScript("OnEnter", function(self)
  GameTooltip:SetOwner(self, "ANCHOR_LEFT")
  GameTooltip:AddLine("Forever Armory", 0.89, 0.81, 0.64)
  GameTooltip:AddLine(L("Clic: abrir la ventana"), 1, 1, 1)
  GameTooltip:AddLine(L("Clic derecho: enlace de tu ficha"), 1, 1, 1)
  GameTooltip:AddLine(L("Mayús + clic: bloqueos de la hermandad"), 1, 1, 1)
  GameTooltip:AddLine(L("Clic derecho en cualquier jugador: copiar su ficha"), 1, 1, 1)
  GameTooltip:AddLine(L("Arrastra para moverlo · /farm ocultar"), 0.6, 0.6, 0.6)
  GameTooltip:Show()
end)
button:SetScript("OnLeave", GameTooltip_Hide)

-- Menú de addons (botón de la brújula en clientes modernos)
function ForeverArmory_OnAddonCompartmentClick(_, mouse)
  if mouse == "RightButton" then ShowMyLink() else ToggleWindow() end
end

-- ---------- Eventos ----------
local f = CreateFrame("Frame")
f:RegisterEvent("ADDON_LOADED")
f:RegisterEvent("INSPECT_READY")
f:RegisterEvent("GROUP_ROSTER_UPDATE")
f:RegisterEvent("PLAYER_LOGIN")
f:RegisterEvent("UPDATE_INSTANCE_INFO")
f:RegisterEvent("BOSS_KILL")
f:RegisterEvent("CHAT_MSG_ADDON")
f:RegisterEvent("PLAYER_EQUIPMENT_CHANGED")
f:RegisterEvent("GUILD_ROSTER_UPDATE")
f:SetScript("OnEvent", function(_, event, arg, arg2, arg3, arg4)
  if event == "ADDON_LOADED" and arg == ADDON then
    ForeverArmoryDB = ForeverArmoryDB or {}
    db = ForeverArmoryDB
    -- Limpia los datos de la versión que subía capturas (ya no se usan)
    db.characters, db.trees, db.guilds, db.public, db.private, db.noticed = nil, nil, nil, nil, nil, nil
    db.minimap = db.minimap or {}
    if not db.welcomed then
      db.welcomed = true
      C_Timer.After(6, function()
        Print(L("Instalado. Pulsa el botón del minimapa o escribe /farm. Clic derecho en cualquier jugador para copiar su ficha."))
      end)
    end
    PlaceButton()
  elseif event == "PLAYER_LOGIN" then
    if C_ChatInfo and C_ChatInfo.RegisterAddonMessagePrefix then C_ChatInfo.RegisterAddonMessagePrefix(PREFIX) end
    if CharacterFrame then CharacterFrame:HookScript("OnShow", UpdateCharacterLabel) end
    C_Timer.After(8, function() if RequestRaidInfo then RequestRaidInfo() end end)
  elseif event == "UPDATE_INSTANCE_INFO" then
    Broadcast(false)
  elseif event == "BOSS_KILL" then
    C_Timer.After(3, function() if RequestRaidInfo then RequestRaidInfo() end end)
  elseif event == "CHAT_MSG_ADDON" then
    if arg == PREFIX and arg3 == "GUILD" then OnAddonMessage(arg2, arg4) end
  elseif event == "GUILD_ROSTER_UPDATE" then
    ReadGuildRoster()
    if refreshGuildPanel then refreshGuildPanel() end
  elseif event == "PLAYER_EQUIPMENT_CHANGED" then
    UpdateCharacterLabel()
  elseif event == "GROUP_ROSTER_UPDATE" then
    if win and win:IsShown() then win:RefreshGroup() end
  elseif event == "INSPECT_READY" and clean(arg) and arg == pendingGUID then
    pendingGUID = nil
    local unit = (pendingUnit and GUIDOf(pendingUnit) == arg and pendingUnit)
      or (GUIDOf("mouseover") == arg and "mouseover") or (GUIDOf("target") == arg and "target") or nil
    pendingUnit = nil
    if unit then
      local v = AverageItemLevel(unit)
      if v then
        local spec = SpecName(unit)
        ilvlCache[arg] = { value = v, spec = spec, time = GetTime() }
        UpdateInspectLabel(v)
        if win and win:IsShown() then win:RefreshGroup() end
        if GameTooltip:IsShown() then
          local _, ttUnit = GameTooltip:GetUnit()
          ttUnit = clean(ttUnit)
          if ttUnit and GUIDOf(ttUnit) == arg then AddLine(GameTooltip, v, spec) end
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
  if cmd == "" then
    ToggleWindow()
  elseif cmd == "ficha" or cmd == "profile" then
    ShowMyLink()
  elseif cmd == "hermandad" or cmd == "guild" then
    ShowGuildLink()
  elseif cmd == "spec" then
    local unit = UnitIsPlayer("target") and "target" or "player"
    Print((NameOf(unit) or "?") .. ": " .. tostring(SpecName(unit) or L("sin especialización detectada")))
  elseif cmd == "grupo" or cmd == "compartir" or cmd == "share" then
    PostGroupLinks()
  elseif cmd == "libres" or cmd == "free" then
    local raid = (msg or ""):match("^%S+%s+(.-)%s*$")
    local lines = FreeLines(raid)
    if #lines == 0 then Print(L("Sin datos todavía. Abre /farm bloqueos para pedirlos a la hermandad.")) end
    for _, l in ipairs(lines) do Print(l) end
  elseif cmd == "bloqueos" or cmd == "lockouts" then
    if not win then MakeWindow() end
    win:Show(); win.ToggleGuild()
  elseif cmd == "objetivo" or cmd == "target" then
    local slug = SlugForUnit("target")
    ShowLink(L("%s en Forever Armory", NameOf("target") or L("Objetivo")), UrlFor(slug))
  elseif cmd == "ocultar" or cmd == "hide" or cmd == "minimapa" or cmd == "minimap" or cmd == "mostrar" or cmd == "show" then
    db.minimap.hide = (cmd == "ocultar" or cmd == "hide") or ((cmd == "minimapa" or cmd == "minimap") and not db.minimap.hide)
    PlaceButton()
    Print(db.minimap.hide and L("Botón del minimapa oculto. /farm mostrar para volver a verlo.") or L("Botón del minimapa visible."))
  elseif cmd == "ayuda" or cmd == "help" then
    Print(L("AYUDA"))
  else
    -- /farm Nombre Apellido: enlace de cualquier personaje
    local full = (msg or ""):match("^%s*(.-)%s*$")
    ShowLink(L("%s en Forever Armory", full), UrlFor(SlugForName(full)))
  end
end
