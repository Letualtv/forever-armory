<?php

namespace App\Http\Controllers;

use App\Models\Character;
use App\Models\CharacterSnapshot;
use App\Models\Guild;
use App\Models\ItemTooltip;
use App\Models\Owner;
use App\Models\TalentTree;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;

class SnapshotController extends Controller
{
    public function store(Request $request): JsonResponse
    {
        $key = $request->bearerToken();
        if (! Owner::isValidKey($key)) {
            return response()->json(['error' => 'Clave de subida ausente o no válida.'], 401);
        }

        if (strlen($request->getContent()) > config('armory.max_payload')) {
            return response()->json(['error' => 'La subida es demasiado grande.'], 413);
        }

        $data = $request->validate([
            'uploader' => ['nullable', 'string', 'max:32'],
            'characters' => ['present', 'array', 'max:50'],
            'characters.*.name' => ['required', 'string', 'max:64'],
            'characters.*.realm' => ['required', 'string', 'max:64'],
            'characters.*.capturedAt' => ['required', 'integer', 'min:0'],
            'characters.*.level' => ['nullable', 'integer', 'min:0', 'max:1000'],
            'characters.*.gear' => ['nullable', 'array'],
            'trees' => ['nullable', 'array', 'max:20'],
            'trees.*.treeId' => ['required', 'integer', 'min:1'],
            'trees.*.hash' => ['required', 'string', 'max:191'],
            'trees.*.locale' => ['required', 'string', 'max:8'],
            'trees.*.nodes' => ['required', 'array'],
            'guilds' => ['nullable', 'array', 'max:10'],
            'guilds.*.name' => ['required', 'string', 'max:64'],
            'guilds.*.realm' => ['required', 'string', 'max:64'],
            'guilds.*.capturedAt' => ['required', 'integer', 'min:0'],
            'guilds.*.members' => ['nullable', 'array', 'max:1000'],
        ]);

        $owner = DB::transaction(function () use ($key, $data, $request) {
            $owner = Owner::findOrCreateByKey($key);
            $owner->update(['last_upload_at' => now()]);

            foreach ($request->input('characters', []) as $payload) {
                $this->storeCharacter($owner, $payload);
            }

            foreach ($request->input('guilds', []) as $guild) {
                $this->storeRoster($guild);
            }

            foreach ($request->input('trees', []) as $tree) {
                TalentTree::updateOrCreate(
                    ['tree_id' => $tree['treeId'], 'locale' => $tree['locale']],
                    ['hash' => $tree['hash'], 'class_file' => $tree['class'] ?? null, 'payload' => $tree],
                );
            }

            return $owner;
        });

        return response()->json([
            'url' => $owner->publicUrl(),
            'publicId' => $owner->public_id,
            'characters' => $owner->characters()->orderBy('name')->get()
                ->map(fn (Character $c) => $c->realm.'-'.$c->name)->values(),
        ]);
    }

    private function storeCharacter(Owner $owner, array $payload): void
    {
        unset($payload['key']);
        $capturedAt = (int) $payload['capturedAt'];

        // El GUID identifica al personaje aunque cambie cómo se guarda su nombre
        // (en Forever: nombre y apellido, sin reino).
        $guid = Arr::get($payload, 'guid');
        $character = ($guid ? Character::where('owner_id', $owner->id)->where('guid', $guid)->first() : null)
            ?? Character::firstOrNew([
                'owner_id' => $owner->id,
                'realm' => $payload['realm'],
                'name' => $payload['name'],
            ]);

        // Una captura más antigua que la guardada no pisa los datos actuales.
        if ($character->exists && $character->last_captured_at >= $capturedAt) {
            return;
        }

        // Captura vacía (el addon 0.1 guardaba una al cerrar sesión con todo a 0).
        if (empty($payload['gear']) && (int) Arr::get($payload, 'stats.health', 0) === 0) {
            return;
        }

        $fingerprint = $this->fingerprint($payload);
        $changed = $character->fingerprint !== $fingerprint;

        $character->fill([
            'realm' => $payload['realm'],
            'name' => $payload['name'],
            'guid' => $guid,
            'level' => Arr::get($payload, 'level'),
            'class_file' => Arr::get($payload, 'class.file'),
            'class_name' => Arr::get($payload, 'class.name'),
            'race_file' => Arr::get($payload, 'race.file'),
            'race_name' => Arr::get($payload, 'race.name'),
            'faction' => Arr::get($payload, 'faction'),
            'spec_name' => Arr::get($payload, 'talents.spec.name'),
            'last_captured_at' => $capturedAt,
            'current' => $payload,
            'fingerprint' => $fingerprint,
            'avg_item_level' => $this->avgItemLevel($payload['gear'] ?? []),
            'is_public' => (bool) ($payload['public'] ?? false),
        ]);

        $guildName = Arr::get($payload, 'guild.name');
        $character->fill($guildName
            ? [
                'guild_id' => Guild::findOrCreateFor($payload['realm'], $guildName, Arr::get($payload, 'faction'))->id,
                'guild_rank' => Arr::get($payload, 'guild.rank'),
                'guild_rank_index' => Arr::get($payload, 'guild.rankIndex'),
            ]
            : ['guild_id' => null, 'guild_rank' => null, 'guild_rank_index' => null]
        )->save();

        CharacterSnapshot::updateOrCreate(
            ['character_id' => $character->id, 'captured_at' => $capturedAt],
            [
                'level' => Arr::get($payload, 'level'),
                'money' => Arr::get($payload, 'money'),
                'fingerprint' => $fingerprint,
                'payload' => $changed ? $payload : null,
            ],
        );

        $this->cacheTooltips($payload['gear'] ?? []);
        $this->pruneHistory($character);
    }

