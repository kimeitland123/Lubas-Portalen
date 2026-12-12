<?php
/* Egen nettside per kunde (1.26.0): innlogging og data følger adressen. Kjøres av test/kunder.sh. */
declare(strict_types=1);
require __DIR__ . '/klient.php';
[$_, $pwA, $pwB] = $argv;
$a = new Klient('alfa'); $a->vert = 'alfa.lokal'; $a->loggInn('eier@test.no', $pwA);
T::sjekk(($a->user['navn'] ?? $a->user['name'] ?? '') === 'Eier Alfa', 'Master Admin logger inn hos Alfa på Alfas adresse');
$b = new Klient('bravo'); $b->vert = 'bravo.lokal'; $b->loggInn('eier@test.no', $pwB);
T::sjekk(($b->user['navn'] ?? $b->user['name'] ?? '') === 'Eier Bravo', 'samme e-post hos Bravo er en egen konto i Bravos database');
$x = new Klient('feil'); $x->vert = 'bravo.lokal'; $x->status();
T::nektet($x, 'login', ['email' => 'eier@test.no', 'password' => $pwA . '-nytt-passord'], 'Alfas passord virker ikke hos Bravo', 401);
T::tillatt($a, 'airportsPut', ['items' => [['id' => 'lp-alfa', 'name' => 'Alfa lufthavn', 'icao' => '', 'mil' => true, 'bestilling' => ['av' => 'Kari Kunde, daglig leder', 'henvisning' => 'Avtale 2026-01']]]], 'Alfa oppretter en landingsplass');
$sa = $a->kall('start'); $sb = $b->kall('start');
T::sjekk(isset($sa->airports->{'lp-alfa'}), 'Alfa ser sin landingsplass');
T::sjekk(!isset($sb->airports->{'lp-alfa'}), 'Bravo ser ikke Alfas landingsplass');
/* Alfas økt brukt mot Bravos adresse: informasjonskapselen er bare gyldig der den ble laget. */
$a->vert = 'bravo.lokal'; [$h] = $a->raa('start');
T::sjekk($h === 401 || $h === 403, "Alfas økt gir ingen tilgang hos Bravo (HTTP $h)");
exit(T::$feil ? 1 : 0);
