<?php

namespace App\Http\Controllers;

use App\Models\BnetCharacter;
use App\Models\Character;
use App\Services\Battlenet;
use App\Services\BnetImporter;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\RateLimiter;

// Armería automática a partir de la API de Battle.net (no necesita addon).
class BnetController extends Controller
{
    public const REGIONS = ['eu', 'us', 'kr', 'tw'];

    private const STALE = 3600;        // refresco en segundo plano a partir de 1 h

    private const HARD_STALE = 21600;  // a partir de 6 h se espera al refresco

    public function __construct(private BnetImporter $importer, private Battlenet $bnet) {}

    public function show(string $region, string $slug): JsonResponse
    {
        $region = strtolower($region);
        $slug = Battlenet::slug($slug);
        abort_unless(in_array($region, self::REGIONS, true), 404);

        $c = $this->find($region, $slug);
        abort_if(! $c, 404);

        $c->forceFill(['viewed_at' => time()])->saveQuietly();
        $data = $this->withAddonData($c->data ?? []);

        return response()->json(['character' => $c->summary(), 'snapshot' => $data]);
    }

    // Busca en la base de datos y, si no está o está viejo, lo trae de Battle.net
    public function find(string $region, string $slug, bool $allowImport = true): ?BnetCharacter
    {
        $c = BnetCharacter::where('region', $region)->where('slug', $slug)->first();
        // Fichas guardadas con un formato antiguo se vuelven a importar
        $age = $c && ($c->data['v'] ?? 1) >= 2 ? time() - (int) $c->fetched_at : PHP_INT_MAX;
        if (! $this->bnet->configured() || ! $allowImport) {
            return $c;
        }
        if ($age > self::HARD_STALE) {
            if (! RateLimiter::attempt('bnet-import:'.request()->ip(), 40, fn () => true, 60)) {
                return $c;
            }
            try {
                return $this->importer->import($region, $slug) ?? $c;
            } catch (\Throwable $e) {
                report($e);

                return $c;
            }
        }
        if ($age > self::STALE) {
            dispatch(function () use ($region, $slug) {
                try {
                    app(BnetImporter::class)->import($region, $slug);
                } catch (\Throwable $e) {
                    report($e);
                }
            })->afterResponse();
        }

        return $c;
    }

    // Si el dueño usa el addon, aprovecha sus niveles de objeto cuando Wowhead no los tiene
    private function withAddonData(array $data): array
    {
        $parts = explode(' ', (string) ($data['name'] ?? ''), 2);
        if (count($parts) !== 2) {
            return $data;
        }
        $addon = Character::where('name', $parts[0])->where('realm', $parts[1])->orderByDesc('last_captured_at')->first();
        $gear = $addon?->current['gear'] ?? [];
        if (! $gear) {
            return $data;
        }
        $byItem = collect($gear)->keyBy('itemId');
        foreach ($data['gear'] ?? [] as $slot => $item) {
            $a = $byItem->get($item['itemId'] ?? 0);
            if ($a && empty($item['itemLevel']) && ! empty($a['itemLevel'])) {
                $data['gear'][$slot]['itemLevel'] = $a['itemLevel'];
            }
        }

        return $data;
    }

    public function guild(string $region, string $slug): JsonResponse
    {
        $region = strtolower($region);
        abort_unless(in_array($region, self::REGIONS, true), 404);
        abort_unless(preg_match('/^[\p{L}0-9-]{2,80}$/u', $slug), 404);
        abort_unless($this->bnet->configured(), 503);

        $roster = Cache::remember("bnet:roster:{$region}:{$slug}", 3600, function () use ($region, $slug) {
            $r = $this->bnet->region($region)->get('/data/wow/guild/'.rawurlencode($slug).'/roster');

            return $r['data'];
        });
        abort_if(! $roster, 404);

        $classes = [1 => 'WARRIOR', 2 => 'PALADIN', 3 => 'HUNTER', 4 => 'ROGUE', 5 => 'PRIEST', 7 => 'SHAMAN', 8 => 'MAGE', 9 => 'WARLOCK', 11 => 'DRUID'];
        $known = BnetCharacter::where('region', $region)->where('guild_slug', $slug)->get()->keyBy('slug');
        $members = collect($roster['members'] ?? [])->map(function ($m) use ($classes, $known) {
            $ch = $m['character'] ?? [];
            $s = $ch['slug'] ?? Battlenet::slug(($ch['name'] ?? '').' '.($ch['surname'] ?? ''));
            $k = $known->get($s);

            return [
                'slug' => $s,
                'name' => trim(($ch['name'] ?? '').' '.($ch['surname'] ?? '')),
                'level' => $ch['level'] ?? null,
                'class' => ['file' => $classes[$ch['playable_class']['id'] ?? 0] ?? null],
                'rankIndex' => $m['rank'] ?? null,
                'rank' => ($m['rank'] ?? null) === 0 ? 'Maestro de hermandad' : 'Rango '.($m['rank'] ?? '?'),
                'avgItemLevel' => $k?->avg_item_level !== null ? (float) $k->avg_item_level : null,
            ];
        })->sortBy([['rankIndex', 'asc'], ['level', 'desc'], ['name', 'asc']])->values();

        return response()->json([
            'guild' => ['name' => $roster['guild']['name'] ?? $slug, 'slug' => $slug, 'region' => $region,
                'faction' => $roster['guild']['faction']['type'] ?? null, 'members' => $members->count()],
            'members' => $members,
        ]);
    }
}
