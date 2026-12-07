<?php

namespace App\Services;

use App\Models\BnetCharacter;
use Illuminate\Support\Arr;

// Lee un personaje de Forever de la API de Battle.net y lo convierte al mismo
// formato que las capturas del addon, para que la web lo pinte igual.
class BnetImporter
{
    private const CLASSES = [1 => 'WARRIOR', 2 => 'PALADIN', 3 => 'HUNTER', 4 => 'ROGUE', 5 => 'PRIEST',
        6 => 'DEATHKNIGHT', 7 => 'SHAMAN', 8 => 'MAGE', 9 => 'WARLOCK', 11 => 'DRUID'];

    private const SLOTS = ['HEAD' => 1, 'NECK' => 2, 'SHOULDER' => 3, 'SHIRT' => 4, 'CHEST' => 5, 'WAIST' => 6,
        'LEGS' => 7, 'FEET' => 8, 'WRIST' => 9, 'HANDS' => 10, 'FINGER_1' => 11, 'FINGER_2' => 12,
        'TRINKET_1' => 13, 'TRINKET_2' => 14, 'BACK' => 15, 'MAIN_HAND' => 16, 'OFF_HAND' => 17,
        'RANGED' => 18, 'TABARD' => 19];

    private const QUALITY = ['POOR' => 0, 'COMMON' => 1, 'UNCOMMON' => 2, 'RARE' => 3, 'EPIC' => 4,
        'LEGENDARY' => 5, 'ARTIFACT' => 6, 'HEIRLOOM' => 7];

    private const QCOLOR = [0 => '9d9d9d', 1 => 'ffffff', 2 => '1eff00', 3 => '0070dd', 4 => 'a335ee', 5 => 'ff8000', 6 => 'e6cc80', 7 => '00ccff'];

    // La API devuelve las profesiones en inglés: nombre en español e icono
    private const PROFS = [
        164 => ['Herrería', 'trade_blacksmithing'], 165 => ['Peletería', 'trade_leatherworking'],
        171 => ['Alquimia', 'trade_alchemy'], 182 => ['Herboristería', 'spell_nature_naturetouchgrow'],
        185 => ['Cocina', 'inv_misc_food_15'], 186 => ['Minería', 'trade_mining'],
        197 => ['Sastrería', 'trade_tailoring'], 202 => ['Ingeniería', 'trade_engineering'],
        333 => ['Encantamiento', 'trade_engraving'], 356 => ['Pesca', 'trade_fishing'],
        393 => ['Desollar', 'inv_misc_pelt_wolf_01'], 129 => ['Primeros auxilios', 'spell_holy_sealofsacrifice'],
        755 => ['Joyería', 'inv_misc_gem_01'], 773 => ['Inscripción', 'inv_inscription_tradeskill01'],
    ];

    public function __construct(private Battlenet $bnet, private Wowhead $wowhead) {}

