-- Migrasjon 18 (LuBaS 1.115.0, SaaS-modellen godkjent av Liam 15.12.2026): tilgangsnivået Top-administrator.
-- Top-administrator er kundens øverste administrator og administrerer brukere på alle kundens landingsplasser.
-- Kolonnen kunde_id sier hvilken kunde en Top-administrator hører til. Den er tom for alle andre brukere.
-- Forrige versjon leser ikke kolonnen, og en bruker med tilgangsnivået topadm får ingen data der. Bare tillegg.
ALTER TABLE brukere ADD COLUMN kunde_id VARCHAR(60) NULL
