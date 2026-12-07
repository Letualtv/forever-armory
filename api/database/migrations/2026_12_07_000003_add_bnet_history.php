<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Un punto por personaje y día para la gráfica de evolución del nivel de objeto
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('bnet_history', function (Blueprint $t) {
            $t->id();
            $t->foreignId('bnet_character_id')->constrained('bnet_characters')->cascadeOnDelete();
            $t->string('day', 10);
            $t->decimal('item_level', 6, 1)->nullable();
            $t->unsignedSmallInteger('level')->nullable();
            $t->unique(['bnet_character_id', 'day']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('bnet_history');
    }
};
