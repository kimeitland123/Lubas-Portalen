# LuBaS 1.99.0: endringer

Mål: LuBaS APP er med i piloten på alle profiler, militær, EASA og nasjonal godkjenning (BSL), på flyplass og helikopterplass.

## Tilgang på serveren: status, vakt og sektorer

Før 1.99.0 var dette bare sperret i appen. En vanlig bruker kunne endre status eller åpne en stengt sektor ved å gå utenom appen. Nå sjekker serveren det (`Skrivetilgang::drift` i `sms.php`):

- **Status for plassen** (I drift, I drift med restriksjoner, Stengt): ledelsen, også de som har en ledelsesfunksjon eller er stedfortreder for en. På helikopterplass også den som har vakten.
- Den som har registrert et arbeid som stengte eller begrenset plassen, kan sette plassen i drift igjen når arbeidet meldes ferdig og klart til bruk. Det er samme regel som i SMS.
- **Vakten** (bare helikopterplass): en bruker kan starte eller ta over vakten selv, og avslutte sin egen. Ingen kan sette en annen på vakt.
- **Sektorene** (helikopterplass): bare ledelsen.
- Et forsøk som stoppes, lagres ikke. Brukeren får beskjed, og forsøket står i loggen (`sms.nektet`).
- På flyplass endres status i portalen, der sjekklistene for EASA (ADR.OPS.B.100 og B.071) og BSL (BSL E 4-2 § 17–§ 19) er.

## «Venter på deg» i appen

- Samme arbeidsliste som **SMS → Min oversikt → Venter på deg** (1.97.0 og 1.98.0):
  - saker i ditt steg, med fristen for steget;
  - tiltak, oppgaver, mål fra møter, funn fra revisjon og oppgaver fra sikkerhetsmeldinger der du er ansvarlig;
  - tilbakemelding og vurdering av tiltak for Safety Manager;
  - varslingsøvelse, kontroller som forfaller, dokumenter å lese eller revidere, møteinnkallinger, lukkede saker, sikkerhetsmeldinger og risikovurderinger til aksept.
- Gruppert etter frist: Over frist, Neste 7 dager, Neste 30 dager, Senere og Uten frist. Filter per område.
- **Flervalg:** velg oppgaver og meld dem fullført samtidig, med ett ekstra trykk for å bekrefte. Ledelsen kan flytte fristen for flere oppgaver, med begrunnelse. Den gamle fristen tas vare på.
- «Meld fullført» og «Bekreft mottatt» på hver rad. «Registrer inspeksjon» på kontroller som forfaller.
- Oppgaver i andre moduler og ledelsens driftsoppgaver (for eksempel NOTAM, kjøretøy, FOD og fullmakter) står i arbeidslisten i portalen. Appen viser en lenke dit for ledelsen.

## Inspeksjon og dokumenter på alle plasser

- Fanene **Inspeksjon** og **Dokumenter** vises på alle plasser, ikke bare på helikopterplass.
- Sjekkpunktene i en kontroll (1.84.0) vurderes ett for ett: I orden, Avvik eller Ikke aktuelt. Avvik på et punkt gir avvik på kontrollen og en sak, med punktene i merknaden.
- Avvikene fra forrige gjennomføring vises øverst (1.85.0).

## Rulling

- Sidene i appen kan rulles (Liam 14.12.2026). Startsiden viser alt i hvert felt, ikke bare de første kalenderpostene og meldingene.

## Data

Ingen nye felt utover `pts` på gjennomføringer med sjekkpunkter (som i SMS) og `dueLog` når en frist flyttes (som i 1.98.0). Ingen data slettes. Ingen migrasjon.
