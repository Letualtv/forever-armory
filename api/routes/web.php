<?php

use App\Models\Owner;
use Illuminate\Support\Facades\Route;

// La PWA: una sola página que lee los datos de /api/a/{publicId}
Route::get('/a/{publicId}', function () {
    return response(file_get_contents(public_path('app/index.html')), 200, [
        'Content-Type' => 'text/html; charset=utf-8',
        'Cache-Control' => 'no-cache',
        'X-Robots-Tag' => 'noindex',
    ]);
})->where('publicId', '[A-Za-z0-9]+');

// Manifiesto por armería, para que "Añadir a pantalla de inicio" abra la tuya
Route::get('/a/{publicId}/manifest.webmanifest', function (string $publicId) {
    abort_unless(Owner::where('public_id', $publicId)->exists(), 404);

    return response()->json([
        'name' => 'Forever Armory',
        'short_name' => 'Armería',
        'start_url' => '/a/'.$publicId,
        'scope' => '/',
        'display' => 'standalone',
        'background_color' => '#0c0a09',
        'theme_color' => '#0c0a09',
        'lang' => 'es',
        'icons' => [
            ['src' => '/app/icon.svg', 'sizes' => 'any', 'type' => 'image/svg+xml', 'purpose' => 'any maskable'],
        ],
    ], 200, ['Content-Type' => 'application/manifest+json']);
})->where('publicId', '[A-Za-z0-9]+');

Route::get('/', fn () => response('Forever Armory', 200));
