"""Lager innholdsfilen for nettversjonen fra kildene:
  - de militære standardpunktene i sms.html (centralDefaults i utgaven på Begrenset system), hentet ut med Node
  - EASA-innholdssettet (fanen «EASA-innholdssett», godkjent av systemeier 10.12.2026)
  - EASA-kravregisteret (fanen «EASA-kravregister»)
  - rollekombinasjonene (fanen «Rollekombinasjoner», til godkjenning)
Ut: kilde/innhold.json (bygges inn i portalen) og server/app/innhold/rollekombinasjoner.json (brukes av PHP-laget).
Bruk: python3 innhold/lag_innhold.py <mappe med CSV-filene>
"""
import csv, json, os, re, subprocess, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bsl_krav import bsl_innhold
from mil_forskrift import bruk as bruk_forskriften
from krav_regelverk import bruk as bruk_krav

ROT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV = sys.argv[1] if len(sys.argv) > 1 else '/mnt/project-files'


def les(navn, hopp):
    for f in os.listdir(CSV):
        if f.startswith(navn) and f.endswith('.csv'):
            rader = list(csv.reader(open(os.path.join(CSV, f), encoding='utf-8-sig')))[hopp:]
            hode = rader[0]
            return [dict(zip(hode, r)) for r in rader[1:] if any(x.strip() for x in r)]
    raise SystemExit('Fant ikke ' + navn)


# 1 Grunnlaget fra v.19: de militære standardpunktene slik de var i 1.3.0 (centralDefaults i sms.html), lagret i innhold/grunnlag-v19-militaert.json.
#   Brukes bare som utgangspunkt for punkter som også finnes i EASA-innholdet. Militær tekst fra Luftforsvarets bestemmelser fjernes i trinn 2c (1.4.0).
mil = json.load(open(os.path.join(ROT, 'innhold', 'grunnlag-v19-militaert.json'), encoding='utf8'))

KILDE = [('Landingsplassbestemmelsen', 'Landingsplassbestemmelsen'), ('Plasstjenestebestemmelsen', 'Plasstjenestebestemmelsen'), ('BR-bestemmelsen', 'BR-bestemmelsen'),
         ('Prosedyre for risikohåndtering', 'Prosedyre for risikohåndtering i LF'), ('FOR-2004', 'Forskrift om elektrotjeneste')]
def kilde_av(ref):
    return ', '.join(sorted({k for s, k in KILDE if s in (ref or '')})) or 'Luftforsvarets bestemmelser'

def merk_mil(x):
    x['regelverk'] = ['mil']; x['kilde'] = kilde_av(x.get('ref')); x['henvisning'] = x.get('ref', ''); x['klarert'] = 'ja'
    for q in x.get('reqs', []) or []:
        q['regelverk'] = ['mil']; q['kilde'] = kilde_av(q.get('ref')); q['henvisning'] = q.get('ref', ''); q['klarert'] = 'ja'
    return x

innhold = {k: [merk_mil(x) for x in mil[k]] for k in ('roles', 'boards', 'checks', 'hazLib')}
idx = {k: {(x.get('code') if k == 'boards' else x['id']): x for x in innhold[k]} for k in innhold}

# 2 EASA-innholdssettet.
EAR = 'Easy Access Rules for Aerodromes (EU) 139/2014, mars 2026'
rader = les('LPP-web-easa-innholdssett', 2)
roller = {r['Nøkkel']: r for r in rader if r['Type'] == 'Rolle'}
TJENESTE = {'Ledelse': 'Landingsplassledelse', 'Vedlikehold': 'Vedlikehold', 'Alle': 'Landingsplassledelse'}
# Hvem kompetansekravene gjelder for. Vurdert ut fra kolonnene «Kategori» og «Ansvarlig rolle»; må kvalitetssikres.
KRAV_TIL = {'kp-am': ['c-am'], 'kp-np': ['c-ops', 'c-mnt'], 'kp-sm': ['c-sm'], 'kp-cmm': ['c-cmm'], 'kp-sms': ['c-e-alle'], 'kp-init': ['c-e-alle'], 'kp-rec': ['c-e-alle'],
            'kp-ref': ['c-e-alle'], 'kp-prof': ['c-e-alle'], 'kp-rffs-prof': ['c-brp'], 'kp-rffs-med': ['c-brp'], 'kp-drv': ['c-airside'], 'kp-lang': ['c-airside'],
            'kp-insp': ['c-ppers'], 'kp-rcr': ['c-broy'], 'kp-fod': ['c-airside'], 'kp-wild': ['c-wild']}
