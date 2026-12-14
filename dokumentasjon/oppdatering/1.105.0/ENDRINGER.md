# LuBaS 1.105.0: endringer

Bevisst overstyring (Liam 14.12.2026). Alt i 1.103.0 er med. Plan: «Plan: bevisst overstyring i LuBaS». Dette er første del (område 1 og 2). Område 3–8 kommer i senere versjoner.

## Prinsippet

- LuBaS sier fra når noen gjør noe de ikke kan eller bør. Personen kan likevel gå videre, men bare med en begrunnelse på minst 20 tegn.
- Regelen sjekkes på serveren. Uten gyldig begrunnelse lagres ingenting.
- Overstyringen lagres med hvem, når, regel, hva og begrunnelse, og føres i loggen med kjede.
- Safety Manager får en oppgave med frist på 7 dager. Overstyrer Safety Manager selv, går oppgaven til landingsplassjefen (EASA: Accountable Manager).
- Safety Manager kan gjøre en regel om til sperre for egen plass. Reglene kan ikke slås av.

## Reglene i denne versjonen

| Regel | Når LuBaS advarer |
| --- | --- |
| Rolle gitt uten kompetansen rollen krever | En rolle i en avdeling gis til noen som mangler et påkrevd krav, eller har et utløpt krav. Begrunnelsen står i unntaket for fullmakten, med sluttdato. Bestått opplæring i LuBaS teller som bevis. |
| Vakt startet uten bestått opplæring | **Start vakten** i HeliAPP uten bestått opplæring som kreves for vakten (1.103.0). Nå må begrunnelsen skrives før vakten startes. |
| Samme person fullførte og verifiserte tiltaket | Et tiltak i en sak settes til **Verifisert** av den som fullførte det, eller rett fra Åpen eller Pågår. Serveren stempler hvem som fullførte og verifiserte. |

## Sperrer som ikke kan overstyres

Tilgang og data fra andre plasser, journal, logg og kvitteringer, det som er registrert som sendt til myndigheten, aksept av risiko over eget mandat etter akseptkriteriene, lukking av sak fra myndigheten før lukkedatoen, og pålogging. Disse har ingen vei rundt.

## Ny side: Bevisste avvik

- **Bevisste avvik** står i menyen under landingsplassen. Ledelsen og lesetilgang ser alle overstyringene. Andre ser sine egne.
- Filter på regel, person og periode. **Eksporter CSV** og **Skriv ut rapport**.
- **Oppsummering** per regel og per person: underlag for ledelsens gjennomgang.
- Ledelsen vurderer en overstyring med **Godta** eller **Følg opp** (med merknad). Ingen vurderer sin egen. Oppgaven i SMS settes som utført.
- **Oppsett** (Safety Manager): gjør en regel om til sperre.

## Database

Migrasjon 16: tabellene `overstyring` og `overstyring_oppsett`. Bare nye tabeller. Ingen data slettes. Overstyringene er med i eksporten av plassen, i innsyn (Last ned mine data) og i anonymiseringen (navnet byttes, begrunnelsen står).
