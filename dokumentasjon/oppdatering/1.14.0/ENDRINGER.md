# LuBaS 1.14.0: endringer

Alt under eitlandgruppen.no/intern (Liam 11.12.2026, 16.36). Ren restart med nettsiden, portalen og begge appene.

| Hva | Hvor |
|---|---|
| Portalen på `eitlandgruppen.no/intern/`. `base_path` er `/intern` og `base_url` er `https://eitlandgruppen.no/intern` | `server/app/config.example.php` |
| `/intern/heli/` åpner LuBaS APP med Heli-utgaven først. Valget huskes på telefonen | `server/public/.htaccess`, `kilde/app.js` |
| `lubas.eitlandgruppen.no` og `heli.eitlandgruppen.no` sender videre til `/intern/` og `/intern/heli/` | `server/public/.htaccess` |
| Installasjonspakken kan ha med nettsiden (`NETTSIDE=… bygg/pakk.sh`), restartveiledningen og testlisten for pilot | `bygg/pakk.sh`, `dokumentasjon/RESTART.md`, `dokumentasjon/PILOTTEST.md` |

Ingen endring i databasen. Videresendingene er testet i Apache med samme `.htaccess`.
