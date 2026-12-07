<?php

namespace Tests\Feature;

use App\Models\BnetCharacter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class BnetTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['armory.bnet.id' => 'id', 'armory.bnet.secret' => 'secret']);
        $fx = fn ($n) => json_decode(file_get_contents(base_path("tests/Fixtures/bnet/{$n}.json")), true);
        Http::fake([
            'oauth.battle.net/*' => Http::response(['access_token' => 't']),
            'eu.api.blizzard.com/profile/wow/character/*/achievements/statistics*' => Http::response($fx('statistics-achievements')),
            'eu.api.blizzard.com/profile/wow/character/letual-earthshock/equipment*' => Http::response($fx('equipment')),
            'eu.api.blizzard.com/profile/wow/character/letual-earthshock/statistics*' => Http::response($fx('statistics')),
            'eu.api.blizzard.com/profile/wow/character/letual-earthshock/specializations*' => Http::response($fx('specializations')),
            'eu.api.blizzard.com/profile/wow/character/letual-earthshock/professions*' => Http::response($fx('professions')),
            'eu.api.blizzard.com/profile/wow/character/letual-earthshock/reputations*' => Http::response($fx('reputations')),
            'eu.api.blizzard.com/profile/wow/character/letual-earthshock/character-media*' => Http::response($fx('character-media')),
            'eu.api.blizzard.com/profile/wow/character/letual-earthshock*' => Http::response($fx('perfil')),
            'eu.api.blizzard.com/data/wow/guild/los-ford-mondeo/roster*' => Http::response($fx('roster')),
            'eu.api.blizzard.com/data/wow/talent-tree/index*' => Http::response($fx('tree-index')),
            'eu.api.blizzard.com/data/wow/talent-tree/1082/playable-specialization/375*' => Http::response($fx('tree-1082-375')),
            'eu.api.blizzard.com/*' => Http::response(['code' => 404], 404),
            'www.wowhead.com/forever/item=279930*' => Http::response('<wowhead><item id="279930"><name><![CDATA[Saltseer\'s Helm]]></name><level>42</level><icon displayId="1">inv_helmet_15</icon></item></wowhead>'),
            'www.wowhead.com/*' => Http::response('<wowhead><item><level>30</level><icon>inv_misc_questionmark</icon></item></wowhead>'),
            'nether.wowhead.com/*' => Http::response(['name' => 'x', 'icon' => 'spell_nature_lightning']),
        ]);
    }

    public function test_ficha_desde_battlenet(): void
    {
        $r = $this->getJson('/api/c/eu/letual-earthshock')->assertOk()
            ->assertJsonPath('character.name', 'Letual Earthshock')
            ->assertJsonPath('character.class.file', 'SHAMAN')
            ->assertJsonPath('character.guild.slug', 'los-ford-mondeo')
            ->assertJsonPath('snapshot.gear.1.name', 'Yelmo de Videntesal')
            ->assertJsonPath('snapshot.gear.1.itemLevel', 42)
            ->assertJsonPath('snapshot.gear.1.info.icon', 'inv_helmet_15')
            ->assertJsonPath('snapshot.skills.0.name', 'Peletería')
            ->assertJsonPath('snapshot.reputation.0.label', 'Neutral');
        $this->assertSame('Combate elemental', $r->json('snapshot.talentsApi.specs.0.name'));
        $this->assertSame(31, $r->json('snapshot.talentsApi.specs.0.points'));
        $nodes = collect($r->json('snapshot.talentsApi.specs.0.nodes'));
        $this->assertSame(16, $nodes->count());
        $this->assertSame(3, $nodes->firstWhere('name', 'Convección')['rank']);
        $this->assertNotNull($r->json('character.avgItemLevel'));
        $this->assertSame(1, BnetCharacter::count());
        // Un punto de evolución por día
        $this->assertCount(1, $r->json('history'));
        $this->assertSame($r->json('character.avgItemLevel'), $r->json('history.0.il'));
        $this->get('/vs/eu/letual-earthshock/otro-apellido')->assertOk();

        // La segunda visita sale de la base de datos
        $before = Http::recorded()->count();
        $this->getJson('/api/c/eu/letual-earthshock')->assertOk();
        $this->assertSame($before, Http::recorded()->count());
    }

    public function test_personaje_inexistente_y_region_invalida(): void
    {
        $this->getJson('/api/c/eu/nadie-nunca')->assertNotFound();
        $this->getJson('/api/c/xx/letual-earthshock')->assertNotFound();
    }

    public function test_hermandad_y_buscador(): void
    {
        $this->getJson('/api/g/eu/los-ford-mondeo')->assertOk()
            ->assertJsonPath('guild.name', 'Los Ford Mondeo')
            ->assertJsonPath('members.0.rank', 'Maestro de hermandad');

        $this->getJson('/api/search?q=Letual Earthshock')->assertOk()
            ->assertJsonPath('results.0.slug', 'letual-earthshock');
        $this->getJson('/api/search?q=letual')->assertOk()->assertJsonCount(1, 'results');
        $this->get('/c/eu/letual-earthshock')->assertOk()->assertSee('Letual Earthshock', false);
    }

    public function test_progreso_de_hermandad(): void
    {
        $r = $this->getJson('/api/g/eu/los-ford-mondeo/progress')->assertOk()
            ->assertJsonPath('guild.name', 'Los Ford Mondeo');
        $inst = collect($r->json('instances'));
        $deadmines = $inst->firstWhere('name', 'Minas de la Muerte');
        $this->assertNotNull($deadmines);
        $this->assertSame('Edwin VanCleef', $deadmines['bosses'][0]['boss']);
        // 17 miembros de nivel 10 o más con la misma estadística de prueba
        $this->assertCount(17, $deadmines['bosses'][0]['members']);
        $this->assertSame('Sima Ígnea', $inst->first()['name']);
    }

    public function test_estado_y_refresco(): void
    {
        $this->getJson('/api/health')->assertOk()->assertJsonPath('ok', true);

        $this->getJson('/api/c/eu/letual-earthshock')->assertOk();
        BnetCharacter::query()->update(['fetched_at' => time() - 86400, 'viewed_at' => time()]);
        $this->artisan('armory:refresh')->expectsOutputToContain('Fichas refrescadas: 1')->assertSuccessful();
        $this->assertGreaterThan(time() - 60, BnetCharacter::first()->fetched_at);
    }
}
