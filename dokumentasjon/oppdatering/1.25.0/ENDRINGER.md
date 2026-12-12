# LuBaS 1.25.0: endringer

Egen nettside og database per kunde, fase A (Liam 12.12.2026). Plan: «Plan: Egen nettside og database per kunde».

## Egen adresse, database og datamappe per kunde

- Alle kunder bruker samme kode fra én mappe. Hver kunde har en fil i `lpp-app/kunder/<kode>.php` med egen database, egen datamappe og egne adresser. Mal: `kunder/eksempel-kunde.txt`.
- Kunden velges ut fra adressen før databasen åpnes (`lib/kundeoppsett.php`). Ingen kode kan bytte kunde etterpå.
- En adresse som ikke hører til en kunde eller testmiljøet (`felles_verter` i config.php), får «Siden finnes ikke». Det gjelder også portalsiden og appen.
- Portalen stopper hvis to kunder har samme database, samme adresse eller datamapper inni hverandre.
- Øktene, dokumentfilene, sikkerhetskopiene og vedlikeholdsflagget ligger i kundens egen datamappe. Innlogging hos én kunde gjelder ikke hos en annen.
- Uten filer i `kunder/` virker portalen som før, med databasen i config.php (testmiljøet på /intern).

## Kommandolinjen

- Skriptene i `cli/` tar `--kunde=<kode>`. Når det finnes kunder, stopper de uten.
- `php cli/alle-kunder.php migrer.php` kjører migrasjonene for alle kundene etter tur, hver i sin egen prosess. Feiler én, fortsetter de andre. Det samme virker for `sikkerhetskopi.php`, `installer.php` og `fristvarsel.php`.

## Administrator

- Funksjonen heter nå «Administrator». Den gis til den som er ansvarlig for systemet, eller flere.
- Master Admin og en administrator på plassen kan gi og ta bort funksjonen, for eksempel til Landingsplassjef.
- Det må alltid være minst én administrator på plassen. Bare Master Admin kan ta bort den siste, for eksempel når administratoren har sluttet eller er syk.
- Master Admin kan fortsatt alltid gi nytt passord og nullstille tofaktor. Kunden kan ikke endre Master Admin.

## Adresser

- `heli.eitlandgruppen.no` er fjernet (Liam 12.12.2026). Heli-utgaven av appen åpnes fortsatt på `/heli/` på kundens adresse.
- `lubas.eitlandgruppen.no` sender fortsatt til testmiljøet.

## Før første kunde legges inn

1. Legg inn `'felles_verter' => ['eitlandgruppen.no', 'www.eitlandgruppen.no'],` i config.php. Ellers stopper testmiljøet når den første kunden er lagt inn.
2. Lag kundens database i Domeneshops kontrollpanel og legg til adressen (for eksempel `fjellbu.eitlandgruppen.no`) med samme mappe som portalen (`www/intern`). Bruk et nøytralt kortnavn, ikke kundens fulle navn.
3. Kopier `kunder/eksempel-kunde.txt` til `kunder/<kode>.php` på serveren og fyll inn.
4. Kjør `php cli/installer.php --kunde=<kode>` og `php cli/opprett-master-admin.php --kunde=<kode> <e-post> "<navn>"`. Uten skall: legg en oppsettnøkkel i kundens fil og bruk `oppsett.php` på kundens adresse.
5. Logg inn på kundens adresse, opprett landingsplassen og kundens første bruker med funksjonen Administrator.

Fase B (siden «Drift av kunder», kopi og nøkkel per kunde i oversikten) kommer i neste versjon.

## Tester

- `test/kunder.sh` (med `test/kunder.php`): to kunder på samme kode. Ukjent adresse, innlogging per kunde, landingsplass synlig bare hos egen kunde, økter i egen mappe, kommandolinjen og stopp ved delt database eller mappe.
- `test/tilgang.php`: Administrator gis videre, minst én igjen, og Master Admin kan alltid hjelpe.
