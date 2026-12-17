# LuBaS 1.117.0: endringer

Mål: en ny plass skal ikke vise mangler eller rødt varsel på dag 1. To rettelser funnet under arbeidet med kundedemoen, godkjent av Liam 16.12.2026. Ingen migrasjon. Ingen data slettes. Rolle- og tilgangsmodellen er ikke endret.

## Ansvarlig i kontrollene kobles til rollen på plassen

- **Før:** kontrollene fra regelverket (EASA og BSL) hadde ansvarlig som fritekst, for eksempel «Utpekt leder for vedlikehold», «Leder brann og redning» eller koden «c-el». En ny EASA-plass fikk 35 advarsler om ansvarsfelt i fritekst ved oppstart.
- **Nå:** når SMS åpnes, kobles teksten til rollen på plassen med samme navn. Rollen finnes ved fullt navn, navn uten parentes eller navnet i parentesen (for eksempel det engelske navnet). Elektrotjenesten finnes også som rolle i en avdeling.
- Bare uendret tekst fra det sentrale innholdet kobles. Har plassen selv valgt en ansvarlig, står valget urørt. Finnes ingen rolle med navnet, står teksten urørt og advarselen vises som før.
- Gjelder ikke sentrale SMS-innstillinger hos Driftsadministrator.
- Hvor: `ownerRefOf` og `applyMaster` i SMS-siden.

## Rødt tall i menyen bare ved over frist

- **Før:** tallet ved Min oversikt var alltid rødt, også når det bare var nye varsler til informasjon.
- **Nå:** tallet er nøytralt. Det blir rødt når et varsel er kritisk, en oppgave eller et tiltak er over frist, eller noe som venter på brukeren har passert fristen. Skjermleseren leser «noe er over frist».
- Hvor: `badgeOver` og `pushBadge` i SMS-siden, `SmsHost.badgeOver` i portalen og stilen `.nav-badge.is-calm`.

## Tester

- Ny test `test/ansvar-og-varsel.js` (16 sjekker) mot forhåndsvisningen med tre tomme plasser (EASA, militær og BSL): ingen fritekst, ingen advarsel ved oppstart, nøytralt tall på dag 1 og rødt tall ved tiltak over frist. Med i `test/kjor-tester.sh` sammen med nettlesertesten.

## Kundedemoen

- Demodataene (`bygg/forhandsvisning/demodata.json`) er laget på nytt med 1.117.0.

## Ingen bekreftelse om skjerming for militær kunde

- **Før:** skjemaet for en militær kunde krevde en skriftlig bekreftelse på at kunden selv vurderer skjerming, og at portalen bare brukes til ugradert informasjon.
- **Nå:** feltet og teksten er fjernet, og serveren krever det ikke lenger (Liam 17.12.2026). Teksten brøt forbudet mot graderingspåminnelser.
- En bekreftelse som allerede er lagret, blir stående når kunden lagres på nytt. Ingen data slettes.
- Hvor: kundeskjemaet i portalen, `Kunder::lagre` og `dokumentasjon/NY-KUNDE.md`.
- Test: `test/gjennomgang-1116.php` lagrer en militær kunde uten bekreftelse (tillatt), nekter Administrator å opprette kunder og sjekker at en lagret bekreftelse blir stående.
