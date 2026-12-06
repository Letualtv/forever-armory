<?php

namespace App\Http\Controllers;

use App\Models\Owner;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class OwnerController extends Controller
{
    // Genera un enlace público nuevo; el anterior deja de funcionar.
    public function rotateLink(Request $request): JsonResponse
    {
        $key = $request->bearerToken();
        $owner = Owner::isValidKey($key) ? Owner::findByKey($key) : null;
        if (! $owner) {
            return response()->json(['error' => 'Clave de subida no válida.'], 401);
        }

        $owner->update(['public_id' => Owner::newPublicId()]);

        return response()->json(['url' => $owner->publicUrl(), 'publicId' => $owner->public_id]);
    }
}
