"""BSL-innholdet (nasjonale landingsplasser): roller og kontroller. Brukes av lag_innhold.py.

Kravregisteret leses fra fanen «BSL-kravregister» (LPP-web-bsl-kravregister.csv) fra 1.4.0.
Kildetekst: /mnt/project-files/BSL-kilder/. Bare filer merket «ordrett» er forskriftstekst.
Hele kravregisteret er kontrollert mot ordrett tekst 11.12.2026 og godkjent av systemeier.
Hyppighet: bare frister som står i forskriften er faste. Ellers «Settes lokalt», med veiledningens forslag som hjelpetekst (Liam 11.12.2026).
"""
E44 = 'BSL E 4-4 (FOR-2006-05-12-545)'


VENT = ' (venter på kildetekst)'


def bsl_innhold(innhold):
    """Legger BSL-varianten inn i innholdssettet. Rollene og kontrollene er kontrollert mot ordrett tekst."""
    idx = {k: {x.get('id'): x for x in innhold[k]} for k in ('roles', 'checks')}

    def legg(k, id_, var):
        x = idx[k][id_]; x['regelverk'] = sorted(set(x['regelverk']) | {'bsl'}, key=['mil', 'easa', 'bsl'].index); x['bsl'] = var

    # FOR-2003-08-21-1068 (tidligere BSL A 1-9) § 6 (2)–(4), ordrett tekst i BSL-kilder/sikkerhetsstyring-bakketjenesten-ordrett.txt
    legg('roles', 'c-sm', {'title': 'Utøver av sikkerhetsstyringsfunksjonen (Safety Manager)', 'ref': 'FOR-2003-08-21-1068 § 6 (2)–(4)', 'kilde': 'FOR-2003-08-21-1068',
        'duties': ['Har det organisatoriske ansvaret for å utvikle og opprettholde systemet for sikkerhetsstyring',
                   'Er uavhengig av linjeorganisasjonen og rapporterer direkte til det høyeste nivået i organisasjonen'],
        'note': 'Skal være akseptert av Luftfartstilsynet. Bør være samme person som kvalitetssjefen. I små organisasjoner skal det etableres uavhengige tilleggsordninger.'})
    # Ansvarlig leder er en egen rolle, atskilt fra flyplassjefen (beslutning 11.12.2026). BSL E 4-1 § 4 (1) d og vedlegg 2 pkt. 5.1.1.
    legg('roles', 'c-am', {'title': 'Ansvarlig leder', 'ref': 'BSL E 4-1 § 4 (1) d, vedlegg 2 pkt. 5.1.1; BSL A 1-1 § 3 pkt. 3.1 b', 'kilde': 'BSL E 4-1',
        'duties': ['Har overordnet ansvar for at all operativ og teknisk aktivitet kan finansieres og gjennomføres etter myndighetskravene og egne krav (BSL A 1-1 § 3 pkt. 3.1 b)',
                   'Har det overordnede ansvaret for kvalitetsledelse og kvalitetssystemet (BSL A 1-1 § 4 pkt. 4.2)',
                   'Underskriver søknaden om godkjenning av flyplassjefen (BSL E 4-1 § 4 (1) d)', 'Står i dokumentasjonen av flyplassens ledelse (vedlegg 2 pkt. 5.1.1)'],
        'note': 'Egen rolle, atskilt fra flyplassjefen. Definert i BSL A 1-1 § 3 pkt. 3.1 b. Har det overordnede ansvaret for kvalitetsledelse og kvalitetssystemet (A 1-1 § 4 pkt. 4.2).'})
    # BSL E 4-2 § 4 og BSL E 4-3 § 4, ordrett tekst i BSL-kilder/ (1.13.0).
    legg('roles', 'c-lpt', {'ref': 'BSL E 4-2 § 4 (2)', 'kilde': 'BSL E 4-2 (FOR-2004-04-27-670)',
        'duties': ['Leder plasstjenesten, som drifter og vedlikeholder ferdselsområdet, sikkerhetsområdene, hinderfriheten, skilt og merking (§ 4 (1))',
                   'Utpekes av flyplassoperatøren og er underlagt flyplassjefen (§ 4 (2))',
                   'Har daglig tjeneste på flyplassen ved store flyplasser, ellers tilgjengelig i den grad det trengs (§ 4 (2))']})
    legg('roles', 'c-el', {'title': 'Leder elektrotjeneste', 'ref': 'BSL E 4-3 § 4 (2)', 'kilde': 'BSL E 4-3 (FOR-2004-08-26-1245)',
        'duties': ['Leder elektrotjenesten, som drifter og vedlikeholder lysanlegget med forsynings- og fordelingsanlegg (§ 4 (1))',
                   'Utpekes av flyplassoperatøren og er underlagt flyplassjefen (§ 4 (2))',
                   'Har daglig tjeneste på flyplassen ved store flyplasser, ellers tilgjengelig i den grad det trengs (§ 4 (2))']})
    legg('roles', 'c-lbr', {'ref': 'BSL E 4-4 § 4 (2), § 5 (1)', 'duties': [
        'Utarbeider og vedlikeholder prosedyrer og dokumentasjon, så brann- og redningstjenesten til enhver tid oppfyller godkjenningsvilkårene og forskriften',
        'Utarbeider havariplanen', 'Kontrollerer at prosedyrene følges og at havariplanen øves',
        'Sikrer at personellet har opplæring og øving, og tåler de fysiske og psykiske belastningene'],
        'note': 'Underlagt flyplassjefen. På store plasser har lederen daglig tjeneste på plassen (BSL E 4-4 § 4 (2)).'})
    legg('roles', 'c-url', {'ref': 'BSL E 4-4 § 4 (3), § 5 (3)', 'duties': ['Organiserer og leder utrykningsstyrken',
        'Leder slokke- og redningsarbeidet på skadestedet til politiet eller brannvesenet eventuelt overtar'],
        'note': 'Kreves der plassen har utrykningsstyrke. Store plasser skal ha det (BSL E 4-4 § 16 (2)). Kommer i tillegg til førerne av utrykningskjøretøyene. Stedfortreder skal være utpekt til enhver tid.'})
    base = {'deputy': '', 'reportsTo': '', 'directAccess': False, 'boards': [], 'skillCheck': False, 'reqs': [], 'source': 'sentral', 'regelverk': ['bsl'], 'klarert': 'ja'}
    # BSL E 4-1 § 4 (1) a–c, ordrett tekst i BSL-kilder/BSL-E-4-1-FOR-2003-06-27-935-ordrett.txt
    innhold['roles'].append(dict(base, id='c-fpsjef', key='fpsjef', title='Flyplassjef', ref='BSL E 4-1 § 4 (1)', kilde='BSL E 4-1', henvisning='BSL E 4-1 § 4 (1)',
        duties=['Er ansvarlig for at flyplassens utforming og bakketjeneste til enhver tid tilfredsstiller Luftfartstilsynets og flyplassoperatørens egne krav',
                'Styrer og overvåker flyplassens utforming og bakketjeneste', 'Dokumenterer utbygginger og anskaffelser, med planer, kontrakter, avtaler og informasjon',
                'Dokumenterer bakketjenesten: håndbøker, prosedyrer, instrukser og informasjon', 'Kontrollerer at dokumentasjonen blir etterlevd',
                'Sørger for at alt underlagt personell har tilstrekkelig opplæring og trening, og er teoretisk og praktisk skikket til oppdragene',
                'Leder for brann og redning er underlagt flyplassjefen (BSL E 4-4 § 4 (2))', 'Ber politiet om katastrofeøvelse minst hvert annet år (BSL E 4-4 § 7 (4))'],
        note='På stor flyplass skal flyplassjefen være godkjent av Luftfartstilsynet (§ 4 (1) c).', bsl={}))
    innhold['roles'].append(dict(base, id='c-fpsjef-st', key='fpsjefst', title='Stedfortreder for flyplassjef', ref='BSL E 4-1 § 4 (1) a, c', kilde='BSL E 4-1', henvisning='BSL E 4-1 § 4 (1) a, c',
        duties=['Er tilgjengelig i flyplassjefens fravær'], note='Kan fungere inntil 60 dager sammenhengende uten å være godkjent av Luftfartstilsynet (§ 4 (1) c).', bsl={}))
    legg('checks', 'k-br11', {'title': 'Øvelse på havariplan', 'freq': 'Minst hvert halvår', 'intervalDays': 182, 'ref': 'BSL E 4-4 § 7 (4)', 'kilde': E44, 'owner': 'Leder brann og redning'})
    cbase = {'docWhere': '', 'debrief': False, 'records': [], 'source': 'sentral', 'regelverk': ['bsl'], 'kilde': E44, 'klarert': 'ja', 'service': 'Brann og redning'}
    innhold['checks'].append(dict(cbase, id='k-b-kat', title='Anmodning til politiet om katastrofeøvelse', intervalDays=730, freq='Minst hvert annet år',
        ref='BSL E 4-4 § 7 (4)', henvisning='BSL E 4-4 § 7 (4)', owner='Flyplassjef', debrief=True))
    # 1.30.0: inspeksjoner etter BSL E 4-2 § 6 og øvelser og vedlikehold etter BSL E 4-4 § 16 (1) og § 9 (5). Ordrett tekst i BSL-kilder/.
    E42 = 'BSL E 4-2 (FOR-2004-04-27-670)'
    pbase = dict(cbase, kilde=E42, service='Plasstjeneste', owner='Leder plasstjeneste')
    innhold['checks'].append(dict(pbase, id='k-b-ins', title='Rutinemessig inspeksjon av ferdselsområdet og tilstøtende områder', intervalDays=1,
        freq='Når flyplassen er i bruk. Før første flyging der plassen ikke brukes hele døgnet. Minst to ganger i døgnet med lufttrafikktjeneste og luftrutetrafikk',
        ref='BSL E 4-2 § 6 (1)–(4)', henvisning='BSL E 4-2 § 6 (1)–(4)',
        # 1.89.0: med lufttrafikktjeneste og luftrutetrafikk i plassprofilen blir hyppigheten to ganger i døgnet (§ 6 (4)).
        atsRuteDays=0.5, atsRuteFreq='Minst to ganger i døgnet på dager med luftrutetrafikk (lufttrafikktjeneste i plassprofilen)',
        note='Resultatet og tiltakene registreres og rapporteres. Registreringene oppbevares i minst to år (§ 5 (2)). Ved inspeksjon av oppstillingsplattformer vurderes særlig leskjermer, forankringsmateriell, bremseklosser, brannslokkingsapparater og løse gjenstander (veiledningen til § 6).',
        # 1.84.0: sjekkpunkter etter BSL E 4-2 § 6–§ 13 og veiledningen til § 6 og § 7 (1).
        points=[['fod', 'Ferdselsområdet er fritt for løse gjenstander som kan skade luftfartøy (§ 8 (1))'],
                ['flate', 'Jevnhet, skader og vannansamlinger på rullebane, taksebaner og plattformer (§ 8 (1)–(3))'],
                ['forur', 'Snø, is, slaps, olje, gummiavsetninger og andre forurensninger (§ 8 (5) og (6))'],
                ['sikomr', 'Sikkerhetsområdene: ujevnheter, steiner, busker og vegetasjon (§ 10)'],
                ['hinder', 'Hinderfrihet i de tilstøtende områdene (§ 6 og § 11)'],
                ['merk', 'Skilt og merking er synlige og i god stand (§ 13)'],
                ['platt', 'Oppstillingsplattformer: leskjermer, forankringsmateriell, bremseklosser, brannslokkingsapparater og løse gjenstander (veiledningen til § 6)'],
                ['vilt', 'Fugler og dyr på og ved plassen (veiledningen til § 7 (1))'],
                ['arb', 'Anleggs- og vedlikeholdsarbeid, stengte områder og midlertidige hindre (veiledningen til § 7 (1))'],
                ['rapp', 'Opplysningene fartøysjefen trenger, er rapportert til lufttrafikktjenesten eller flyplassjefen (§ 7 (1))']]))
    innhold['checks'].append(dict(pbase, id='k-b-insv', title='Inspeksjon som grunnlag for vedlikehold av ferdselsområdet', intervalDays=None, freq='Settes lokalt',
        ref='BSL E 4-2 § 6 (5)', henvisning='BSL E 4-2 § 6 (5)', note='Grunnlag for vedlikehold etter §§ 8–13.',
        # 1.87.0: sjekkpunkter for vedlikeholdet etter BSL E 4-2 § 8, § 10–§ 13, § 15, § 16 og § 20.
        points=[['avr', 'Vannavrenning gir tilstrekkelig friksjon, og rullebanen har god friksjon og lav rullemotstand (§ 8 (2) og (3))'],
                ['tekst', 'Stor flyplass: overflateteksturen på rullebaner med fast dekke er målt, og riller er kontrollert for jevnhet, bredde og dybde (§ 8 (4))'],
                ['sik', 'Sikkerhetsområdene: ujevnheter jevnet ut, løse steiner, fremmede objekter, busker og trær fjernet, og overgangen til banen holdt, også om vinteren (§ 10)'],
                ['hind', 'Hinderflatene er hinderfrie, og vegetasjon og objekter som trenger gjennom, er fjernet (§ 11)'],
                ['inst', 'Områdene ved navigasjons-, kommunikasjons-, overvåkings- og meteorologisk utstyr er vedlikeholdt (§ 12)'],
                ['skilt', 'Skilt og merking holder kravene til utforming og synlighet (§ 13)'],
                ['merk', 'Merkingen skader ikke luftfartøy og er godt synlig i alle forhold plassen brukes i (§ 15)'],
                ['terskel', 'Midlertidig flyttet terskel er merket med tverrlinje, ^-tegn og piler etter vedlegg 2 (§ 16)'],
                ['sno', 'Snødekte områder: rullebanekant og terskel merket ved dårlig kontrast, flyttet terskel over 60 m alltid merket, og røde linjer på snø der det trengs (§ 20)']]))
    # 1.88.0: inspeksjon og kontroll av lysanleggene etter BSL E 4-3 § 6–§ 9 og § 12. Ordrett tekst i BSL-kilder/. Lysstatus per bane står under Sikring.
    E43 = 'BSL E 4-3 (FOR-2004-08-26-1245)'
    ebase = dict(cbase, kilde=E43, service='Elektro', owner='Leder elektrotjeneste')
    innhold['checks'].append(dict(ebase, id='k-b-lys', title='Inspeksjon av lysanleggene', intervalDays=None,
        freq='Så ofte at lysene alltid fungerer. Alltid før første flyging i mørke. Minst én gang i døgnet med lufttrafikktjeneste og luftrutetrafikk',
        ref='BSL E 4-3 § 6 (1)–(3)', henvisning='BSL E 4-3 § 6 (1)–(3)',
        # 1.89.0: med lufttrafikktjeneste og luftrutetrafikk i plassprofilen blir hyppigheten minst én gang i døgnet (§ 6 (3)).
        atsRuteDays=1, atsRuteFreq='Minst én gang i døgnet på dager med luftrutetrafikk (lufttrafikktjeneste i plassprofilen). Alltid før første flyging i mørke',
        note='Gjelder plasser med lysanlegg. Antall lys som virker, føres under Sikring → Lysstatus. Opplysningene fartøysjefen trenger, rapporteres til lufttrafikktjenesten eller flyplassjefen (§ 9).',
        points=[['enh', 'Lysene fungerer som forutsatt: enhetene lyser normalt, er i posisjon og er uten synlige skader (§ 6 (1) a)'],
                ['bilde', 'Lysbildet er korrekt (§ 6 (1) b)'],
                ['feil', 'Feil er rapportert og satt til utbedring (§ 6 (1) c og § 9)'],
                ['drift', 'Anlegg som kan mistolkes, skape tvil eller ikke gir full informasjon, er satt ut av drift (§ 8 (1))'],
                ['omg', 'Lys i omgivelsene som kan være farlige, og markante lys som er endret eller borte (§ 6 (4))']]))
    innhold['checks'].append(dict(ebase, id='k-b-lyst', title='Kontroll og tilsyn med lysanleggene og elektrisitetsforsyningen', intervalDays=None, freq='Settes lokalt',
        ref='BSL E 4-3 § 7', henvisning='BSL E 4-3 § 7', note='Gjelder plasser med lysanlegg.',
        points=[['krav', 'Lysanleggene og lysenhetene holder kravene i godkjenningsvilkårene, med kontrollflyging når innstillingen ikke kan sikres på annen måte (§ 7 (1))'],
                ['forsyn', 'Elektrisitetsforsyningen med rom, kummer, arealer og føringsveier er under tilsyn, og feil under utvikling avdekkes (§ 7 (2))'],
                ['res', 'Omkobling og alternativ forsyning, også anleggene for egen reservekraft (§ 7 (3))'],
                ['deler', 'Stor flyplass: reservedeler nok til å holde lysanleggene operative (§ 12)']]))
    # 1.91.0: forankring av luftfartøy etter BSL E 4-1 § 6 (7). Ordrett tekst i BSL-kilder/.
    E41 = 'BSL E 4-1 (FOR-2003-06-27-935)'
    innhold['checks'].append(dict(pbase, id='k-b-fort', kilde=E41, title='Kontroll av fortøyningsmateriell, bremseklosser og forankringsblokker', intervalDays=None, freq='Settes lokalt',
        ref='BSL E 4-1 § 6 (7)', henvisning='BSL E 4-1 § 6 (7)', owner='Flyplassjef',
        note='Antall og utførelse tilpasses luftfartøyene som trafikkerer plassen. Se flytypene i plassprofilen.',
        points=[['ant', 'Fortøyningsmateriell og bremseklosser finnes i antall og utførelse tilpasset luftfartøyene som trafikkerer plassen (§ 6 (7) a)'],
                ['blokk', 'Forankringsblokkene er så lave som mulig og har klaring til propeller, motorer og lignende (§ 6 (7) b)']]))
    innhold['checks'].append(dict(cbase, id='k-b-ovp', title='Praktisk øvelse for brann- og redningspersonellet', intervalDays=None, freq='Regelmessig (settes lokalt)',
        ref='BSL E 4-4 § 16 (1)', henvisning='BSL E 4-4 § 16 (1)', owner='Leder brann og redning', debrief=True,
        note='Øvelsene tilpasses luftfartøyene som bruker plassen og utstyret plassen har, og skal blant annet omfatte brann i drivstoff under trykk.'))
    innhold['checks'].append(dict(cbase, id='k-b-vedl', title='Forebyggende vedlikehold av utrykningskjøretøy og slokke- og redningsutstyr', intervalDays=None, freq='Settes lokalt',
        ref='BSL E 4-4 § 9 (5)', henvisning='BSL E 4-4 § 9 (5)', owner='Leder brann og redning',
        note='Veiledningen: skumbil med pumpesystem og slanger prøvekjøres minst én gang i måneden, og våt eller tørr sugeprøve gjøres minst én gang i kvartalet.',
        # 1.92.0: sjekkpunkter etter BSL E 4-4 § 9 (3)–(5) og § 13. Et tredje ledd i et punkt er vilkår fra plassprofilen (se contentFor i web.js).
        points=[['vedl', 'Utrykningskjøretøyene og øvrig slokke- og redningsutstyr er i god stand, og kravet til innsatstid kan overholdes (§ 9 (5))'],
                ['antall', 'Antall utrykningskjøretøyer i drift er minst det tabell 3 krever for den kunngjorte kategorien (§ 9 (3))', ['stor', 'fly']],
                ['plass', 'Slokke- og redningsutstyret er plassert slik at innsatstiden i § 11 (2) overholdes (§ 9 (4))', ['stor', 'heli']],
                ['stasj', 'Utrykningskjøretøyene er parkert i oppvarmet brannstasjon (§ 13)']]))
    innhold['checks'].append(dict(cbase, id='k-b-utst', title='Kontroll av at slokke- og redningsutstyret er synlig, tilgjengelig og merket', intervalDays=None, freq='Settes lokalt',
        ref='BSL E 4-4 § 6 (3)', henvisning='BSL E 4-4 § 6 (3)', owner='Leder brann og redning',
        # 1.92.0: slokkeutstyr ved klargjøring (BSL E 4-4 § 9 (2) og BSL E 4-1 § 6 (3) b).
        points=[['synlig', 'Slokke- og redningsutstyret er synlig, tilgjengelig og merket (§ 6 (3))'],
                ['klarg', 'Ved klargjøring, tanking og motorstart er slokkeutstyr for innledende slokking av drivstoffbrann lett tilgjengelig og godt synlig nær luftfartøyet (§ 9 (2))'],
                ['klargP', 'Stor plass: personell trent i bruk av slokkeutstyret, og anordning for rask alarmering av brann og redning nær luftfartøyet (§ 9 (2))', ['stor']]]))
    # 1.92.0: kontroller etter BSL E 4-4 § 8 (3), § 10 (4)–(6), § 12, § 15 og § 16 (4). Ordrett tekst i BSL-kilder/. Hyppigheten står ikke i forskriften og settes lokalt.
    innhold['checks'].append(dict(cbase, id='k-b-slm', title='Kontroll av slokkemidler og reservebeholdning', intervalDays=None, freq='Settes lokalt',
        ref='BSL E 4-4 § 10 (4)–(6)', henvisning='BSL E 4-4 § 10 (4)–(6)', owner='Leder brann og redning',
        note='Mengdene for kategorien står i tabell 4 i forskriften. Systemet for lagring og kontroll av slokkemidlene beskrives i håndboken (§ 10 (6)).',
        points=[['skum', 'Skumkonsentrat nok til å lage skum av minst det dobbelte av tilgjengelig vannmengde (§ 10 (4))'],
                ['vann', 'Ekstra vann for rask og effektiv etterfylling når vannmengden er begrenset (§ 10 (4))'],
                ['res', 'Reservebeholdning på 200 % av primær- og sekundærslokkemidlene på kjøretøyene, lett tilgjengelig (§ 10 (5))', ['stor', 'fly']],
                ['lager', 'Slokkemidlene er lagret slik at kjøretøyene kan etterfylles raskt og effektivt (§ 10 (5))'],
                ['kontr', 'Lagringen og kontrollen av slokkemidlene følger systemet som er etablert (§ 10 (6))']]))
    innhold['checks'].append(dict(cbase, id='k-b-utrv', title='Kontroll av utrykningsveier', intervalDays=None, freq='Settes lokalt', vilkar=['stor'],
        ref='BSL E 4-4 § 12', henvisning='BSL E 4-4 § 12', owner='Leder brann og redning',
        note='Gjelder store flyplasser og store helikopterplasser der terrenget tillater utrykningsveier. Kategori 4–10: til 1000 m fra innflygingsflatens innerkant. Kategori 1–3 og store helikopterplasser: til 500 m.',
        points=[['frem', 'Utrykningsveiene er framkommelige for alle utrykningskjøretøyene, eller for andre utrykningsenheter (§ 12 (2))'],
                ['port', 'Porter kan forseres hurtig (§ 12 (2))'],
                ['snu', 'Møte- og snuplasser der veiene ikke tillater toveis trafikk (§ 12 (2))'],
                ['merk', 'Veiene er merket og lett synlige uansett vær og årstid (§ 12 (2))'],
                ['lengde', 'Veiene når ut til 500 m eller 1000 m fra innflygingsflatens innerkant etter kategorien (§ 12 (1))']]))
    innhold['checks'].append(dict(cbase, id='k-b-samb', title='Prøve av samband og alarmsystem for brann og redning', intervalDays=None, freq='Settes lokalt', vilkar=['stor'],
        ref='BSL E 4-4 § 15', henvisning='BSL E 4-4 § 15', owner='Leder brann og redning', note='Gjelder store flyplasser og store helikopterplasser.',
        points=[['samb', 'Sambandet mellom kommandorommet, brannstasjonen, lufttrafikktjenesten, utrykningskjøretøyene og andre utrykningsenheter virker (§ 15 (1))'],
                ['alarm', 'Alarmsystemet kan utløses fra brannstasjonen og lufttrafikktjenestens arbeidsposisjon (§ 15 (2))'],
                ['varsl', 'Alarmen varsler utrykningslederen og alle i utrykningsstyrken effektivt og pålitelig (§ 15 (2))']]))
    innhold['checks'].append(dict(cbase, id='k-b-vern', title='Kontroll av verneutstyr for utrykningsstyrken', intervalDays=None, freq='Settes lokalt',
        ref='BSL E 4-4 § 16 (4)', henvisning='BSL E 4-4 § 16 (4)', owner='Leder brann og redning',
        note='Verneutstyret skal følge norske verne- og sikkerhetsregler (veiledningen til § 16).',
        points=[['bekl', 'Beskyttende bekledning for alle i utrykningsstyrken (§ 16 (4))'],
                ['puste', 'Pusteutstyr (§ 16 (4))'],
                ['komm', 'Kommunikasjonsutstyr (§ 16 (4))']]))
    innhold['checks'].append(dict(cbase, id='k-b-flyt', title='Kontroll av flyte- og førstehjelpsutstyr for redning i vann', intervalDays=None, freq='Settes lokalt', vilkar=['stor', 'fly'],
        ref='BSL E 4-4 § 8 (3)', henvisning='BSL E 4-4 § 8 (3)', owner='Leder brann og redning',
        note='Gjelder store flyplasser omgitt av vann eller bløte områder. Ta kontrollen i bruk der det gjelder. Gjelder ikke store helikopterplasser (veiledningen til § 8 (3)).',
        points=[['kap', 'Flyteutstyret har kapasitet for det største luftfartøyet som kan bruke plassen (§ 8 (3))'],
                ['omr', 'Utstyret kan bringes raskt fram til hele området: 300 m etter baneendene og 60–90 m til siden for senterlinjen (§ 8 (3))'],
                ['beredsk', 'Beredskapen sikrer at personer i sjøen kan reddes (§ 8 (3))']]))
