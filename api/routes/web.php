<?php

use Illuminate\Support\Facades\Route;

// La PWA se servirá aquí. De momento, una página mínima para el enlace del QR.
Route::get('/a/{publicId}', function (string $publicId) {
    return response(<<<HTML
        <!doctype html><html lang="es"><meta charset="utf-8">
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <title>Forever Armory</title>
        <body style="background:#0b0b0d;color:#e8d9a8;font-family:Georgia,serif;padding:2rem">
        <h1>Forever Armory</h1>
        <p>La armería web está en construcción. Datos: <a style="color:#ffd100" href="/api/a/{$publicId}">/api/a/{$publicId}</a></p>
        </body></html>
        HTML);
})->where('publicId', '[A-Za-z0-9]+');

Route::get('/', fn () => response('Forever Armory', 200));
