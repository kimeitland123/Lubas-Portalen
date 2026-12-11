"""BSL-kravregisteret (nasjonale landingsplasser). Brukes av lag_innhold.py.

Kilde: /mnt/project-files/BSL-kilder/. Bare BSL E 4-4 finnes som ordrett tekst (PDF fra Lovdata, lastet ned 11.12.2026).
Punktene fra E 4-4 er skrevet ut fra den teksten. De andre forskriftene har bare paragrafoverskrifter (ikke ordrett).
De står som «Venter på kildetekst» til Liam har lastet ned forskriftene, og systemeier har kvalitetssikret registeret.

Vilkår (feltet vilkar) styrer hvilke plasser punktet gjelder for:
  tog      plassen har teknisk/operativ godkjenning (BSL E 1-2)
  stor     stor flyplass eller stor helikopterplass (regnes ut fra flytypene)
  lys      plassen har lysanlegg
  allmenn  landingsplass til allmenn bruk (BSL A 1-9)
  e36/e35/e33/e32  utformingsforskriften som gjelder
  heli/fly plasstypen
Overlapp med militære eller EASA-punkter: feltene milRef og easaRef (felles nøkkel). Må kvalitetssikres.
"""
E44 = 'BSL E 4-4 (FOR-2006-05-12-545)'
ORDRETT = 'Ordrett tekst fra Lovdata, lastet ned 11.12.2026'


def e44(par, tittel, vilkar=('tog',), easa='', mil='', modul='SMS'):
    return {'id': 'bsl:e44-' + par.replace('§ ', 'p').replace(' ', '').replace('(', '-').replace(')', ''), 'regelverk': 'bsl', 'punkt': 'BSL E 4-4 ' + par,
            'tittel': tittel, 'kilde': E44, 'modul': modul, 'dekning': 'Støttet' if modul != '–' else 'Utenfor portalen', 'vilkar': list(vilkar),
            'easaRef': easa, 'milRef': mil, 'kontrollert': ORDRETT, 'venter': False}