def dager(r):
    v = (r.get('Intervall (dager)') or '').strip().replace(',', '.')
    return float(v) if v else None
def heltall(v):
    return int(v) if v is not None and float(v).is_integer() else v
def easa_del(r):
    return {'ref': r['EASA-henvisning'], 'kilde': EAR, 'henvisning': r['EASA-henvisning'], 'gjelderFra': r.get('Gjelder fra (EAR)', ''), 'utdrag': r.get('Utdrag fra EAR', ''), 'merknad': r.get('Merknad', ''), 'klarert': 'ja'}

def rolle_tittel(rid):
    # Ansvarlig for kontroller og leder av møter vises med det norske navnet alene. EASA-navnet i parentes står bare i rollenavnet (beslutning 11.12.2026).
    if rid in roller: return re.sub(r'\s*\([A-Z][A-Za-z ]+\)$', '', roller[rid]['Navn'])
    return {'c-airside': 'Ferdsel på flyoperative flater', 'c-e-alle': 'Alt personell (EASA)'}.get(rid, rid)

# Roller
for key, r in roller.items():
    e = dict(easa_del(r), title=r['Navn'], duties=[r['Innhold']] if r['Innhold'] else [])
    if key in idx['roles']:
        x = idx['roles'][key]; x['regelverk'] = ['mil', 'easa']; x['easa'] = e
    else:
        x = {'id': key, 'key': key.replace('c-', ''), 'title': r['Navn'], 'ref': e['ref'], 'duties': e['duties'], 'reqs': [], 'boards': [], 'deputy': '', 'reportsTo': r['Ansvarlig rolle'] or '',
             'directAccess': key in ('c-sm', 'c-cmm'), 'skillCheck': False, 'note': r['Merknad'], 'source': 'sentral', 'regelverk': ['easa'], 'kilde': EAR, 'henvisning': e['ref'], 'klarert': 'ja', 'easa': e}
        innhold['roles'].append(x); idx['roles'][key] = x
# Rolle for kompetansekrav som gjelder alt personell på EASA-plass (alle med bruker på landingsplassen).
alle = {'id': 'c-e-alle', 'key': 'e-alle', 'title': 'Alt personell (EASA)', 'ref': 'ADR.OR.D.017; ADR.OR.D.005(b)(8)', 'duties': ['Gis automatisk til alle med bruker på landingsplassen'], 'reqs': [], 'boards': [],
        'auto': 'all', 'source': 'sentral', 'regelverk': ['easa'], 'kilde': EAR, 'henvisning': 'ADR.OR.D.017; ADR.OR.D.005(b)(8)', 'klarert': 'ja', 'deputy': '', 'reportsTo': '', 'directAccess': False, 'skillCheck': False, 'note': 'Laget for nettversjonen: samler kravene som gjelder alt personell.'}
innhold['roles'].append(alle); idx['roles']['c-e-alle'] = alle
airside_krav = []
# Kompetansekrav som var felles med et militært krav i 1.3.0. Id-en beholdes, så registrert kompetanse følger med.
FELLES_KRAV = {'kp-rffs-med': 'brp8'}
# Kompetansekrav
for r in (x for x in rader if x['Type'] == 'Kompetanse'):
    iv = dager(r); e = easa_del(r)
    q = {'id': r['Nøkkel'], 'name': r['Navn'], 'ref': e['ref'], 'source': 'sentral', 'required': True, 'validMonths': round(iv / 30.44) if iv else None, 'freq': r['Hyppighet'],
         'regelverk': ['easa'], 'kilde': EAR, 'henvisning': e['ref'], 'klarert': 'ja', 'easa': e}
    felles = re.match(r'^([a-z]+\d+)$', FELLES_KRAV.get(r['Nøkkel'], ''))
    for rid in KRAV_TIL.get(r['Nøkkel'], []):
        if rid == 'c-airside': airside_krav.append(q); continue
        rolle = idx['roles'][rid]
        if felles:
            mq = next((m for m in rolle.get('reqs', []) if m['id'] == felles.group(1)), None)
            if mq: mq['regelverk'] = ['mil', 'easa']; mq['easa'] = dict(e, name=r['Navn'], validMonths=q['validMonths']); continue
        rolle.setdefault('reqs', []).append(dict(q))
