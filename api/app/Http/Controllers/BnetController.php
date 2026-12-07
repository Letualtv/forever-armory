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

        $history = \Illuminate\Support\Facades\DB::table('bnet_history')->where('bnet_character_id', $c->id)
            ->where('day', '>=', date('Y-m-d', strtotime('-180 days')))->orderBy('day')
            ->get(['day', 'item_level', 'level'])
            ->map(fn ($h) => ['d' => $h->day, 'il' => $h->item_level !== null ? (float) $h->item_level : null, 'lv' => $h->level]);

        return response()->json(['character' => $c->summary(), 'snapshot' => $data, 'history' => $history]);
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

        // Para el ranking: trae en segundo plano a unos pocos miembros que aún no tenemos
        $missing = $members->filter(fn ($m) => ($m['level'] ?? 0) >= 10 && $m['avgItemLevel'] === null && ! $known->has($m['slug']))
            ->pluck('slug')->take(8)->values()->all();
        if ($missing && RateLimiter::attempt("bnet-guildfill:{$region}:{$slug}", 1, fn () => true, 600)) {
            dispatch(function () use ($region, $missing) {
                foreach ($missing as $s) {
                    try {
                        app(BnetImporter::class)->import($region, $s);
                    } catch (\Throwable $e) {
                        // personaje sin ficha pública: se ignora
                    }
                    usleep(200000);
                }
            })->afterResponse();
        }

        return response()->json([
            'guild' => ['name' => $roster['guild']['name'] ?? $slug, 'slug' => $slug, 'region' => $region,
                'faction' => $roster['guild']['faction']['type'] ?? null, 'members' => $members->count()],
            'members' => $members,
        ]);
    }

    // Instancias conocidas: nivel orientativo para ordenar y si es banda
    private const INSTANCES = [
        'Sima Ígnea' => 13, 'Cuevas de los Lamentos' => 17, 'Minas de la Muerte' => 17, 'Castillo de Colmillo Oscuro' => 22,
        'Cavernas de Brazanegra' => 24, 'Mazmorras de Ventormenta' => 24, 'Gnomeregan' => 29, 'Horado Rajacieno' => 29,
        'Monasterio Escarlata' => 34, 'Zahúrda Rajacieno' => 37, 'Uldaman' => 41, "Zul'Farrak" => 44, 'Maraudon' => 46,
        'Templo Sumergido' => 50, 'Profundidades de Roca Negra' => 52, 'Cumbre de Roca Negra' => 55, 'La Masacre' => 55,
        'Scholomance' => 58, 'Stratholme' => 58,
    ];

    private const RAIDS = ['Núcleo de Magma', 'Guarida de Onyxia', 'Guarida Alanegra', "Zul'Gurub",
        "Ruinas de Ahn'Qiraj", "Templo de Ahn'Qiraj", 'Naxxramas'];

    // Progreso de la hermandad: jefes de mazmorra y banda que han matado sus miembros
    public function progress(string $region, string $slug): JsonResponse
    {
        $region = strtolower($region);
        abort_unless(in_array($region, self::REGIONS, true), 404);
        abort_unless(preg_match('/^[\p{L}0-9-]{2,80}$/u', $slug), 404);
        abort_unless($this->bnet->configured(), 503);

        $data = Cache::remember("bnet:progress:{$region}:{$slug}", 3600, function () use ($region, $slug) {
            $roster = $this->bnet->region($region)->get('/data/wow/guild/'.rawurlencode($slug).'/roster')['data'] ?? null;
            if (! $roster) {
                return null;
            }
            $classes = [1 => 'WARRIOR', 2 => 'PALADIN', 3 => 'HUNTER', 4 => 'ROGUE', 5 => 'PRIEST', 7 => 'SHAMAN', 8 => 'MAGE', 9 => 'WARLOCK', 11 => 'DRUID'];
            $members = [];
            foreach ($roster['members'] ?? [] as $m) {
                $ch = $m['character'] ?? [];
                if (($ch['level'] ?? 0) >= 10 && ! empty($ch['slug'])) {
                    $members[$ch['slug']] = ['slug' => $ch['slug'], 'name' => trim(($ch['name'] ?? '').' '.($ch['surname'] ?? '')),
                        'class' => $classes[$ch['playable_class']['id'] ?? 0] ?? null, 'level' => $ch['level']];
                }
            }

            // Estadísticas de cada miembro (en paralelo, de 10 en 10)
            $bosses = [];
            foreach (array_chunk(array_keys($members), 10) as $chunk) {
                $paths = [];
                foreach ($chunk as $s) {
                    $paths[$s] = '/profile/wow/character/'.rawurlencode($s).'/achievements/statistics';
                }
                foreach ($this->bnet->region($region)->many($paths) as $s => $r) {
                    foreach ($r['data']['categories'] ?? [] as $cat) {
                        foreach ($cat['sub_categories'] ?? [] as $sub) {
                            foreach ($sub['statistics'] ?? [] as $st) {
                                if (! preg_match('/^Muertes? (?:de |del )(.+?) \((.+)\)$/u', $st['name'] ?? '', $mm) || empty($st['quantity'])) {
                                    continue;
                                }
                                $key = $st['id'];
                                $bosses[$key] ??= ['id' => $key, 'boss' => $mm[1], 'instance' => $mm[2], 'kills' => 0, 'members' => []];
                                $bosses[$key]['kills'] += (int) $st['quantity'];
                                $bosses[$key]['members'][] = ['slug' => $s, 'count' => (int) $st['quantity']];
                            }
                        }
                    }
                }
            }

            $instances = [];
            foreach ($bosses as $b) {
                $name = $b['instance'];
                $instances[$name] ??= ['name' => $name, 'raid' => in_array($name, self::RAIDS, true), 'level' => self::INSTANCES[$name] ?? null, 'bosses' => []];
                usort($b['members'], fn ($x, $y) => $y['count'] <=> $x['count']);
                $instances[$name]['bosses'][] = $b;
            }
            $instances = array_values($instances);
            usort($instances, fn ($a, $b) => [$b['raid'], $a['level'] ?? 99, $a['name']] <=> [$a['raid'], $b['level'] ?? 99, $b['name']]);

            return ['guild' => ['name' => $roster['guild']['name'] ?? $slug, 'slug' => $slug, 'region' => $region],
                'members' => array_values($members), 'instances' => $instances, 'updatedAt' => time()];
        });
        abort_if(! $data, 404);

        return response()->json($data);
    }
}

