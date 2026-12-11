"""1.4.0: militære plasser følger bare forskriften (FOR-2025-11-25-2328). Beslutning fra Liam 11.12.2026.

Utfallet per punkt står i dokumentet «Militært innhold i LuBaS: hva fjernes» (godkjent 11.12.2026):
  - Fjernes:  innhold fra Luftforsvarets bestemmelser forsvinner fra innholdssettet.
  - Generisk: funksjonen blir, uten tekst fra Luftforsvaret (LPS, Safety Manager, ledelsens gjennomgang, de åtte felles farene).
  - Lokalt:   plassen legger det inn selv. Det som finnes på en plass i dag, gjøres om til lokalt innhold der (SMS, applyMaster).
Punkter som også finnes i EASA-innholdet, blir der med EASA-teksten. Merknadene om at det militære kravet er strengere, fjernes.
"""
import re

EASA_KILDE = 'Easy Access Rules for Aerodromes (EU) 139/2014, mars 2026'
F = 'Forskrift om militære landingsplasser (FOR-2025-11-25-2328)'
VARIANT = {'roles': ['title', 'duties'], 'checks': ['title', 'freq', 'intervalDays', 'owner', 'service', 'eventDriven'],
           'boards': ['name', 'freq', 'freqMonths', 'mandate', 'chair'], 'hazLib': ['title', 'controls', 'cause']}

GENERISK = {
    'roles': {
        'c-lps': {'title': 'Landingsplassjef (LPS)', 'ref': 'Forskriften § 6', 'duties': ['Utnevnes av landingsplassoperatøren og godkjennes av luftfartsmyndigheten'],
                  'reqs': [], 'boards': [], 'note': 'Plikter og kompetansekrav settes lokalt.'},
        'c-sm': {'title': 'Ansvarlig for styringssystemet (Safety Manager)', 'ref': 'Forskriften § 6',
                 'duties': ['Har et særlig ansvar for styringssystemet', 'Rapporterer direkte til landingsplassjefen', 'Har ikke ansvar innenfor drift av landingsplassen'],
                 'boards': [], 'note': ''},
    },
    'boards': {
        # K7 (1.8.0): nøytralt forum for alle regelverk med koden LG. Erstatter LÅG og LPF. Plasser med LÅG får forumet og møtene flyttet til LG (applyMaster).
        'LÅG': {'code': 'LG', 'name': 'Ledelsens gjennomgang', 'no': 'Ledelsens gjennomgang av styringssystemet', 'ref': 'Forskriften § 7', 'freq': 'Settes lokalt', 'freqMonths': None, 'chair': 'Landingsplassjef',
                'regelverk': ['mil', 'easa', 'bsl'], 'required': True, 'mr': True,
                'easa': {'ref': 'ADR.OR.D.005(b)(7)', 'henvisning': 'ADR.OR.D.005(b)(7)', 'kilde': EASA_KILDE, 'chair': 'Accountable manager',
                         'utdrag': 'a formal process to review the management system referred to in point (a), identify the cause(s) of substandard performance of the safety management system, determine the implications of such substandard performance in operations, and eliminate or mitigate such cause(s);'},
                'bsl': {'ref': 'BSL E 4-1 § 5 (2) b; BSL A 1-1 pkt. 4.9', 'henvisning': 'BSL E 4-1 § 5 (2) b; BSL A 1-1 pkt. 4.9', 'kilde': 'BSL E 4-1 og BSL A 1-1', 'chair': 'Ansvarlig leder',
                        'utdrag': 'Ledelsens gjennomgang skal spesielt behandle risikoanalysene, jf. bokstav b ovenfor, og fatte vedtak om forbedringer i samsvar med sikkerhetsmålsettingen.'},
                'mandate': ['Ledelsen går gjennom om styringssystemet virker etter hensikten', 'Grunnlaget er de faste agendapunktene. Resultatet er vedtak om forbedringer', 'Referatet er grunnlaget for rapporten «Ledelsens gjennomgang»'],
                'topics': [['a', 'Revisjoner, tilsyn og undersøkelser: resultater og oppfølging'], ['b', 'Rapporter fra avdelingene og andre aktører'], ['c', 'Sikkerhetsnivå: saker, indikatorer og trender'],
                           ['d', 'Måloppnåelse'], ['e', 'Sikkerhetskultur'], ['f', 'Det systematiske sikkerhetsarbeidet'], ['g', 'Oppfølging av oppdrag fra forrige gjennomgang'],
                           ['h', 'Endringer som kan påvirke styringssystemet og målene'], ['i', 'Forslag til forbedring']], 'invitees': []},
    },
}


