<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Character extends Model
{
    protected $fillable = [
        'owner_id', 'realm', 'name', 'guid', 'level', 'class_file', 'class_name',
        'race_file', 'race_name', 'faction', 'spec_name', 'last_captured_at',
        'current', 'fingerprint', 'is_public', 'guild_id', 'guild_rank', 'guild_rank_index', 'avg_item_level',
    ];

    protected $hidden = ['current'];

    protected function casts(): array
    {
        return ['current' => 'array', 'avg_item_level' => 'decimal:1', 'is_public' => 'boolean'];
    }

    public function guild(): BelongsTo
    {
        return $this->belongsTo(Guild::class);
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(Owner::class);
    }

    public function snapshots(): HasMany
    {
        return $this->hasMany(CharacterSnapshot::class);
    }

    public function latestSnapshot(): HasOne
    {
        return $this->hasOne(CharacterSnapshot::class)->latestOfMany('captured_at');
    }

    public function summary(): array
    {
        return [
            'name' => $this->name,
            'realm' => $this->realm,
            'level' => $this->level,
            'class' => ['file' => $this->class_file, 'name' => $this->class_name],
            'race' => ['file' => $this->race_file, 'name' => $this->race_name],
            'faction' => $this->faction,
            'spec' => $this->spec_name,
            'avgItemLevel' => $this->avg_item_level !== null ? (float) $this->avg_item_level : null,
            'guild' => $this->guild_id ? ['name' => $this->guild?->name, 'rank' => $this->guild_rank] : null,
            'public' => (bool) $this->is_public,
            'capturedAt' => $this->last_captured_at,
        ];
    }
}
