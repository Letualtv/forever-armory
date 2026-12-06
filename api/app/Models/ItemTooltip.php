<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ItemTooltip extends Model
{
    protected $primaryKey = 'item_string';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $fillable = ['item_string', 'item_id', 'name', 'quality', 'icon', 'tooltip'];

    protected function casts(): array
    {
        return ['tooltip' => 'array'];
    }
}
