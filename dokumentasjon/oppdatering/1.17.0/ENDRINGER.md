# LuBaS 1.17.0: endringer

Tilgang på serveren (Liam 11.12.2026). Både lesing og skriving strammes inn med en gang (Liams valg).

## Lesing

Serveren sender bare det brukeren har lov til å se (`Innsyn` i `server/app/lib/sms.php`).

| Hvem | Ser disse sakene |
|---|---|
| Safety Manager, landingsplassjef, ansvarlig leder, CMM (også som stedfortreder), Full SMS-meny, lesetilgang og de med «se alle saker» | Alle, som før |
| Vanlig bruker, også avdelingsleder | Egne saker, saker hen har tatt, saker der hen har et tiltak (også via rolle eller avdeling), og saker i avdelingen hen leder |

Slettede saker: en vanlig bruker ser bare sine egne. Linjer i saksloggen om saker brukeren ikke ser, tas ut. Reglene er de samme som i SMS-siden (`reportVisible`, `canTiltak`, `whoUsers`).

## Skriving

`Skrivetilgang` i `server/app/lib/sms.php`. Ledelsen, ledelsestilgang og Full SMS-meny endrer som før, med sjekkene for aksept, godkjenning og lukking (K1, K4). En vanlig bruker:

- kan legge til nye saker, oppgaver, arbeid, endringer og risikovurderinger,
- kan bare endre eller fjerne poster som er hens egne: laget av hen, hen er ansvarlig eller har et tiltak, et funn eller et steg i posten, hen leder avdelingen, er i revisjonsteamet eller har en annen rolle enn deltaker i møteforumet,
- kan registrere en gjennomført kontroll (bare nye registreringer, resten av kontrollen står),
- kan registrere at deltakerne er informert om en akseptert risikovurdering,
- kan bekrefte at hen selv har lest en sikkerhetsmelding,
- kan ikke endre slettede saker.

Gjelder sakene, slettede saker, kontroller, oppgaver, arbeid, risikovurderinger, endringer, møter, revisjoner, sikkerhetsmeldinger, kompetanse og «lest og forstått». Brytes regelen, lagres ingenting. Brukeren får beskjed, og forsøket logges som `sms.nektet`.

Ingen endring i databasen.
