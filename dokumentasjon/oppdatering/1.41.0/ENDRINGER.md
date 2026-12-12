# LuBaS 1.41.0: endringer

Grunnlag i EAR: ADR.OR.B.040 med AMC1 ADR.OR.B.040(a);(b) og GM1 ADR.OR.B.040(a);(b). Gjelder EASA-plasser.

## Endringer som krever forhåndsgodkjenning

- **Hvor:** Endringer → Registrer endring eller Rediger.
- **Listen fra GM1:** skjemaet viser de ti typene endringer som krever forhåndsgodkjenning, for eksempel sikkerhetskritisk utstyr, beredskapsnivå for brann og redning, lavsiktsprosedyrer og flyprosedyrer. Krysses en av, kan endringen ikke lagres som «meldes» eller «intern».
- **Søknadens innhold (AMC1):**
  - (a) hva i sertifikatet, sertifiseringsgrunnlaget, sikkerhetskritisk utstyr, styringssystemet og flyplasshåndboken som berøres. Påkrevd før en endring med forhåndsgodkjenning sendes til intern godkjenning;
  - (b) sertifiseringsspesifikasjonene endringen er utformet etter;
  - (c) samsvar med regelverket (feltet fantes fra før);
  - (d) sikkerhetsvurderingen med berørte parter (fantes fra før).
- **Ny knapp «Skriv ut søknadsgrunnlag»:** samler (a)–(d), grunnen til forhåndsgodkjenning, dokumentene som revideres og farene i risikovurderingen. Landingsplassen sender søknaden selv.

## Kravregisteret

ADR.OR.B.040 har nå dekningen «Støttet».

## Data

Nye felt `gm1`, `affected` og `cs` på endringer. Ingen migrering. Ingen data endres eller slettes. Pågående endringer med forhåndsgodkjenning som står på «Risikovurdert», må få feltet (a) fylt ut før de sendes til godkjenning.