# Kontroller
for r in (x for x in rader if x['Type'] == 'Kontroll'):
    e = dict(easa_del(r), title=r['Navn'], freq=r['Hyppighet'], intervalDays=heltall(dager(r)), owner=rolle_tittel((r['Ansvarlig rolle'] or '').split(';')[0].strip()),
             service=TJENESTE.get(r['Kategori'], r['Kategori']), hyppighetFra=r.get('Hyppighet fra', ''), innhold=r['Innhold'])
    if r['Nøkkel'] == 'k-pt2': e['kodetall'] = {'1': 1, '2': 1, '3': 0.5, '4': 0.5}
    if (r.get('Hyppighet fra') or '').startswith('Hendelse'): e['eventDriven'] = True
    if r['Nøkkel'] in idx['checks']:
        x = idx['checks'][r['Nøkkel']]; x['regelverk'] = ['mil', 'easa']; x['easa'] = e
    else:
        x = {'id': r['Nøkkel'], 'service': e['service'], 'title': r['Navn'], 'intervalDays': e['intervalDays'], 'freq': r['Hyppighet'], 'ref': e['ref'], 'source': 'sentral', 'owner': e['owner'], 'docWhere': '',
             'debrief': False, 'records': [], 'regelverk': ['easa'], 'kilde': EAR, 'henvisning': e['ref'], 'klarert': 'ja', 'easa': e}
        innhold['checks'].append(x); idx['checks'][x['id']] = x
# 1.85.0: sjekkpunkter for inspeksjonene av bevegelsesområdet etter ADR.OPS.B.015 med AMC1 (b) og (c), GM1, GM2 og GM4 (EAR-filen).
SJEKKPUNKTER_EASA = {
    'k-pt2': [['fod', 'FOD, særlig materiale som kan skade motorer (AMC1 (b), GM1 (a)(1))'],
              ['vis', 'Status for visuelle hjelpemidler: lys, merking og skilt (AMC1 (b), GM1 (a)(5) og (6))'],
              ['vilt', 'Fugler og vilt (AMC1 (b), GM1 (b)(7))'],
              ['flate', 'Overflateforhold og forurensninger som kan svekke friksjonen (AMC1 (b), GM1 (a)(2))'],
              ['dekke', 'Skader på dekket, fuger og kumlokk (GM1 (a)(3) og (7))'],
              ['ender', 'Baneendene: tidlige settemerker, jetskader på innflygings- og terskellys, og RESA (GM1 (a)(8))'],
              ['hinder', 'Godkjente hindre har riktig lys og merking, og hindre uten godkjenning meldes straks (GM2)'],
              ['rapp', 'Funn med operativ betydning er meldt til lufttrafikktjenesten og AIS, og fulgt opp (ADR.OPS.B.015(a), GM4)']],
    'k-e-ins7': [['lys', 'Andre lyssystemer som trengs for sikker drift (AMC1 (c))'],
                 ['dekke', 'Dekker og tilstøtende flater (AMC1 (c), GM1 (a)(3))'],
                 ['dren', 'Drenering og overvannssystemer, og flater som står under vann etter regn (AMC1 (c), GM1 (a)(4))'],
                 ['gjerde', 'Gjerder og annen adgangskontroll (AMC1 (c))'],
                 ['omg', 'Omgivelsene innenfor plassens grense, og utenfor så langt det kan ses (AMC1 (c))'],
                 ['veg', 'Vegetasjon som skjuler lys, skilt og markører, og innsynkninger (GM1 (b)(1) og (2))'],
                 ['spor', 'Hjulspor som ikke er meldt (GM1 (b)(3))'],
                 ['skilt', 'Skilt og markører (GM1 (b)(4))'],
                 ['gress', 'Bæreevne og vannmettede gressflater nær dekket (GM1 (b)(5) og (6))']]}
