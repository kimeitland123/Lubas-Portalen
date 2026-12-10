<?php
/* Landingsplassportalen, nettversjon: oppsett. Kopier til config.php i samme mappe (utenfor den offentlige mappen) og fyll inn.
   Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk.
   Legg aldri config.php i den offentlige mappen, i e-post, chat eller versjonskontroll. */
return [
  // Databasen. Brukernavn og passord står bare her, i config.php på serveren.
  // Domeneshop: databaseserveren og databasenavnet står i kontrollpanelet under Webhotell → Databaser.
  'db_dsn'  => 'mysql:host=eitlandgruppmm02.mysql.domeneshop.no;dbname=eitlandgruppmm02;charset=utf8mb4',
  'db_user' => 'DATABASEBRUKER',   // brukernavnet til databasen (står i kontrollpanelet)
  'db_pass' => 'DATABASEPASSORD',  // passordet til databasen. Skrives bare inn her, på serveren.

  // Engangsnøkkel for oppsett.php (første oppsett i nettleseren). Minst 20 tegn, f.eks. fire tilfeldige ord.
  // Fjern linjen (eller sett '') når oppsettet er gjort.
  'oppsett_nokkel' => '',

  // Adressen portalen ligger under (uten / til slutt). Brukes på informasjonskapselen.
  'base_path' => '/intern',

  // Mappe for dokumentfiler, økter og sikkerhetskopier. Må ligge utenfor den offentlige mappen og være skrivbar for PHP.
  'data_dir' => __DIR__ . '/data',

  // Navn som vises i autentiseringsappen.
  'totp_issuer' => 'Landingsplassportalen',

  // true på HTTPS (alltid på webhotellet). false bare ved lokal test på http://localhost.
  'secure_cookies' => true,

  // Hvor lenge en økt varer uten aktivitet (minutter), og høyst (timer).
  'idle_minutes' => 60,
  'max_hours' => 12,

  // «Tøm brukerdata før ny versjon». Sperret i drift. Sett true bare i testmiljø.
  'allow_clear' => false,

  // Største opplastede fil (byte).
  'max_upload' => 20 * 1024 * 1024,
];
