<?php

namespace App\Console\Commands;

use App\Services\Battlenet;
use Illuminate\Console\Command;

// Prueba qué devuelve la API de Battle.net para un personaje de Forever.
class BattlenetProbe extends Command
{
    protected $signature = 'armory:bnet-probe {names* : "Nombre Apellido" de cada personaje} {--region=eu} {--raw= : Vuelca en JSON completo estos sub-endpoints separados por comas} {--path= : Vuelca una ruta cualquiera (namespace profile)} {--ns=profile}';

    protected $description = 'Comprueba los endpoints de perfil de Forever para uno o varios personajes';

    private const SUBS = ['', 'status', 'equipment', 'statistics', 'specializations', 'professions', 'reputations',
        'character-media', 'achievements', 'titles', 'appearance', 'collections', 'encounters', 'quests/completed', 'pvp-summary'];

    public function handle(): int
    {
        $bnet = (new Battlenet)->region($this->option('region'));
        if (! $bnet->configured()) {
            $this->error('Faltan BNET_CLIENT_ID / BNET_CLIENT_SECRET en .env');

            return self::FAILURE;
        }

        if ($path = $this->option('path')) {
            $r = $bnet->get($path, $this->option('ns'));
            $this->line("HTTP {$r['status']}");
            $this->line(json_encode($r['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

            return self::SUCCESS;
        }
        if ($raw = $this->option('raw')) {
            foreach ($this->argument('names') as $name) {
                foreach (explode(',', $raw) as $sub) {
                    $sub = trim($sub) === 'perfil' ? '' : trim($sub);
                    $r = $bnet->character(Battlenet::slug($name), $sub);
                    $this->line("### {$name} /{$sub} HTTP {$r['status']}");
                    $this->line(json_encode($r['data'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
                }
            }

            return self::SUCCESS;
        }

        foreach ($this->argument('names') as $name) {
            $slug = Battlenet::slug($name);
            $this->line("== {$slug} ({$this->option('region')})");
            foreach (self::SUBS as $sub) {
                $r = $bnet->character($slug, $sub);
                $d = $r['data'];
                $this->line(sprintf('  %-18s HTTP %d  %s', $sub ?: 'perfil', $r['status'], $d ? $this->summary($sub, $d) : ''));
            }
            $guild = $bnet->character($slug)['data']['guild'] ?? null;
            if ($guild && isset($guild['key']['href'])) {
                $path = parse_url($guild['key']['href'], PHP_URL_PATH).'/roster';
                $r = $bnet->get($path);
                $this->line(sprintf('  %-18s HTTP %d  %s', 'guild roster', $r['status'], $r['data'] ? count($r['data']['members'] ?? []).' miembros' : $path));
            }
        }

        return self::SUCCESS;
    }

    private function summary(string $sub, array $d): string
    {
        return match ($sub) {
            '' => sprintf('%s · nivel %s · %s %s · ilvl %s/%s · hermandad %s · keys: %s', $d['name'] ?? '?', $d['level'] ?? '?',
                $d['race']['name'] ?? '?', $d['character_class']['name'] ?? '?', $d['average_item_level'] ?? '-',
                $d['equipped_item_level'] ?? '-', $d['guild']['name'] ?? '-', implode(',', array_slice(array_keys($d), 0, 40))),
            'equipment' => count($d['equipped_items'] ?? []).' objetos; 1º: '.json_encode(array_intersect_key($d['equipped_items'][0] ?? [],
                array_flip(['slot', 'item', 'name', 'quality', 'level', 'stats', 'enchantments'])), JSON_UNESCAPED_UNICODE),
            'professions' => json_encode(array_map(fn ($p) => ($p['profession']['name'] ?? '?'), array_merge($d['primaries'] ?? [], $d['secondaries'] ?? [])), JSON_UNESCAPED_UNICODE),
            'reputations' => count($d['reputations'] ?? []).' facciones; 1ª: '.json_encode($d['reputations'][0] ?? null, JSON_UNESCAPED_UNICODE),
            'specializations' => mb_substr(json_encode($d, JSON_UNESCAPED_UNICODE), 0, 400),
            'statistics' => 'vida '.($d['health'] ?? '?').' · fuerza '.json_encode($d['strength'] ?? null),
            'character-media' => json_encode(array_column($d['assets'] ?? [], 'value', 'key'), JSON_UNESCAPED_SLASHES),
            default => mb_substr(json_encode($d, JSON_UNESCAPED_UNICODE), 0, 160),
        };
    }
}
