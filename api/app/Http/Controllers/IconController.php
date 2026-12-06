<?php

namespace App\Http\Controllers;

use App\Models\Icon;
use Symfony\Component\HttpFoundation\Response;

class IconController extends Controller
{
    public function show(int $fileDataId): Response
    {
        $icon = Icon::find($fileDataId);
        abort_if(! $icon, 404);

        $name = strtolower($icon->name);
        $path = rtrim(config('armory.icons_path'), '/').'/'.$name.'.png';

        if (is_file($path)) {
            return response()->file($path, [
                'Content-Type' => 'image/png',
                'Cache-Control' => 'public, max-age=2592000, immutable',
            ]);
        }

        $cdn = config('armory.icons_cdn');
        abort_if(! $cdn, 404);

        return redirect()->away(rtrim($cdn, '/').'/'.rawurlencode($name).'.jpg', 302, [
            'Cache-Control' => 'public, max-age=604800',
        ]);
    }
}
