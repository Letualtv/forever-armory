-- Forever Armory
-- Guarda una instantánea del personaje (equipo, estadísticas, habilidades,
-- talentos) en SavedVariables para que el uploader la envíe a la web.
-- Los addons no pueden conectarse a internet: el archivo se escribe en disco
-- al hacer logout o /reload.

local ADDON_NAME = ...
local SCHEMA = 1
local PREFIX = "|cffffd100Forever Armory|r: "

-- ---------------------------------------------------------------------------
-- Utilidades
-- ---------------------------------------------------------------------------

local function Print(msg)
  DEFAULT_CHAT_FRAME:AddMessage(PREFIX .. tostring(msg))
end

local function pack(...)
  return { n = select("#", ...), ... }
end

-- El cliente moderno marca algunos valores como "secretos" (sobre todo en
-- combate): no se puede operar con ellos. Los descartamos.
local isSecret = _G.issecretvalue
local function clean(v)
  if isSecret and isSecret(v) then return nil end
  return v
end

-- Llama a una función solo si existe y sin romper el addon si falla.
local function try(fn, ...)
  if type(fn) ~= "function" then return nil end
  local r = pack(pcall(fn, ...))
  if not r[1] then return nil end
  for i = 2, r.n do r[i] = clean(r[i]) end
  return unpack(r, 2, r.n)
end

local function InCombat()
  return InCombatLockdown and InCombatLockdown() or false
end

-- Busca una función por ruta: "C_Item.GetDetailedItemLevelInfo"
local function resolve(path)
  local obj = _G
  for part in string.gmatch(path, "[^%.]+") do
    if type(obj) ~= "table" then return nil end
    obj = obj[part]
  end
  return obj
end

local function call(path, ...)
  return try(resolve(path), ...)
end

local function round(n, d)
  if type(n) ~= "number" then return n end
  local m = 10 ^ (d or 2)
  return math.floor(n * m + 0.5) / m
end

local function GetVersion()
  local v = call("C_AddOns.GetAddOnMetadata", ADDON_NAME, "Version")
    or call("GetAddOnMetadata", ADDON_NAME, "Version")
  if not v or v:find("@") then v = "dev" end
  return v
end

-- ---------------------------------------------------------------------------
-- Equipo
-- ---------------------------------------------------------------------------

local SLOTS = {
  [0] = "AMMO",
  [1] = "HEAD", [2] = "NECK", [3] = "SHOULDER", [4] = "SHIRT",
  [5] = "CHEST", [6] = "WAIST", [7] = "LEGS", [8] = "FEET",
  [9] = "WRIST", [10] = "HANDS", [11] = "FINGER1", [12] = "FINGER2",
  [13] = "TRINKET1", [14] = "TRINKET2", [15] = "BACK",
  [16] = "MAINHAND", [17] = "OFFHAND", [18] = "RANGED", [19] = "TABARD",
}

