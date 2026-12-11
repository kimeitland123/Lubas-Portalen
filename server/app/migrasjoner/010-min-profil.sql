-- Migrasjon 10 (LuBaS 1.15.0): Min profil (Liam 11.12.2026). Brukeren endrer selv navn og telefon, og e-post med kode til den nye adressen.
-- telefon er ny kolonne. epostbytte holder koden (bare hash) til den er brukt eller utløpt. Brukte koder merkes, de slettes ikke. Bare tillegg.
ALTER TABLE brukere ADD COLUMN telefon VARCHAR(40) NULL;
CREATE TABLE IF NOT EXISTS epostbytte (
  id         VARCHAR(40)  NOT NULL PRIMARY KEY,
  bruker_id  VARCHAR(40)  NOT NULL,
  ny_epost   VARCHAR(190) NOT NULL,
  kode_hash  VARCHAR(64)  NOT NULL,
  utloper    BIGINT       NOT NULL,
  forsok     INT          NOT NULL DEFAULT 0,
  brukt      VARCHAR(30)  NULL,
  laget_at   VARCHAR(30)  NOT NULL,
  KEY ix_epostbytte_bruker (bruker_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
