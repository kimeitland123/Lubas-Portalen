# LuBaS 1.89.0: endringer

Grunnlag: BSL E 4-2 (forskrift om plasstjeneste) § 6 (4) og BSL E 4-3 (forskrift om elektrotjeneste) § 6 (3).

## Hyppighet fra plassprofilen på BSL-plass

- **Hvor:** SMS → Sikring → Kontroller. Plasser med nasjonal godkjenning (BSL).
- Har plassprofilen både lufttrafikktjeneste og luftrutetrafikk, gjelder dette:
  - «Rutinemessig inspeksjon av ferdselsområdet og tilstøtende områder» skal gjøres minst to ganger i døgnet (BSL E 4-2 § 6 (4)). Kontrollen viser «1 av 2 i dag» til begge er registrert.
  - «Inspeksjon av lysanleggene» skal gjøres minst én gang i døgnet (BSL E 4-3 § 6 (3)). Uten lufttrafikktjeneste og luftrutetrafikk settes hyppigheten fortsatt lokalt.
- Hyppigheten regnes ut på serveren fra plassprofilen. Den følger profilen når flyplassjefen endrer den.
- Lokal hyppighet kan fortsatt bare være lik eller strengere.
- På dager uten luftrutetrafikk viser kontrollen et varsel hvis bare én inspeksjon er registrert. Varselet er gult, ikke rødt.
- BSL E 4-2 § 6 (4) er satt til «Støttet».

## Data

Ingen nye felt. Ingen data slettes eller endres. Registreringer fra før beholdes.

## Tester

- `test/profil-fasit.js` sjekker hyppigheten for BSL-plass med og uten lufttrafikktjeneste og luftrutetrafikk.
- Fasiten for militær og EASA er uendret.
