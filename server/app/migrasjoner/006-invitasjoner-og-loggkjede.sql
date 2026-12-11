-- Migrasjon 6 (LuBaS 1.9.0, K14 og K13): invitasjon med engangslenke, og hash per logglinje (kjeden).
-- Invitasjoner: bare hashen av lenken lagres. Lenken virker i 48 timer og bare én gang.
-- Loggen: ny kolonne hash. Linjer fra før har ingen hash. Bare tillegg.
CREATE TABLE IF NOT EXISTS invitasjoner (
  token_hash  CHAR(64)     NOT NULL PRIMARY KEY,
  bruker_id   VARCHAR(40)  NOT NULL,
  utloper     BIGINT       NOT NULL,
  brukt       BIGINT       NULL,
  laget       VARCHAR(30)  NOT NULL,
  laget_av    VARCHAR(40)  NULL,
  KEY invitasjoner_bruker (bruker_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE logg ADD COLUMN hash CHAR(64) NULL
