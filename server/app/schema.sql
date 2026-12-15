-- LuBaS-portalen, nettversjon: databasen.
-- Kjøres av cli/installer.php. Krever MySQL 5.7+ eller MariaDB 10.3+. JSON lagres som tekst (LONGTEXT), ikke som JSON-type,
-- slik at det virker likt på MySQL og MariaDB, og slik at tomme objekter ({}) ikke blir til lister ([]).

CREATE TABLE IF NOT EXISTS brukere (
  id            VARCHAR(40)  NOT NULL PRIMARY KEY,
  epost         VARCHAR(190) NOT NULL,
  navn          VARCHAR(190) NOT NULL,
  rolle         VARCHAR(16)  NOT NULL,            -- admin (Driftsadministrator), topadm (Top-administrator, 1.115.0), mgmt, user, reader
  funcs         TEXT         NOT NULL,            -- JSON-liste: smgr, lpsjef, opsjef, am, cmm
  full_meny     TEXT         NULL,                -- JSON {on, from, to}: Full SMS-meny i en periode
  pw_hash       VARCHAR(255) NOT NULL,            -- password_hash()
  must_change   TINYINT(1)   NOT NULL DEFAULT 1,
  totp_secret   VARCHAR(255) NULL,                -- kryptert base32 (Krypto, 1.15.0). NULL = tofaktor ikke satt opp ennå
  totp_last     BIGINT       NOT NULL DEFAULT 0,  -- siste brukte tidssteg (hindrer gjenbruk av kode)
  failed        INT          NOT NULL DEFAULT 0,
  locked_until  BIGINT       NOT NULL DEFAULT 0,  -- unix-tid i ms
  disabled      TINYINT(1)   NOT NULL DEFAULT 0,
  owner         TINYINT(1)   NOT NULL DEFAULT 0,  -- systemeier
  created_at    VARCHAR(30)  NOT NULL,
  created_by    VARCHAR(40)  NULL,
  last_login    VARCHAR(30)  NULL,
  prev_login    VARCHAR(30)  NULL,
  pw_changed    VARCHAR(30)  NULL,
  UNIQUE KEY uq_brukere_epost (epost)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tilgang (
  bruker_id        VARCHAR(40) NOT NULL,
  landingsplass_id VARCHAR(60) NOT NULL,
  PRIMARY KEY (bruker_id, landingsplass_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Landingsplassregisteret. doc = hele posten som portalen bruker (navn, icao, mil, easa, sertifikat, kodetall, mindre kompleks, arkivert …).
CREATE TABLE IF NOT EXISTS landingsplasser (
  id          VARCHAR(60)  NOT NULL PRIMARY KEY,
  doc         LONGTEXT     NOT NULL,
  updated_at  VARCHAR(30)  NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sentrale innstillinger fra Driftsadministrator (smsmaster, admmaster).
CREATE TABLE IF NOT EXISTS sentralt (
  id          VARCHAR(60)  NOT NULL PRIMARY KEY,
  doc         LONGTEXT     NOT NULL,
  updated_at  VARCHAR(30)  NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- SMS-registeret per landingsplass. Uten anonym rapportør og vurdering av rettferdig kultur (de ligger i sms_fortrolig).
CREATE TABLE IF NOT EXISTS sms_register (
  landingsplass_id VARCHAR(60) NOT NULL PRIMARY KEY,
  data        LONGTEXT    NOT NULL,
  versjon     INT         NOT NULL DEFAULT 0,
  updated_at  VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Fortrolige felt per sak: identiteten til anonym rapportør og vurderingen av rettferdig kultur. Leses bare av Safety Manager.
CREATE TABLE IF NOT EXISTS sms_fortrolig (
  landingsplass_id VARCHAR(60) NOT NULL,
  sak_id      VARCHAR(80) NOT NULL,
  rapportor   TEXT        NULL,   -- JSON {reporter, reporterId, createdBy} når saken er anonym
  jc          TEXT        NULL,   -- JSON {cls, note, q}
  updated_at  VARCHAR(30) NOT NULL,
  PRIMARY KEY (landingsplass_id, sak_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Driftsdagboken. Kan ikke endres eller slettes (sperret med utløsere under, og i PHP-laget).
CREATE TABLE IF NOT EXISTS journal (
  nr          BIGINT      NOT NULL AUTO_INCREMENT PRIMARY KEY,
  landingsplass_id VARCHAR(60) NOT NULL,
  post_id     VARCHAR(80) NOT NULL,
  data        TEXT        NOT NULL,
  lagret_at   VARCHAR(30) NOT NULL,
  lagret_av   VARCHAR(40) NULL,
  UNIQUE KEY uq_journal (landingsplass_id, post_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Dokumentasjonen per landingsplass (dokumentlisten med versjoner). Filene ligger i fillageret utenfor den offentlige mappen.
CREATE TABLE IF NOT EXISTS dokumenter (
  landingsplass_id VARCHAR(60) NOT NULL PRIMARY KEY,
  data        LONGTEXT    NOT NULL,
  versjon     INT         NOT NULL DEFAULT 0,
  updated_at  VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS filer (
  ref         VARCHAR(140) NOT NULL PRIMARY KEY,
  landingsplass_id VARCHAR(60) NOT NULL,
  navn        VARCHAR(255) NOT NULL,
  type        VARCHAR(120) NOT NULL,
  storrelse   BIGINT       NOT NULL,
  sha256      CHAR(64)     NOT NULL,
  lagret_at   VARCHAR(30)  NOT NULL,
  lagret_av   VARCHAR(40)  NULL,
  KEY ix_filer_lp (landingsplass_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Rapporter registrert som sendt til Luftfartstilsynet (med referanse). Navnet er historisk. Myndighetene bruker ikke portalen.
CREATE TABLE IF NOT EXISTS mlfm_saker (
  id          VARCHAR(80)  NOT NULL PRIMARY KEY,
  landingsplass_id VARCHAR(60) NOT NULL,
  myndighet   VARCHAR(10)  NOT NULL DEFAULT 'MLFM',  -- MLFM eller LT
  data        LONGTEXT     NOT NULL,
  html        LONGTEXT     NULL,
  sendt_at    VARCHAR(30)  NOT NULL,
  KEY ix_mlfm_lp (landingsplass_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sikkerhetsmeldinger delt med andre landingsplasser (kopi; selve meldingen legges også i innboksen til mottakeren).
CREATE TABLE IF NOT EXISTS delte_meldinger (
  nr          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  fra_lp      VARCHAR(60)  NOT NULL,
  til_lp      VARCHAR(60)  NOT NULL,
  data        TEXT         NOT NULL,
  sendt_at    VARCHAR(30)  NOT NULL,
  sendt_av    VARCHAR(40)  NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tilbakemeldinger (
  id          VARCHAR(80)  NOT NULL PRIMARY KEY,
  data        TEXT         NOT NULL,
  lagret_at   VARCHAR(30)  NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Samsvarsovervåking (EASA, ADR.OR.D.005(b)(11)) per landingsplass: status per krav, revisjonsprogram, funn.
CREATE TABLE IF NOT EXISTS samsvar (
  landingsplass_id VARCHAR(60) NOT NULL PRIMARY KEY,
  data        LONGTEXT    NOT NULL,
  versjon     INT         NOT NULL DEFAULT 0,
  updated_at  VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Hendelseslogg. Bare innsetting (sperret med utløsere under).
CREATE TABLE IF NOT EXISTS logg (
  nr          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  at          VARCHAR(30)  NOT NULL,
  bruker_id   VARCHAR(40)  NULL,
  epost       VARCHAR(190) NULL,
  handling    VARCHAR(60)  NOT NULL,
  samling     VARCHAR(40)  NULL,
  dok_id      VARCHAR(120) NULL,
  detalj      TEXT         NULL,
  ip          VARCHAR(64)  NULL,
  KEY ix_logg_bruker (bruker_id),
  KEY ix_logg_at (at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Teller for innloggingsforsøk per IP (bremser gjetting også på e-poster som ikke finnes).
CREATE TABLE IF NOT EXISTS forsok (
  ip          VARCHAR(64)  NOT NULL PRIMARY KEY,
  antall      INT          NOT NULL DEFAULT 0,
  fra         BIGINT       NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS skjemaversjon (
  versjon     INT          NOT NULL PRIMARY KEY,
  laget       VARCHAR(30)  NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
