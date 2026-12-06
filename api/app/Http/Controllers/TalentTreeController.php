<?php

namespace App\Http\Controllers;

use App\Models\TalentTree;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TalentTreeController extends Controller
{
    public function show(Request $request, int $treeId): JsonResponse
    {
        $locale = $request->query('locale');

        $tree = TalentTree::where('tree_id', $treeId)
            ->when($locale, fn ($q) => $q->orderByRaw('locale = ? desc', [$locale]))
            ->orderByDesc('updated_at')
            ->firstOrFail();

        return response()->json($tree->payload);
    }
}