    /** Devuelve null si el personaje no existe en Battle.net */
    public function import(string $region, string $slug): ?BnetCharacter
    {
        $api = $this->bnet->region($region);
        $base = '/profile/wow/character/'.rawurlencode($slug);
        $r = $api->many([
            'profile' => $base,
            'equipment' => "{$base}/equipment",
            'statistics' => "{$base}/statistics",
            'specializations' => "{$base}/specializations",
            'professions' => "{$base}/professions",
            'reputations' => "{$base}/reputations",
            'media' => "{$base}/character-media",
        ]);

        $p = $r['profile']['data'] ?? null;
        if (! $p) {
            return null;
        }

        $gear = $this->gear($r['equipment']['data']['equipped_items'] ?? []);
        $talents = $this->talents($r['specializations']['data'] ?? [], $region);
        $ilvls = array_filter(array_map(fn ($g) => in_array($g['slot'], [4, 19], true) ? null : ($g['itemLevel'] ?? null), $gear));
        $avg = $ilvls ? round(array_sum($ilvls) / count($ilvls), 1) : null;

        $name = trim(($p['name'] ?? '').' '.($p['surname'] ?? ''));
        $classId = Arr::get($p, 'character_class.id');
        $data = [
            'source' => 'bnet',
            'v' => 2,
            'name' => $name,
            'realm' => 'Forever',
            'level' => $p['level'] ?? null,
            'class' => ['id' => $classId, 'file' => self::CLASSES[$classId] ?? null, 'name' => Arr::get($p, 'character_class.name')],
            'race' => ['id' => Arr::get($p, 'race.id'), 'name' => Arr::get($p, 'race.name')],
            'faction' => Arr::get($p, 'faction.type'),
            'sex' => Arr::get($p, 'gender.type'),
            'ruleset' => Arr::get($p, 'ruleset.name'),
            'guild' => isset($p['guild']) ? ['name' => $p['guild']['name'], 'slug' => $p['guild']['slug'] ?? null] : null,
            'lastLogin' => isset($p['last_login_timestamp']) ? intdiv((int) $p['last_login_timestamp'], 1000) : null,
            'capturedAt' => time(),
            'gear' => $gear,
            'stats' => $this->stats($r['statistics']['data'] ?? []),
            'skills' => $this->professions($r['professions']['data'] ?? []),
            'reputation' => $this->reputations($r['reputations']['data']['reputations'] ?? []),
            'talentsApi' => $talents,
            'media' => array_column($r['media']['data']['assets'] ?? [], 'value', 'key') ?: null,
        ];

        $c = BnetCharacter::firstOrNew(['region' => $region, 'slug' => $slug]);
        $c->fill([
            'bnet_id' => $p['id'] ?? null,
            'name' => $name,
            'level' => $data['level'],
            'class_file' => $data['class']['file'],
            'class_name' => $data['class']['name'],
            'race_name' => $data['race']['name'],
            'guild_slug' => $data['guild']['slug'] ?? null,
            'guild_name' => $data['guild']['name'] ?? null,
            'avg_item_level' => $avg,
            'data' => $data,
            'fetched_at' => time(),
        ])->save();

        // Un punto al día para la evolución (el último del día manda)
        \Illuminate\Support\Facades\DB::table('bnet_history')->upsert(
            [['bnet_character_id' => $c->id, 'day' => date('Y-m-d'), 'item_level' => $avg, 'level' => $data['level']]],
            ['bnet_character_id', 'day'], ['item_level', 'level'],
        );

        return $c;
    }

    private function gear(array $items): array
    {
        $wh = $this->wowhead->items(array_map(fn ($i) => Arr::get($i, 'item.id'), $items));
        $gear = [];
        foreach ($items as $i) {
            $slot = self::SLOTS[Arr::get($i, 'slot.type')] ?? null;
            $id = (int) Arr::get($i, 'item.id');
            if (! $slot || ! $id) {
                continue;
            }
            $q = self::QUALITY[Arr::get($i, 'quality.type')] ?? 1;
            $w = $wh[$id] ?? [];
            $gear[$slot] = [
                'slot' => $slot,
                'itemId' => $id,
                'name' => $i['name'] ?? '?',
                'quality' => $q,
                'itemLevel' => $w['level'] ?? null,
                'info' => [
                    'icon' => $w['icon'] ?? null,
                    'type' => Arr::get($i, 'item_class.name'),
                    'subType' => Arr::get($i, 'item_subclass.name'),
                    'sellPrice' => Arr::get($i, 'sell_price.value'),
                ],
                'durability' => isset($i['durability']) ? ['cur' => null, 'max' => null, 'text' => $i['durability']['display_string'] ?? null] : null,
                'tooltip' => $this->tooltip($i, $q, $w['level'] ?? null),
            ];
        }
        ksort($gear);

        return $gear;
    }

