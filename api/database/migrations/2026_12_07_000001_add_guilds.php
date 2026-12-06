<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('guilds', function (Blueprint $table) {
            $table->id();
            $table->char('key', 40)->unique(); // sha1(reino|nombre|facción)
            $table->string('name', 64);
            $table->string('realm', 64);
            $table->string('faction', 16)->nullable();
            $table->longText('roster')->nullable(); // miembros (sin notas)
            $table->unsignedBigInteger('roster_at')->nullable();
            $table->timestamps();
        });

        Schema::table('characters', function (Blueprint $table) {
            $table->foreignId('guild_id')->nullable()->constrained()->nullOnDelete();
            $table->string('guild_rank', 64)->nullable();
            $table->unsignedTinyInteger('guild_rank_index')->nullable();
            $table->decimal('avg_item_level', 5, 1)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('characters', function (Blueprint $table) {
            $table->dropConstrainedForeignId('guild_id');
            $table->dropColumn(['guild_rank', 'guild_rank_index', 'avg_item_level']);
        });
        Schema::dropIfExists('guilds');
    }
};
