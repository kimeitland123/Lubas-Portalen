<?php
/* 1.26.0: sidene (portal og app) vises bare på adresser som hører til en kunde eller testmiljøet. Sidene har ingen data,
   men en ukjent adresse skal ikke vise at portalen finnes. Lett kontroll uten databasen. Kalles med programmappen som argument. */
declare(strict_types=1);
return static function (string $app): void {
  require_once $app . '/lib/kjerne.php';
  require_once $app . '/lib/kundeoppsett.php';
  $cfg = getenv('LPP_CONFIG') ?: $app . '/config.php';
  if (!is_file($cfg)) return;
  try { $ingen = []; Kundeoppsett::velg(require $cfg, $cfg, false, $ingen); }
  catch (Feil $e) { http_response_code($e->http); header('Content-Type: text/plain; charset=utf-8'); header('X-Robots-Tag: noindex, nofollow'); exit($e->getMessage()); }
  catch (RuntimeException $e) { error_log('LuBaS kunder: ' . $e->getMessage()); http_response_code(500); header('Content-Type: text/plain; charset=utf-8'); exit('Oppsettet for kunder har en feil. Se loggen på serveren.'); }
};
