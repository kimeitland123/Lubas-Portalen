# LuBaS 1.96.0: endringer

Grunnlag: ADR.OR.D.005(b)(3)–(5) og AMC1 ADR.OR.D.005(b)(3)–(4) (EAR-filen), BSL E 4-1 § 5 og FOR-2025-11-25-2328 § 6.

## Sporbarhet fra fare til krav

- **Hvor:** SMS → Risiko → Sporbarhet.
- Én rad per fare i aktive risikovurderinger. Kolonnene er risiko før → etter, tiltak, saker, aksept, krav og mangler.
- Nøkkeltall øverst: farer, med tiltak, alle tiltak verifisert, akseptert, koblet til krav og uten mangler.
- Mangler som markeres:
  - risiko før tiltak mangler;
  - ingen tiltak når risikoen ikke er akseptabel;
  - tiltak som ikke er implementert eller verifisert;
  - ineffektive tiltak;
  - restrisiko mangler;
  - risikovurderingen er ikke akseptert, eller revurderingen er forfalt;
  - ikke koblet til noe krav i samsvarsovervåkingen.
- «Vis bare farer med mangler» gir arbeidslisten for Safety Manager.
- «Eksporter sporbarhet» gir et regneark med én rad per fare.
- Kravene hentes fra samsvarsovervåkingen for samme landingsplass i ett kall, med brukerens egen tilgang.

## Sporbarhetsrapport

- **Hvor:** SMS → Rapporter, eller knappen i fanen Sporbarhet.
- Rapporten viser kjeden per fare med tiltakene og status, og hvor mange farer som har en komplett kjede.
- «Lagre i dokumentasjonen» lagrer rapporten som SMS-rapport, som de andre rapportene.

## Data

Ingen nye felt. Rapporten bygges av dataene som finnes. Ingen data slettes.
