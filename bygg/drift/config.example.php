<?php
/* LuBaS i drift: felles oppsett for kundenes portaler. Kopier til lpp-app-drift/config.php på serveren og fyll inn.

   Denne installasjonen har ingen egen database og ingen egen nettside. Den åpner bare adressene som står i kundefilene
   i mappen kunder/ (én fil per kunde, se kunder/LES-MEG.md). Alle andre adresser får «Siden finnes ikke».
   Testmiljøet på eitlandgruppen.no/intern har sin egen kode i lpp-app og berøres ikke.

   Legg aldri config.php eller kundefilene i den offentlige mappen, i e-post, chat eller versjonskontroll. */
return [
  // Ingen felles database. Hver kunde har sin egen i kunder/<kode>.php.
  'db_dsn'  => '',
  'db_user' => '',
  'db_pass' => '',

  // Ingen felles adresser. Bare kundenes adresser åpner portalen.
  'felles_verter' => [],

  // Mappe for felles filer. Kundenes data ligger i hver kundes egen mappe (data_dir i kundefilen), aldri her.
  'data_dir' => __DIR__ . '/data',

  'oppsett_nokkel' => '',
  'base_path' => '/',
  'totp_issuer' => 'LuBaS',
  'secure_cookies' => true,
  'idle_minutes' => 60,
  'max_hours' => 12,

  // Alltid false i drift.
  'allow_clear' => false,
  'ovelse' => false,

  'max_upload' => 20 * 1024 * 1024,

  // E-post via SMTP, felles for kundene (se EPOST-OPPSETT.md). Passordet skrives bare inn her, på serveren.
  // En kunde kan ha egen avsender med smtp_from og smtp_from_name i kundefilen.
  'smtp_host' => '',
  'smtp_port' => 587,
  'smtp_user' => '',
  'smtp_pass' => '',
  'smtp_from' => '',
  'smtp_from_name' => 'LuBaS',

  // Kryptert kopi utenfor webhotellet settes opp per kunde: Driftsadministrator logger inn på kundens adresse
  // og bruker Sikkerhetskopi og lagring. Ingenting trenger å stå her.
  'backup_public_key' => '',
  'kopi_epost_maks_mb' => 15,
  'offsite_endpoint' => '',
  'offsite_bucket' => '',
  'offsite_region' => 'eu-north-1',
  'offsite_key' => '',
  'offsite_secret' => '',
];