KRAV_E44 = [
    e44('§ 4 (1)', 'Flyplassoperatøren skal etablere en brann- og redningstjeneste.', modul='Organisasjon'),
    e44('§ 4 (2)', 'Utpek leder for brann- og redningstjenesten, underlagt flyplassjefen. På store plasser har lederen daglig tjeneste på plassen.', modul='Organisasjon', mil='BR-bestemmelsen 2, 6.1.2'),
    e44('§ 4 (3)', 'Utrykningsstyrken ledes av en utrykningsleder, med utpekt stedfortreder til enhver tid.', vilkar=('tog', 'stor'), modul='Organisasjon'),
    e44('§ 5 (1)', 'Lederen utarbeider og vedlikeholder prosedyrer, dokumentasjon og havariplan, kontrollerer at de følges og øves, og sikrer opplæring og øving.', modul='Organisasjon og kompetanse'),
    e44('§ 5 (2)', 'Prosedyrene og havariplanen tar hensyn til den menneskelige faktor.', modul='Dokumentasjon'),
    e44('§ 6 (2)', 'Store plasser: brann- og redningstjenesten er bemannet etter § 16.', vilkar=('tog', 'stor'), modul='Organisasjon'),
    e44('§ 6 (3)', 'Plasser uten krav om bemanning: slokke- og redningsutstyret står lett synlig og tilgjengelig, og stedet og utstyret er tydelig merket.', modul='Kontroller'),
    e44('§ 7 (1)', 'Havariplan som samsvarer med trafikken og koordinerer tiltakene ved en nødsituasjon.', modul='Dokumentasjon', easa='ADR.OPS.B.005'),
    e44('§ 7 (3)', 'Havariplanen omfatter alle aktuelle instanser og koordineres med politiets planer.', modul='Dokumentasjon'),
    e44('§ 7 (4)', 'Havariplanen øves minst hvert halvår. Flyplassjefen ber politiet om katastrofeøvelse minst hvert annet år.', modul='Kontroller', easa='ADR.OPS.B.005'),
    e44('§ 8 (1)', 'Brann- og redningstjenesten er dimensjonert etter trafikken som skal tillates.', modul='Landingsplassregister'),
    e44('§ 8 (4)', 'Store plasser: brann- og redningskategori etter tabell 1 (fly) eller tabell 2 (helikopter), ut fra de største typene som bruker plassen. Ett trinn opp hvis skroget er bredere enn tabellen.', vilkar=('tog', 'stor'), modul='Landingsplassregister', easa='AMC2 ADR.OPS.B.010(a)(2)'),
    e44('§ 8 (5)', 'Store plasser: kunngjør brann- og redningskategorien i AIP Norge AD 2.', vilkar=('tog', 'stor'), modul='–'),
    e44('§ 9 (1)', 'Slokke- og redningsutstyr i samsvar med trafikken som tillates.', modul='Kontroller'),
    e44('§ 10 (1)', 'Store plasser: primære og sekundære slokkemidler (skum og pulver).', vilkar=('tog', 'stor'), modul='Kontroller'),
    e44('§ 10 (2)–(3)', 'Mengde slokkemidler og tømmekapasitet etter kunngjort kategori og tabell 4 eller 5.', vilkar=('tog', 'stor'), modul='Kontroller'),
    e44('§ 11 (1)', 'Stor flyplass: innsatstid til første kjøretøy helst høyst 90 sekunder, aldri over 120 sekunder. Øvrige kjøretøy innen 60 sekunder etter at slokkingen startet.', vilkar=('tog', 'stor', 'fly'), modul='Kontroller'),
    e44('§ 11 (2)', 'Stor helikopterplass: innsatstid høyst 120 sekunder. Resten av slokkemidlene innen 60 sekunder etter at slokkingen startet.', vilkar=('tog', 'stor', 'heli'), modul='Kontroller'),
    e44('§ 16 (1)', 'Alt personell har opplæring og øving, med regelmessige praktiske øvelser tilpasset luftfartøyene og utstyret.', modul='Organisasjon og kompetanse'),
    e44('§ 16 (2)', 'Store plasser: utrykningsstyrke når trafikk pågår, som overholder innsatstiden og bemanner kjøretøyene for kategorien.', vilkar=('tog', 'stor'), modul='Organisasjon'),
    e44('§ 16 (3)', 'Flyplassoperatøren fastsetter hvor mange som inngår i utrykningsstyrken for hver kategori.', vilkar=('tog', 'stor'), modul='Organisasjon'),
    e44('§ 16 (5)', 'Minstekrav til fysisk og psykisk helse for personellet.', modul='Organisasjon og kompetanse'),
    e44('§ 16 (6)', 'Plan for oppfølging av personell som har deltatt i brann- og redningsarbeid.', modul='Dokumentasjon'),
    e44('§ 17', 'Dispensasjon: Luftfartstilsynet kan dispensere når særlige grunner tilsier det.', modul='Samsvarsovervåking'),
]

