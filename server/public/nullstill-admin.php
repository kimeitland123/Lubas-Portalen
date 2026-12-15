<?php
/* LuBaS-portalen: ny innlogging for Driftsadministrator, når ingen Driftsadministrator kommer inn.
   Virker bare når config.php har en oppsettnøkkel (minst 20 tegn). Hver nøkkel kan brukes én gang.
   Finnes e-posten som Driftsadministrator: nytt midlertidig passord, tofaktor settes opp på nytt, sperren oppheves.
   Finnes e-posten ikke: en ny Driftsadministrator lages. Passordet vises én gang. Slett filen etterpå, og tøm nøkkelen i config.php. */
declare(strict_types=1);
require (getenv('LPP_APP_DIR') ?: __DIR__ . '/../../lpp-app') . '/bootstrap.php';
header('Content-Type: text/html; charset=utf-8'); header('Cache-Control: no-store'); header('X-Robots-Tag: noindex, nofollow');
header('Referrer-Policy: no-referrer'); header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
$h = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
$side = function (string $innhold) { echo '<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Ny innlogging for Driftsadministrator – LuBaS-portalen</title><style>body{font-family:system-ui,sans-serif;max-width:560px;margin:40px auto;padding:0 16px;line-height:1.5;color:#0b1626}input{display:block;width:100%;padding:8px;margin:4px 0 12px;font:inherit;box-sizing:border-box}button{padding:10px 16px;font:inherit;background:#0b1626;color:#fff;border:0;border-radius:6px;cursor:pointer}.feil{background:#fde8e8;padding:10px;border-radius:6px}.ok{background:#e6f6ee;padding:10px;border-radius:6px}code{font-size:1.3em;letter-spacing:.05em}</style></head><body><h1>Ny innlogging for Driftsadministrator</h1>' . $innhold . '</body></html>'; exit; };
$nokkel = (string)Konfig::get('oppsett_nokkel', '');
if (strlen($nokkel) < 20) $side('<p class="feil">Siden er sperret. Legg inn <b>oppsett_nokkel</b> i config.php (minst 20 tegn) for å bruke den.</p>');
$laas = Konfig::get('data_dir') . '/nullstill-brukt.txt';
$brukt = is_file($laas) ? array_filter(array_map('trim', file($laas) ?: [])) : [];
if (in_array(hash('sha256', $nokkel), $brukt, true)) $side('<p class="ok">Denne nøkkelen er allerede brukt. Slett <b>nullstill-admin.php</b> fra webhotellet, og tøm oppsettnøkkelen i config.php.</p>');
$melding = '';
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
  try {
    if (!hash_equals($nokkel, (string)($_POST['nokkel'] ?? ''))) { sleep(2); throw new Feil('invalid', 'Feil oppsettnøkkel. Den skal være nøyaktig som i config.php.'); }
    $epost = mb_strtolower(trim((string)($_POST['epost'] ?? '')));
    if (!filter_var($epost, FILTER_VALIDATE_EMAIL)) throw new Feil('invalid', 'Ugyldig e-postadresse.');
    $u = Brukere::hentEpost($epost);
    if ($u && $u['rolle'] !== 'admin') throw new Feil('invalid', 'E-postadressen tilhører en bruker som ikke er Driftsadministrator. Bruk en annen e-postadresse.');
    if ($u) {
      $pw = Innlogging::midlertidig();
      Db::q('UPDATE brukere SET pw_hash=?, must_change=1, totp_secret=NULL, totp_last=0, failed=0, locked_until=0, disabled=0 WHERE id=?', [Innlogging::hash($pw), $u['id']]);
      Logg::skriv('user.reset', 'users', $u['id'], ['epost' => $epost, 'via' => 'nullstill-admin.php'], ['id' => null, 'epost' => 'nullstill-admin.php']);
      $hva = 'Driftsadministrator <b>' . $h($epost) . '</b> har fått nytt midlertidig passord. Tofaktor settes opp på nytt.';
    } else {
      $pw = Oppsett::masterAdmin($epost, (string)($_POST['navn'] ?? ''), 'nullstill-admin.php');
      $hva = 'Ny Driftsadministrator er laget: <b>' . $h($epost) . '</b>.';
    }
    file_put_contents($laas, hash('sha256', $nokkel) . "\n", FILE_APPEND);
    $side('<p class="ok">' . $hva . '</p><p>Midlertidig passord (vises bare nå):<br><code>' . $h($pw) . '</code></p><p>Skriv det ned nå. Gå så til portalen og logg inn med e-posten og dette passordet. Du skanner en ny QR-kode med autentiseringsappen og lager ditt eget passord.</p><p><b>Slett nullstill-admin.php fra webhotellet nå</b>, og tøm oppsettnøkkelen i config.php. Nøkkelen virker uansett ikke her igjen.</p>');
  } catch (Feil $e) { $melding = '<p class="feil">' . $h($e->getMessage()) . '</p>'; }
  catch (Throwable $e) { error_log('LPP nullstill: ' . $e->getMessage()); $melding = '<p class="feil">Noe gikk galt mot databasen. Sjekk at config.php har riktig db_user og db_pass. Prøv igjen.</p>'; }
}
$side($melding . '<p>Skriv e-posten du vil logge inn med. Finnes den som Driftsadministrator, får den nytt passord. Finnes den ikke, lages en ny Driftsadministrator.</p><form method="post" autocomplete="off">
<label>Oppsettnøkkel (fra config.php)<input name="nokkel" type="password" required></label>
<label>E-post<input name="epost" type="email" required></label>
<label>Navnet ditt (brukes bare hvis det lages en ny Driftsadministrator)<input name="navn"></label>
<button type="submit">Lag ny innlogging</button></form>');
