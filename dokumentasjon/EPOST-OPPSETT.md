# Sett opp e-post i LuBaS

Gjør dette etter at den nye versjonen er lastet opp og virker. Det tar rundt 10 minutter.

Uten dette sender LuBaS ikke koder for ny e-post eller daglige varsler, og nye brukere får midlertidig passord i stedet for invitasjon.

Når e-post virker:

- Nye brukere får en e-post med en lenke som gjelder i 48 timer. Brukernavnet er e-postadressen. Der lager de sitt eget passord og setter opp tofaktor. Passord sendes aldri på e-post.
- Brukerne får daglige varsler om frister, kompetanse, godkjenning og dokumenter å lese. Hver bruker velger typene under **Min profil**.

**Passordet skriver du bare inn i `config.php` på serveren.** Ikke skriv det i chat, e-post, notater eller andre filer.

## 1 Lag en e-postkonto hos Domeneshop

Hopp over dette hvis kontoen finnes fra før.

1. Logg inn på domeneshop.no og åpne kundesiden.
2. Gå til **E-post** for eitlandgruppen.no.
3. Lag en konto for LuBaS, for eksempel `lubas@eitlandgruppen.no`.
4. Velg et sterkt passord. Ha det klart, men skriv det ikke ned noe sted.

## 2 Finn verdiene for utgående e-post

1. Hos Domeneshop: gå til e-posttjenesten og trykk **Vis detaljer**.
2. Åpne **Serverinnstillinger for e-postprogrammer**.
3. Noter disse tre:
   - **Utgående server (SMTP).** Bruk navnet som står der.
   - **Port.** Den skal være 587 (STARTTLS).
   - **Brukernavn.** Står det et eget brukernavn, bruker du det. Ellers bruker du hele e-postadressen.

## 3 Skriv verdiene inn i config.php

1. Åpne WinSCP og koble til webhotellet.
2. Gå til mappen `lpp-app` (ved siden av `www`).
3. Høyreklikk `config.php` og velg **Rediger**.
4. Finn linjene som starter med `'smtp_`. Fyll inn mellom de enkle anførselstegnene:

   ```php
   'smtp_host' => 'navnet på utgående server',
   'smtp_port' => 587,
   'smtp_user' => 'brukernavnet',
   'smtp_pass' => 'skriv passordet her',
   'smtp_from' => 'lubas@eitlandgruppen.no',
   'smtp_from_name' => 'LuBaS',
   ```

5. Ikke slett kommaet på slutten av linjene.
6. Lagre med `Ctrl + S` og lukk vinduet.

Finnes ikke linjene, limer du dem inn rett over linjen `'base_path'`.

## 4 Send en testmelding

1. Vent et halvt minutt. Åpne `https://eitlandgruppen.no/intern/` og logg inn som Driftsadministrator.
2. Gå til **Sikkerhetskopi og lagring**.
3. Trykk **Send testmelding** i kortet «E-post og logg».
4. Står det «Testmeldingen er sendt», sjekker du innboksen din. Se også i søppelpost.

## 5 Daglige varsler

Ingenting å gjøre. Varslene sendes første gang noen åpner portalen etter kl. 07. Har webhotellet cron, kan du heller kjøre `php ~/lpp-app/cli/fristvarsel.php` hver dag kl. 16 (se RESTART.md, del 12).

Vil du se at det virker, sjekker du loggen dagen etter: linjen `varsel.daglig` viser hvor mange e-poster som ble sendt.

## Hvis det ikke virker

- **Feil passord eller brukernavn:** rett linjene i `config.php` og prøv igjen.
- **Portalen viser en feil etter lagring:** et anførselstegn eller komma mangler. Åpne `config.php` og se over linjene du endret.
- **Testmeldingen kommer ikke:** sjekk at `smtp_from` er samme adresse som kontoen.

Si fra hva som står på skjermen, men ikke send passordet.
