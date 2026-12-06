<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Guild extends Model
{
    protected $fillable = ['key', 'name', 'realm', 'faction', 'roster', 'roster_at'];

    protected $hidden = ['roster'];

    protected function casts(): array
    {
        return ['roster' => 'array'];
    }

    public static function keyFor(string $realm, string $name, ?string $faction): string
    {
        return sha1(mb_strtolower(trim($realm)).'|'.mb_strtolower(trim($name)).'|'.mb_strtolower((string) $faction));
    }

    public static function findOrCreateFor(string $realm, string $name, ?string $faction): self
    {
        return static::firstOrCreate(
            ['key' => static::keyFor($realm, $name, $faction)],
            ['name' => $name, 'realm' => $realm, 'faction' => $faction],
        );
    }

    public function characters(): HasMany
    {
        return $this->hasMany(Character::class);
    }

    // En la lista del juego el nombre puede venir como "Nombre-Apellido" o "Nombre Apellido".
    public static function normalizeName(string $name): string
    {
        return mb_strtolower(trim(preg_replace('/[\s\-]+/u', ' ', $name)));
    }
}
