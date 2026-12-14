# LuBaS 1.98.0: endringer

Mål: færre klikk når Safety Manager rydder i arbeidslisten.

## Flere oppgaver samtidig

- **Hvor:** SMS → Min oversikt → Venter på deg.
- Oppgaver som kan meldes fullført eller få ny frist, har en avkrysningsboks.
- «Velg alle oppgaver» velger alle som vises. Når et område er valgt (for eksempel Saker), gjelder valget bare det området. Det som ikke vises, endres aldri.
- **Meld fullført:** melder alle valgte oppgaver fullført, som knappen på hver rad. Krever et ekstra klikk for å bekrefte. Hver oppgave logges for seg.
- **Flytt frist** (bare ledelsen): ny frist og begrunnelse for alle valgte oppgaver.
  - Begrunnelsen er påkrevd. Ny frist kan ikke være før i dag.
  - Hurtigvalg: om 7, 14 eller 30 dager.
  - Den gamle fristen tas vare på i oppgaven (`dueLog`: fra, til, når, hvem og hvorfor).
  - For tiltak i en sak skrives endringen også i sakens historikk.
  - Hver endring logges i endringsloggen.

## Hvilke oppgaver kan velges

- Meld fullført: oppgaver som har knappen «Meld fullført». Oppgaver med en annen knapp (for eksempel «Opprett sak» eller «Start øvelse») må gjøres fra raden.
- Flytt frist: tiltak i saker, tiltak i risikovurderinger, mål og oppgaver fra møter, oppgaver fra revisjon, oppgaver fra sikkerhetsmeldinger og egne oppgaver. Frister som regnes ut av systemet (for eksempel kontrollintervaller og saksfrister), flyttes ikke her.

## Tilgang

Ingen endring i tilgangsstyringen i PHP. Lesetilgang kan ikke velge oppgaver. Endringene lagres med brukerens egen tilgang for den åpne landingsplassen.

## Data

Nytt felt `dueLog` på oppgaver som får ny frist. Ingen data slettes.
