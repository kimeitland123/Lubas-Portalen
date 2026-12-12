# LuBaS 1.26.0: endringer

Daglige varsler på e-post (Liam 12.12.2026). Bygger videre på fristvarselet fra 1.10.0 (K15) og regelen i grunnlaget 6.9: e-posten sier bare at noe venter, aldri hva det gjelder.

## Hva brukerne får

Én samlet e-post om dagen, og bare når noe er nytt. Hver ting varsles én gang.

| Varsel | Hvem | Regel |
|---|---|---|
| Frister i morgen | Den som er ansvarlig | Som før. Samme regler som Min kalender |
| Frister som er passert | Den som er ansvarlig | Tiltak, oppgaver og kontroller, siste 365 dager. Møter og revisjoner er ikke med |
| Kompetanse | Personen og avdelingslederen (også stedfortreder i perioden) | Obligatoriske krav som utløper innen 30 dager eller har utløpt. Utløp regnes fra gyldigheten når datoen ikke er satt |
| Venter på din godkjenning | Den som kan godkjenne | Risiko til aksept (akseptkriteriene), endring (øverste leder), arbeid som er registrert (Safety Manager og landingsplassjef), dokumentversjon (som i dokumentasjonen, med firøyneprinsippet). Lesetilgang får ikke dette |
| Dokumenter å lese | Leserne av dokumentet | Dokumenter med «lest og forstått» som ikke er bekreftet for gjeldende versjon |
| Konsesjon eller godkjenning utløper | Landingsplassjef og Safety Manager på BSL-plass | 90 og 30 dager før |
| Oppbevaringstid | Landingsplassjef, Safety Manager og ansvarlig leder | Poster som når fem år innen 90 dager (ADR.OR.D.035, godkjent 12.12.2026). Én gang i måneden per plass. Ingenting slettes |

E-posten har bare tall. Den har ikke navn, landingsplass, saksnummer eller tekst fra sakene.

## Valg per bruker

- **Min profil** i portalen har en ny del, **Varsler på e-post**. Hver type slås av eller på for seg.
- I appen ligger det samme under **Mer** → **Varsler på e-post**.
- Lenken «E-post før frist» nederst i menyen heter nå **Varsler på e-post** og åpner Min profil.
- Alle typer er på fra start. «Frister i morgen» følger den gamle bryteren, så den som har slått den av, får den fortsatt ikke.
- Konsesjon og oppbevaringstid vises bare for brukere med ledelsestilgang.

## Når varslene sendes

- Med cron: `cli/fristvarsel.php` som før, for eksempel kl. 16. Ingen ny jobb.
- Uten cron: første gang noen åpner portalen etter kl. 07, når e-post er satt opp i `config.php`. Det skjer etter at svaret er sendt, så ingen venter.
- Kjører begge, får ingen to e-poster samme dag.
- Feiler e-posten, prøves det samme igjen neste dag.
- Hver kjøring står i loggen (`varsel.daglig`) med antall sendt.

## Nye brukere

Ingen endring. Når e-post er satt opp, får nye brukere en engangslenke (48 timer) der de lager eget passord og setter opp tofaktor. Passord sendes aldri på e-post. Se `dokumentasjon/EPOST-OPPSETT.md`.

## Databasen

Migrasjon 012 legger til to kolonner i `brukere`: `varsel_valg` (valgene) og `varsel_logg` (hva som er varslet, som id-er og datoer). Bare tillegg. Ingen data er borte, og 1.25.0 virker med den nye databasen.

## Tester

- `test/varsler.php` (ny): hvem som får hvilken type, at lesetilgang ikke får godkjenning, at en annen plass ikke blandes inn, at deaktiverte ikke får e-post, at e-posten ikke har innhold eller navn, at hver ting bare varsles én gang, at det som ikke venter lenger tas ut, og at e-post som feiler prøves igjen.
- `test/tilgang.php`: valgene lagres via API-et, ukjente typer avvises, og Master Admin har ingen valg.
