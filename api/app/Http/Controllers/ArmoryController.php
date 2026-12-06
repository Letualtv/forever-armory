<?php

namespace App\Http\Controllers;

use App\Models\Character;
use App\Models\Guild;
use App\Models\ItemTooltip;
use App\Models\Owner;
use Illuminate\Http\JsonResponse;

class ArmoryController extends Controller
{
    public function index(string $publicId): JsonResponse
    {
        $owner = Owner::where('public_id', $publicId)->firstOrFail();

        return response()->json([
            'publicId' => $owner->public_id,
            'characters' => $owner->characters()->orderByDesc('level')->orderBy('name')->get()
                ->map(fn (Character $c) => $c->summary())->values(),
        ]);
    }

    public function show(string $publicId, string $realm, string $name): JsonResponse
    {
        $character = $this->character($publicId, $realm, $name);
        $payload = $character->current;
        abort_if(! $payload, 404);

        $payload['gear'] = $this->fillTooltips($payload['gear'] ?? []);

        return response()->json([
            'character' => $character->summary(),
            'snapshot' => $payload,
        ]);
    }

    public function history(string $publicId, string $realm, string $name): JsonResponse
    {
        $character = $this->character($publicId, $realm, $name);

        return response()->json([
            'character' => $character->summary(),
            'history' => $character->snapshots()->orderBy('captured_at')
                ->selectRaw('captured_at, level, money, payload is not null as changed')
                ->get()
                ->map(fn ($s) => [
                    'capturedAt' => $s->captured_at,
                    'level' => $s->level,
                    'money' => $s->money,
                    'changed' => (bool) $s->changed,
                ]),
        ]);
    }

    // Miembros de la hermandad del personaje: la lista del juego cruzada con quienes usan el addon.
    // Solo la ve quien tiene un personaje en esa hermandad.
    public function guild(string $publicId, string $realm, string $name): JsonResponse
    {
        $character = $this->character($publicId, $realm, $name);
        $guild = $character->guild;
        abort_if(! $guild, 404);

        $withAddon = $guild->characters()->get()->keyBy(fn (Character $c) => Guild::normalizeName($c->name));
        $roster = collect($guild->roster ?? []);

        $members = $roster->map(function ($m) use ($withAddon) {
            $c = $withAddon->pull(Guild::normalizeName($m['name']));

            return $this->member($m, $c);
        });

        // Usuarios del addon que aún no salen en la lista del juego
        foreach ($withAddon as $c) {
            $members->push($this->member(null, $c));
        }

        $members = $members
            ->sortBy([['rankIndex', 'asc'], ['level', 'desc'], ['name', 'asc']])
            ->values();

        return response()->json([
            'guild' => [
                'name' => $guild->name,
                'faction' => $guild->faction,
                'rosterAt' => $guild->roster_at,
                'members' => $members->count(),
                'withAddon' => $members->where('addon', true)->count(),
            ],
            'members' => $members,
        ]);
    }

    public function guildMember(string $publicId, string $realm, string $name, int $memberId): JsonResponse
    {
        $viewer = $this->character($publicId, $realm, $name);
        $member = Character::find($memberId);
        abort_if(! $member || ! $viewer->guild_id || $member->guild_id !== $viewer->guild_id || ! $member->current, 404);

        $payload = $member->current;
        $payload['gear'] = $this->fillTooltips($payload['gear'] ?? []);

        return response()->json(['character' => $member->summary(), 'snapshot' => $payload]);
    }

    private function member(?array $m, ?Character $c): array
    {
        return [
            'name' => $c?->name ?? $m['name'],
            'level' => $c?->level ?? $m['level'] ?? null,
            'class' => $c?->class_file ?? $m['class'] ?? null,
            'rank' => $m['rank'] ?? $c?->guild_rank,
            'rankIndex' => $m['rankIndex'] ?? $c?->guild_rank_index ?? 99,
            'online' => (bool) ($m['online'] ?? false),
            'addon' => (bool) $c,
            'id' => $c?->id,
            'spec' => $c?->spec_name,
            'avgItemLevel' => $c && $c->avg_item_level !== null ? (float) $c->avg_item_level : null,
        ];
    }

    private function character(string $publicId, string $realm, string $name): Character
    {
        $owner = Owner::where('public_id', $publicId)->firstOrFail();

        return $owner->characters()->where('realm', $realm)->where('name', $name)->firstOrFail();
    }

    // Si el cliente no tenía el objeto en caché, usamos el último tooltip conocido.
    private function fillTooltips(array $gear): array
    {
        $missing = collect($gear)
            ->filter(fn ($item) => empty($item['tooltip']) && ! empty($item['itemString']))
            ->pluck('itemString');

        if ($missing->isEmpty()) {
            return $gear;
        }

        $cached = ItemTooltip::whereIn('item_string', $missing)->get()->keyBy('item_string');

        foreach ($gear as $slot => $item) {
            $hit = $cached->get($item['itemString'] ?? '');
            if ($hit && empty($item['tooltip'])) {
                $gear[$slot]['tooltip'] = $hit->tooltip;
                $gear[$slot]['tooltipFromCache'] = true;
            }
        }

        return $gear;
    }
}
