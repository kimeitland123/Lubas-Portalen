-- Migrasjon 5 (LuBaS 1.5.0, K8 og K2): kunder, og ledelsesroller per person og plass.
-- Kunder: en landingsplass hører til én kunde. Eksisterende plasser legges på kunden «k1».
-- Roller: Safety Manager, landingsplassjef, LPOS, accountable manager og compliance monitoring manager lagres per plass,
-- med fra- og til-dato, hvem som registrerte rollen og henvisning til dokumentet der utnevnelsen står.
-- brukere.funcs beholdes og fylles fortsatt (alle plassenes roller samlet), så forrige versjon virker med databasen.
-- Dagens roller kopieres til alle plassene brukeren har tilgang til, av 005-kunder-og-roller-per-plass.php.
-- Bare tillegg.
CREATE TABLE IF NOT EXISTS kunder (
  id          VARCHAR(60)  NOT NULL PRIMARY KEY,
  navn        VARCHAR(190) NOT NULL,
  doc         LONGTEXT     NOT NULL,
  created_at  VARCHAR(30)  NOT NULL,
  updated_at  VARCHAR(30)  NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE landingsplasser ADD COLUMN kunde_id VARCHAR(60) NULL;
CREATE TABLE IF NOT EXISTS roller (
  bruker_id        VARCHAR(40)  NOT NULL,
  landingsplass_id VARCHAR(60)  NOT NULL,
  funksjon         VARCHAR(16)  NOT NULL,
  fra              VARCHAR(10)  NULL,
  til              VARCHAR(10)  NULL,
  henvisning       VARCHAR(300) NULL,
  registrert_av    VARCHAR(40)  NULL,
  registrert_at    VARCHAR(30)  NOT NULL,
  PRIMARY KEY (bruker_id, landingsplass_id, funksjon),
  KEY roller_plass (landingsplass_id, funksjon)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT IGNORE INTO kunder (id, navn, doc, created_at, updated_at) VALUES ('k1', 'Kunde 1', '{}', '2026-12-11T00:00:00Z', '2026-12-11T00:00:00Z');
UPDATE landingsplasser SET kunde_id = 'k1' WHERE kunde_id IS NULL