    private function avgItemLevel(array $gear): ?float
    {
        $levels = collect($gear)
            ->reject(fn ($item) => in_array((int) ($item['slot'] ?? 0), [4, 19], true))
            ->pluck('itemLevel')
            ->filter(fn ($lv) => is_numeric($lv) && $lv > 0);

        return $levels->isEmpty() ? null : round($levels->avg(), 1);
    }

    // Lista de miembros de la hermandad: solo nombre, nivel, clase, rango y conexión.
    private function storeRoster(array $data): void
    {
        $guild = Guild::findOrCreateFor($data['realm'], $data['name'], $data['faction'] ?? null);
        if ($guild->roster_at !== null && $guild->roster_at >= (int) $data['capturedAt']) {
            return;
        }

        $members = collect($data['members'] ?? [])
            ->filter(fn ($m) => is_array($m) && ! empty($m['name']))
            ->map(fn ($m) => [
                'name' => mb_substr((string) $m['name'], 0, 64),
                'rank' => isset($m['rank']) ? mb_substr((string) $m['rank'], 0, 64) : null,
                'rankIndex' => isset($m['rankIndex']) ? (int) $m['rankIndex'] : null,
                'level' => isset($m['level']) ? (int) $m['level'] : null,
                'class' => isset($m['class']) ? mb_substr((string) $m['class'], 0, 32) : null,
                'online' => (bool) ($m['online'] ?? false),
            ])
            ->values()
            ->all();

        $guild->update(['roster' => $members, 'roster_at' => (int) $data['capturedAt']]);
    }

    // Lo que hace que una captura merezca guardarse entera: nivel, equipo y talentos.
    private function fingerprint(array $payload): string
    {
        $gear = collect($payload['gear'] ?? [])
            ->mapWithKeys(fn ($item, $slot) => [(string) $slot => $item['itemString'] ?? $item['itemId'] ?? null])
            ->sortKeys()
            ->all();

        $talents = collect(Arr::get($payload, 'talents.trees', []))
            ->map(fn ($tree) => [$tree['treeId'] ?? null, collect($tree['nodes'] ?? [])->sortKeys()->all()])
            ->all();

        return sha1(json_encode([
            Arr::get($payload, 'level'),
            $gear,
            Arr::get($payload, 'talents.spec.id'),
            $talents,
        ]));
    }

    // Solo se guardan tooltips de objetos que aún no están en la caché.
    private function cacheTooltips(array $gear): void
    {
        $items = collect($gear)
            ->filter(fn ($item) => ! empty($item['itemString']) && ! empty($item['tooltip']) && is_array($item['tooltip']))
            ->keyBy('itemString');

        if ($items->isEmpty()) {
            return;
        }

        $known = ItemTooltip::whereIn('item_string', $items->keys())->pluck('item_string')->all();

        foreach ($items->except($known) as $itemString => $item) {
            ItemTooltip::create([
                'item_string' => $itemString,
                'item_id' => (int) ($item['itemId'] ?? 0),
                'name' => $item['name'] ?? null,
                'quality' => $item['quality'] ?? null,
                'icon' => Arr::get($item, 'info.icon'),
                'tooltip' => $item['tooltip'],
            ]);
        }
    }

    private function pruneHistory(Character $character): void
    {
        // Capturas completas: las más antiguas se quedan como entrada ligera.
        $fullCutoff = $character->snapshots()->whereNotNull('payload')
            ->orderByDesc('captured_at')->skip(config('armory.full_snapshots_per_character'))->value('captured_at');
        if ($fullCutoff !== null) {
            $character->snapshots()->whereNotNull('payload')
                ->where('captured_at', '<=', $fullCutoff)->update(['payload' => null]);
        }

        $cutoff = $character->snapshots()->orderByDesc('captured_at')
            ->skip(config('armory.history_per_character'))->value('captured_at');
        if ($cutoff !== null) {
            $character->snapshots()->where('captured_at', '<=', $cutoff)->delete();
        }
    }
}
