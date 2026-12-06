<?php

namespace Tests\Feature;

use App\Models\Character;
use App\Models\CharacterSnapshot;
use App\Models\Icon;
use App\Models\Owner;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ArmoryApiTest extends TestCase
{
    use RefreshDatabase;

    private string $key;

    protected function setUp(): void
    {
        parent::setUp();
        $this->key = 'fa_'.str_repeat('a', 43);
    }

    private function character(array $overrides = []): array
    {
        return array_replace_recursive([
            'key' => 'Earthshock-Letual',
            'name' => 'Letual',
            'realm' => 'Earthshock',
            'level' => 45,
            'capturedAt' => 1000,
            'class' => ['file' => 'SHAMAN', 'name' => 'Chamán'],
            'race' => ['file' => 'Dwarf', 'name' => 'Enano'],
            'faction' => 'Alliance',
            'money' => 12345,
            'gear' => [
                '1' => [
                    'slot' => 1, 'itemId' => 252451, 'itemString' => '252451:8484::::::45:1489',
                    'name' => 'Yelmo de Videntesal', 'quality' => 2, 'info' => ['icon' => 133117],
                    'tooltip' => [['l' => 'Yelmo de Videntesal', 'lc' => '1eff00'], ['l' => '93 armadura']],
                ],
            ],
            'talents' => ['system' => 'traits', 'spec' => ['name' => 'Chamán']],
        ], $overrides);
    }

    private function upload(array $characters, array $trees = [], ?string $key = null)
    {
        return $this->withToken($key ?? $this->key)
            ->postJson('/api/snapshots', ['uploader' => '0.1.0', 'characters' => $characters, 'trees' => $trees]);
    }

    public function test_rechaza_subidas_sin_clave_o_con_clave_mala(): void
    {
        $this->postJson('/api/snapshots', ['characters' => []])->assertStatus(401);
        $this->withToken('nope')->postJson('/api/snapshots', ['characters' => []])->assertStatus(401);
    }

    public function test_crea_el_dueno_y_devuelve_siempre_el_mismo_enlace(): void
    {
        $first = $this->upload([$this->character()])->assertOk()->json();
        $second = $this->upload([$this->character(['capturedAt' => 2000])])->assertOk()->json();

        $this->assertSame($first['url'], $second['url']);
        $this->assertStringContainsString('/a/'.$first['publicId'], $first['url']);
        $this->assertSame(['Earthshock-Letual'], $second['characters']);
        $this->assertDatabaseCount('owners', 1);
        $this->assertDatabaseMissing('owners', ['key_hash' => $this->key]);
    }

    public function test_no_guarda_capturas_mas_antiguas(): void
    {
        $this->upload([$this->character(['capturedAt' => 2000, 'level' => 46])]);
        $this->upload([$this->character(['capturedAt' => 1000, 'level' => 45])]);

        $this->assertSame(1, CharacterSnapshot::count());
        $this->assertSame(46, Character::first()->level);
    }

    public function test_cada_clave_tiene_sus_propios_personajes(): void
    {
        $this->upload([$this->character()]);
        $this->upload([$this->character()], [], 'fa_'.str_repeat('b', 43));

        $this->assertDatabaseCount('owners', 2);
        $this->assertDatabaseCount('characters', 2);
    }

    public function test_lista_y_ficha_publicas(): void
    {
        $publicId = $this->upload([$this->character()])->json('publicId');

        $this->getJson("/api/a/{$publicId}")
            ->assertOk()
            ->assertJsonPath('characters.0.name', 'Letual')
            ->assertJsonPath('characters.0.spec', 'Chamán');

        $this->getJson("/api/a/{$publicId}/Earthshock/Letual")
            ->assertOk()
            ->assertJsonPath('snapshot.gear.1.name', 'Yelmo de Videntesal')
            ->assertJsonPath('snapshot.gear.1.tooltip.1.l', '93 armadura');

        $this->getJson('/api/a/noexiste')->assertNotFound();
    }

    public function test_rellena_tooltips_que_faltan_con_la_cache(): void
    {
        $this->upload([$this->character()]);
        $sinTooltip = $this->character(['capturedAt' => 2000]);
        unset($sinTooltip['gear']['1']['tooltip']);
        $publicId = $this->upload([$sinTooltip])->json('publicId');

        $this->getJson("/api/a/{$publicId}/Earthshock/Letual")
            ->assertJsonPath('snapshot.gear.1.tooltip.0.l', 'Yelmo de Videntesal')
            ->assertJsonPath('snapshot.gear.1.tooltipFromCache', true);
    }

    public function test_guarda_y_sirve_arboles_de_talentos(): void
    {
        $tree = ['treeId' => 1082, 'hash' => '1,2,3', 'locale' => 'esES', 'class' => 'SHAMAN',
            'nodes' => [['id' => 104724, 'x' => 9680, 'y' => 5730, 'entries' => [['name' => 'Mareas vivas']]]]];

        $this->upload([], [$tree])->assertOk();
        $this->upload([], [array_merge($tree, ['hash' => '4,5,6'])])->assertOk();

        $this->assertDatabaseCount('talent_trees', 1);
        $this->getJson('/api/trees/1082?locale=esES')
            ->assertOk()
            ->assertJsonPath('hash', '4,5,6')
            ->assertJsonPath('nodes.0.entries.0.name', 'Mareas vivas');
    }

    public function test_historial(): void
    {
        $this->upload([$this->character(['capturedAt' => 1000, 'level' => 44])]);
        $publicId = $this->upload([$this->character(['capturedAt' => 2000, 'level' => 45])])->json('publicId');

        $this->getJson("/api/a/{$publicId}/Earthshock/Letual/history")
            ->assertOk()
            ->assertJsonCount(2, 'history')
            ->assertJsonPath('history.1.level', 45);
    }

    public function test_regenerar_el_enlace_invalida_el_anterior(): void
    {
        $old = $this->upload([$this->character()])->json('publicId');
        $new = $this->withToken($this->key)->postJson('/api/owner/rotate-link')->assertOk()->json('publicId');

        $this->assertNotSame($old, $new);
        $this->getJson("/api/a/{$old}")->assertNotFound();
        $this->getJson("/api/a/{$new}")->assertOk();
    }

    public function test_rechaza_subidas_demasiado_grandes(): void
    {
        config(['armory.max_payload' => 100]);
        $this->upload([$this->character()])->assertStatus(413);
    }

    public function test_valida_el_formato(): void
    {
        $this->upload([['name' => 'Sin reino']])->assertStatus(422);
    }

    public function test_solo_guarda_captura_completa_cuando_algo_cambia(): void
    {
        $this->upload([$this->character(['capturedAt' => 1000, 'money' => 100])]);
        $this->upload([$this->character(['capturedAt' => 2000, 'money' => 200])]);
        $publicId = $this->upload([$this->character(['capturedAt' => 3000, 'level' => 46])])->json('publicId');

        $this->assertSame(3, CharacterSnapshot::count());
        $this->assertSame(2, CharacterSnapshot::whereNotNull('payload')->count());

        $this->getJson("/api/a/{$publicId}/Earthshock/Letual")->assertJsonPath('snapshot.level', 46);
        $this->getJson("/api/a/{$publicId}/Earthshock/Letual/history")
            ->assertJsonPath('history.1.changed', false)
            ->assertJsonPath('history.1.money', 200);
    }

    public function test_no_reescribe_tooltips_ya_conocidos(): void
    {
        $this->upload([$this->character()]);
        $this->upload([$this->character(['capturedAt' => 2000, 'gear' => ['1' => ['tooltip' => [['l' => 'Otro texto']]]]])]);

        $this->assertSame('Yelmo de Videntesal', \App\Models\ItemTooltip::first()->tooltip[0]['l']);
    }

    public function test_acepta_subidas_comprimidas_con_gzip(): void
    {
        $body = gzencode(json_encode(['uploader' => '0.1.0', 'characters' => [$this->character()]]));

        $this->call('POST', '/api/snapshots', [], [], [], [
            'HTTP_AUTHORIZATION' => 'Bearer '.$this->key,
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_CONTENT_ENCODING' => 'gzip',
        ], $body)->assertOk()->assertJsonPath('characters.0', 'Earthshock-Letual');

        $this->call('POST', '/api/snapshots', [], [], [], [
            'HTTP_AUTHORIZATION' => 'Bearer '.$this->key,
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
            'HTTP_CONTENT_ENCODING' => 'gzip',
        ], 'esto no es gzip')->assertStatus(400);
    }

    public function test_ignora_capturas_vacias_al_cerrar_sesion(): void
    {
        $this->upload([$this->character(['capturedAt' => 1000, 'stats' => ['health' => 2875]])]);
        $vacia = $this->character(['capturedAt' => 2000, 'stats' => ['health' => 0]]);
        $vacia['gear'] = [];
        $publicId = $this->upload([$vacia])->json('publicId');

        $this->getJson("/api/a/{$publicId}/Earthshock/Letual")
            ->assertJsonPath('snapshot.gear.1.name', 'Yelmo de Videntesal')
            ->assertJsonPath('character.capturedAt', 1000);
    }

    public function test_renombra_por_guid_nombre_y_apellido(): void
    {
        $this->upload([$this->character(['guid' => 'Player-1-AAA'])]);
        $nuevo = $this->character(['guid' => 'Player-1-AAA', 'capturedAt' => 2000, 'realm' => 'Forever', 'name' => 'Letual Earthshock']);
        $publicId = $this->upload([$nuevo])->json('publicId');

        $this->assertDatabaseCount('characters', 1);
        $this->getJson("/api/a/{$publicId}")->assertJsonPath('characters.0.name', 'Letual Earthshock');
        $this->getJson("/api/a/{$publicId}/Forever/Letual%20Earthshock")->assertOk();
    }

    public function test_hermandad_cruza_la_lista_con_los_usuarios_del_addon(): void
    {
        $guild = ['name' => 'Los Golosos', 'rank' => 'Oficial', 'rankIndex' => 1];
        $roster = ['key' => 'Earthshock-Los Golosos', 'name' => 'Los Golosos', 'realm' => 'Earthshock', 'faction' => 'Alliance', 'capturedAt' => 500,
            'members' => [
                ['name' => 'Letual', 'rank' => 'Oficial', 'rankIndex' => 1, 'level' => 45, 'class' => 'SHAMAN', 'online' => true],
                ['name' => 'Pepe-Lopez', 'rank' => 'Miembro', 'rankIndex' => 3, 'level' => 30, 'class' => 'WARRIOR'],
                ['name' => 'Ana', 'rank' => 'Miembro', 'rankIndex' => 3, 'level' => 60, 'class' => 'MAGE'],
            ]];
        $mine = $this->upload([$this->character(['guild' => $guild])], [], null)->json('publicId');
        $this->withToken($this->key)->postJson('/api/snapshots', ['characters' => [], 'guilds' => [$roster]])->assertOk();

        // Otro jugador de la misma hermandad, con nombre y apellido
        $otherKey = 'fa_'.str_repeat('c', 43);
        $pepe = $this->character(['name' => 'Pepe Lopez', 'level' => 30, 'guild' => ['name' => 'Los Golosos', 'rank' => 'Miembro', 'rankIndex' => 3]]);
        $this->upload([$pepe], [], $otherKey)->assertOk();

        $res = $this->getJson("/api/a/{$mine}/Earthshock/Letual/guild")->assertOk()
            ->assertJsonPath('guild.name', 'Los Golosos')
            ->assertJsonPath('guild.members', 3)
            ->assertJsonPath('guild.withAddon', 2)
            ->assertJsonPath('members.0.name', 'Letual');

        $pepeRow = collect($res->json('members'))->firstWhere('name', 'Pepe Lopez');
        $this->assertTrue($pepeRow['addon']);

        $this->getJson("/api/a/{$mine}/Earthshock/Letual/guild/{$pepeRow['id']}")
            ->assertOk()->assertJsonPath('character.name', 'Pepe Lopez');
    }

    public function test_no_se_ve_a_miembros_de_otra_hermandad(): void
    {
        $mine = $this->upload([$this->character(['guild' => ['name' => 'A']])])->json('publicId');
        $otherKey = 'fa_'.str_repeat('d', 43);
        $this->upload([$this->character(['name' => 'Otro', 'guild' => ['name' => 'B']])], [], $otherKey);
        $other = Character::where('name', 'Otro')->first();

        $this->getJson("/api/a/{$mine}/Earthshock/Letual/guild/{$other->id}")->assertNotFound();
        $this->getJson("/api/a/{$mine}/Earthshock/Letual/guild")->assertOk()->assertJsonPath('guild.members', 1);
    }

    public function test_perfil_publico_y_buscador(): void
    {
        $this->upload([$this->character(['public' => false, 'guild' => ['name' => 'Los Golosos']])]);
        $this->getJson('/api/search?q=Let')->assertOk()->assertJsonCount(0, 'results');

        // Sin la marca (addon nuevo por defecto) es público
        $this->upload([$this->character(['capturedAt' => 2000, 'money' => 12345, 'guild' => ['name' => 'Los Golosos']])]);
        $id = $this->getJson('/api/search?q=Let')->assertJsonCount(1, 'results')->json('results.0.id');
        $this->getJson('/api/search?q=golosos')->assertJsonCount(1, 'results');
        $this->getJson('/api/search?q=letual earth')->assertJsonCount(1, 'results');
        $this->getJson('/api/search?q=letual nadie')->assertJsonCount(0, 'results');
        $this->getJson('/api/search?q=x')->assertJsonCount(0, 'results');

        $this->getJson("/api/public/{$id}")->assertOk()->assertJsonPath('snapshot.gear.1.name', 'Yelmo de Videntesal')
            ->assertJsonMissingPath('snapshot.money');
        $this->get("/p/{$id}")->assertOk()->assertSee('og:title', false)->assertSee('Letual', false);

        // Si lo vuelve a hacer privado, desaparece
        $this->upload([$this->character(['capturedAt' => 3000, 'public' => false])]);
        $this->getJson("/api/public/{$id}")->assertNotFound();
        $this->getJson('/api/search?q=Let')->assertJsonCount(0, 'results');
    }

    public function test_iconos(): void
    {
        $dir = sys_get_temp_dir().'/fa-icons-'.uniqid();
        mkdir($dir);
        file_put_contents($dir.'/inv_helmet_04.png', 'PNG');
        config(['armory.icons_path' => $dir]);
        Icon::create(['file_data_id' => 133117, 'name' => 'inv_helmet_04']);

        $this->get('/api/icons/133117.png')->assertOk();
        $this->get('/api/icons/1.png')->assertNotFound();
        file_put_contents($dir.'/id-7941422.png', 'PNG');
        $this->get('/api/icons/7941422.png')->assertOk()->assertHeader('Content-Type', 'image/png');

        \Illuminate\Support\Facades\Http::fake([
            'wow.zamimg.com/*' => \Illuminate\Support\Facades\Http::response('JPGDATA', 200, ['Content-Type' => 'image/jpeg']),
        ]);
        Icon::create(['file_data_id' => 135600, 'name' => 'Spell_Nature_Lightning']);
        $this->get('/api/icons/135600.png')->assertOk()->assertHeader('Content-Type', 'image/jpeg');
        $this->assertFileExists($dir.'/spell_nature_lightning.jpg');
        \Illuminate\Support\Facades\Http::assertSentCount(1);
        $this->get('/api/icons/135600.png')->assertOk(); // ya en disco: no vuelve a la CDN
        \Illuminate\Support\Facades\Http::assertSentCount(1);
        $this->get('/api/icons/name/classicon_shaman.jpg')->assertOk();
        $this->get('/api/icons/name/../../etc.jpg')->assertNotFound();
    }

    public function test_pagina_publica_minima(): void
    {
        $publicId = $this->upload([$this->character()])->json('publicId');
        $this->get("/a/{$publicId}")->assertOk()->assertSee('Forever Armory');
        $this->get("/a/{$publicId}/manifest.webmanifest")->assertOk()->assertJsonPath('start_url', "/a/{$publicId}");
        $this->get('/a/noexiste/manifest.webmanifest')->assertNotFound();
    }
}
