<?php

namespace App\Http\Controllers;

use App\Models\Character;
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
