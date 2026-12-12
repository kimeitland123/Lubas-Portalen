# LuBaS 1.34.0: endringer

Punkt E fra gjennomgangen av SMS-programmet (Liam 12.12.2026): sammenligning mellom plasser, innen samme kunde og aldri på tvers av kunder.

## Sammenlign plassene

- **Hvor:** på startsiden (Landingsplasser), under Ledelsens oversikt. Vises bare for ledelsen, og bare når de har to eller flere plasser.
- **Hva:** for hver plass:
  - andel samsvar av vurderte krav;
  - krav med avvik;
  - åpne avvik fra revisjoner;
  - farer med svake barrierer;
  - sikkerhetskultur (snitt fra siste lukkede måling med minst fem svar);
  - trend for en valgt indikator de siste tolv månedene.
- **Lær av hverandre:** beste verdi i hver kolonne er uthevet.

## Tilgang

- Serveren gir bare plasser brukeren har tilgang til.
- Hver kunde har egen database. Tall fra andre kunder kan aldri komme med.
- Bare tall, ingen saker, navn eller tekst.
- Master Admin får ikke de nye tallene. Master Admin ser fortsatt bare status og antall, som før.

## Data

Ingen nye felt og ingen migrering. Tallene regnes ut på serveren fra dataene som finnes.