for k, pts in SJEKKPUNKTER_EASA.items():
    if k in idx['checks']: idx['checks'][k]['points'] = pts
# Møteforum
for r in (x for x in rader if x['Type'] == 'Møteforum'):
    iv = dager(r); e = dict(easa_del(r), name=r['Navn'], freq=r['Hyppighet'], freqMonths=round(iv / 30.44) if iv else None, mandate=[r['Innhold']] if r['Innhold'] else [], chair=rolle_tittel(r['Ansvarlig rolle']))
    if r['Nøkkel'] in idx['boards']:
        x = idx['boards'][r['Nøkkel']]; x['regelverk'] = ['mil', 'easa']; x['easa'] = e
    else:
        x = {'code': r['Nøkkel'], 'name': r['Navn'], 'no': r['Navn'], 'freqMonths': e['freqMonths'], 'chair': e['chair'], 'source': 'sentral', 'ref': e['ref'], 'mr': r['Nøkkel'] == 'SRB', 'required': False,
             'topics': [], 'invitees': [], 'mandate': e['mandate'], 'regelverk': ['easa'], 'kilde': EAR, 'henvisning': e['ref'], 'klarert': 'ja', 'easa': e}
        innhold['boards'].append(x); idx['boards'][x['code']] = x
# Farer
for r in (x for x in rader if x['Type'] == 'Fare'):
    tiltak = re.sub(r'^Tiltak:\s*', '', r['Innhold']) if r['Innhold'].startswith('Tiltak:') else ''
    e = dict(easa_del(r), title=r['Navn'], controls=[t.strip().rstrip('.') for t in re.split(r',\s*(?![^()]*\))', tiltak) if t.strip()] if tiltak else [], cause='' if tiltak else r['Innhold'])
    if r['Nøkkel'] in idx['hazLib']:
        x = idx['hazLib'][r['Nøkkel']]; x['regelverk'] = ['mil', 'easa']; x['easa'] = e
    else:
        x = {'id': r['Nøkkel'], 'title': r['Navn'], 'cause': e['cause'], 'consequence': '', 'controls': e['controls'], 'ref': e['ref'], 'source': 'sentral',
             'regelverk': ['easa'], 'kilde': EAR, 'henvisning': e['ref'], 'klarert': 'ja', 'easa': e}
        innhold['hazLib'].append(x); idx['hazLib'][x['id']] = x

# 2b BSL-varianten (nasjonale landingsplasser). Se innhold/bsl_krav.py.
bsl_innhold(innhold)

# 2c 1.4.0: militære plasser følger bare forskriften (FOR-2025-11-25-2328). Se innhold/mil_forskrift.py.
fjernet_mil = bruk_forskriften(innhold)
# 1.13.0: snøkomiteen hadde deltakere fra v.19 (stasjon, Forsvarsbygg, LPOS). Erstattet med nøytrale deltakere.
for b in innhold['boards']:
    if b.get('code') == 'VKO':
        b['invitees'] = ['Leder plasstjeneste', 'Safety Manager', 'Lufttrafikktjenesten og flynavigasjonstjenesten', 'Flyoperatører og andre brukere av landingsplassen',
                         'Vedlikehold av kjøretøy og bakkeutstyr', 'Eier av bygg og anlegg', 'Andre med påvirkning på lufttrafikken']

# 2d 1.24.0: hvor sterkt regelverket krever kontrollene og møteforumene. Se innhold/krav_regelverk.py.
bruk_krav(innhold)

