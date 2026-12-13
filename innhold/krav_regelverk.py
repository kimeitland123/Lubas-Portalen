"""1.24.0: hvor sterkt regelverket krever en kontroll eller et møteforum. Brukes av lag_innhold.py.

Kontrollert mot forordningsteksten i Easy Access Rules for Aerodromes, mars 2026 (EAR-filen), og mot ordrett tekst i BSL-kilder/.
- IR: forordningen (eller forskriften for BSL) krever aktiviteten selv. Hyppigheten kan likevel komme fra AMC eller «settes lokalt».
- AMC: et akseptabelt middel for å oppfylle kravet. Plassen kan velge et annet middel etter avtale med Luftfartstilsynet (ADR.OR.A.015).
- GM: veiledning.
Klassifiseringen styrer bare merket og «Mangler i oppsettet». Den gjør ikke punktet påkrevd i oppstartsveiviseren (grunnlaget 3b):
et punkt som er krevd av regelverket, kan velges bort med begrunnelse (for eksempel at plassen ikke har drivstoff).
"""

# id: (krav, punktet i forordningen som krever aktiviteten)
EASA_KONTROLLER = {
    'k-pt2': ('IR', 'ADR.OPS.B.015(b)'),
    'k-e-insx': ('IR', 'ADR.OPS.B.016(b)(3)(i)'),
    'k-e-fod3': ('IR', 'ADR.OPS.B.016(b)(4)'),
    'k-e-wha': ('IR', 'ADR.OPS.B.020(a)'),
    'k-e-rcr': ('IR', 'ADR.OPS.B.037(b)'),
    'k-e-fric': ('IR', 'ADR.OPS.C.010(b)(4)'),
    'k-e-drain': ('IR', 'ADR.OPS.C.010(a)'),
    'k-el2': ('IR', 'ADR.OPS.C.015(a)'),
    'k-e-vmnt': ('IR', 'ADR.OPS.C.007(a)'),
    'k-br14': ('IR', 'ADR.OPS.B.005(c)'),
    'k-e-auth': ('IR', 'ADR.OPS.B.024(a)'),
    'k-e-dar': ('IR', 'ADR.OPS.B.011(a)'),
    'k-e-fuel': ('IR', 'ADR.OPS.B.055'),
    'k-e-works': ('IR', 'ADR.OPS.B.070(c)(6)'),
    'k-e-audit': ('IR', 'ADR.OR.D.005(b)(11)'),
    'k-e-spi': ('IR', 'ADR.OR.D.005(b)(5)'),
    'k-e-sprg': ('IR', 'ADR.OR.D.027(a)'),
    'k-el1': ('AMC', 'ADR.OPS.C.015(b)'), 'k-el3': ('AMC', 'ADR.OPS.C.015(b)'), 'k-pt4': ('AMC', 'ADR.OPS.C.007(a)(2)'), 'k-pt5': ('AMC', 'ADR.OPS.B.035'),
    'k-br0': ('AMC', 'ADR.OPS.C.007(a)(1)'), 'k-br3': ('AMC', 'ADR.OPS.B.010(c)'), 'k-br11': ('AMC', 'ADR.OPS.B.005(c)'), 'k-e-ins7': ('AMC', 'ADR.OPS.B.015(b)'),
    'k-e-fod1': ('AMC', 'ADR.OPS.B.016(b)(3)(i)'), 'k-e-fod2': ('AMC', 'ADR.OPS.B.016(b)(3)(i)'), 'k-e-flt': ('AMC', 'ADR.OPS.C.015(b)'), 'k-e-vasis': ('AMC', 'ADR.OPS.C.015(b)'),
    'k-e-mark': ('AMC', 'ADR.OPS.C.015(d)'), 'k-e-sgn1': ('AMC', 'ADR.OPS.C.015(d)'), 'k-e-sgn2': ('AMC', 'ADR.OPS.C.015(d)'), 'k-e-rffscat': ('AMC', 'ADR.OPS.B.010(a)'),
    'k-pt3': ('GM', 'ADR.OPS.B.020(b)'), 'k-e-ttx': ('GM', 'ADR.OPS.B.005(c)'),
}
# ADR.OR.D.027(b)(1): «establish, lead and be responsible for the functioning of the local runway safety team and other aerodrome safety committees».
EASA_MOTER = {'LRST': ('IR', 'ADR.OR.D.027(b)(1)'), 'ASC': ('AMC', 'ADR.OR.D.027(b)(1)'), 'SRB': ('AMC', 'ADR.OR.D.005(b)(1)'), 'VKO': ('AMC', 'ADR.OPS.B.035'), 'SAG': ('GM', 'ADR.OR.D.005(b)(1)')}
# BSL E 4-4 § 6 (3) og § 7 (4): «skal».
BSL_KONTROLLER = {'k-br11': ('IR', 'BSL E 4-4 § 7 (4)'), 'k-b-kat': ('IR', 'BSL E 4-4 § 7 (4)'), 'k-b-utst': ('IR', 'BSL E 4-4 § 6 (3)'),
                  'k-b-ins': ('IR', 'BSL E 4-2 § 6 (1)–(4)'), 'k-b-insv': ('IR', 'BSL E 4-2 § 6 (5)'), 'k-b-ovp': ('IR', 'BSL E 4-4 § 16 (1)'), 'k-b-vedl': ('IR', 'BSL E 4-4 § 9 (5)'),
                  'k-b-lys': ('IR', 'BSL E 4-3 § 6 (1)–(3)'), 'k-b-lyst': ('IR', 'BSL E 4-3 § 7'), 'k-b-fort': ('IR', 'BSL E 4-1 § 6 (7)'),
                  'k-b-slm': ('IR', 'BSL E 4-4 § 10 (4)–(6)'), 'k-b-utrv': ('IR', 'BSL E 4-4 § 12'), 'k-b-samb': ('IR', 'BSL E 4-4 § 15'), 'k-b-vern': ('IR', 'BSL E 4-4 § 16 (4)'), 'k-b-flyt': ('IR', 'BSL E 4-4 § 8 (3)')}


def bruk(innhold):
    """Legger krav og kravRef inn i EASA- og BSL-variantene. Feiler hvis en id ikke finnes, så listen holdes i takt med innholdet."""
    def sett(liste, nokkel, tabell, reg):
        idx = {x.get(nokkel): x for x in liste}
        for id_, (k, ref) in tabell.items():
            x = idx[id_]
            if reg == 'easa' and x.get('regelverk') and 'easa' not in x['regelverk']: raise SystemExit(f'{id_} er ikke EASA-innhold')
            x.setdefault(reg, {}); x[reg]['krav'] = k; x[reg]['kravRef'] = ref
    sett(innhold['checks'], 'id', EASA_KONTROLLER, 'easa')
    sett(innhold['boards'], 'code', EASA_MOTER, 'easa')
    sett(innhold['checks'], 'id', BSL_KONTROLLER, 'bsl')
    uten = [c['id'] for c in innhold['checks'] if 'easa' in (c.get('regelverk') or []) and 'krav' not in (c.get('easa') or {})]
    if uten: raise SystemExit('EASA-kontroller uten klassifisering: ' + ', '.join(uten))
