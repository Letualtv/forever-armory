<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Str;

class Owner extends Model
{
    public const KEY_PATTERN = '/^fa_[A-Za-z0-9_-]{40,128}$/';

    protected $fillable = ['key_hash', 'public_id', 'last_upload_at'];

    protected $hidden = ['key_hash'];

    protected function casts(): array
    {
        return ['last_upload_at' => 'datetime'];
    }

    public static function isValidKey(?string $key): bool
    {
        return is_string($key) && preg_match(self::KEY_PATTERN, $key) === 1;
    }

    public static function hashKey(string $key): string
    {
        return hash('sha256', $key);
    }

    public static function findByKey(string $key): ?self
    {
        return static::where('key_hash', static::hashKey($key))->first();
    }

    public static function findOrCreateByKey(string $key): self
    {
        return static::firstOrCreate(
            ['key_hash' => static::hashKey($key)],
            ['public_id' => static::newPublicId()],
        );
    }

    public static function newPublicId(): string
    {
        do {
            $id = Str::random(10);
        } while (static::where('public_id', $id)->exists());

        return $id;
    }

    public function characters(): HasMany
    {
        return $this->hasMany(Character::class);
    }

    public function publicUrl(): string
    {
        return url('/a/'.$this->public_id);
    }
}