def uten_militaer(tekst):
    """Fjerner setninger om at det militære kravet gjelder eller er strengere."""
    if not tekst or 'ilitær' not in tekst: return tekst
    return ' '.join(s for s in re.split(r'(?<=\.)\s+', tekst) if 'ilitær' not in s).strip()


def _flat(kind, x, reg):
    """Gjør varianten for regelverket om til grunnteksten. Militære felt fjernes."""
    v = x.get(reg) or {}
    for f in VARIANT[kind]:
        if f in v: x[f] = v[f]
    for f in ('ref', 'kilde', 'henvisning'):
        if v.get(f): x[f] = v[f]
    # Kilden følger regelverket som blir igjen, ikke Luftforsvarets bestemmelser.
    if not v.get('henvisning'): x['henvisning'] = x.get('ref', '')
    if not v.get('kilde'):
        m = re.match(r'BSL [A-Z] \d+-\d+', x.get('ref') or '')
        x['kilde'] = m.group(0) if reg == 'bsl' and m else (EASA_KILDE if reg == 'easa' else '')
    if v.get('klarert'): x['klarert'] = v['klarert']
    else: x.pop('klarert', None)
    if 'note' in v: x['note'] = v['note']
    if kind == 'roles':
        x['boards'] = list(v.get('boards', []))
        x['reqs'] = [q for q in x.get('reqs', []) if 'mil' not in (q.get('regelverk') or ['mil']) or len(q.get('regelverk') or []) > 1]
        for q in x['reqs']:
            if 'mil' in q.get('regelverk', []):
                q['regelverk'] = [r for r in q['regelverk'] if r != 'mil']
                e = q.get('easa') or {}
                for f in ('name', 'validMonths', 'ref', 'kilde', 'henvisning'):
                    if f in e: q[f] = e[f]
    if kind == 'boards' and 'no' in x: x['no'] = x.get('name', x['no'])


def bruk(innhold):
    fjernet = {k: [] for k in VARIANT}
    for kind in VARIANT:
        ut = []
        for x in innhold[kind]:
            nokkel = x.get('code') if kind == 'boards' else x.get('id')
            e = x.get('easa')
            if e and e.get('merknad'): e['merknad'] = uten_militaer(e['merknad'])
            rg = x.get('regelverk') or []
            if 'mil' not in rg: ut.append(x); continue
            if nokkel in GENERISK.get(kind, {}):
                x.update(GENERISK[kind][nokkel]); x['kilde'] = F; x['henvisning'] = x['ref']; x.pop('klarert', None)
                if kind == 'roles' and 'reqs' not in GENERISK[kind][nokkel]:
                    x['reqs'] = [q for q in x.get('reqs', []) if 'mil' not in (q.get('regelverk') or ['mil'])]
                ut.append(x); continue
            if kind == 'hazLib' and 'easa' in rg:
                # De åtte felles farene: generisk for alle regelverk, med EASA-teksten. Henvisningen vises bare på EASA-plass.
                _flat(kind, x, 'easa'); x['ref'] = ''; x['henvisning'] = ''; x['kilde'] = ''; x['regelverk'] = ['mil', 'easa', 'bsl']
                x['bsl'] = {'ref': ''}; ut.append(x); continue
            rest = [r for r in rg if r != 'mil']
            if not rest: fjernet[kind].append(nokkel); continue
            _flat(kind, x, rest[0]); x['regelverk'] = rest
            ut.append(x)
        innhold[kind] = ut
        if kind == 'hazLib':
            for x in ut: x.pop('m5', None)  # 5M er fjernet (beslutning 11.12.2026)
        for x in ut:  # BSL-varianten får egen kilde, så kilden ikke arves fra et annet regelverk
            b = x.get('bsl')
            if b and b.get('ref') and not b.get('kilde'):
                m = re.match(r'BSL [A-Z] \d+-\d+', b['ref'])
                if m: b['kilde'] = m.group(0)
    return fjernet
