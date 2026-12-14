-- Migrasjon 16 (LuBaS 1.105.0): bevisst overstyring (Liam 14.12.2026). Bare tillegg.
-- overstyring: én rad per bevisst overstyring, med hvem, når, regel, hva og begrunnelse. Kan ikke endres eller slettes i portalen.
-- Bare vurderingen fra ledelsen fylles inn senere. Hver rad føres også i loggen med kjede.
-- overstyring_oppsett: reglene Safety Manager har gjort om til sperre på plassen.
CREATE TABLE IF NOT EXISTS overstyring (
  nr BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  id VARCHAR(40) NOT NULL,
  landingsplass_id VARCHAR(60) NOT NULL,
  bruker_id VARCHAR(64) NOT NULL,
  bruker_navn VARCHAR(190) NOT NULL,
  regel VARCHAR(60) NOT NULL,
  objekt VARCHAR(190) NOT NULL,
  hva TEXT NOT NULL,
  begrunnelse TEXT NOT NULL,
  henvisning VARCHAR(190) NOT NULL,
  mottaker VARCHAR(40) NOT NULL,
  laget_at VARCHAR(30) NOT NULL,
  dato CHAR(10) NOT NULL,
  vurdering VARCHAR(20) NULL,
  merknad TEXT NULL,
  vurdert_av VARCHAR(64) NULL,
  vurdert_navn VARCHAR(190) NULL,
  vurdert_at VARCHAR(30) NULL,
  UNIQUE KEY overstyring_id (id),
  KEY overstyring_plass (landingsplass_id, laget_at),
  KEY overstyring_bruker (bruker_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE TABLE IF NOT EXISTS overstyring_oppsett (
  landingsplass_id VARCHAR(60) NOT NULL PRIMARY KEY,
  data TEXT NOT NULL,
  endret_at VARCHAR(30) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
