-- Migrasjon 7 (LuBaS 1.10.0): e-post dagen før en frist (K15), og brukerens valg for startsiden (Liam 11.12.2026).
-- E-posten har ikke innhold fra saken. Brukeren kan slå den av selv. varsel_sendt hindrer at samme dag sendes to ganger.
-- startoppsett er brukerens valg av felt og rekkefølge på startsiden, som JSON. Bare tillegg.
ALTER TABLE brukere ADD COLUMN varsel_epost TINYINT(1) NOT NULL DEFAULT 1;
ALTER TABLE brukere ADD COLUMN varsel_sendt VARCHAR(10) NULL;
ALTER TABLE brukere ADD COLUMN startoppsett TEXT NULL
