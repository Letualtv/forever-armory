<?php

namespace App\Console\Commands;

use App\Services\Battlenet;
use Illuminate\Console\Command;

// Saca, para el addon, qué nodos de talento pertenecen a cada especialización
// (en WoW Forever la especialización activa siempre es la genérica de la clase).
class TalentMap extends Command
{
    protected $signature = 'armory:talent-map {--region=eu}';

    protected $description = 'Lista nodo de talento -> especialización (para el addon)';

    public function handle(Battlenet $bnet): int
    {
        $api = $bnet->region($this->option('region'));
        $index = $api->get('/data/wow/talent-tree/index', 'static');
        foreach ($index['data']['spec_talent_trees'] ?? [] as $t) {
            if (! preg_match('#talent-tree/(\d+)/playable-specialization/(\d+)#', $t['key']['href'] ?? '', $m)) {
                continue;
            }
            $def = $api->get("/data/wow/talent-tree/{$m[1]}/playable-specialization/{$m[2]}", 'static')['data'] ?? [];
            $ids = array_map(fn ($n) => $n['id'], $def['spec_talent_nodes'] ?? []);
            $name = $def['playable_specialization']['name'] ?? ($t['name'] ?? '');
            $this->line("TM|{$m[1]}|{$m[2]}|{$name}|".implode(',', $ids));
            usleep(100000);
        }

        return 0;
    }
}
