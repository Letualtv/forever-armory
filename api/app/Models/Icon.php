<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Icon extends Model
{
    protected $primaryKey = 'file_data_id';

    public $incrementing = false;

    public $timestamps = false;

    protected $fillable = ['file_data_id', 'name'];
}
