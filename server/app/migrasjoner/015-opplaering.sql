-- Migrasjon 15 (LuBaS 1.103.0): opplæring i styringssystemet (Liam 14.12.2026). Bare tillegg.
-- opplaering_kvittering: én rad per fullført opplæring (alle kontrollspørsmål riktige). Kan ikke endres eller slettes i portalen.
-- Radene er lenket med SHA-256 per landingsplass (forrige_hash, hash). Navnet er ikke med i lenken, så anonymisering bryter den ikke.
-- opplaering_oppsett: intervallet for fornyelse og modulene plassen har slått av.
CREATE TABLE IF NOT EXISTS opplaering_kvittering (
  nr BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  id VARCHAR(40) NOT NULL,
  landingsplass_id VARCHAR(60) NOT NULL,
  bruker_id VARCHAR(64) NOT NULL,
  bruker_navn VARCHAR(190) NOT NULL,
  modul VARCHAR(60) NOT NULL,
  versjon INT NOT NULL,
  tittel VARCHAR(200) NOT NULL,
  kanal VARCHAR(10) NOT NULL,
  riktige INT NOT NULL,
  antall INT NOT NULL,
  forsok INT NOT NULL DEFAULT 0,
  fullfort_at VARCHAR(30) NOT NULL,
  dato CHAR(10) NOT NULL,
  forrige_hash CHAR(64) NOT NULL,
  hash CHAR(64) NOT NULL,
  UNIQUE KEY opplaering_kvittering_id (id),
  KEY opplaering_kvittering_plass (landingsplass_id, bruker_id, modul),
  KEY opplaering_kvittering_bruker (bruker_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS opplaering_oppsett (
  landingsplass_id VARCHAR(60) NOT NULL PRIMARY KEY,
  data TEXT NOT NULL,
  endret_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
;
-- Lokale opplæringer som Safety Manager lager for plassen (for eksempel vaktfunksjon på helipad). Arkiveres, slettes aldri.
CREATE TABLE IF NOT EXISTS opplaering_lokal (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  landingsplass_id VARCHAR(60) NOT NULL,
  data MEDIUMTEXT NOT NULL,
  arkivert TINYINT NOT NULL DEFAULT 0,
  laget_at VARCHAR(30) NOT NULL,
  endret_at VARCHAR(30) NOT NULL,
  KEY opplaering_lokal_plass (landingsplass_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
