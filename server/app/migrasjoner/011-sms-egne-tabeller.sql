-- Migrasjon 11 (LuBaS 1.16.0, K18): SMS i egne tabeller. Dobbel lagring avsluttes.
-- sms_plass har versjonen og innstillingene for hver plass. Postene (saker, risikoer, kontroller osv.) ligger i sms_poster, én rad per post.
-- Flyttingen gjøres i PHP-filen med samme nummer, plass for plass, med kontroll av at alt er likt. sms_register blir liggende urørt som kopi.
-- Bare tillegg.
CREATE TABLE IF NOT EXISTS sms_plass (
  landingsplass_id VARCHAR(60) NOT NULL PRIMARY KEY,
  innstillinger    LONGTEXT    NOT NULL,
  versjon          INT         NOT NULL DEFAULT 0,
  updated_at       VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE sms_poster ADD KEY sms_poster_plass_pos (landingsplass_id, samling, pos)
