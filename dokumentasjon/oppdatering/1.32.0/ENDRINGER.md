# LuBaS 1.32.0: endringer

Punkt E fra gjennomgangen av SMS-programmet (Liam 12.12.2026): barrierer (bow-tie) i risikovurderingen.

## Barrierer (bow-tie)

Bow-tie er en visning av farene og tiltakene som alt er registrert. Ingen nye felt må fylles ut.

- **På risikovurderingen:** ny del **Barrierer (bow-tie)** for hver fare: årsak og forebyggende barrierer til venstre, faren i midten med risiko før og etter tiltak, begrensende barrierer og konsekvens til høyre.
- **Plassering er valgfri:** under Rediger fare har hvert tiltak et nytt valg: *Forebygger*, *Begrenser* eller *Ikke plassert*. Tiltak som ikke er plassert, vises under faren og virker som før.
- **Barrierer over tid:** når statusen på et tiltak endres, lagres status, dato og navn. Barrieren viser hvor lenge den har hatt statusen, og historikken vises når musen holdes over den.
- **Svakheter:** når en fare har plasserte barrierer, får den et merke hvis en side mangler en virksom barriere (implementert eller verifisert), eller hvis et tiltak er ineffektivt.
- **Ny fane Risiko → Barrierer:** alle valgte tiltak i aktive risikovurderinger med type, status, dato og ansvarlig, farer med svake barrierer, og barrierer som har stått som implementert i over ett år uten verifisering.
- **Tilsynsmappen:** fareregisteret viser om tiltaket er en forebyggende eller begrensende barriere.

## Rettet

- Statusen på et tiltak kunne ikke endres i risikovurderingen når faren var laget fra arbeid eller en endring (faren manglet id). Slike farer får nå en id når SMS åpnes. Ingen andre data endres.

## Data

- Nye, valgfrie felt på tiltak: `side` (`pre` eller `mit`) og `hist` (statushistorikk). Eldre tiltak har ingen av dem og vises som før.
- Ingen migrering. Ingen data endres eller slettes.
