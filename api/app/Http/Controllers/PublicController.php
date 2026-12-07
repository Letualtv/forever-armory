<?php

namespace App\Http\Controllers;

use App\Models\BnetCharacter;
use App\Models\Character;
use App\Services\Battlenet;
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

        // Personajes de Battle.net: los ya conocidos y, si se escribe "Nombre Apellido", se busca en Blizzard
        $bnetQuery = BnetCharacter::query();
        foreach ($words as $word) {
            $like = '%'.str_replace(['%', '_'], ['\%', '\_'], $word).'%';
            $bnetQuery->where(fn ($w) => $w->where('name', 'like', $like)->orWhere('guild_name', 'like', $like));
        }
        $bnet = $bnetQuery->orderByDesc('level')->limit(25)->get();
        if (count($words) === 2 && preg_match('/^[\p{L}]{2,24}$/u', $words[0]) && preg_match('/^[\p{L}]{2,24}$/u', $words[1])) {
            $slug = Battlenet::slug($q);
            if (! $bnet->contains('slug', $slug)) {
                $region = in_array($request->query('region'), BnetController::REGIONS, true) ? $request->query('region') : config('armory.bnet.region', 'eu');
                $found = app(BnetController::class)->find($region, $slug);
                if ($found) {
                    $bnet->prepend($found);
                }
            }
        }
        // Si un personaje está en Battle.net y además usa el addon, sale solo una vez (la ficha automática)
        $bnetNames = $bnet->map(fn ($c) => mb_strtolower($c->name))->all();
        $results = $results->reject(fn ($r) => in_array(mb_strtolower($r['name'].' '.$r['realm']), $bnetNames, true))->values();
        $bnetResults = $bnet->unique('id')->map(fn (BnetCharacter $c) => $c->summary())->values();

        return response()->json(['results' => $bnetResults->concat($results)->values()]);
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
