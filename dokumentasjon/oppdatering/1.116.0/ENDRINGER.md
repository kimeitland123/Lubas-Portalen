# LuBaS 1.116.0: endringer

Mål: tre sikkerhetsendringer fra gjennomgangen 14.12.2026, besluttet av Liam 15.12.2026, og tre små rettelser. Ingen migrasjon. Ingen data endres eller slettes.

## Ledelse uten rolle leser alt, men endrer bare det som er tildelt

- **Før:** tilgangen Ledelse ga skriverett i hele SMS på plassen, også uten en rolle. Ledelse uten rolle så likevel bare sine egne saker.
- **Nå:** Ledelse uten rolle på plassen leser alle saker. Den endrer bare det som er tildelt, for eksempel en oppgave eller et tiltak. Skriving krever en regelverksrolle. Fullmakten Administrator gir ikke skriverett i SMS alene.
- Gjelder også samsvarsovervåkingen, måling av sikkerhetskultur, vurdering av bevisste avvik og sikkerhetsmeldinger til andre plasser.
- Opplæringslederen og tjenestelederne ser fortsatt bare sine saker (rollemodellen 14.12.2026).
- Hvor: `Tilgang::lederrolleAt`, `Sms::endreTx`, `Innsyn::serAlt`, `Tjenester::endreModul`, `Kultur`, `Overstyring` og `calcP` i SMS-siden.

## Ny e-post for en annen bruker krever kode

- **Før:** Administrator kunne endre e-posten til en annen bruker direkte, også til en annen administrator. Med nytt passord etterpå kunne kontoen tas over.
- **Nå:** ny e-post fra Administrator eller Top-administrator gjelder først når brukeren selv har skrevet inn koden som er sendt til den nye adressen, under Min profil. Koden gjelder i 48 timer. Den gamle adressen får beskjed.
- Uten e-post på serveren kan bare Driftsadministrator endre e-posten. Driftsadministrator endrer den fortsatt direkte.
- Hvor: `Profil::adminEndre` og `Profil::venter`. Min profil viser adressen som venter på kode.

## Brukere slettes ikke

- **Før:** Administrator kunne slette brukere for godt, én og én eller flere samtidig.
- **Nå:** knappene for sletting er fjernet, og serveren nekter. En person som har sluttet, deaktiveres og anonymiseres. Kontoen, rollene og historikken blir stående.
- Hvor: `Brukeradmin::slett`.

## Små rettelser

- Merknaden «LuBaS er ugradert …» på forskriften § 7 tredje ledd vises ikke lenger. Den brøt forbudet mot graderingspåminnelser.
- Portalen ser etter nye data hvert 20. sekund i stedet for hvert 6., og med en gang fanen vises igjen.
- Nettlesertesten kjøres på GitHub med PHP 8.3.

## Tester

- Ny test `test/gjennomgang-1116.php` (32 sjekker, tillatt og nektet for hver regel), med i `test/kjor-tester.sh`.
- `test/tilgang.php`: Administrator endrer ikke e-post uten e-post på serveren. Driftsadministrator gjør det direkte.
