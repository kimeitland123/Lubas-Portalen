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
from bsl_krav import bsl_kravregister, bsl_innhold

ROT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CSV = sys.argv[1] if len(sys.argv) > 1 else '/mnt/project-files'


def les(navn, hopp):
    for f in os.listdir(CSV):
        if f.startswith(navn) and f.endswith('.csv'):
            rader = list(csv.reader(open(os.path.join(CSV, f), encoding='utf-8-sig')))[hopp:]
            hode = rader[0]
            return [dict(zip(hode, r)) for r in rader[1:] if any(x.strip() for x in r)]
    raise SystemExit('Fant ikke ' + navn)


# 1 Militære standardpunkter fra sms.html (uendret tekst). Hentes ut ved å kjøre centralDefaults() i Node.
sms = open(os.path.join(ROT, 'kilde', 'sms.html'), encoding='utf8').read()
start = sms.index('const LAG_TOPICS'); slutt = sms.index('function localBoardsDefault0')
js = sms[start:slutt] + '\nprocess.stdout.write(JSON.stringify(centralDefaults()));'
mil = json.loads(subprocess.run(['node', '-e', js], capture_output=True, text=True, check=True).stdout)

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
    if rid in roller: return roller[rid]['Navn']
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
# Kompetansekrav
for r in (x for x in rader if x['Type'] == 'Kompetanse'):
    iv = dager(r); e = easa_del(r)
    q = {'id': r['Nøkkel'], 'name': r['Navn'], 'ref': e['ref'], 'source': 'sentral', 'required': True, 'validMonths': round(iv / 30.44) if iv else None, 'freq': r['Hyppighet'],
         'regelverk': ['easa'], 'kilde': EAR, 'henvisning': e['ref'], 'klarert': 'ja', 'easa': e}
    felles = r['Forhold'] == 'Felles punkt' and re.match(r'^([a-z]+\d+)\b', r['Militært punkt i v.19'] or '')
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
        x = {'id': r['Nøkkel'], 'm5': r['Kategori'], 'title': r['Navn'], 'cause': e['cause'], 'consequence': '', 'controls': e['controls'], 'ref': e['ref'], 'source': 'sentral',
             'regelverk': ['easa'], 'kilde': EAR, 'henvisning': e['ref'], 'klarert': 'ja', 'easa': e}
        innhold['hazLib'].append(x); idx['hazLib'][x['id']] = x

# 2b BSL-varianten (nasjonale landingsplasser). Se innhold/bsl_krav.py.
bsl_innhold(innhold)

# 3 Kravregisteret (samsvarsovervåking)
krav = [{'punkt': r['Punkt'], 'tittel': r['Tittel'], 'portal': r['Hva portalen må støtte'], 'modul': r['Modul i portalen'], 'dekning': r['Dekning i v.19'], 'prioritet': r['Prioritet'],
         'gjelderFra': r.get('Gjelder fra (EAR mars 2026)', ''), 'merknad': r.get('Merknad', '')} for r in les('LPP-web-easa-kravregister', 0) if r.get('Punkt', '').strip()]

# 3b Militært kravregister: de klarerte punktene i klareringslisten som er krav (ikke rene tekster i brukerflaten).
MIL_TYPER = {'Rolle med plikter': 'Organisasjon', 'Rolle': 'Organisasjon', 'Kompetansekrav': 'Organisasjon og kompetanse', 'Kontroll/øvelse med hyppighet': 'Kontroller',
             'Møteforum (mandat, hyppighet, tema)': 'Møter', 'Regel i brukerflaten': 'SMS', 'Rapportmal': 'Rapporter', 'Endringskategorier': 'Endringer',
             'Risikomatrise': 'Risiko', 'Akseptnivå': 'Risiko', 'ORM-nivåer': 'Risiko', 'Rettferdig kultur': 'Saker'}
alle_punkter = {x.get('id', x.get('key')): x for k in ('roles', 'checks', 'boards', 'hazLib') for x in innhold[k]}
for x in innhold['roles']:
    for q in x.get('reqs', []) or []: alle_punkter.setdefault(q.get('id'), q)