# 3 Kravregisteret (samsvarsovervåking)
krav = [{'punkt': r['Punkt'], 'tittel': r['Tittel'], 'portal': r['Hva portalen må støtte'], 'modul': r['Modul i portalen'], 'dekning': r['Dekning i LuBaS'], 'prioritet': r['Prioritet'],
         'gjelderFra': r.get('Gjelder fra (EAR mars 2026)', ''), 'merknad': r.get('Merknad', '')} for r in les('LPP-web-easa-kravregister', 0) if r.get('Punkt', '').strip()]

# 3b Militært kravregister: fanen «Forskrift militær» (forskriften §§ 4–19, uten § 15). Godkjent av systemeier 11.12.2026.
FORSKRIFT = 'Forskrift om militære landingsplasser (FOR-2025-11-25-2328)'
krav_mil = [{'id': r['ID'], 'regelverk': 'mil', 'punkt': 'Forskriften ' + r['Punkt'], 'tittel': r['Krav'], 'kilde': FORSKRIFT, 'modul': r['Modul i LuBaS'], 'dekning': r['Dekning'],
             'easaRef': '', 'kontrollert': r.get('Kvalitetssikret av systemeier', ''), 'merknad': r.get('Merknad', '')} for r in les('LPP-web-forskrift-militaer', 0) if r.get('ID', '').strip()]
# 1.116.0 (gjennomgang 14.12.2026): ingen graderingspåminnelser i portalen (beslutning 10.12.2026). Merknaden fra regnearket på § 7 tredje ledd
# («LuBaS er ugradert …») vises ikke. Regnearket endres ikke herfra.
for k in krav_mil:
    if re.match(r'(?i).*\b(u?gradert|skjermingsverdig)', k['merknad']): k['merknad'] = ''
# K19 (1.8.0): hvert militært punkt får den ordrette teksten fra Lovdata (BSL-kilder/FOR-2025-11-25-2328-militaere-landingsplasser-ordrett.txt).
def mil_ordrett(sti=os.path.join(CSV, 'BSL-kilder', 'FOR-2025-11-25-2328-militaere-landingsplasser-ordrett.txt')):
    if not os.path.exists(sti): return {}
    linjer = [l for l in open(sti, encoding='utf-8').read().split('\n') if not re.match(r'\s*(https://lovdata|\d+/\d+/\d+, \d+:\d+)', l)]
    par, cur, ledd = {}, None, []
    def lukk():
        if cur: par[cur] = [' '.join(x.split()) for x in ledd if x.strip()]
    blokk = ''
    for l in linjer + ['']:
        m = re.match(r'\s*§ (\d+)\. ', l)
        if m or re.match(r'\s*Kapittel ', l):
            if blokk.strip(): ledd.append(blokk)
            lukk(); cur, ledd, blokk = (m.group(1) if m else None), [], ''
            continue
        if not l.strip():
            if blokk.strip(): ledd.append(blokk); blokk = ''
            continue
        blokk += ' ' + l.strip()
    lukk()
    return par
ORDRETT_MIL, LEDD = mil_ordrett(), {'første': 0, 'andre': 1, 'tredje': 2, 'fjerde': 3, 'femte': 4}
for k in krav_mil:
    m = re.match(r'Forskriften § (\d+)(?: (\w+) ledd)?', k['punkt']); ledd = ORDRETT_MIL.get(m.group(1) if m else '', [])
    if not ledd: continue
    k['ordrett'] = ledd[LEDD[m.group(2)]] if m.group(2) in LEDD and LEDD[m.group(2)] < len(ledd) else ' '.join(ledd)
    k['kontrollert'] = 'Kontrollert mot ordrett tekst fra Lovdata 11.12.2026'
# 3c BSL-kravregister: fanen «BSL-kravregister». Vilkårene styrer hvilke punkter som gjelder plassen (bslGjelder i web.js).
krav_bsl = [{'id': r['ID'], 'regelverk': 'bsl', 'punkt': r['Punkt'], 'tittel': r['Krav'], 'kilde': r['Kilde'], 'modul': r['Modul i LuBaS'], 'dekning': r['Dekning'],
             'vilkar': [v.strip() for v in r.get('Gjelder for (vilkår)', '').split(',') if v.strip()], 'easaRef': r.get('Overlapp EASA', ''), 'milRef': '',
             'kontrollert': r.get('Status kildetekst', ''), 'merknad': r.get('Merknad fra systemeier', ''), **({'venter': True} if r.get('Status kildetekst', '').startswith('Venter') else {})}
            for r in les('LPP-web-bsl-kravregister', 0) if r.get('ID', '').strip()]