    // Líneas de tooltip como las del juego (mismo formato que el addon)
    private function tooltip(array $i, int $q, ?int $level): array
    {
        $hex = fn ($c) => $c ? sprintf('%02x%02x%02x', $c['r'] ?? 255, $c['g'] ?? 255, $c['b'] ?? 255) : 'ffffff';
        $t = [['l' => $i['name'] ?? '?', 'lc' => self::QCOLOR[$q] ?? 'ffffff']];
        if ($level) {
            $t[] = ['l' => "Nivel de objeto {$level}", 'lc' => 'ffd100'];
        }
        if ($b = Arr::get($i, 'binding.name')) {
            $t[] = ['l' => $b, 'lc' => 'ffffff'];
        }
        if ($u = $i['unique_equipped'] ?? null) {
            $t[] = ['l' => $u, 'lc' => 'ffffff'];
        }
        $inv = Arr::get($i, 'inventory_type.name');
        $sub = empty($i['is_subclass_hidden']) ? Arr::get($i, 'item_subclass.name') : null;
        if ($inv || $sub) {
            $t[] = array_filter(['l' => $inv ?? '', 'lc' => 'ffffff', 'r' => $sub, 'rc' => $sub ? 'ffffff' : null]);
        }
        if ($w = $i['weapon'] ?? null) {
            $t[] = array_filter(['l' => Arr::get($w, 'damage.display_string'), 'lc' => 'ffffff', 'r' => Arr::get($w, 'attack_speed.display_string'), 'rc' => 'ffffff']);
            if ($dps = Arr::get($w, 'dps.display_string')) {
                $t[] = ['l' => $dps, 'lc' => 'ffffff'];
            }
        }
        if ($a = Arr::get($i, 'armor.display')) {
            $t[] = ['l' => $a['display_string'], 'lc' => $hex($a['color'] ?? null)];
        }
        if ($sb = Arr::get($i, 'shield_block.display')) {
            $t[] = ['l' => $sb['display_string'], 'lc' => $hex($sb['color'] ?? null)];
        }
        foreach ($i['stats'] ?? [] as $s) {
            // Las bonificaciones de "Equipar" vienen como estadística con color verde
            $line = Arr::get($s, 'display.display_string');
            if ($line) {
                $t[] = ['l' => $line, 'lc' => $hex(Arr::get($s, 'display.color'))];
            }
        }
        foreach ($i['enchantments'] ?? [] as $e) {
            if (! empty($e['display_string'])) {
                $t[] = ['l' => $e['display_string'], 'lc' => '1eff00'];
            }
        }
        foreach ($i['spells'] ?? [] as $sp) {
            if (! empty($sp['description'])) {
                $t[] = ['l' => $sp['description'], 'lc' => '1eff00'];
            }
        }
        if ($set = $i['set'] ?? null) {
            $t[] = ['l' => Arr::get($set, 'display_string', Arr::get($set, 'item_set.name', '')), 'lc' => 'ffd100'];
        }
        if ($d = Arr::get($i, 'durability.display_string')) {
            $t[] = ['l' => $d, 'lc' => 'ffffff'];
        }
        if ($cls = Arr::get($i, 'requirements.playable_classes.display_string')) {
            $t[] = ['l' => $cls, 'lc' => 'ffffff'];
        }
        if ($lv = Arr::get($i, 'requirements.level.display_string')) {
            $t[] = ['l' => $lv, 'lc' => 'ffffff'];
        }
        if ($desc = $i['description'] ?? null) {
            $t[] = ['l' => '"'.$desc.'"', 'lc' => 'ffd100'];
        }
        if ($price = Arr::get($i, 'sell_price.value')) {
            $g = intdiv($price, 10000);
            $s = intdiv($price % 10000, 100);
            $c = $price % 100;
            $txt = 'Precio de venta: '
                .($g ? "{$g}|A:coin-gold:14:14:2:0|a " : '')
                .($s ? "{$s}|A:coin-silver:14:14:2:0|a " : '')
                .($c ? "{$c}|A:coin-copper:14:14:2:0|a" : '');
            $t[] = ['l' => trim($txt), 'lc' => 'ffffff'];
        }

        return array_values($t);
    }

