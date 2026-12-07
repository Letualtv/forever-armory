<?php

use Illuminate\Support\Facades\Schedule;

// Fichas visitadas: refresco diario de madrugada (hora del servidor)
Schedule::command('armory:refresh')->dailyAt('05:15')->withoutOverlapping();
