<?php

namespace App\Http\Controllers;

use App\Models\Icon;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

class IconController extends Controller
{
    public function show(int $fileDataId): BinaryFileResponse
    {
        $icon = Icon::find($fileDataId);
        abort_if(! $icon, 404);

        $path = rtrim(config('armory.icons_path'), '/').'/'.strtolower($icon->name).'.png';
        abort_if(! is_file($path), 404);

        return response()->file($path, [
            'Content-Type' => 'image/png',
            'Cache-Control' => 'public, max-age=2592000, immutable',
        ]);
    }
}
