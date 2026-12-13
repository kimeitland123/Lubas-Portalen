# LuBaS 1.83.0: endringer

Grunnlag: BSL E 4-4 (forskrift om brann- og redningstjeneste) § 3, § 6, § 8 (3)–(5), § 9, § 10, § 11, § 12–§ 16.

## Brann og redning på BSL-plass

- **Hvor:** SMS → Sikring → Brann og redning. Plasser med nasjonal godkjenning (BSL). Fanen for EASA er uendret.
- Kategorien og størrelsen (stor eller liten fly- eller helikopterplass) regnes ut i plassprofilen og vises. De kan ikke settes for hånd her.
- Prøver av innsatstiden bruker samme logg som responstidsprøvene for EASA, med kravene i § 11:
  - Stor flyplass: helst høyst 90 sekunder, aldri over 120 sekunder, med minst 50 % av tømmekapasiteten (1).
  - Stor helikopterplass: høyst 120 sekunder (2).
  - Øvrige kjøretøy innen 60 sekunder etter at slokkingen startet (1) og (2).
  - Oppstillingsplass uten eget slokkeutstyr, og tanking med passasjerer om bord: høyst 60 sekunder (4).
  - Utrykningsbåt og annet spesielt utstyr: grense satt lokalt ut fra § 8 (3) (3).
- Oppgave når siste prøve ikke oppfyller kravet, og 30 dager før neste prøve. Hyppigheten settes lokalt.
- Ny vurdering av kravene i § 6, § 8 (3), § 9, § 10, § 12–§ 16: oppfylt, ikke oppfylt eller gjelder ikke, med henvisning. Krav som bare gjelder store plasser, vises bare der. Oppgave til alle er vurdert, og når noe ikke er oppfylt.
- Dato for kunngjøring av kategorien i AIP Norge AD 2 (§ 8 (5)).
- Ingen EASA-henvisninger vises på BSL-plassen.
- BSL E 4-4 § 6 (1), § 11 (3) og § 11 (4) er satt til «Støttet».

## Data

Nye felt `items` og `aip` i `rffs`, og nye felt `kind` og `lim` på prøver i `rffsTime`. Plassprofilen sendes til SMS med størrelse og kategori. Ingen migrering. Ingen data endres eller slettes.
