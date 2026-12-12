# LuBaS 1.29.0: endringer

Egen nettside og database per kunde, fase B: drift av kunder (Liam 12.12.2026). Plan: «Plan: Egen nettside og database per kunde».

## Drift av kunder

- Nytt kort **Drift av kunder** øverst under **Sikkerhetskopi og lagring**. Det vises bare for Master Admin i testmiljøet, og bare når det finnes kunder i `lpp-app/kunder/`.
- Kortet viser per kunde: kode, adresse, databaseversjon, siste sikkerhetskopi og status (Oppdatert, Mangler oppdateringer, Oppdateres eller feil).
- **Oppdater alle kunder** kjører oppdateringene som mangler, kunde for kunde, med full kopi først i kundens egen mappe.
- **Ta kopi av alle kunder** tar en full kopi for hver kunde.
- Feiler én kunde, står feilen på linjen, og de andre fortsetter. Handlingen føres i loggen i testmiljøet og i hver kundes egen logg.
- Kortet viser aldri kundenes saker, dokumenter, brukere eller annet innhold (beslutning 12.12.2026: Master Admin har ikke tilgang til kundens saker).
- Kundenes egne adresser har ikke kortet. Der svarer serveren «Drift av kunder finnes bare i testmiljøet».

## Dokumentasjon

- `DRIFT.md`: nytt avsnitt «Kunder med egen database», og punkter i sjekklisten for uke og ny versjon.
- `kunder/LES-MEG.md`: `LPP_FELLES=1` for testmiljøet på kommandolinjen når det finnes kunder.

## Tester

- `test/kunder.sh`: Drift av kunder fra testmiljøet med to kunder. Bare testmiljøet ser kortet, begge kundene oppdateres og får kopi i egen mappe, svaret har ingen kundedata, og testmiljøet bruker sin egen database etterpå.
