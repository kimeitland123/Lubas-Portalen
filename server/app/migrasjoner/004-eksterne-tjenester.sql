-- Migrasjon 4 (fase 6 og 7): felles mønster for eksterne tjenester. Svarene mellomlagres, og hvert forsøk logges.
-- Bare tillegg.
CREATE TABLE IF NOT EXISTS ekstern_cache (
  tjeneste   VARCHAR(30)  NOT NULL,
  nokkel     VARCHAR(100) NOT NULL,
  svar       LONGTEXT     NULL,
  hentet_at  VARCHAR(30)  NULL,
  forsok_at  VARCHAR(30)  NOT NULL,
  feil       VARCHAR(300) NULL,
  PRIMARY KEY (tjeneste, nokkel)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