local function ParseItemString(link)
  local itemString = link and link:match("item:([%-%d:]+)")
  if not itemString then return nil end
  local parts = {}
  for v in (itemString .. ":"):gmatch("([^:]*):") do
    parts[#parts + 1] = tonumber(v) or 0
  end
  return itemString, parts
end

-- Tooltip oculto para leer el texto de cada objeto tal y como se ve en el juego
-- (efectos, encantamientos, bonus de set). Así no dependemos de bases externas,
-- que en Forever no tienen las estadísticas de los objetos ocultos.
local scanTip
local function GetScanTooltip()
  if not scanTip then
    scanTip = CreateFrame("GameTooltip", "ForeverArmoryScanTooltip", nil, "GameTooltipTemplate")
  end
  return scanTip
end

local function ColorHex(fs)
  if not fs or not fs.GetTextColor then return nil end
  local r, g, b = fs:GetTextColor()
  r, g, b = clean(r), clean(g), clean(b)
  if not (r and g and b) then return nil end
  return string.format("%02x%02x%02x", math.floor(r * 255 + 0.5), math.floor(g * 255 + 0.5), math.floor(b * 255 + 0.5))
end

local function ScanTooltip(slot)
  local tip = GetScanTooltip()
  local lines = {}
  local ok = pcall(function()
    tip:SetOwner(WorldFrame, "ANCHOR_NONE")
    tip:ClearLines()
    tip:SetInventoryItem("player", slot)
    for i = 1, tip:NumLines() do
      local left = _G["ForeverArmoryScanTooltipTextLeft" .. i]
      local right = _G["ForeverArmoryScanTooltipTextRight" .. i]
      local l = left and clean(left:GetText())
      local r = right and right:IsShown() and clean(right:GetText()) or nil
      if (l and l ~= "") or r then
        lines[#lines + 1] = { l = l, lc = ColorHex(left), r = r, rc = r and ColorHex(right) or nil }
      end
    end
    tip:Hide()
  end)
  if not ok then return nil end
  return lines
end

local function ItemDetails(link, slot)
  local name, _, quality, ilvl, reqLevel, className, subClassName, _, equipLoc, icon, sellPrice, classId, subClassId =
    call("C_Item.GetItemInfo", link)
  if not name then
    name, _, quality, ilvl, reqLevel, className, subClassName, _, equipLoc, icon, sellPrice, classId, subClassId =
      call("GetItemInfo", link)
  end
  local stats = call("C_Item.GetItemStats", link) or call("GetItemStats", link)
  return {
    cached = name ~= nil,
    reqLevel = reqLevel,
    itemLevelBase = ilvl,
    type = className, subType = subClassName,
    classId = classId, subClassId = subClassId,
    equipLoc = equipLoc,
    icon = icon or call("GetInventoryItemTexture", "player", slot),
    sellPrice = sellPrice,
    stats = stats,
  }
end

local function CaptureGear()
  local gear = {}
  for slot = 0, 19 do
    local link = call("GetInventoryItemLink", "player", slot)
    if link then
      local itemString, p = ParseItemString(link)
      local entry = {
        slot = slot,
        slotName = SLOTS[slot],
        link = link,
        itemString = itemString,
        itemId = p and p[1] or call("GetInventoryItemID", "player", slot),
        enchantId = p and p[2] or 0,
        suffixId = p and p[7] or 0,
        quality = call("GetInventoryItemQuality", "player", slot),
        name = link:match("%[(.-)%]"),
      }
      local ilvl = call("C_Item.GetDetailedItemLevelInfo", link)
        or call("GetDetailedItemLevelInfo", link)
      if not ilvl then
        ilvl = select(4, call("GetItemInfo", link))
      end
      entry.itemLevel = ilvl
      local cur, max = call("GetInventoryItemDurability", slot)
      if cur and max then entry.durability = { cur = cur, max = max } end
      entry.info = ItemDetails(link, slot)
      entry.tooltip = ScanTooltip(slot)
      gear[tostring(slot)] = entry
    end
  end
  return gear
end

-- ---------------------------------------------------------------------------
-- Estadísticas
-- ---------------------------------------------------------------------------

local PRIMARY = { "STR", "AGI", "STA", "INT", "SPI" }
local SCHOOLS = { "PHYSICAL", "HOLY", "FIRE", "NATURE", "FROST", "SHADOW", "ARCANE" }
local RESISTS = { [1] = "HOLY", [2] = "FIRE", [3] = "NATURE", [4] = "FROST", [5] = "SHADOW", [6] = "ARCANE" }

local function CaptureStats()
  local s = { primary = {}, resist = {}, spellPower = {}, spellCrit = {} }

  for i, key in ipairs(PRIMARY) do
    local base, total, pos, neg = call("UnitStat", "player", i)
    if total then s.primary[key] = { base = base, total = total, pos = pos, neg = neg } end
  end

  local baseArmor, effArmor = call("UnitArmor", "player")
  s.armor = { base = baseArmor, total = effArmor }

  s.health = call("UnitHealthMax", "player")
  s.power = call("UnitPowerMax", "player")
  s.powerType = select(2, call("UnitPowerType", "player"))

  local apBase, apPos, apNeg = call("UnitAttackPower", "player")
  if apBase then s.attackPower = (apBase or 0) + (apPos or 0) + (apNeg or 0) end
  local rapBase, rapPos, rapNeg = call("UnitRangedAttackPower", "player")
  if rapBase then s.rangedAttackPower = (rapBase or 0) + (rapPos or 0) + (rapNeg or 0) end

  local minD, maxD, minOff, maxOff = call("UnitDamage", "player")
  s.damage = { min = round(minD, 1), max = round(maxD, 1), offMin = round(minOff, 1), offMax = round(maxOff, 1) }
  local speed, offSpeed = call("UnitAttackSpeed", "player")
  s.attackSpeed = { main = round(speed), off = round(offSpeed) }

  s.crit = round(call("GetCritChance"))
  s.rangedCrit = round(call("GetRangedCritChance"))
  s.dodge = round(call("GetDodgeChance"))
  s.parry = round(call("GetParryChance"))
  s.block = round(call("GetBlockChance"))
  s.hit = round(call("GetHitModifier"))
  s.spellHit = round(call("GetSpellHitModifier"))
  s.healing = call("GetSpellBonusHealing")
  s.manaRegen = round(call("GetManaRegen"))

  for i = 2, 7 do
    s.spellPower[SCHOOLS[i]] = call("GetSpellBonusDamage", i)
    s.spellCrit[SCHOOLS[i]] = round(call("GetSpellCritChance", i))
  end

  for i, key in pairs(RESISTS) do
    local _, total = call("UnitResistance", "player", i)
    s.resist[key] = total
  end

  return s
end

-- ---------------------------------------------------------------------------
-- Habilidades (profesiones, armas...) y talentos
-- ---------------------------------------------------------------------------

local function CaptureSkills()
  local skills = {}
  local n = call("GetNumSkillLines")
  if not n then
    -- Cliente moderno: GetProfessions / GetProfessionInfo
    local profs = pack(call("GetProfessions"))
    for i = 1, profs.n do
      local idx = profs[i]
      if idx then
        local name, icon, rank, maxRank, _, _, skillLine, modifier = call("GetProfessionInfo", idx)
        if name then
          skills[#skills + 1] = {
            name = name, icon = icon, rank = rank, maxRank = maxRank, modifier = modifier,
            skillLine = skillLine, profession = true,
            group = (i <= 2) and "primary" or "secondary",
          }
        end
      end
    end
    return skills
  end
  local group
  for i = 1, n do
    local name, isHeader, _, rank, _, modifier, maxRank, abandonable = call("GetSkillLineInfo", i)
    if isHeader then
      group = name
    elseif name then
      skills[#skills + 1] = {
        name = name, group = group, rank = rank, modifier = modifier,
        maxRank = maxRank, profession = abandonable and true or false,
      }
    end
  end
  return skills
end

-- Reputaciones: API moderna (C_Reputation.GetFactionDataByIndex) o clásica (GetFactionInfo).
local function CaptureReputation()
  local reps = {}
  local collapsed = {}
  local modern = resolve("C_Reputation.GetNumFactions") ~= nil
  local num = modern and call("C_Reputation.GetNumFactions") or call("GetNumFactions")
  if not num then return reps end

  -- Abre las cabeceras plegadas para ver todas las facciones y luego las deja como estaban.
  local i = 1
  while i <= (num or 0) and i <= 400 do
    local header, isCollapsed
    if modern then
      local d = call("C_Reputation.GetFactionDataByIndex", i)
      header, isCollapsed = d and d.isHeader, d and d.isCollapsed
    else
      local r = pack(call("GetFactionInfo", i))
      header, isCollapsed = r[9], r[10]
    end
    if header and isCollapsed then
      collapsed[#collapsed + 1] = i
      if modern then call("C_Reputation.ExpandFactionHeader", i) else call("ExpandFactionHeader", i) end
      num = modern and call("C_Reputation.GetNumFactions") or call("GetNumFactions")
    end
    i = i + 1
  end

  local group
  for idx = 1, math.min(num or 0, 400) do
    local f
    if modern then
      local d = call("C_Reputation.GetFactionDataByIndex", idx)
      if d then
        f = { name = d.name, id = d.factionID, standing = d.reaction, min = d.currentReactionThreshold,
              max = d.nextReactionThreshold, value = d.currentStanding, header = d.isHeader,
              hasRep = d.isHeaderWithRep, atWar = d.atWarWith, child = d.isChild }
      end
    else
      local r = pack(call("GetFactionInfo", idx))
      if r[1] then
        f = { name = r[1], standing = r[3], min = r[4], max = r[5], value = r[6], atWar = r[7],
              header = r[9], hasRep = r[11], child = r[13], id = r[14] }
      end
    end
    if f and f.name then
      if f.header and not f.hasRep then
        group = f.name
      else
        reps[#reps + 1] = {
          id = f.id, name = f.name, group = group, standing = f.standing,
          label = f.standing and _G["FACTION_STANDING_LABEL" .. f.standing] or nil,
          min = f.min, max = f.max, value = f.value, atWar = f.atWar and true or nil,
        }
      end
    end
  end

  -- Vuelve a plegar (de abajo arriba para no mover los índices).
  for k = #collapsed, 1, -1 do
    if modern then call("C_Reputation.CollapseFactionHeader", collapsed[k]) else call("CollapseFactionHeader", collapsed[k]) end
  end
  return reps
end

-- Talentos modernos (C_ClassTalents / C_Traits), que es lo que usa Forever.
local function SpellData(spellId)
  if not spellId then return nil end
  local info = call("C_Spell.GetSpellInfo", spellId)
  return {
    name = (type(info) == "table" and info.name) or call("GetSpellInfo", spellId),
    icon = type(info) == "table" and info.iconID or nil,
    desc = call("C_Spell.GetSpellDescription", spellId),
  }
end

-- El árbol completo de la clase. Se guarda aparte y solo se relee si cambia su hash.
local function CaptureTree(configId, treeId)
  ForeverArmoryDB.trees = ForeverArmoryDB.trees or {}
  local hash = call("C_Traits.GetTreeHash", treeId)
  local hashKey = type(hash) == "table" and table.concat(hash, ",") or tostring(hash)
  local cached = ForeverArmoryDB.trees[tostring(treeId)]
  if cached and cached.hash == hashKey and cached.locale == GetLocale() then return end

  local nodes = {}
  local ids = call("C_Traits.GetTreeNodes", treeId) or {}
  for _, nodeId in ipairs(ids) do
    local n = call("C_Traits.GetNodeInfo", configId, nodeId)
    if type(n) == "table" and n.ID and n.ID ~= 0 then
      local entries = {}
      for _, entryId in ipairs(n.entryIDs or {}) do
        local e = call("C_Traits.GetEntryInfo", configId, entryId)
        local def = e and e.definitionID and call("C_Traits.GetDefinitionInfo", e.definitionID)
        local spellId = def and (def.spellID or def.overriddenSpellID)
        local spell = SpellData(spellId) or {}
        entries[#entries + 1] = {
          id = entryId, maxRanks = e and e.maxRanks, type = e and e.type,
          spellId = spellId,
          name = (def and def.overrideName) or spell.name,
          icon = (def and def.overrideIcon) or spell.icon,
          desc = spell.desc,
        }
      end
      local edges = {}
      for _, edge in ipairs(n.visibleEdges or {}) do
        edges[#edges + 1] = { to = edge.targetNode, type = edge.type }
      end
      nodes[#nodes + 1] = {
        id = n.ID, x = n.posX, y = n.posY, type = n.type, maxRanks = n.maxRanks,
        subTreeId = n.subTreeID, visible = n.isVisible, edges = edges, entries = entries,
        conditions = n.conditionIDs,
      }
    end
  end

  local _, classFile, classId = UnitClass("player")
  ForeverArmoryDB.trees[tostring(treeId)] = {
    treeId = treeId, hash = hashKey, locale = GetLocale(),
    class = classFile, classId = classId, capturedAt = time(), nodes = nodes,
  }
end

local function CaptureTraitTalents()
  local configId = call("C_ClassTalents.GetActiveConfigID")
  if not configId then return nil end
  local config = call("C_Traits.GetConfigInfo", configId)
  if type(config) ~= "table" then return nil end

  local result = {
    system = "traits", configId = configId,
    importString = call("C_Traits.GenerateImportString", configId),
    trees = {},
  }
  local specIndex = call("C_SpecializationInfo.GetSpecialization") or call("GetSpecialization")
  if specIndex then
    local specId, specName, _, specIcon = call("GetSpecializationInfo", specIndex)
    if not specId then specId, specName, _, specIcon = call("C_SpecializationInfo.GetSpecializationInfo", specIndex) end
    result.spec = { index = specIndex, id = specId, name = specName, icon = specIcon }
  end

  for _, treeId in ipairs(config.treeIDs or {}) do
    CaptureTree(configId, treeId)
    local picked = {}
    for _, nodeId in ipairs(call("C_Traits.GetTreeNodes", treeId) or {}) do
      local n = call("C_Traits.GetNodeInfo", configId, nodeId)
      if type(n) == "table" and (clean(n.ranksPurchased) or 0) > 0 then
        picked[tostring(nodeId)] = {
          rank = clean(n.ranksPurchased),
          entry = n.activeEntry and clean(n.activeEntry.entryID) or nil,
        }
      end
    end
    local currency = {}
    for _, c in ipairs(call("C_Traits.GetTreeCurrencyInfo", configId, treeId, false) or {}) do
      currency[#currency + 1] = {
        id = clean(c.traitCurrencyID), spent = clean(c.spent),
        available = clean(c.quantity), max = clean(c.maxQuantity),
      }
    end
    result.trees[#result.trees + 1] = { treeId = treeId, nodes = picked, currency = currency }
  end
  return result
end

local function CaptureTalents()
  local traits = CaptureTraitTalents()
  if traits then return traits end
  local tabs = {}
  local n = call("GetNumTalentTabs")
  if not n then return tabs end
  for i = 1, n do
    -- Classic devuelve (name, icon, points, ...); otras versiones (id, name, desc, icon, points...)
    local a, b, c, d, e = call("GetTalentTabInfo", i)
    if type(a) == "string" then
      tabs[#tabs + 1] = { name = a, icon = b, points = c }
    elseif a then
      tabs[#tabs + 1] = { name = b, icon = d, points = e }
    end
  end
  return tabs
end

-- ---------------------------------------------------------------------------
-- Instantánea
-- ---------------------------------------------------------------------------

-- Los talentos solo se releen al entrar o cuando cambian (no en cada cambio de equipo).
local talentsCache, talentsDirty = nil, true
local function GetTalentsCached()
  if talentsDirty or not talentsCache then
    talentsCache = CaptureTalents()
    talentsDirty = false
  end
  return talentsCache
end
local function MarkTalentsDirty() talentsDirty = true end

-- En Forever los personajes tienen nombre y apellido (UnitFullName devuelve el
-- apellido donde otras versiones devuelven el reino) y el reino puede venir vacío.
local function CharKey()
  local first, second = call("UnitFullName", "player")
  first = first or UnitName("player") or "?"
  local realm = call("GetRealmName")
  if not realm or realm == "" then realm = call("GetNormalizedRealmName") end
  if not realm or realm == "" then realm = "Forever" end
  local surname = (second and second ~= "" and second ~= realm and second ~= realm:gsub("%s", "")) and second or nil
  local full = surname and (first .. " " .. surname) or first
  return realm .. "-" .. full, full, realm, first, surname
end

local function Snapshot(reason)
  local key, name, realm, firstName, surname = CharKey()
  local version, build, date, interface = call("GetBuildInfo")
  local className, classFile, classId = call("UnitClass", "player")
  local raceName, raceFile, raceId = call("UnitRace", "player")
  local guild, guildRank, guildRankIndex = call("GetGuildInfo", "player")

  local snap = {
    schema = SCHEMA,
    addonVersion = GetVersion(),
    capturedAt = time(),
    reason = reason,
    client = { version = version, build = build, date = date, interface = interface, locale = GetLocale() },
    name = name,
    -- Público por defecto; /farm privado lo oculta del buscador
    public = not (ForeverArmoryDB.private and ForeverArmoryDB.private[key]),
    firstName = firstName,
    surname = surname,
    realm = realm,
    guid = call("UnitGUID", "player"),
    level = call("UnitLevel", "player"),
    class = { name = className, file = classFile, id = classId },
    race = { name = raceName, file = raceFile, id = raceId },
    sex = call("UnitSex", "player"),
    faction = call("UnitFactionGroup", "player"),
    guild = guild and { name = guild, rank = guildRank, rankIndex = guildRankIndex } or nil,
    money = call("GetMoney"),
    xp = { cur = call("UnitXP", "player"), max = call("UnitXPMax", "player"), rested = call("GetXPExhaustion") },
    gear = CaptureGear(),
    stats = CaptureStats(),
    skills = CaptureSkills(),
    reputation = CaptureReputation(),
    talents = GetTalentsCached(),
  }

  -- Captura vacía (personaje aún sin cargar o ya descargado): no pisamos la buena.
  local hasGear = next(snap.gear) ~= nil
  if not hasGear and not (snap.stats.health and snap.stats.health > 0) then
    return ForeverArmoryDB.characters[key] or snap
  end

  -- Si el mismo personaje estaba guardado con otra clave (versiones anteriores), se quita.
  for k, other in pairs(ForeverArmoryDB.characters) do
    if k ~= key and other.guid and other.guid == snap.guid then ForeverArmoryDB.characters[k] = nil end
  end
  ForeverArmoryDB.characters[key] = snap
  ForeverArmoryDB.lastSaved = snap.capturedAt
  return snap
end

-- Muchos eventos llegan en ráfaga (cambiar un set entero): agrupamos.
local pending = false
local afterCombat = false
local function QueueSnapshot(reason)
  -- En combate muchos datos son secretos: esperamos a salir.
  if InCombat() then afterCombat = true; return end
  if pending then return end
  pending = true
  local after = resolve("C_Timer.After")
  if after then
    after(1.5, function() pending = false; Snapshot(reason) end)
  else
    pending = false
    Snapshot(reason)
  end
end

-- ---------------------------------------------------------------------------
-- Hermandad: lista de miembros (sin notas)
-- ---------------------------------------------------------------------------

local lastRoster = 0
local function CaptureRoster()
  if not (call("IsInGuild")) then return end
  local guild = call("GetGuildInfo", "player")
  local n = call("GetNumGuildMembers")
  if not guild or not n or n == 0 then return end
  local now = time()
  if now - lastRoster < 60 then return end
  lastRoster = now

  local members = {}
  for i = 1, n do
    local name, rankName, rankIndex, level, _, _, _, _, online, _, classFile = call("GetGuildRosterInfo", i)
    if name then
      members[#members + 1] = {
        name = name, rank = rankName, rankIndex = rankIndex, level = level,
        class = classFile, online = online and true or false,
      }
    end
  end
  ForeverArmoryDB.guilds = ForeverArmoryDB.guilds or {}
  local _, _, realm = CharKey()
  ForeverArmoryDB.guilds[realm .. "-" .. guild] = {
    name = guild, realm = realm, faction = call("UnitFactionGroup", "player"),
    capturedAt = now, members = members,
  }
end

local function RequestRoster()
  if not (call("IsInGuild")) then return end
  if resolve("C_GuildInfo.GuildRoster") then call("C_GuildInfo.GuildRoster") else call("GuildRoster") end
end

-- ---------------------------------------------------------------------------
-- Eventos
-- ---------------------------------------------------------------------------

local frame = CreateFrame("Frame")
local EVENTS = {
  "PLAYER_LOGIN", "PLAYER_LOGOUT", "PLAYER_EQUIPMENT_CHANGED", "PLAYER_LEVEL_UP",
  "SKILL_LINES_CHANGED", "CHARACTER_POINTS_CHANGED", "PLAYER_MONEY",
  "TRAIT_CONFIG_UPDATED", "PLAYER_TALENT_UPDATE", "ACTIVE_PLAYER_SPECIALIZATION_CHANGED",
  "PLAYER_REGEN_ENABLED", "GUILD_ROSTER_UPDATE", "PLAYER_GUILD_UPDATE",
}
local TALENT_EVENTS = {
  CHARACTER_POINTS_CHANGED = true, TRAIT_CONFIG_UPDATED = true,
  PLAYER_TALENT_UPDATE = true, ACTIVE_PLAYER_SPECIALIZATION_CHANGED = true, PLAYER_LEVEL_UP = true,
}
for _, ev in ipairs(EVENTS) do
  pcall(frame.RegisterEvent, frame, ev)
end

frame:SetScript("OnEvent", function(_, event)
  if event == "PLAYER_LOGIN" then
    ForeverArmoryDB = ForeverArmoryDB or {}
    ForeverArmoryDB.schema = SCHEMA
    ForeverArmoryDB.characters = ForeverArmoryDB.characters or {}
    -- Limpia capturas antiguas guardadas sin reino (versión 0.1.0)
    for key in pairs(ForeverArmoryDB.characters) do
      if key:sub(1, 1) == "-" then ForeverArmoryDB.characters[key] = nil end
    end
    local after = resolve("C_Timer.After")
    -- Aviso único por personaje: el perfil es público por defecto
    ForeverArmoryDB.noticed = ForeverArmoryDB.noticed or {}
    local function Notice()
      local key = CharKey()
      if key and not ForeverArmoryDB.noticed[key] and not (ForeverArmoryDB.private and ForeverArmoryDB.private[key]) then
        ForeverArmoryDB.noticed[key] = true
        Print("Tu personaje es visible en |cffc5ad7farmory.bahiga.es|r (sin el oro). Escribe /farm privado para ocultarlo.")
      end
    end
    if after then
      after(10, Notice)
      after(4, function() QueueSnapshot("login") end)
      after(8, RequestRoster)
    else
      QueueSnapshot("login")
    end
    Print("cargado (" .. GetVersion() .. "). Escribe /farm para ver los comandos.")
  elseif event == "PLAYER_LOGOUT" then
    -- Al salir, el juego ya ha descargado el personaje y todo vale 0:
    -- nos quedamos con la última captura buena (WoW escribe el archivo igualmente).
  elseif event == "GUILD_ROSTER_UPDATE" then
    if not InCombat() then CaptureRoster() end
  elseif event == "PLAYER_GUILD_UPDATE" then
    RequestRoster()
    QueueSnapshot(event)
  elseif event == "PLAYER_REGEN_ENABLED" then
    if afterCombat then afterCombat = false; QueueSnapshot("combat_end") end
  else
    if TALENT_EVENTS[event] then MarkTalentsDirty() end
    QueueSnapshot(event)
  end
end)

-- ---------------------------------------------------------------------------
-- Pruebas de API (/farm api)
-- ---------------------------------------------------------------------------

local API_CHECKS = {
  { "GetInventoryItemLink", true }, { "GetInventoryItemID", false },
  { "GetInventoryItemQuality", false }, { "GetInventoryItemDurability", false },
  { "GetItemInfo", false }, { "C_Item.GetItemInfo", false }, { "C_Item.GetDetailedItemLevelInfo", false },
  { "GetItemStats", false }, { "C_Item.GetItemStats", false }, { "GetInventoryItemTexture", false },
  { "ReloadUI", false }, { "GetGuildRosterInfo", false }, { "GetNumGuildMembers", false },
  { "C_GuildInfo.GuildRoster", false },
  { "GetDetailedItemLevelInfo", false },
  { "UnitStat", true }, { "UnitArmor", true }, { "UnitAttackPower", false },
  { "UnitRangedAttackPower", false }, { "UnitDamage", false }, { "UnitAttackSpeed", false },
  { "GetCritChance", false }, { "GetRangedCritChance", false }, { "GetSpellCritChance", false },
  { "GetDodgeChance", false }, { "GetParryChance", false }, { "GetBlockChance", false },
  { "GetHitModifier", false }, { "GetSpellHitModifier", false },
  { "GetSpellBonusDamage", false }, { "GetSpellBonusHealing", false }, { "GetManaRegen", false },
  { "UnitResistance", false },
  { "GetNumSkillLines", false }, { "GetSkillLineInfo", false },
  { "GetNumTalentTabs", false }, { "GetTalentTabInfo", false },
  { "C_Timer.After", false }, { "C_AddOns.GetAddOnMetadata", false }, { "GetAddOnMetadata", false },
  { "C_Container.GetContainerNumSlots", false }, { "GetContainerNumSlots", false },
}

local function RunApiTest()
  local _, build, _, interface = call("GetBuildInfo")
  Print("cliente " .. tostring(call("GetBuildInfo")) .. " build " .. tostring(build)
    .. " | Interface: |cff00ff00" .. tostring(interface) .. "|r (pon este número en el .toc)")

  local ok, missing, critical = 0, {}, false
  for _, c in ipairs(API_CHECKS) do
    if type(resolve(c[1])) == "function" then
      ok = ok + 1
    else
      missing[#missing + 1] = (c[2] and "|cffff4040" or "|cffaaaaaa") .. c[1] .. "|r"
      if c[2] then critical = true end
    end
  end
  Print(ok .. "/" .. #API_CHECKS .. " funciones disponibles.")
  if #missing > 0 then Print("Faltan: " .. table.concat(missing, ", ")) end

  -- Pruebas reales con datos
  local link = call("GetInventoryItemLink", "player", 5) or call("GetInventoryItemLink", "player", 16)
  Print("Enlace de prueba: " .. (link or "|cffff4040ninguno (¿pecho y arma vacíos?)|r"))
  if link then
    local itemString = ParseItemString(link)
    Print("itemString: " .. tostring(itemString))
  end
  local _, str = call("UnitStat", "player", 1)
  local _, armor = call("UnitArmor", "player")
  Print("Fuerza: " .. tostring(str) .. " | Armadura: " .. tostring(armor)
    .. " | Crítico: " .. tostring(round(call("GetCritChance"))))
  if link then
    local slot = call("GetInventoryItemLink", "player", 5) and 5 or 16
    local info = ItemDetails(link, slot)
    local lines = ScanTooltip(slot)
    local nstats = 0
    for _ in pairs(info.stats or {}) do nstats = nstats + 1 end
    Print("Datos del objeto: icono " .. tostring(info.icon) .. " | estadísticas " .. nstats
      .. " | líneas de tooltip " .. (lines and #lines or "|cffff4040error|r"))
    if lines and lines[2] then Print("Tooltip línea 2: " .. tostring(lines[2].l)) end
  end
  local skills = CaptureSkills()
  local t = CaptureTalents() or {}
  local picked, treeNodes = 0, 0
  for _, tree in ipairs(t.trees or {}) do
    for _ in pairs(tree.nodes or {}) do picked = picked + 1 end
    local def = ForeverArmoryDB.trees and ForeverArmoryDB.trees[tostring(tree.treeId)]
    treeNodes = treeNodes + (def and #def.nodes or 0)
  end
  Print("Habilidades leídas: " .. #skills .. " | Talentos: " .. tostring(t.system or "clásico")
    .. ", " .. picked .. " nodos elegidos de " .. treeNodes .. " | Especialización: " .. tostring(t.spec and t.spec.name))

  if critical then
    Print("|cffff4040Falta algo imprescindible. Pásame esta salida.|r")
  else
    Print("|cff00ff00Lo imprescindible funciona.|r Haz /farm save y luego /reload para escribir el archivo.")
  end
end

-- Busca en el cliente las funciones de talentos, habilidades y profesiones
-- y las guarda en ForeverArmoryDB.probe para revisarlas fuera del juego.
local PROBE_PATTERNS = { "talent", "trait", "skill", "profession", "spec", "tradeskill", "glyph", "rune", "engraving" }

local function Probe()
  local found = {}
  local function matches(name)
    local low = name:lower()
    for _, p in ipairs(PROBE_PATTERNS) do
      if low:find(p, 1, true) then return true end
    end
    return false
  end
  for k, v in pairs(_G) do
    if type(k) == "string" then
      if type(v) == "function" and matches(k) then
        found[#found + 1] = k
      elseif type(v) == "table" and k:sub(1, 2) == "C_" then
        local nsMatch = matches(k)
        for kk, vv in pairs(v) do
          if type(kk) == "string" and type(vv) == "function" and (nsMatch or matches(kk)) then
            found[#found + 1] = k .. "." .. kk
          end
        end
      end
    end
  end
  table.sort(found)

  -- Llamadas de prueba con lo más probable
  local samples = {}
  local function sample(label, ...)
    local r = pack(pcall(...))
    local out = {}
    for i = 2, r.n do out[#out + 1] = tostring(r[i]) end
    samples[#samples + 1] = label .. " => " .. (r[1] and table.concat(out, ", ") or ("ERROR " .. tostring(r[2])))
  end
  local function try2(path, ...)
    local fn = resolve(path)
    if type(fn) == "function" then sample(path, fn, ...) end
  end
  try2("GetProfessions")
  try2("GetSpecialization")
  try2("GetNumSpecializations")
  try2("C_ClassTalents.GetActiveConfigID")
  try2("C_SpecializationInfo.GetSpecialization")
  try2("C_SpecializationInfo.GetNumSpecializationsForClassID", select(3, UnitClass("player")))
  try2("GetUnspentTalentPoints")
  try2("UnitCharacterPoints", "player")
  local configId = call("C_ClassTalents.GetActiveConfigID")
  if configId then
    try2("C_Traits.GetConfigInfo", configId)
  end

  ForeverArmoryDB.probe = { at = time(), functions = found, samples = samples }
  Print(#found .. " funciones encontradas y " .. #samples .. " pruebas guardadas. Haz /reload para escribirlas en disco.")
end

-- ---------------------------------------------------------------------------
-- Comandos
-- ---------------------------------------------------------------------------

local QUALITY_COLOR = { [0] = "9d9d9d", "ffffff", "1eff00", "0070dd", "a335ee", "ff8000", "e6cc80", "00ccff" }

local function DumpGear()
  local snap = Snapshot("manual")
  local count = 0
  for slot = 0, 19 do
    local it = snap.gear[tostring(slot)]
    if it then
      count = count + 1
      Print(string.format("%s: %s (id %s, ilvl %s, enchant %s)",
        it.slotName, it.link, tostring(it.itemId), tostring(it.itemLevel or "?"), tostring(it.enchantId)))
    end
  end
  Print(count .. " piezas equipadas.")
end

local function DumpStats()
  local s = Snapshot("manual").stats
  local p = s.primary
  local function v(k) return p[k] and p[k].total or "-" end
  local function f(x) if x == nil then return "-" end return tostring(x) end
  Print(string.format("FUE %s | AGI %s | AGU %s | INT %s | ESP %s", v("STR"), v("AGI"), v("STA"), v("INT"), v("SPI")))
  Print(string.format("Vida %s | Armadura %s | PA %s | PA dist. %s",
    f(s.health), f(s.armor.total), f(s.attackPower), f(s.rangedAttackPower)))
  Print(string.format("Crít %s%% | Esquivar %s%% | Parar %s%% | Bloquear %s%% | Golpe %s",
    f(s.crit), f(s.dodge), f(s.parry), f(s.block), f(s.hit)))
end

local function Status()
  local n = 0
  for _ in pairs(ForeverArmoryDB.characters) do n = n + 1 end
  local last = ForeverArmoryDB.lastSaved and date("%d/%m %H:%M:%S", ForeverArmoryDB.lastSaved) or "nunca"
  local key = CharKey()
  local pub = not (ForeverArmoryDB.private and ForeverArmoryDB.private[key])
  Print("versión " .. GetVersion() .. " | personajes guardados: " .. n .. " | última captura: " .. last
    .. " | perfil: " .. (pub and "|cff1eff00público|r" or "privado"))
  Print("Recuerda: el archivo solo se escribe en disco al hacer /reload o salir.")
end

SLASH_FOREVERARMORY1 = "/farm"
SLASH_FOREVERARMORY2 = "/foreverarmory"
SlashCmdList["FOREVERARMORY"] = function(msg)
  local cmd = (msg or ""):lower():match("^(%S*)")
  if cmd == "api" then
    RunApiTest()
  elseif cmd == "dump" or cmd == "equipo" then
    DumpGear()
  elseif cmd == "stats" then
    DumpStats()
  elseif cmd == "publico" or cmd == "público" or cmd == "privado" then
    local key, name = CharKey()
    ForeverArmoryDB.private = ForeverArmoryDB.private or {}
    local hide = cmd == "privado"
    ForeverArmoryDB.private[key] = hide or nil
    if hide then
      Print(name .. " ahora es |cffff4040privado|r: no sale en el buscador; solo lo ve quien tenga tu enlace y tu hermandad. Haz /farm sync para aplicarlo.")
    else
      Print(name .. " ahora es |cff1eff00público|r: aparece en el buscador de armory.bahiga.es. Haz /farm sync para aplicarlo.")
    end
  elseif cmd == "probe" then
    Probe()
  elseif (cmd == "sync" or cmd == "save") and InCombat() then
    Print("Espera a salir de combate: en combate el juego oculta parte de los datos.")
  elseif cmd == "sync" then
    MarkTalentsDirty()
    lastRoster = 0
    CaptureRoster()
    Snapshot("sync")
    local reload = resolve("ReloadUI") or resolve("C_UI.Reload")
    if reload then
      Print("Sincronizando: recargando la interfaz para escribir los datos...")
      reload()
    else
      Print("No puedo recargar desde aquí. Escribe /reload.")
    end
  elseif cmd == "save" then
    Snapshot("manual")
    Print("Instantánea guardada. Haz /reload para escribirla en disco.")
  elseif cmd == "status" then
    Status()
  elseif cmd == "reset" then
    ForeverArmoryDB.characters = {}
    Print("Datos borrados.")
  else
    Print("comandos:")
    Print("  /farm sync - guarda y recarga para que el uploader lo suba ya")
    Print("  /farm privado | /farm publico - oculta o muestra este personaje en el buscador de la web")
    Print("  /farm api  - comprueba qué funciones tiene el cliente")
    Print("  /farm dump - lista tu equipo")
    Print("  /farm stats - muestra tus estadísticas")
    Print("  /farm save - fuerza una captura (luego /reload)")
    Print("  /farm status - estado del addon")
    Print("  /farm reset - borra los datos guardados")
  end
end
