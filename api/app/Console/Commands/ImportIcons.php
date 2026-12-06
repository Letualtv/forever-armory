<?php

namespace App\Console\Commands;

use App\Models\Icon;
use Illuminate\Console\Command;

// Importa del listfile de la comunidad (líneas "fileDataID;ruta") solo los iconos.
class ImportIcons extends Command
{
    protected $signature = 'armory:import-icons {path=https://github.com/wowdev/wow-listfile/releases/latest/download/community-listfile.csv : Ruta o URL del listfile CSV}';

    protected $description = 'Importa la relación fileDataID -> nombre de icono desde el listfile';

    public function handle(): int
    {
        $handle = @fopen($this->argument('path'), 'r');
        if (! $handle) {
            $this->error('No se puede abrir el archivo.');

            return self::FAILURE;
        }

        $batch = [];
        $count = 0;
        while (($line = fgets($handle)) !== false) {
            if (! preg_match('#^(\d+);interface/icons/([^/]+)\.blp\s*$#i', trim($line), $m)) {
                continue;
            }
            $batch[] = ['file_data_id' => (int) $m[1], 'name' => strtolower($m[2])];
            if (count($batch) === 1000) {
                $count += $this->flush($batch);
                $batch = [];
            }
        }
        fclose($handle);
        $count += $this->flush($batch);

        $this->info("Iconos importados: {$count}");

        return self::SUCCESS;
    }

    private function flush(array $batch): int
    {
        if ($batch) {
            Icon::upsert($batch, ['file_data_id'], ['name']);
        }

        return count($batch);
    }
}