krav_mil, sett = [], set()
for r in les('LPP-web-klareringsliste', 0):
    if r.get('Klarert') != 'Klarert' or r.get('Type') not in MIL_TYPER: continue
    kid = r.get('Kode-id', '').strip(); nokkel = 'mil:' + (kid if re.match(r'^[A-Za-z0-9_.-]+$', kid) and kid not in sett else 'nr' + r['Nr'])
    sett.add(kid)
    felles = alle_punkter.get(kid, {}); e = felles.get('easa') or {}
    krav_mil.append({'id': nokkel, 'regelverk': 'mil', 'punkt': r['Henvisning'], 'tittel': r['Innhold'], 'kilde': r['Kilde'], 'modul': MIL_TYPER[r['Type']],
                     'dekning': 'Støttet', 'easaRef': e.get('ref', '') if 'easa' in (felles.get('regelverk') or []) else '', 'klarert': r.get('Dato klarert', '')})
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
    if not a or not b: continue  # «Revisor» og «samme rolle hos annen operatør» sjekkes per revisjon og per avtale, ikke per tildeling
    komb.append({'id': 'rk%02d' % (i + 1), 'a': a, 'b': b, 'regel': REGEL.get(r['Regel'], 'vilkar'), 'tekst': r['Vilkår og merknad'], 'henvisning': r['Henvisning'], 'grunnlag': r['Grunnlag'], 'status': 'Godkjent av systemeier 10.12.2026'})

ut = {'merknad': 'Militært innhold fra Luftforsvarets bestemmelser (klarert av Luftforsvaret 10.12.2026). EASA-innhold fra ' + EAR + ', godkjent av systemeier 10.12.2026. BSL-innhold fra BSL E 4-4 (ordrett tekst fra Lovdata 11.12.2026), til kvalitetssikring hos systemeier. Andre BSL-forskrifter venter på kildetekst.',
      'versjon': '2026-12-10', 'roles': innhold['roles'], 'boards': innhold['boards'], 'checks': innhold['checks'], 'hazLib': innhold['hazLib'], 'airsideEasa': airside_krav, 'kravregister': krav, 'kravregisterMil': krav_mil, 'kravregisterBsl': bsl_kravregister(),
      'rollekombinasjoner': komb}
open(os.path.join(ROT, 'kilde', 'innhold.json'), 'w', encoding='utf8').write(json.dumps(ut, ensure_ascii=False, indent=1))
os.makedirs(os.path.join(ROT, 'server', 'app', 'innhold'), exist_ok=True)
open(os.path.join(ROT, 'server', 'app', 'innhold', 'rollekombinasjoner.json'), 'w', encoding='utf8').write(json.dumps({'merknad': 'Reglene er godkjent av systemeier 10.12.2026.', 'regler': komb}, ensure_ascii=False, indent=1))
tell = lambda k, rv: sum(1 for x in innhold[k] if x['regelverk'] == rv)
print('Roller: %d militære, %d felles, %d EASA' % (tell('roles', ['mil']), tell('roles', ['mil', 'easa']), tell('roles', ['easa'])))
print('Kontroller: %d militære, %d felles, %d EASA' % (tell('checks', ['mil']), tell('checks', ['mil', 'easa']), tell('checks', ['easa'])))
print('Møteforum: %d militære, %d felles, %d EASA' % (tell('boards', ['mil']), tell('boards', ['mil', 'easa']), tell('boards', ['easa'])))
print('Farer: %d militære, %d felles, %d EASA' % (tell('hazLib', ['mil']), tell('hazLib', ['mil', 'easa']), tell('hazLib', ['easa'])))
print('BSL: %d roller og %d kontroller' % (sum(1 for x in innhold['roles'] if 'bsl' in x['regelverk']), sum(1 for x in innhold['checks'] if 'bsl' in x['regelverk'])))
print('Kravregister: %d EASA-punkter, %d militære. Rollekombinasjoner: %d regler' % (len(krav), len(krav_mil), len(komb)))
