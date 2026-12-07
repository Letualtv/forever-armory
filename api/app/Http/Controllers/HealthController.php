<?php

namespace App\Http\Controllers;

use App\Services\Battlenet;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

// Estado de las piezas de las que depende la armería. Lo consulta un workflow
// programado de GitHub: si falla, GitHub avisa por correo.
class HealthController extends Controller
{
    public function __invoke(Battlenet $bnet): JsonResponse
    {
        $checks = Cache::remember('health', 300, function () use ($bnet) {
            $c = ['database' => false, 'battlenet' => false, 'wowhead' => false];
            try {
                DB::select('select 1');
                $c['database'] = true;
            } catch (\Throwable) {
            }
            try {
                Cache::forget('bnet:token');
                $c['battlenet'] = $bnet->configured() && $bnet->region(config('armory.bnet.region', 'eu'))
                    ->get('/data/wow/talent-tree/index', 'static')['status'] === 200;
            } catch (\Throwable) {
            }
            try {
                $r = Http::timeout(8)->withHeaders(['User-Agent' => 'ForeverArmory/1.0 (+https://armory.bahiga.es)'])
                    ->get('https://www.wowhead.com/forever/item=279930&xml');
                $c['wowhead'] = $r->ok() && str_contains($r->body(), '<level>');
            } catch (\Throwable) {
            }

            return $c;
        });
        $ok = ! in_array(false, $checks, true);

        return response()->json(['ok' => $ok, 'checks' => $checks, 'time' => time()], $ok ? 200 : 503);
    }
}
