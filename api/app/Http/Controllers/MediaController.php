<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Symfony\Component\HttpFoundation\Response;

// Sirve desde nuestro dominio los retratos y renders de Blizzard (render.worldofwarcraft.com),
// para poder usarlos en el lienzo de "compartir" sin problemas de CORS. Se guardan 12 h.
class MediaController extends Controller
{
    public function show(Request $request): Response
    {
        $url = (string) $request->query('u', '');
        $parts = parse_url($url);
        abort_unless(($parts['scheme'] ?? '') === 'https' && ($parts['host'] ?? '') === 'render.worldofwarcraft.com', 404);
        abort_unless(preg_match('#^/[a-z0-9/_.-]+\.(png|jpg)$#i', $parts['path'] ?? ''), 404);

        $dir = storage_path('app/media');
        @mkdir($dir, 0775, true);
        $file = $dir.'/'.sha1($url).'.'.pathinfo($parts['path'], PATHINFO_EXTENSION);
        if (! is_file($file) || filemtime($file) < time() - 43200) {
            $r = Http::timeout(10)->get($url);
            abort_unless($r->ok(), 404);
            file_put_contents($file, $r->body());
        }

        return response()->file($file, [
            'Content-Type' => str_ends_with($file, '.png') ? 'image/png' : 'image/jpeg',
            'Cache-Control' => 'public, max-age=43200',
        ]);
    }
}
