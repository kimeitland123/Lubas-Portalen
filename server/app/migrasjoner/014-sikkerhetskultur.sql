-- Migrasjon 14 (LuBaS 1.33.0): måling av sikkerhetskultur (Liam 12.12.2026). Valgfri per landingsplass.
-- Svarene er anonyme. kultur_svart viser bare hvem som har svart (så ingen svarer to ganger), ikke hva.
-- kultur_sum har bare summer per påstand og verdi. Enkeltsvar lagres ikke noe sted. Bare tillegg.
CREATE TABLE IF NOT EXISTS kultur_maaling (
  id VARCHAR(40) NOT NULL PRIMARY KEY,
  landingsplass_id VARCHAR(60) NOT NULL,
  data TEXT NOT NULL,
  fra CHAR(10) NOT NULL,
  til CHAR(10) NOT NULL,
  lukket_at VARCHAR(30) NULL,
  antall INT NOT NULL DEFAULT 0,
  laget_at VARCHAR(30) NOT NULL,
  KEY kultur_maaling_lp (landingsplass_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kultur_svart (
  maaling_id VARCHAR(40) NOT NULL,
  bruker_id VARCHAR(64) NOT NULL,
  PRIMARY KEY (maaling_id, bruker_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS kultur_sum (
  maaling_id VARCHAR(40) NOT NULL,
  sporsmal VARCHAR(10) NOT NULL,
  verdi TINYINT NOT NULL,
  antall INT NOT NULL DEFAULT 0,
  PRIMARY KEY (maaling_id, sporsmal, verdi)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
