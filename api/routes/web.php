<?php

use App\Http\Controllers\BnetController;
use App\Models\BnetCharacter;
use App\Models\Character;
use App\Services\Battlenet;
use App\Models\Owner;
use Illuminate\Support\Facades\Route;

// La PWA es una sola página. Se sirve con las etiquetas de vista previa (Open Graph)
// rellenadas para que al pegar el enlace en WhatsApp o Discord salga el personaje.
$page = function (Character|BnetCharacter|null $c, string $url) {
    $html = file_get_contents(public_path('app/index.html'));
    // Versión en la URL para que los móviles no se queden con una app.js o app.css vieja
    foreach (['app.js', 'app.css'] as $asset) {
        $v = @filemtime(public_path('app/'.$asset)) ?: time();
        $html = str_replace('/app/'.$asset.'"', '/app/'.$asset.'?v='.$v.'"', $html);
    }

    if ($c) {
        $title = e($c->name.' · Nivel '.$c->level.' '.$c->class_name);
        $desc = e(trim(implode(' · ', array_filter([
            $c->race_name, $c instanceof BnetCharacter ? ($c->data['talentsApi']['spec'] ?? null) : $c->spec_name,
            $c->avg_item_level ? 'Nivel de objeto '.number_format((float) $c->avg_item_level, 1, ',', '') : null,
            ($g = $c instanceof BnetCharacter ? $c->guild_name : $c->guild?->name) ? '<'.$g.'>' : null,
        ]))));
        $class = strtolower((string) ($c->class_file ?: 'warrior'));
        $image = $c instanceof BnetCharacter && ! empty($c->data['media']['avatar'])
            ? $c->data['media']['avatar']
            : "https://wow.zamimg.com/images/wow/icons/large/classicon_{$class}.jpg";
        $meta = <<<HTML
            <meta property="og:type" content="profile">
            <meta property="og:title" content="{$title}">
            <meta property="og:description" content="{$desc} — Forever Armory">
            <meta property="og:url" content="{$url}">
            <meta property="og:image" content="{$image}">
            <meta name="twitter:card" content="summary">
            HTML;
        $html = str_replace('<title>Forever Armory</title>', "<title>{$title} · Forever Armory</title>\n".$meta, $html);
    }

    $headers = ['Content-Type' => 'text/html; charset=utf-8', 'Cache-Control' => 'no-cache'];
    // Las armerías privadas (enlace con clave) fuera de buscadores
    if (str_contains($url, '/a/')) {
        $headers['X-Robots-Tag'] = 'noindex';
    } elseif ($url !== url('/')) {
        // perfiles públicos: indexables
    } else {
        $site = url('/');
        $html = str_replace('<title>Forever Armory</title>', <<<HTML
            <title>Forever Armory · Armería de WoW Forever en el móvil</title>
            <meta property="og:type" content="website">
            <meta property="og:title" content="Forever Armory">
            <meta property="og:description" content="Tu personaje de World of Warcraft: Forever en el móvil: equipo, estadísticas, talentos y hermandad.">
            <meta property="og:url" content="{$site}">
            <meta property="og:image" content="{$site}/app/icons/og.png">
            <meta name="twitter:card" content="summary_large_image">
            HTML, $html);
    }

    return response($html, 200, $headers);
};

Route::get('/', fn () => $page(null, url('/')));

Route::get('/a/{publicId}', function (string $publicId) use ($page) {
    $owner = Owner::where('public_id', $publicId)->first();
    $c = $owner?->characters()->with('guild')->orderByDesc('last_captured_at')->first();

    return $page($c, url('/a/'.$publicId));
})->where('publicId', '[A-Za-z0-9]+');

// Ficha automática desde Battle.net: /c/eu/letual-earthshock
Route::get('/c/{region}/{slug}', function (string $region, string $slug) use ($page) {
    $region = strtolower($region);
    $c = in_array($region, BnetController::REGIONS, true)
        ? app(BnetController::class)->find($region, Battlenet::slug($slug))
        : null;

    return $page($c, url("/c/{$region}/{$slug}"));
})->where('region', '[a-zA-Z]{2}');

// Comparar dos personajes: /vs/eu/letual-earthshock/otro-apellido
Route::get('/vs/{region}/{a}/{b}', fn (string $region, string $a, string $b) => $page(null, url("/vs/{$region}/{$a}/{$b}")))
    ->where('region', '[a-zA-Z]{2}');

Route::get('/g/{region}/{slug}', fn (string $region, string $slug) => $page(null, url("/g/{$region}/{$slug}")))
    ->where('region', '[a-zA-Z]{2}');

// Perfil público (solo si el jugador lo ha activado)
Route::get('/p/{id}', function (int $id) use ($page) {
    $c = Character::with('guild')->where('is_public', true)->find($id);

    return $page($c, url('/p/'.$id));
})->whereNumber('id');

// Manifiesto por armería, para que "Añadir a pantalla de inicio" abra la tuya
Route::get('/a/{publicId}/manifest.webmanifest', function (string $publicId) {
    abort_unless(Owner::where('public_id', $publicId)->exists(), 404);

    return response()->json([
        'name' => 'Forever Armory',
        'short_name' => 'Armería',
        'start_url' => '/a/'.$publicId,
        'scope' => '/',
        'display' => 'standalone',
        'background_color' => '#0b0807',
        'theme_color' => '#0b0807',
        'lang' => 'es',
        'icons' => [
            ['src' => '/app/icons/icon-192.png', 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'any'],
            ['src' => '/app/icons/icon-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any'],
            ['src' => '/app/icons/maskable-192.png', 'sizes' => '192x192', 'type' => 'image/png', 'purpose' => 'maskable'],
            ['src' => '/app/icons/maskable-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'maskable'],
        ],
    ], 200, ['Content-Type' => 'application/manifest+json']);
})->where('publicId', '[A-Za-z0-9]+');
