<?php

namespace App\Http\Controllers;

use App\Models\Character;
use App\Models\ItemTooltip;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

// Perfiles que sus dueños han hecho públicos con /farm publico.
class PublicController extends Controller
{
    public function search(Request $request): JsonResponse
    {
        $q = trim((string) $request->query('q', ''));
        if (mb_strlen($q) < 2) {
            return response()->json(['results' => []]);
        }

        $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $q).'%';

        $results = Character::with('guild')
            ->where('is_public', true)
            ->where(function ($w) use ($like) {
                $w->where('name', 'like', $like)
                    ->orWhereHas('guild', fn ($g) => $g->where('name', 'like', $like));
            })
            ->orderByDesc('level')->orderBy('name')
            ->limit(25)
            ->get()
            ->map(fn (Character $c) => ['id' => $c->id] + $c->summary());

        return response()->json(['results' => $results]);
    }

    public function show(int $id): JsonResponse
    {
        $c = Character::with('guild')->where('is_public', true)->find($id);
        abort_if(! $c || ! $c->current, 404);

        $payload = $c->current;
        $gear = $payload['gear'] ?? [];
        $missing = collect($gear)->filter(fn ($i) => empty($i['tooltip']) && ! empty($i['itemString']))->pluck('itemString');
        if ($missing->isNotEmpty()) {
            $cached = ItemTooltip::whereIn('item_string', $missing)->get()->keyBy('item_string');
            foreach ($gear as $slot => $item) {
                if (empty($item['tooltip']) && ($hit = $cached->get($item['itemString'] ?? ''))) {
                    $gear[$slot]['tooltip'] = $hit->tooltip;
                }
            }
            $payload['gear'] = $gear;
        }

        return response()->json(['character' => ['id' => $c->id] + $c->summary(), 'snapshot' => $payload]);
    }
}
