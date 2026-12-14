# LuBaS 1.97.0: endringer

Mål: færre klikk og raskere oversikt for Safety Manager i det daglige arbeidet.

## Arbeidslisten på Min oversikt

- **Hvor:** SMS → Min oversikt → Venter på deg.
- Alt som venter på brukeren, er samlet i én liste:
  - saker i brukerens steg i rapportflyten, med fristen for steget;
  - tiltak, oppgaver og oppfølging der brukeren er ansvarlig;
  - varsler om kontroller, dokumenter, møter og sikkerhetsmeldinger;
  - oppgaver fra de andre modulene (for ledelsen og de som ser alt). Panelet «Oppgaver i andre moduler» er slått sammen med listen.
- Listen er gruppert etter frist: **Over frist**, **Neste 7 dager**, **Neste 30 dager**, **Senere** og **Uten frist**. Det som haster mest, står øverst.
- Øverst vises hvor mange som er over frist, og hvor mange som forfaller de neste 7 dagene.
- Filter per område: Saker, Risiko, Drift og kontroller, Dokumenter, Møter og revisjoner, Andre moduler og Øvrige. Bare områder med noe i vises.
- Hver rad åpner skjemaet direkte, som før. «Meld fullført» og de andre knappene på raden virker som før.
- «Eksporter arbeidslisten» gir et regneark med prioritet, frist, område, hva, type, referanse og ansvarlig.

## Hurtigsøk

- **Hvor:** Ctrl+K (Cmd+K på Mac) fra alle sider i SMS, også når markøren står i portalen rundt. Tasten / åpner også søket når markøren ikke står i et skrivefelt. Knappen «Søk i SMS» står øverst til høyre på alle sider.
- Søket finner nå også **farer** og **tiltak i risikovurderinger** og **oppgaver**, i tillegg til saker, risikovurderinger, møter, revisjoner, leverandører, endringer, arbeid, kontroller, dokumenter, kravpunkter, sikkerhetsmeldinger og personer.
- Alle ordene i søket må finnes, i hvilken som helst rekkefølge.
- Treff på nummer (for eksempel en sak eller fare) kommer først, deretter treff i tittelen.
- Piltastene velger treff, Enter åpner, Esc lukker.

## Tilgang

Ingen endring i tilgangsstyringen. Listen og søket bygges bare av dataene serveren allerede sender for den åpne landingsplassen, med brukerens egen tilgang. Oppgaver i andre moduler hentes som før. Ingen data går på tvers av landingsplasser eller kunder.

## Data

Ingen nye felt. Ingen data slettes.
