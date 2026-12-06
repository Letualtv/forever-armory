<?php

use App\Models\Character;
use App\Models\Owner;
use Illuminate\Support\Facades\Route;

// La PWA es una sola página. Se sirve con las etiquetas de vista previa (Open Graph)
// rellenadas para que al pegar el enlace en WhatsApp o Discord salga el personaje.
$page = function (?Character $c, string $url) {
    $html = file_get_contents(public_path('app/index.html'));

    if ($c) {
        $title = e($c->name.' · Nivel '.$c->level.' '.$c->class_name);
        $desc = e(trim(implode(' · ', array_filter([
            $c->race_name, $c->spec_name,
            $c->avg_item_level ? 'Nivel de objeto '.number_format((float) $c->avg_item_level, 1, ',', '') : null,
            $c->guild?->name ? '<'.$c->guild->name.'>' : null,
        ]))));
        $class = strtolower((string) ($c->class_file ?: 'warrior'));
        $meta = <<<HTML
            <meta property="og:type" content="profile">
            <meta property="og:title" content="{$title}">
            <meta property="og:description" content="{$desc} — Forever Armory">
            <meta property="og:url" content="{$url}">
            <meta property="og:image" content="https://wow.zamimg.com/images/wow/icons/large/classicon_{$class}.jpg">
            <meta name="twitter:card" content="summary">
            HTML;
        $html = str_replace('<title>Forever Armory</title>', "<title>{$title} · Forever Armory</title>\n".$meta, $html);
    }

    return response($html, 200, [
        'Content-Type' => 'text/html; charset=utf-8',
        'Cache-Control' => 'no-cache',
        'X-Robots-Tag' => 'noindex',
    ]);
};

Route::get('/', fn () => $page(null, url('/')));

Route::get('/a/{publicId}', function (string $publicId) use ($page) {
    $owner = Owner::where('public_id', $publicId)->first();
    $c = $owner?->characters()->with('guild')->orderByDesc('last_captured_at')->first();

    return $page($c, url('/a/'.$publicId));
})->where('publicId', '[A-Za-z0-9]+');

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
        'background_color' => '#170e09',
        'theme_color' => '#170e09',
        'lang' => 'es',
        'icons' => [
            ['src' => '/app/icon.svg', 'sizes' => 'any', 'type' => 'image/svg+xml', 'purpose' => 'any maskable'],
        ],
    ], 200, ['Content-Type' => 'application/manifest+json']);
})->where('publicId', '[A-Za-z0-9]+');