# Paragrafoverskrifter (ikke ordrett). Formål, definisjoner, ikrafttredelse og overgang er utelatt.
VENTER = [
    ('E 1-1', 'FOR-2007-01-11-40', (), [('§ 3', 'Konsesjonsplikt'), ('§ 5', 'Teknisk/operativ godkjenning'), ('§ 14', 'Søknad om fornyelse av konsesjon'), ('§ 15', 'Konsesjonens varighet'),
                                       ('§ 16', 'Varslingsplikt'), ('§ 17', 'Spesielle konsesjonsvilkår'), ('§ 19', 'Dispensasjon')]),
    ('E 1-2', 'FOR-2001-10-30-1231', ('tog',), [('4', 'Teknisk/operativ godkjenning'), ('5', 'Søknad'), ('6', 'Dispensasjon')]),
    ('E 3-6', 'FOR-2004-04-16-629', ('e36',), [('§ 7', 'Landings- og startområde'), ('§ 8', 'Sikkerhetsområde'), ('§ 10–11', 'Inn- og utflygingsflate og sideflater'), ('§ 12–13', 'Begrensning, fjerning og merking av hinder'),
                                         ('§ 14–19', 'Merking'), ('§ 20–23', 'Lys'), ('§ 24', 'Vindpølse'), ('§ 25', 'Inngjerding'), ('§ 26–32', 'Helikopterplassdata'), ('§ 33', 'Dispensasjon'), ('§ 34', 'Kompenserende tiltak')]),
    ('E 3-5', 'FOR-2005-04-29-418', ('e35',), [('§ 7–8', 'Landings- og startområde, settings- og løfteområde'), ('§ 9', 'Sikkerhetsområde'), ('§ 10', 'Hinderfritt stigeområde'), ('§ 11–15', 'Taksebane, lufttaksebane og minsteavstander'),
                                         ('§ 16–29', 'Hinderflater'), ('§ 30–33', 'Hinder og merking av hinder'), ('§ 34–46', 'Merking'), ('§ 47–54', 'Lys'), ('§ 55', 'Vindpølse'), ('§ 56', 'Inngjerding'),
                                         ('§ 57–65', 'Helikopterplassdata'), ('§ 66', 'Dispensasjon'), ('§ 67', 'Kompenserende tiltak')]),
    ('E 4-1', 'FOR-2003-06-27-935', ('tog',), [('§ 3', 'Generelle bestemmelser'), ('§ 4', 'Flyplassjef'), ('§ 5', 'Kvalitetssystem og sikkerhetsstyring'), ('§ 6', 'Regulering av aktiviteten'), ('§ 7', 'Miljøhensyn'),
                                         ('§ 8', 'Merking av hinder'), ('§ 9', 'Restriksjonsområder'), ('§ 10', 'Tiltak mot fugler og dyr'), ('§ 11', 'Dispensasjon'), ('Vedlegg 2', 'Flyplasshåndbok')]),
    ('E 4-2', 'FOR-2004-04-27-670', ('tog',), [('§ 4', 'Organisering'), ('§ 5', 'Lederens ansvar'), ('§ 6', 'Inspeksjoner'), ('§ 7', 'Rapportering'), ('§ 8', 'Vedlikehold av ferdselsområdet'), ('§ 10', 'Sikkerhetsområdene'),
                                         ('§ 11', 'Hinderfrihet'), ('§ 13', 'Skilt og merking'), ('§ 14', 'Arbeider på flyplassområdet'), ('§ 15–20', 'Merking av ferdselsområdet, stengte og ubrukbare områder'), ('§ 21', 'Dispensasjon')]),
    ('E 4-3', 'FOR-2004-08-26-1245', ('tog', 'lys'), [('§ 4', 'Oppgaver og organisering'), ('§ 5', 'Lederens ansvar'), ('§ 6', 'Inspeksjoner'), ('§ 7', 'Kontroll og tilsyn'), ('§ 8', 'Lysanleggenes brukbarhet'), ('§ 9', 'Rapportering'),
                                               ('§ 10', 'Krav til utstyr'), ('§ 11', 'System for forebyggende vedlikehold'), ('§ 12', 'Reservedeler'), ('§ 13', 'Dokumentasjon'), ('§ 14', 'Dispensasjon')]),
    ('A 1-9', 'FOR-2003-08-21-1068', ('allmenn',), [('§ 4', 'Generelt'), ('§ 5', 'Krav til systemets innhold'), ('§ 6', 'Krav til tjenesteleverandørens organisasjon'), ('§ 7', 'Kompetanse'), ('§ 9', 'Intern rapportering og behandling av uønskede hendelser'),
                                                ('§ 10', 'Risikoevaluering og risikoreduksjon'), ('§ 11', 'Kvalitetsrevisjon av sikkerhetsarbeidet'), ('§ 12', 'Overvåking av sikkerheten'), ('§ 13', 'Dokumentasjon'), ('§ 14', 'Erfaringsutveksling'), ('§ 15', 'Forbedring'), ('§ 18', 'Dispensasjon')]),
    ('A 1-3', '', (), [('', 'Rapportering og varsling av luftfartsulykker og -hendelser, og (EU) 376/2014')]),
]


def bsl_kravregister():
    ut = list(KRAV_E44)
    for f, nr, vilkar, pars in VENTER:
        for p, t in pars:
            nokkel = 'bsl:' + f.replace(' ', '').lower() + '-' + (p.replace('§ ', 'p').replace(' ', '').replace('–', '-') or 'x')
            ut.append({'id': nokkel, 'regelverk': 'bsl', 'punkt': ('BSL ' + f + ' ' + p).strip(), 'tittel': t, 'kilde': 'BSL ' + f + (' (' + nr + ')' if nr else ''), 'modul': '',
                       'dekning': 'Ikke vurdert', 'vilkar': list(vilkar), 'easaRef': '', 'milRef': '', 'kontrollert': '', 'venter': True})
    return ut


VENT = ' (venter på kildetekst)'


