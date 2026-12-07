<?php

namespace App\Services;

use Illuminate\Http\Client\Pool;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

// Nivel de objeto e icono desde Wowhead (sección Forever), con caché en base de datos.
// La API de Blizzard no da el nivel de objeto en Forever desde el 24-25/11/2026.
class Wowhead
{
    private const UA = 'ForeverArmory/1.0 (+https://armory.bahiga.es)';

    /**
     * @param  int[]  $ids
     * @return array<int, array{level:?int, icon:?string, name:?string}>
     */
    public function items(array $ids): array
    {
        return $this->lookup('item', $ids, fn (int $id) => "https://www.wowhead.com/forever/item={$id}&xml", function (string $body) {
            preg_match('#<level>(\d+)</level>#', $body, $lv);
            preg_match('#<icon[^>]*>([^<]+)</icon>#', $body, $ic);
            preg_match('#<name><!\[CDATA\[(.*?)\]\]></name>#', $body, $nm);

            return ['level' => isset($lv[1]) ? (int) $lv[1] : null, 'icon' => isset($ic[1]) ? strtolower($ic[1]) : null, 'name' => $nm[1] ?? null];
        });
    }

    /** @param int[] $ids */
    public function spells(array $ids): array
    {
        return $this->lookup('spell', $ids, fn (int $id) => "https://nether.wowhead.com/forever/tooltip/spell/{$id}?locale=6", function (string $body) {
            $j = json_decode($body, true) ?: [];

            return ['level' => null, 'icon' => isset($j['icon']) ? strtolower($j['icon']) : null, 'name' => $j['name'] ?? null];
        });
    }

    private function lookup(string $type, array $ids, callable $url, callable $parse): array
    {
        $ids = array_values(array_unique(array_filter(array_map('intval', $ids))));
        if (! $ids) {
            return [];
        }
        $out = [];
        foreach (DB::table('wowhead_cache')->where('type', $type)->whereIn('id', $ids)->get() as $row) {
            // Los fallos se reintentan al cabo de un día
            if ($row->icon === null && $row->fetched_at < time() - 86400) {
                continue;
            }
            $out[$row->id] = ['level' => $row->level, 'icon' => $row->icon, 'name' => $row->name];
        }
        $missing = array_values(array_diff($ids, array_keys($out)));
        foreach (array_chunk($missing, 8) as $chunk) {
            try {
                $responses = Http::pool(fn (Pool $pool) => array_map(
                    fn ($id) => $pool->as((string) $id)->timeout(8)->withHeaders(['User-Agent' => self::UA])->get($url($id)),
                    $chunk
                ));
            } catch (\Throwable) {
                continue;
            }
            foreach ($chunk as $id) {
                $r = $responses[(string) $id] ?? null;
                $data = ($r instanceof \Illuminate\Http\Client\Response && $r->ok()) ? $parse($r->body()) : ['level' => null, 'icon' => null, 'name' => null];
                DB::table('wowhead_cache')->updateOrInsert(['type' => $type, 'id' => $id], $data + ['fetched_at' => time()]);
                $out[$id] = $data;
            }
        }

        return $out;
    }
}
