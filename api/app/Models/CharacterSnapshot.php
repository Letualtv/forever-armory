<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CharacterSnapshot extends Model
{
    protected $fillable = ['character_id', 'captured_at', 'level', 'money', 'fingerprint', 'payload'];

    protected function casts(): array
    {
        return ['payload' => 'array'];
    }

    public function character(): BelongsTo
    {
        return $this->belongsTo(Character::class);
    }
}
