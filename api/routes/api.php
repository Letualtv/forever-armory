<?php

use App\Http\Controllers\ArmoryController;
use App\Http\Controllers\IconController;
use App\Http\Controllers\OwnerController;
use App\Http\Controllers\SnapshotController;
use App\Http\Controllers\TalentTreeController;
use Illuminate\Support\Facades\Route;

Route::middleware('throttle:uploads')->group(function () {
    Route::post('/snapshots', [SnapshotController::class, 'store']);
    Route::post('/owner/rotate-link', [OwnerController::class, 'rotateLink']);
});

Route::middleware('throttle:public')->group(function () {
    Route::get('/a/{publicId}', [ArmoryController::class, 'index']);
    Route::get('/a/{publicId}/{realm}/{name}', [ArmoryController::class, 'show']);
    Route::get('/a/{publicId}/{realm}/{name}/history', [ArmoryController::class, 'history']);
    Route::get('/trees/{treeId}', [TalentTreeController::class, 'show'])->whereNumber('treeId');
    Route::get('/icons/{fileDataId}.png', [IconController::class, 'show'])->whereNumber('fileDataId');
});
