<?php

namespace App\Console\Commands;

use App\Models\BnetCharacter;
use App\Services\BnetImporter;
use Illuminate\Console\Command;

// Refresca de madrugada las fichas que alguien ha visitado en los últimos días,
// para que al abrirlas ya estén al día.
class RefreshCharacters extends Command
{
    protected $signature = 'armory:refresh {--days=14 : Visitadas en los últimos N días} {--older=8 : Con datos de más de N horas} {--limit=500}';

    protected $description = 'Refresca desde Battle.net las fichas visitadas recientemente';

    public function handle(BnetImporter $importer): int
    {
        $list = BnetCharacter::where('viewed_at', '>=', time() - (int) $this->option('days') * 86400)
            ->where('fetched_at', '<', time() - (int) $this->option('older') * 3600)
            ->orderByDesc('viewed_at')
            ->limit((int) $this->option('limit'))
            ->get(['id', 'region', 'slug']);

        $ok = 0;
        $fail = 0;
        foreach ($list as $c) {
            try {
                $importer->import($c->region, $c->slug) ? $ok++ : $fail++;
            } catch (\Throwable $e) {
                $fail++;
                report($e);
            }
            usleep(250000); // sin prisa: unas 4 fichas por segundo como mucho
        }
        $this->info("Fichas refrescadas: {$ok} · fallidas: {$fail}");

        return self::SUCCESS;
    }
}
