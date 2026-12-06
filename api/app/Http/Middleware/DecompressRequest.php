<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

// El uploader envía el JSON comprimido con gzip (Content-Encoding: gzip).
class DecompressRequest
{
    public function handle(Request $request, Closure $next): Response
    {
        if (strtolower((string) $request->header('Content-Encoding')) !== 'gzip') {
            return $next($request);
        }

        $raw = $request->getContent();
        if (strlen($raw) > config('armory.max_payload')) {
            return response()->json(['error' => 'La subida es demasiado grande.'], 413);
        }

        $max = config('armory.max_uncompressed');
        $json = @gzdecode($raw, $max + 1);
        if ($json === false) {
            return response()->json(['error' => 'No se pudo descomprimir la subida.'], 400);
        }
        if (strlen($json) > $max) {
            return response()->json(['error' => 'La subida es demasiado grande.'], 413);
        }

        $data = json_decode($json, true);
        if (! is_array($data)) {
            return response()->json(['error' => 'JSON no válido.'], 422);
        }

        $request->headers->set('Content-Type', 'application/json');
        $request->json()->replace($data);

        return $next($request);
    }
}
