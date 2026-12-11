-- Migrasjon 3 (fase 3): saker, kontroller, arbeid, endringer og journal får hver sin rad i tabellen sms_poster.
-- Registeret som JSON blir liggende og er fortsatt det som leses, så forrige kodeversjon virker med databasen.
-- Radene fylles når en landingsplass lagres neste gang, eller med «Bygg tabellene på nytt» hos Master Admin.
-- I tillegg merkes databasen med at testdataene fra testfasen kan slettes én gang av Master Admin, med sikkerhetskopi først.
-- Bare tillegg.
CREATE TABLE IF NOT EXISTS sms_poster (
  landingsplass_id VARCHAR(60)  NOT NULL,
  samling          VARCHAR(20)  NOT NULL,
  post_id          VARCHAR(100) NOT NULL,
  pos              INT          NOT NULL DEFAULT 0,
  status           VARCHAR(60)  NULL,
  dato             VARCHAR(30)  NULL,
  data             LONGTEXT     NOT NULL,
  endret_at        VARCHAR(30)  NOT NULL,
  PRIMARY KEY (landingsplass_id, samling, post_id),
  KEY sms_poster_samling (samling, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT IGNORE INTO sentralt (id, doc, updated_at) VALUES ('testdata', '{"kanSlettes":true}', '2026-12-11T00:00:00Z')
