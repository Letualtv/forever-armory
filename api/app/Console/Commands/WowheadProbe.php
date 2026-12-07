<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\Http;

// Prueba de dónde sacar nivel de objeto e icono de Wowhead para un objeto de Forever.
class WowheadProbe extends Command
{
    protected $signature = 'armory:wowhead-probe {id}';

    protected $description = 'Prueba los formatos de Wowhead para un objeto de Forever';

    public function handle(): int
    {
        $id = (int) $this->argument('id');
        $urls = [
            "https://www.wowhead.com/forever/item={$id}&xml",
            "https://www.wowhead.com/forever/es/item={$id}&xml",
            "https://nether.wowhead.com/forever/tooltip/item/{$id}?locale=6",
            "https://nether.wowhead.com/tooltip/item/{$id}?dataEnv=forever",
        ];
        foreach (range(1, 20) as $env) {
            $urls[] = "https://nether.wowhead.com/tooltip/item/{$id}?dataEnv={$env}";
        }
        foreach ($urls as $u) {
            try {
                $r = Http::timeout(10)->withHeaders(['User-Agent' => 'ForeverArmory/1.0 (+https://armory.bahiga.es)'])->get($u);
                $b = $r->body();
                preg_match('/(?:<level>|"level"\s*:\s*|Nivel de objeto |Item Level )(\d+)/i', $b, $lv);
                preg_match('/(?:<icon[^>]*>|"icon"\s*:\s*")([a-z0-9_]+)/i', $b, $ic);
                preg_match('/(?:<name><!\[CDATA\[|"name"\s*:\s*")([^\]"]+)/', $b, $nm);
                $this->line(sprintf('%d  lvl=%s icon=%s name=%s  %s', $r->status(), $lv[1] ?? '-', $ic[1] ?? '-', $nm[1] ?? '-', $u));
            } catch (\Throwable $e) {
                $this->line('ERR '.$e->getMessage().' '.$u);
            }
        }

        return self::SUCCESS;
    }
}
