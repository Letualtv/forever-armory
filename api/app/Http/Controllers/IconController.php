<?php

namespace App\Http\Controllers;

use App\Models\Icon;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpFoundation\Response;

class IconController extends Controller
{
    // Sirve el icono desde el servidor. La primera vez lo descarga de la CDN y lo guarda,
    // así es del mismo origen (necesario para generar imágenes para compartir) y no
    // dependemos de la CDN para cada visita.
    public function show(int $fileDataId): Response
    {
        $icon = Icon::find($fileDataId);
        if (! $icon) {
            // Iconos nuevos de Forever que no están en la lista pública: extraídos como id-<fileDataID>.png
            $path = rtrim(config('armory.icons_path'), '/')."/id-{$fileDataId}.png";
            abort_if(! is_file($path), 404);

            return $this->file($path, 'image/png');
        }

        return $this->serve(strtolower($icon->name));
    }

    // Iconos por nombre (iconos de clase, pestañas...)
    public function byName(string $name): Response
    {
        return $this->serve(strtolower($name));
    }

    private function serve(string $name): Response
    {
        $dir = rtrim(config('armory.icons_path'), '/');

        foreach (['png' => 'image/png', 'jpg' => 'image/jpeg'] as $ext => $type) {
            if (is_file("$dir/$name.$ext")) {
                return $this->file("$dir/$name.$ext", $type);
            }
        }

        $cdn = config('armory.icons_cdn');
        abort_if(! $cdn, 404);
        $url = rtrim($cdn, '/').'/'.rawurlencode($name).'.jpg';

        try {
            $res = Http::timeout(8)->get($url);
        } catch (\Throwable) {
            return redirect()->away($url, 302);
        }

        if (! $res->successful() || ! str_starts_with((string) $res->header('Content-Type'), 'image/')) {
            abort(404);
        }

        if (! is_dir($dir)) {
            @mkdir($dir, 0775, true);
        }
        @file_put_contents("$dir/$name.jpg", $res->body());

        return response($res->body(), 200, [
            'Content-Type' => 'image/jpeg',
            'Cache-Control' => 'public, max-age=2592000, immutable',
        ]);
    }

    private function file(string $path, string $type): Response
    {
        return response()->file($path, [
            'Content-Type' => $type,
            'Cache-Control' => 'public, max-age=2592000, immutable',
        ]);
    }
}