def bsl_innhold(innhold):
    """Legger BSL-varianten inn i innholdssettet. Bare BSL E 4-4 er kontrollert mot ordrett tekst.
    Roller fra andre forskrifter får navn og henvisning, men ingen plikter før kildeteksten er på plass."""
    idx = {k: {x.get('id'): x for x in innhold[k]} for k in ('roles', 'checks')}

    def legg(k, id_, var):
        x = idx[k][id_]; x['regelverk'] = sorted(set(x['regelverk']) | {'bsl'}, key=['mil', 'easa', 'bsl'].index); x['bsl'] = var

    legg('roles', 'c-sm', {'ref': 'BSL A 1-9 § 6' + VENT, 'duties': [], 'venter': True})
    legg('roles', 'c-am', {'title': 'Ansvarlig leder', 'ref': 'BSL E 4-1 vedlegg 2' + VENT, 'duties': [], 'venter': True})
    legg('roles', 'c-lpt', {'ref': 'BSL E 4-2 § 4' + VENT, 'duties': [], 'venter': True})
    legg('roles', 'c-el', {'title': 'Leder elektrotjeneste', 'ref': 'BSL E 4-3 § 4' + VENT, 'duties': [], 'venter': True})
    legg('roles', 'c-lbr', {'ref': 'BSL E 4-4 § 4 (2), § 5 (1)', 'duties': [
        'Utarbeider og vedlikeholder prosedyrer og dokumentasjon, så brann- og redningstjenesten til enhver tid oppfyller godkjenningsvilkårene og forskriften',
        'Utarbeider havariplanen', 'Kontrollerer at prosedyrene følges og at havariplanen øves',
        'Sikrer at personellet har opplæring og øving, og tåler de fysiske og psykiske belastningene'],
        'note': 'Underlagt flyplassjefen. På store plasser har lederen daglig tjeneste på plassen (BSL E 4-4 § 4 (2)).'})
    legg('roles', 'c-url', {'ref': 'BSL E 4-4 § 4 (3), § 5 (3)', 'duties': ['Organiserer og leder utrykningsstyrken',
        'Leder slokke- og redningsarbeidet på skadestedet til politiet eller brannvesenet eventuelt overtar'],
        'note': 'Kreves der det er utrykningsstyrke (store plasser). Stedfortreder skal være utpekt til enhver tid.'})
    base = {'deputy': '', 'reportsTo': '', 'directAccess': False, 'boards': [], 'skillCheck': False, 'reqs': [], 'source': 'sentral', 'regelverk': ['bsl'], 'klarert': 'ja'}
    innhold['roles'].append(dict(base, id='c-fpsjef', key='fpsjef', title='Flyplassjef', ref='BSL E 4-1 § 4' + VENT, kilde='BSL E 4-1', henvisning='BSL E 4-1 § 4',
        duties=['Leder for brann og redning er underlagt flyplassjefen (BSL E 4-4 § 4 (2))', 'Ber politiet om katastrofeøvelse minst hvert annet år (BSL E 4-4 § 7 (4))'],
        note='Godkjennes av Luftfartstilsynet på stor flyplass.', bsl={'venter': True}))
    innhold['roles'].append(dict(base, id='c-fpsjef-st', key='fpsjefst', title='Stedfortreder for flyplassjef', ref='BSL E 4-1 § 4' + VENT, kilde='BSL E 4-1', henvisning='BSL E 4-1 § 4',
        duties=[], note='', bsl={'venter': True}))
    legg('checks', 'k-br11', {'title': 'Øvelse på havariplan', 'freq': 'Minst hvert halvår', 'intervalDays': 182, 'ref': 'BSL E 4-4 § 7 (4)', 'kilde': E44, 'owner': 'Leder brann og redning'})
    cbase = {'docWhere': '', 'debrief': False, 'records': [], 'source': 'sentral', 'regelverk': ['bsl'], 'kilde': E44, 'klarert': 'ja', 'service': 'Brann og redning'}
    innhold['checks'].append(dict(cbase, id='k-b-kat', title='Anmodning til politiet om katastrofeøvelse', intervalDays=730, freq='Minst hvert annet år',
        ref='BSL E 4-4 § 7 (4)', henvisning='BSL E 4-4 § 7 (4)', owner='Flyplassjef', debrief=True))
    innhold['checks'].append(dict(cbase, id='k-b-utst', title='Kontroll av at slokke- og redningsutstyret er synlig, tilgjengelig og merket', intervalDays=None, freq='Settes lokalt',
        ref='BSL E 4-4 § 6 (3)', henvisning='BSL E 4-4 § 6 (3)', owner='Leder brann og redning'))
