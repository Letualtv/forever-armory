<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Dueño = una clave de subida. Solo se guarda su sha256.
        Schema::create('owners', function (Blueprint $table) {
            $table->id();
            $table->char('key_hash', 64)->unique();
            $table->string('public_id', 16)->unique();
            $table->timestamp('last_upload_at')->nullable();
            $table->timestamps();
        });

        Schema::create('characters', function (Blueprint $table) {
            $table->id();
            $table->foreignId('owner_id')->constrained()->cascadeOnDelete();
            $table->string('realm', 64);
            $table->string('name', 64);
            $table->string('guid', 64)->nullable();
            $table->unsignedSmallInteger('level')->nullable();
            $table->string('class_file', 32)->nullable();
            $table->string('class_name', 64)->nullable();
            $table->string('race_file', 32)->nullable();
            $table->string('race_name', 64)->nullable();
            $table->string('faction', 16)->nullable();
            $table->string('spec_name', 64)->nullable();
            $table->unsignedBigInteger('last_captured_at')->nullable();
            // Última captura completa (la que se muestra) y huella de lo que importa
            $table->longText('current')->nullable();
            $table->char('fingerprint', 40)->nullable();
            $table->timestamps();

            $table->unique(['owner_id', 'realm', 'name']);
        });

        Schema::create('character_snapshots', function (Blueprint $table) {
            $table->id();
            $table->foreignId('character_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('captured_at');
            $table->unsignedSmallInteger('level')->nullable();
            $table->unsignedBigInteger('money')->nullable();
            // Solo se guarda completa cuando cambia equipo, nivel o talentos
            $table->char('fingerprint', 40)->nullable();
            $table->longText('payload')->nullable();
            $table->timestamps();

            $table->unique(['character_id', 'captured_at']);
        });

        // Caché de tooltips por si una captura llega sin ellos (objeto sin caché en el cliente).
        Schema::create('item_tooltips', function (Blueprint $table) {
            $table->string('item_string', 191)->primary();
            $table->unsignedInteger('item_id')->index();
            $table->string('name')->nullable();
            $table->unsignedTinyInteger('quality')->nullable();
            $table->unsignedInteger('icon')->nullable();
            $table->longText('tooltip');
            $table->timestamps();
        });

        Schema::create('talent_trees', function (Blueprint $table) {
            $table->id();
            $table->unsignedInteger('tree_id');
            $table->string('locale', 8);
            $table->string('hash', 191);
            $table->string('class_file', 32)->nullable();
            $table->longText('payload');
            $table->timestamps();

            $table->unique(['tree_id', 'locale']);
        });

        // fileDataID -> nombre del icono (listfile de la comunidad)
        Schema::create('icons', function (Blueprint $table) {
            $table->unsignedInteger('file_data_id')->primary();
            $table->string('name', 191);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('icons');
        Schema::dropIfExists('talent_trees');
        Schema::dropIfExists('item_tooltips');
        Schema::dropIfExists('character_snapshots');
        Schema::dropIfExists('characters');
        Schema::dropIfExists('owners');
    }
};