    private function stats(array $s): array
    {
        if (! $s) {
            return [];
        }
        $prim = fn ($k) => isset($s[$k]) ? ['base' => $s[$k]['base'], 'total' => $s[$k]['effective'], 'pos' => max(0, $s[$k]['effective'] - $s[$k]['base']), 'neg' => 0] : null;
        $schools = fn ($v) => array_fill_keys(['FIRE', 'NATURE', 'ARCANE', 'HOLY', 'FROST', 'SHADOW'], $v);
        $power = [0 => 'MANA', 1 => 'RAGE', 2 => 'FOCUS', 3 => 'ENERGY'][Arr::get($s, 'power_type.id')] ?? 'MANA';

        return array_filter([
            'health' => $s['health'] ?? null,
            'power' => $s['power'] ?? null,
            'powerType' => $power,
            'primary' => array_filter(['STR' => $prim('strength'), 'AGI' => $prim('agility'), 'STA' => $prim('stamina'), 'INT' => $prim('intellect'), 'SPI' => $prim('spirit')]),
            'armor' => ['base' => Arr::get($s, 'armor.base'), 'total' => Arr::get($s, 'armor.effective')],
            'attackPower' => $s['attack_power'] ?? null,
            'rangedAttackPower' => $s['ranged_attack_power'] ?? null,
            'damage' => ['min' => round((float) ($s['main_hand_damage_min'] ?? 0)), 'max' => round((float) ($s['main_hand_damage_max'] ?? 0))],
            'attackSpeed' => ['main' => $s['main_hand_speed'] ?? null],
            'crit' => round((float) Arr::get($s, 'melee_crit.value', 0), 2),
            'rangedCrit' => round((float) Arr::get($s, 'ranged_crit.value', 0), 2),
            'hit' => Arr::get($s, 'melee_hit.value'),
            'spellHit' => Arr::get($s, 'spell_hit.value'),
            'dodge' => round((float) Arr::get($s, 'dodge.value', 0), 2),
            'parry' => round((float) Arr::get($s, 'parry.value', 0), 2),
            'block' => round((float) Arr::get($s, 'block.value', 0), 2),
            'spellPower' => $schools($s['spell_power'] ?? 0),
            'spellCrit' => $schools(round((float) Arr::get($s, 'spell_crit.value', 0), 2)),
            'healing' => $s['spell_healing'] ?? null,
            'manaRegen' => $s['mana_regen'] ?? null,
            'resist' => [
                'FIRE' => Arr::get($s, 'fire_resistance.effective'), 'NATURE' => Arr::get($s, 'nature_resistance.effective'),
                'FROST' => Arr::get($s, 'frost_resistance.effective'), 'SHADOW' => Arr::get($s, 'shadow_resistance.effective'),
                'ARCANE' => Arr::get($s, 'arcane_resistance.effective'), 'HOLY' => 0,
            ],
        ], fn ($v) => $v !== null);
    }

    private function professions(array $p): array
    {
        $out = [];
        foreach (['primary' => 'primaries', 'secondary' => 'secondaries'] as $group => $key) {
            foreach ($p[$key] ?? [] as $x) {
                $id = Arr::get($x, 'profession.id');
                $tier = $x['tiers'][0] ?? [];
                $out[] = [
                    'skillLine' => $id,
                    'profession' => true,
                    'group' => $group,
                    'name' => self::PROFS[$id][0] ?? Arr::get($x, 'profession.name'),
                    'icon' => self::PROFS[$id][1] ?? null,
                    'rank' => $tier['skill_points'] ?? $x['skill_points'] ?? 0,
                    'maxRank' => $tier['max_skill_points'] ?? $x['max_skill_points'] ?? 0,
                ];
            }
        }

        return $out;
    }

    private function reputations(array $reps): array
    {
        return array_values(array_map(fn ($r) => [
            'id' => Arr::get($r, 'faction.id'),
            'name' => Arr::get($r, 'faction.name'),
            'standing' => (int) Arr::get($r, 'standing.tier', 3) + 1,
            'label' => Arr::get($r, 'standing.name'),
            'min' => 0,
            'max' => Arr::get($r, 'standing.max'),
            'value' => Arr::get($r, 'standing.value'),
        ], $reps));
    }

