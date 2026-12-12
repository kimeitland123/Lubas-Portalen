-- Migrasjon 12 (LuBaS 1.28.0): daglige varsler på e-post (Liam 12.12.2026).
-- varsel_valg er brukerens valg av typer, som JSON. «Frist i morgen» ligger fortsatt i varsel_epost, så forrige versjon virker likt.
-- varsel_logg er det som allerede er varslet (nøkkel => dato), så hver ting bare varsles én gang. Bare tillegg.
ALTER TABLE brukere ADD COLUMN varsel_valg TEXT NULL;
ALTER TABLE brukere ADD COLUMN varsel_logg MEDIUMTEXT NULL