# 1.20.0: hvert BSL-punkt får den ordrette teksten fra Lovdata ved siden av sammendraget (Liam 11.12.2026). Se innhold/bsl_ordrett.py.
from bsl_ordrett import ordrett_bsl
ordrett_bsl(krav_bsl, os.path.join(CSV, 'BSL-kilder'))
# 1.21.0: «dekning i portalen» med felles ord for alle regelverk, godkjent av systemeier 11.12.2026 (innhold/dekning.json).
DEKNING = json.load(open(os.path.join(ROT, 'innhold', 'dekning.json'), encoding='utf8'))['dekning']
for reg, liste in (('easa', krav), ('mil', krav_mil), ('bsl', krav_bsl)):
    for k in liste: k['dekning'] = DEKNING.get(reg + '|' + k['punkt'], k['dekning'])
for k in krav: k['id'] = k['punkt']; k['regelverk'] = 'easa'

# 4 Rollekombinasjoner (til godkjenning)
REGEL = {'Ikke tillatt': 'ikke', 'Bare mindre kompleks plass': 'mindre', 'Tillatt med vilkår': 'vilkar', 'Tillatt': 'tillatt', 'Bare etter avtale med Luftfartstilsynet': 'vilkar'}
def roller_i(t):
    t = t.replace('Stedfortreder for c-lpos', 'dep:c-lpos').replace('Stedfortreder ved fravær', 'dep:c-am')
    return re.findall(r'(dep:c-[a-z]+|c-[a-z]+)', t)
komb = []
for i, r in enumerate(les('LPP-web-rollekombinasjoner', 2)):
    a, b = roller_i(r['Rolle']), roller_i(r['Kombinert med'])
    if r['Rolle'].startswith('c-am') and 'dep:c-am' in b: a, b = ['dep:c-am'], ['dep:c-am']  # stedfortreder for AM: vilkår når noen er satt
    if r['Kombinert med'].startswith('Driftsroller på militær plass'): b = ['drift:mil']  # forskriften § 6: Safety Manager har ikke ansvar innenfor drift
    if r['Kombinert med'].startswith('Driftsroller på BSL-plass'): b = ['drift:bsl']  # sikkerhetsstyringsforskriften § 6 (4) og A 1-1 pkt. 4.5–4.6
    if not a or not b: continue  # «Revisor» og «samme rolle hos annen operatør» sjekkes per revisjon og per avtale, ikke per tildeling
    komb.append({'id': 'rk%02d' % (i + 1), 'a': a, 'b': b, 'regel': REGEL.get(r['Regel'], 'vilkar'), 'tekst': r['Vilkår og merknad'], 'henvisning': r['Henvisning'], 'grunnlag': r['Grunnlag'],
                 'regelverk': 'mil' if r['Grunnlag'] == 'Forskrift' else 'easa', 'status': r.get('Status') or 'Godkjent av systemeier 11.12.2026'})
    if b == ['drift:mil']: komb[-1]['status'] = 'Godkjent'  # godkjent av systemeier 11.12.2026 (1.20.0)
    if b == ['drift:bsl']:  # BSL-regelen (1.7.0): gjelder bare plasser til allmenn bruk (§ 2 (1)), med kort tekst til brukerflaten
        komb[-1].update({'regelverk': 'bsl', 'vilkar': 'allmenn', 'tekst': 'Sikkerhetsstyringsfunksjonen skal være uavhengig av linjeorganisasjonen og rapportere direkte til det høyeste nivå. Er organisasjonen så liten at kombinasjonen hindrer uavhengighet, skal det etableres uavhengige tilleggsordninger. Gjelder landingsplasser til allmenn bruk (§ 2 (1)).'})
        komb[-1].pop('grunnlag', None); komb[-1].pop('status', None)

