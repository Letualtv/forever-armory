<?php

namespace App\Http\Controllers;

use App\Models\Character;
use App\Models\CharacterSnapshot;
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
        ]);

        $owner = DB::transaction(function () use ($key, $data, $request) {
            $owner = Owner::findOrCreateByKey($key);
            $owner->update(['last_upload_at' => now()]);

            foreach ($request->input('characters', []) as $payload) {
                $this->storeCharacter($owner, $payload);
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

        $character = Character::firstOrNew([
            'owner_id' => $owner->id,
            'realm' => $payload['realm'],
            'name' => $payload['name'],
        ]);

        // Una captura más antigua que la guardada no pisa los datos actuales.
        if ($character->exists && $character->last_captured_at >= $capturedAt) {
            return;
        }

        $character->fill([
            'guid' => Arr::get($payload, 'guid'),
            'level' => Arr::get($payload, 'level'),
            'class_file' => Arr::get($payload, 'class.file'),
            'class_name' => Arr::get($payload, 'class.name'),
            'race_file' => Arr::get($payload, 'race.file'),
            'race_name' => Arr::get($payload, 'race.name'),
            'faction' => Arr::get($payload, 'faction'),
            'spec_name' => Arr::get($payload, 'talents.spec.name'),
            'last_captured_at' => $capturedAt,
        ])->save();

        CharacterSnapshot::updateOrCreate(
            ['character_id' => $character->id, 'captured_at' => $capturedAt],
            ['level' => Arr::get($payload, 'level'), 'money' => Arr::get($payload, 'money'), 'payload' => $payload],
        );

        $this->cacheTooltips($payload['gear'] ?? []);
        $this->pruneSnapshots($character);
    }

    private function cacheTooltips(array $gear): void
    {
        foreach ($gear as $item) {
            if (empty($item['itemString']) || empty($item['tooltip']) || ! is_array($item['tooltip'])) {
                continue;
            }
            ItemTooltip::updateOrCreate(
                ['item_string' => $item['itemString']],
                [
                    'item_id' => (int) ($item['itemId'] ?? 0),
                    'name' => $item['name'] ?? null,
                    'quality' => $item['quality'] ?? null,
                    'icon' => Arr::get($item, 'info.icon'),
                    'tooltip' => $item['tooltip'],
                ],
            );
        }
    }

    private function pruneSnapshots(Character $character): void
    {
        $keep = config('armory.snapshots_per_character');
        $cutoff = $character->snapshots()->orderByDesc('captured_at')->skip($keep)->value('captured_at');
        if ($cutoff !== null) {
            $character->snapshots()->where('captured_at', '<=', $cutoff)->delete();
        }
    }
}
