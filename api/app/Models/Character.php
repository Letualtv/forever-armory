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
        'current', 'fingerprint',
    ];

    protected $hidden = ['current'];

    protected function casts(): array
    {
        return ['current' => 'array'];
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
            'capturedAt' => $this->last_captured_at,
        ];
    }
}
