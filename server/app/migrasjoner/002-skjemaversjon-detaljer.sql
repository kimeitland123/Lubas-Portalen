-- Migrasjon 2: skjemaversjon får navn, kopi og varighet, så det er kjent hva som er kjørt og hvilken sikkerhetskopi som ble tatt før.
-- Bare tillegg. Laget med KI (Claude). Dokumenteier kvalitetssikrer innholdet før det tas i bruk.
ALTER TABLE skjemaversjon ADD COLUMN navn VARCHAR(120) NULL;
ALTER TABLE skjemaversjon ADD COLUMN kopi VARCHAR(190) NULL;
ALTER TABLE skjemaversjon ADD COLUMN ms INT NULL
