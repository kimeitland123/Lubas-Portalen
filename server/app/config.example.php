<?php
/* LuBaS-portalen, nettversjon: oppsett. Kopier til config.php i samme mappe (utenfor den offentlige mappen) og fyll inn.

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
  'base_path' => '/intern',  // testmiljøet ligger på eitlandgruppen.no/intern. lubas. sender videre hit

  // Egen nettside per kunde (1.26.0): kundene står i mappen kunder/ (se kunder/LES-MEG.md). Når det finnes kunder, åpner bare
  // kundenes adresser og adressene her portalen. Adressene her bruker databasen over (testmiljøet). Alle andre adresser får «Siden finnes ikke».
  'felles_verter' => ['eitlandgruppen.no', 'www.eitlandgruppen.no'],

  // Mappe for dokumentfiler, økter og sikkerhetskopier. Må ligge utenfor den offentlige mappen og være skrivbar for PHP.
  'data_dir' => __DIR__ . '/data',

  // Navn som vises i autentiseringsappen.
  'totp_issuer' => 'LuBaS',

  // true på HTTPS (alltid på webhotellet). false bare ved lokal test på http://localhost.
  'secure_cookies' => true,

  // Hvor lenge en økt varer uten aktivitet (minutter), og høyst (timer).
  'idle_minutes' => 60,
  'max_hours' => 12,

  // «Tøm brukerdata før ny versjon». Sperret i drift. Sett true bare i testmiljø.
  'allow_clear' => false,

  // Største opplastede fil (byte).
  'max_upload' => 20 * 1024 * 1024,

  // Full adresse til portalen, uten / til slutt. Brukes i lenkene i invitasjoner. Tom: adressen brukeren kom fra.
  'base_url' => 'https://eitlandgruppen.no/intern',

  // E-post via SMTP (1.9.0). Domeneshop: port 587 med STARTTLS. Kontoen lages i kontrollpanelet under E-post.
  // Passordet skrives bare inn her, på serveren. Uten smtp_host brukes PHP sin mail(), og nye brukere får midlertidig passord.
  'smtp_host' => '',            // utgående e-postserver fra Domeneshops hjelpeartikkel om e-postoppsett
  'smtp_port' => 587,
  'smtp_user' => '',            // f.eks. lubas@eitlandgruppen.no
  'smtp_pass' => '',
  'smtp_from' => '',            // avsenderadressen, vanligvis samme som smtp_user
  'smtp_from_name' => 'LuBaS',

  // Øvingsmiljø (1.23.0): true bare i en kopi av portalen som brukes til å øve på gjenoppretting (se DRIFT.md).
  // Da sendes ingen e-post og ingen kopi ut, selv om dataene er ekte.
  'ovelse' => false,

  // Kryptert kopi utenfor webhotellet. Fra 1.18.0 lages nøkkelen og e-postadressen med knapper hos Driftsadministrator
  // (Sikkerhetskopi og lagring), og ingenting trenger å stå her. backup_public_key brukes bare hvis du heller vil lage
  // nøkkelparet på din egen PC med cli/lag-kopinokkel.php. Den private nøkkelen skal aldri ligge på webhotellet.
  'backup_public_key' => '',
  'kopi_epost_maks_mb' => 15,   // største kopi som sendes på e-post. Større kopier krever lagringen under.
  // S3-kompatibel lagring for den krypterte kopien (planlagt neste steg). Tom: kopien sendes bare på e-post.
  'offsite_endpoint' => '',     // f.eks. https://s3.eu-north-1.amazonaws.com
  'offsite_bucket' => '',
  'offsite_region' => 'eu-north-1',
  'offsite_key' => '',
  'offsite_secret' => '',
];