# Punkter fra 1.3.0 som ikke finnes lenger. Vurderinger mot dem slettes ikke; portalen viser dem som tidligere punkter.
_naa = {k['id'] for k in krav + krav_mil + krav_bsl}
krav_tidligere = [k for k in json.load(open(os.path.join(ROT, 'innhold', 'kravregister-1.3.0.json'), encoding='utf-8')) if k['id'] not in _naa]
# K19 (1.8.0): AATMP-01 er tatt ut av LuBaS. Vurderinger mot det blir liggende i dataene, men punktet vises ikke lenger.
# Rettet 11.12.2026: BSL A 1-3 (FOR-2016-07-01-868) gjelder fortsatt og utfyller (EU) 376/2014. A 1-3 blir i LuBaS, med punktene fra kravregisteret.
krav_tidligere = [k for k in krav_tidligere if not re.match(r'AATMP', k.get('punkt') or '')]
# 1.113.0 (gjennomgang 14.12.2026): de tidligere militære punktene bar navn, nummer og tekst fra Luftforsvarets bestemmelser, og ble sendt til alle nettlesere.
# LuBaS har ikke slikt innhold (Liam 11.12.2026). Id-en beholdes, så eldre vurderinger fortsatt vises, men uten teksten fra bestemmelsene.
krav_tidligere = [dict(k, punkt='Tidligere militært punkt', tittel='Tatt ut 11.12.2026. Militære plasser følger bare forskriften (FOR-2025-11-25-2328).') if k.get('regelverk') == 'mil' else k for k in krav_tidligere]
ut = {'merknad': 'Militært innhold fra forskrift om militære landingsplasser (FOR-2025-11-25-2328). EASA-innhold fra ' + EAR + ', godkjent av systemeier 10.12.2026. BSL-kravregisteret har et kort sammendrag og den ordrette teksten fra Lovdata 11.12.2026 for hvert punkt der den kan hentes. Punkter som gjelder hele kapitler eller vedlegg, viser henvisningen.',
      'versjon': '2026-12-11.5', 'roles': innhold['roles'], 'boards': innhold['boards'], 'checks': innhold['checks'], 'hazLib': innhold['hazLib'], 'airsideEasa': airside_krav, 'kravregister': krav, 'kravregisterMil': krav_mil, 'kravregisterBsl': krav_bsl,
      'kravTidligere': krav_tidligere, 'rollekombinasjoner': komb}
open(os.path.join(ROT, 'kilde', 'innhold.json'), 'w', encoding='utf8').write(json.dumps(ut, ensure_ascii=False, indent=1))
os.makedirs(os.path.join(ROT, 'server', 'app', 'innhold'), exist_ok=True)
open(os.path.join(ROT, 'server', 'app', 'innhold', 'rollekombinasjoner.json'), 'w', encoding='utf8').write(json.dumps({'merknad': 'Reglene er godkjent av systemeier 11.12.2026.', 'regler': komb}, ensure_ascii=False, indent=1))
tell = lambda k, rv: sum(1 for x in innhold[k] if x['regelverk'] == rv)
print('Roller: %d militære, %d felles, %d EASA' % (tell('roles', ['mil']), tell('roles', ['mil', 'easa']), tell('roles', ['easa'])))
print('Kontroller: %d militære, %d felles, %d EASA' % (tell('checks', ['mil']), tell('checks', ['mil', 'easa']), tell('checks', ['easa'])))
print('Møteforum: %d militære, %d felles, %d EASA' % (tell('boards', ['mil']), tell('boards', ['mil', 'easa']), tell('boards', ['easa'])))
print('Farer: %d militære, %d felles, %d EASA' % (tell('hazLib', ['mil']), tell('hazLib', ['mil', 'easa']), tell('hazLib', ['easa'])))
print('BSL: %d roller og %d kontroller' % (sum(1 for x in innhold['roles'] if 'bsl' in x['regelverk']), sum(1 for x in innhold['checks'] if 'bsl' in x['regelverk'])))
print('Kravregister: %d EASA-punkter, %d militære, %d BSL. Rollekombinasjoner: %d regler' % (len(krav), len(krav_mil), len(krav_bsl), len(komb)))
