<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class BnetCharacter extends Model
{
    protected $guarded = ['id'];

    protected $hidden = ['data'];

    protected function casts(): array
    {
        return ['data' => 'array', 'avg_item_level' => 'decimal:1'];
    }

    public function summary(): array
    {
        $d = $this->data ?? [];

        return [
            'name' => $this->name,
            'realm' => 'Forever',
            'level' => $this->level,
            'class' => ['file' => $this->class_file, 'name' => $this->class_name],
            'race' => ['name' => $this->race_name],
            'faction' => $d['faction'] ?? null,
            'spec' => $d['talentsApi']['spec'] ?? null,
            'avgItemLevel' => $this->avg_item_level !== null ? (float) $this->avg_item_level : null,
            'guild' => $this->guild_name ? ['name' => $this->guild_name, 'slug' => $this->guild_slug] : null,
            'public' => true,
            'capturedAt' => $this->fetched_at,
            'source' => 'bnet',
            'region' => $this->region,
            'slug' => $this->slug,
            'media' => $d['media'] ?? null,
        ];
    }
}
