# LuBaS 1.33.0: endringer

Punkt E fra gjennomgangen av SMS-programmet (Liam 12.12.2026): måling av sikkerhetskultur med trend. Valgfri per landingsplass.

## Måling av sikkerhetskultur

- **Valgfri:** ingenting vises for brukerne før ledelsen starter en måling. Ledelsen ser panelet **Sikkerhetskultur** i Sikkerhetsbildet med knappen **Start måling**.
- **Starte:** ledelsen (Safety Manager, landingsplassjef, Accountable Manager, Compliance Monitoring Manager og Full SMS-meny) velger navn og periode. Bare én åpen måling om gangen.
- **Svare:** alle med tilgang til landingsplassen (også lesetilgang) får en melding på Min oversikt med knappen **Svar på målingen**. Tolv påstander i seks områder: rapportering, rettferdig kultur, læring, informasjon, ledelsens engasjement og egen praksis. Skala fra 1 (helt uenig) til 5 (helt enig), og «Vet ikke».
- **Resultat og trend:** når målingen er lukket (sluttdatoen er passert, eller ledelsen lukker den), vises snitt per område og samlet, med pil opp eller ned mot forrige måling. Påstandene er de samme hvert år, så trenden kan sammenlignes. Detaljer per påstand vises med andel enig og uenig.
- **Ledelsens gjennomgang:** resultatene står i rapporten under rapportering og kultur.

## Anonymitet (håndheves på serveren)

- Serveren lagrer **ikke** enkeltsvar. Den lagrer bare at brukeren har svart (så ingen svarer to ganger), og summen per påstand og verdi.
- Loggen får ikke innholdet i svarene.
- Mens målingen pågår, ser ingen resultatet. Bare ledelsen ser hvor mange som har svart.
- Resultatet vises bare når minst fem har svart. Med færre svar står det «for få svar til å vise resultat».
- Bare brukere med tilgang til landingsplassen kan se og svare. Andre landingsplasser og Master Admin har ikke tilgang.
- Eksport av landingsplassen tar med målingene og summene, ikke hvem som har svart.

## Data

- Migrasjon 14 legger til tabellene `kultur_maaling`, `kultur_svart` og `kultur_sum`. Bare tillegg. Ingen data endres eller slettes.
- Forrige versjon virker med den nye databasen (tabellene brukes ikke der).
