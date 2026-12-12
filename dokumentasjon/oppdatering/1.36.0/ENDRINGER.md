# LuBaS 1.36.0: endringer

Fra gjennomgang 2 (`lubas/gjennomgang-2-1.34.0.md`): sikkerhetsdirektiv fra myndigheten. Grunnlag i EAR: ADR.OR.C.025.

## Sikkerhetsdirektiv

- **Hvor:** Revisjoner i SMS. Velg typen «Sikkerhetsdirektiv fra myndigheten» når du registrerer.
- **Hva registreres:** direktivet som en revisjon, med dato, kilde og beskrivelse.
- **Punktene i direktivet:**
  - «Pålagt tiltak (blir sak)» gir en sak med tiltak, frist og ansvarlig, som andre funn.
  - «Til orientering» registreres uten sak.
- **Uavhengighet:** kravet om uavhengig revisor gjelder ikke for direktiver. Myndigheten har utstedt direktivet.
- **Låst type:** en revisjon kan ikke endres til eller fra et direktiv etter at den er lagret. Serveren avviser endringen.
- Direktiver kan ikke settes opp som faste revisjoner i årsplanen.

## Kravregisteret

ADR.OR.C.025 har nå dekningen «Støttet».

## Data

Ingen migrering. Ingen data endres eller slettes.
