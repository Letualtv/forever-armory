<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use RuntimeException;

// Cliente de la API de Battle.net para WoW Forever (credenciales de cliente).
// Namespaces de Forever: profile-forever-{region}, static-forever-{region}, dynamic-forever-{region}.
class Battlenet
{
    public function __construct(
        private ?string $id = null,
        private ?string $secret = null,
        private string $region = 'eu',
        private string $locale = 'es_ES',
    ) {
        $this->id ??= config('armory.bnet.id');
        $this->secret ??= config('armory.bnet.secret');
    }

    public function configured(): bool
    {
        return filled($this->id) && filled($this->secret);
    }

    public function region(string $region): static
    {
        $c = clone $this;
        $c->region = strtolower($region);

        return $c;
    }

    public function token(): string
    {
        if (! $this->configured()) {
            throw new RuntimeException('Faltan BNET_CLIENT_ID / BNET_CLIENT_SECRET');
        }

        return Cache::remember('bnet:token', now()->addHours(20), function () {
            $r = Http::asForm()->withBasicAuth($this->id, $this->secret)->timeout(15)
                ->post('https://oauth.battle.net/token', ['grant_type' => 'client_credentials']);
            if (! $r->ok()) {
                throw new RuntimeException('Token de Battle.net rechazado: HTTP '.$r->status());
            }

            return $r->json('access_token');
        });
    }

    // Slug de personaje de Forever: "nombre-apellido" en minúsculas
    public static function slug(string $name): string
    {
        return mb_strtolower(trim(preg_replace('/\s+/u', '-', $name)));
    }

    /** @return array{status:int, data:array|null} */
    public function get(string $path, string $namespace = 'profile', array $query = []): array
    {
        $r = Http::withToken($this->token())->timeout(15)->acceptJson()
            ->get("https://{$this->region}.api.blizzard.com{$path}", $query + [
                'namespace' => "{$namespace}-forever-{$this->region}",
                'locale' => $this->locale,
            ]);

        return ['status' => $r->status(), 'data' => $r->ok() ? $r->json() : null];
    }

    /**
     * Varias rutas de perfil a la vez.
     *
     * @param  array<string,string>  $paths  clave => ruta
     * @return array<string, array{status:int, data:array|null}>
     */
    public function many(array $paths, string $namespace = 'profile'): array
    {
        $token = $this->token();
        $responses = \Illuminate\Support\Facades\Http::pool(fn (\Illuminate\Http\Client\Pool $pool) => array_map(
            fn ($key) => $pool->as($key)->withToken($token)->timeout(15)->acceptJson()
                ->get("https://{$this->region}.api.blizzard.com{$paths[$key]}", [
                    'namespace' => "{$namespace}-forever-{$this->region}",
                    'locale' => $this->locale,
                ]),
            array_keys($paths)
        ));
        $out = [];
        foreach ($paths as $key => $path) {
            $r = $responses[$key] ?? null;
            $ok = $r instanceof \Illuminate\Http\Client\Response;
            $out[$key] = ['status' => $ok ? $r->status() : 0, 'data' => $ok && $r->ok() ? $r->json() : null];
        }

        return $out;
    }

    public function character(string $slug, string $sub = ''): array
    {
        return $this->get('/profile/wow/character/'.rawurlencode($slug).($sub ? "/{$sub}" : ''));
    }
}
