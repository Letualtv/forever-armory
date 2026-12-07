<?php

use App\Http\Controllers\ArmoryController;
use App\Http\Controllers\BnetController;
use App\Http\Controllers\HealthController;
use App\Http\Controllers\IconController;
use App\Http\Controllers\MediaController;
use App\Http\Controllers\OwnerController;
use App\Http\Controllers\PublicController;
use App\Http\Controllers\SnapshotController;
use App\Http\Controllers\TalentTreeController;
use App\Http\Middleware\DecompressRequest;
use Illuminate\Support\Facades\Route;

Route::middleware(['throttle:uploads', DecompressRequest::class])->group(function () {
    Route::post('/snapshots', [SnapshotController::class, 'store']);
    Route::post('/owner/rotate-link', [OwnerController::class, 'rotateLink']);
});

Route::get('/health', HealthController::class)->middleware('throttle:30,1');

Route::middleware('throttle:public')->group(function () {
    Route::get('/a/{publicId}', [ArmoryController::class, 'index']);
    Route::get('/a/{publicId}/{realm}/{name}', [ArmoryController::class, 'show']);
    Route::get('/a/{publicId}/{realm}/{name}/history', [ArmoryController::class, 'history']);
    Route::get('/a/{publicId}/{realm}/{name}/guild', [ArmoryController::class, 'guild']);
    Route::get('/a/{publicId}/{realm}/{name}/guild/{memberId}', [ArmoryController::class, 'guildMember'])->whereNumber('memberId');
    Route::get('/search', [PublicController::class, 'search']);
    Route::get('/c/{region}/{slug}', [BnetController::class, 'show'])->where('region', '[a-zA-Z]{2}');
    Route::get('/g/{region}/{slug}', [BnetController::class, 'guild'])->where('region', '[a-zA-Z]{2}');
    Route::get('/g/{region}/{slug}/progress', [BnetController::class, 'progress'])->where('region', '[a-zA-Z]{2}');
    Route::get('/public/{id}', [PublicController::class, 'show'])->whereNumber('id');
    Route::get('/trees/{treeId}', [TalentTreeController::class, 'show'])->whereNumber('treeId');
    Route::get('/media', [MediaController::class, 'show']);
    Route::get('/icons/{fileDataId}.png', [IconController::class, 'show'])->whereNumber('fileDataId');
    Route::get('/icons/name/{name}.jpg', [IconController::class, 'byName'])->where('name', '[a-z0-9_]{2,80}');
});
