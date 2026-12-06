<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class TalentTree extends Model
{
    protected $fillable = ['tree_id', 'locale', 'hash', 'class_file', 'payload'];

    protected function casts(): array
    {
        return ['payload' => 'array'];
    }
}
