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

        // Cada palabra debe aparecer en el nombre, el apellido o la hermandad
        // ("nipego nicuro", "nicuro", "ford mondeo"...).
        $words = array_slice(preg_split('/\s+/u', $q, -1, PREG_SPLIT_NO_EMPTY), 0, 4);

        $query = Character::with('guild')->where('is_public', true);
        foreach ($words as $word) {
            $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $word).'%';
            $query->where(function ($w) use ($like) {
                $w->where('name', 'like', $like)
                    ->orWhere('realm', 'like', $like)
                    ->orWhereHas('guild', fn ($g) => $g->where('name', 'like', $like));
            });
        }

        $results = $query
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
        // El oro solo lo ve el dueño desde su enlace
        unset($payload['money']);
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