    private function talents(array $d, string $region): ?array
    {
        $groups = $d['specialization_groups'] ?? [];
        if (! $groups) {
            return null;
        }
        $active = collect($groups)->firstWhere('is_active', true) ?? $groups[0];

        // Rangos elegidos por id de talento
        $picked = [];
        $points = [];
        foreach ($active['specializations'] ?? [] as $s) {
            $sid = Arr::get($s, 'specialization.id');
            foreach ($s['talents'] ?? [] as $t) {
                $picked[Arr::get($t, 'talent.id')] = $t['talent_rank'] ?? 0;
                $points[$sid] = ($points[$sid] ?? 0) + ($t['talent_rank'] ?? 0);
            }
        }

        // Árboles de la clase (los tres) desde la API de datos, en caché una semana
        $firstSpec = Arr::get($active, 'specializations.0.specialization.id');
        $specs = $this->classTrees($region, $firstSpec);
        if (! $specs) {
            return null;
        }

        $spellIds = [];
        foreach ($specs as $sp) {
            foreach ($sp['nodes'] as $n) {
                $spellIds[] = $n['spellId'];
            }
        }
        $icons = $this->wowhead->spells($spellIds);

        $out = [];
        foreach ($specs as $sp) {
            $nodes = array_map(function ($n) use ($picked, $icons) {
                $rank = $picked[$n['talentId']] ?? 0;
                $n['rank'] = $rank;
                $n['icon'] = $icons[$n['spellId']]['icon'] ?? null;
                $n['desc'] = $n['descs'][max(0, $rank - 1)] ?? ($n['descs'][0] ?? null);
                unset($n['descs']);

                return $n;
            }, $sp['nodes']);
            $out[] = ['id' => $sp['id'], 'name' => $sp['name'], 'points' => $points[$sp['id']] ?? array_sum(array_column($nodes, 'rank')), 'nodes' => $nodes];
        }
        $main = collect($out)->sortByDesc('points')->first();

        return ['spec' => $main['name'] ?? null, 'specs' => $out, 'dual' => count($groups) > 1];
    }

    private function classTrees(string $region, ?int $specId): array
    {
        if (! $specId) {
            return [];
        }
        $api = $this->bnet->region($region);
        $index = \Illuminate\Support\Facades\Cache::remember("bnet:tt:index:{$region}", 604800, function () use ($api) {
            $r = $api->get('/data/wow/talent-tree/index', 'static');
            $list = [];
            foreach ($r['data']['spec_talent_trees'] ?? [] as $t) {
                if (preg_match('#talent-tree/(\d+)/playable-specialization/(\d+)#', $t['key']['href'] ?? '', $m)) {
                    $list[] = ['tree' => (int) $m[1], 'spec' => (int) $m[2], 'name' => $t['name'] ?? null];
                }
            }

            return $list ?: null;
        }) ?? [];
        $mine = collect($index)->firstWhere('spec', $specId);
        if (! $mine) {
            return [];
        }
        $specs = collect($index)->where('tree', $mine['tree'])->sortBy('spec')->values();

        return $specs->map(function ($sp) use ($api, $region) {
            $def = \Illuminate\Support\Facades\Cache::remember("bnet:tt:{$region}:{$sp['tree']}:{$sp['spec']}", 604800, function () use ($api, $sp) {
                $r = $api->get("/data/wow/talent-tree/{$sp['tree']}/playable-specialization/{$sp['spec']}", 'static');

                return $r['data'] ?: null;
            });
            $nodes = array_map(fn ($n) => [
                'id' => $n['id'],
                'row' => $n['display_row'] ?? 1,
                'col' => $n['display_col'] ?? 1,
                'max' => count($n['ranks'] ?? []) ?: 1,
                'unlocks' => $n['unlocks'] ?? [],
                'talentId' => Arr::get($n, 'ranks.0.tooltip.talent.id'),
                'name' => Arr::get($n, 'ranks.0.tooltip.talent.name'),
                'spellId' => Arr::get($n, 'ranks.0.tooltip.spell_tooltip.spell.id'),
                'descs' => array_map(fn ($r) => Arr::get($r, 'tooltip.spell_tooltip.description'), $n['ranks'] ?? []),
            ], $def['spec_talent_nodes'] ?? []);

            return ['id' => $sp['spec'], 'name' => $def['playable_specialization']['name'] ?? $sp['name'], 'nodes' => $nodes];
        })->filter(fn ($sp) => $sp['nodes'])->values()->all();
    }
}
