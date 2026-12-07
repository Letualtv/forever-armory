<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Personajes leídos de la API de Battle.net (sin addon)
        Schema::create('bnet_characters', function (Blueprint $table) {
            $table->id();
            $table->string('region', 4);
            $table->string('slug', 80);
            $table->unsignedBigInteger('bnet_id')->nullable();
            $table->string('name', 80);
            $table->unsignedSmallInteger('level')->nullable();
            $table->string('class_file', 32)->nullable();
            $table->string('class_name', 64)->nullable();
            $table->string('race_name', 64)->nullable();
            $table->string('guild_slug', 80)->nullable();
            $table->string('guild_name', 80)->nullable();
            $table->decimal('avg_item_level', 5, 1)->nullable();
            $table->longText('data')->nullable();
            $table->unsignedBigInteger('fetched_at')->nullable();
            $table->unsignedBigInteger('viewed_at')->nullable();
            $table->timestamps();

            $table->unique(['region', 'slug']);
            $table->index('name');
            $table->index('guild_slug');
        });

        // Datos de Wowhead por objeto o hechizo (nivel de objeto, icono)
        Schema::create('wowhead_cache', function (Blueprint $table) {
            $table->string('type', 8);
            $table->unsignedBigInteger('id');
            $table->unsignedSmallInteger('level')->nullable();
            $table->string('icon', 120)->nullable();
            $table->string('name', 160)->nullable();
            $table->unsignedBigInteger('fetched_at');
            $table->primary(['type', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('wowhead_cache');
        Schema::dropIfExists('bnet_characters');
    }
};
