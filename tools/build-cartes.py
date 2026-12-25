#!/usr/bin/env python3
"""Construit data/cartes.json : les cartes à collectionner qu'il reste à trouver.

FOUND décrit ce que montre le menu Collections du jeu (relevé sur une vidéo du 25/12/2026).
Chaque lieu de carte de data/collectibles.dat devient : trouvé (absent du résultat), manquant,
ou « peut-être » quand la base ne dit pas la couleur et que seule une partie des couleurs est trouvée.
Usage : python3 tools/build-cartes.py   (après build-collectibles.py)
"""
import base64, collections, json, os, re, unicodedata, zlib

D = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
CL = ['Bronze', 'Silver', 'Gold']                       # cartes classiques et légendaires
FR = {'Bronze': 'bronze', 'Silver': 'argent', 'Gold': 'or', 'Pink': 'rose', 'Dusty Pink': 'rose', 'Purple': 'violet',
      'Deep Red': 'rouge', 'Red': 'rouge', 'Blue': 'bleu', 'Navy Blue': 'bleu marine', 'Light Blue': 'bleu clair', 'Teal': 'turquoise',
      'Orange': 'orange', 'Bright Orange': 'orange', 'Yellow': 'jaune', 'Green': 'vert', 'Maroon': 'bordeaux', 'White': 'blanc'}
A = '*'                                                  # toutes les couleurs trouvées

# série : (type dans la base, nom affiché, total, trouvées selon le jeu, couleurs spéciales, simples, spéciales, classiques, FOUND)
S = [
 ('Vice City Flamingos', 'Vice City Flamingos', 24, 12, ['Silver', 'Pink', 'Blue'],
  ['Sammy Woodsworth', 'Jude Flores', 'Charlie Spears', 'Bill Norton', 'Thunder Lee', 'Julian Hall'],
  ['Angel Cienfuegos', 'Elias Delgado', 'Harold Toye'], ['Julian Cruz', 'Mateo Caballero', 'Ulysses Whitlock'],
  {'Sammy Woodsworth': A, 'Jude Flores': A, 'Charlie Spears': A, 'Thunder Lee': A, 'Julian Hall': A, 'Angel Cienfuegos': ['Silver', 'Pink'],
   'Julian Cruz': ['Bronze', 'Gold'], 'Mateo Caballero': ['Bronze', 'Gold'], 'Ulysses Whitlock': ['Bronze']}),
 ('Vice City Narcos', 'Vice City Narcos', 24, 9, ['Silver', 'Teal', 'Orange'],
  ['Bryson Powers', 'Andre Stevenson', 'Branko Roncevic', 'Antoine Bello', 'Carl Kasey', 'Christoph Schulz'],
  ['Kyle Lewicki', 'Beck R. Heffer', 'Otis Adams'], ['Dylan Ezequiel Mack Jr.', 'Nicky McVee', 'Leroy Rook'],
  {'Bryson Powers': A, 'Branko Roncevic': A, 'Christoph Schulz': A, 'Kyle Lewicki': ['Teal', 'Orange'], 'Beck R. Heffer': ['Orange'],
   'Dylan Ezequiel Mack Jr.': ['Silver'], 'Nicky McVee': ['Silver'], 'Leroy Rook': ['Bronze']}),
 ('Vice City Manatees', 'Vice City Manatees', 24, 7, ['Silver', 'Green', 'Dusty Pink'],
  ['Jacob Schneeman', 'Delord Nathan Alford', 'Gouwan Marcus', 'Manniken Stills', 'Reggie Pierce', 'Ali Zeidan'],
  ['Tusi Taufua', 'John Morgan', 'Anthony Ross'], ['Georgie Macklerath', 'Dominic Brizzolato', 'Maleek Rivers'],
  {'Ali Zeidan': A, 'John Morgan': ['Green', 'Dusty Pink'], 'Anthony Ross': ['Dusty Pink'], 'Georgie Macklerath': ['Bronze', 'Silver'], 'Dominic Brizzolato': ['Silver']}),
 ('Vice City Club De Futbol', 'Vice City Club de Fútbol', 30, 9, ['Silver', 'Dusty Pink', 'Teal'],
  ['Gerry Northgate', 'Lupin de Juarez', 'Sue Prettyman', 'The Whizz-Kid'],
  ['Oskar Wolff', 'Anne Florence', 'Renata Vasquez', 'Ellie Burke'], ['Ian Harris', 'Emma Croydon', 'Leon Correo'],
  {'Lupin de Juarez': A, 'Oskar Wolff': ['Dusty Pink'], 'Anne Florence': ['Silver'], 'Ian Harris': ['Bronze', 'Silver'], 'Emma Croydon': ['Silver'],
   'Leon Correo': ['Bronze'], 'Badge': ['Silver', 'Gold']}),
 ('Liberty City Swingers', 'Liberty City Swingers', 24, 10, ['Silver', 'Deep Red', 'Navy Blue'],
  ['Juan Carlos Garcia', 'Garth Buxton', 'Ricardo Zamudio', 'Seo-Jun Kim', 'Christian Delgado', 'Steven Kendricks'],
  ['Mario Rugama', 'Christian Freeman', 'Duke King'], ['Blake Balls', 'Lalo Velasco', 'Ichiro Yamada'],
  {'Juan Carlos Garcia': A, 'Garth Buxton': A, 'Ricardo Zamudio': A, 'Seo-Jun Kim': A, 'Steven Kendricks': A, 'Mario Rugama': ['Navy Blue'],
   'Blake Balls': ['Silver'], 'Lalo Velasco': ['Gold'], 'Ichiro Yamada': ['Bronze', 'Silver']}),
 ('Liberty City Penetrators', 'Liberty City Penetrators', 24, 11, ['Silver', 'Navy Blue', 'Bright Orange'],
  ['Asher Rodriguez', 'Wenyen Deng', "D'Angelou Miles", 'Lamont Berry', 'Dimitri Petrov', 'Taylor Blanc'],
  ['Alexander Avain', 'Remy Herbert', 'Rion Yapa'], ['Lev Volkov', 'Demario Richardson', 'Noah Marcus'],
  {'Asher Rodriguez': A, 'Wenyen Deng': A, "D'Angelou Miles": A, 'Lamont Berry': A, 'Taylor Blanc': A, 'Remy Herbert': A,
   'Lev Volkov': ['Silver', 'Gold'], 'Noah Marcus': ['Bronze']}),
 ('Liberty City Wrath', 'Liberty City Wrath', 24, 8, ['Silver', 'Deep Red', 'Navy Blue'],
  ['Atonga Alaalatoa', 'Alvin Orlowski', 'Dartanyon Pearson', 'Armando Ibarra Jr.', 'Bruce Goosen', 'Tayson Briggs'],
  ['Anthony Poke II', 'Christian Yee', 'James Bowery'], ["B'ryan Barnett", 'Robbie Stine', 'Thien Trinh'],
  {'Dartanyon Pearson': A, 'Tayson Briggs': A, 'Anthony Poke II': ['Deep Red'], 'Robbie Stine': A, 'Thien Trinh': ['Bronze', 'Silver']}),
 ('Los Santos Corkers', 'Los Santos Corkers', 24, 9, ['Silver', 'Deep Red', 'Navy Blue'],
  ['Aoi Watanabe', 'Victor Maravilla', 'Miguel Ayala', 'Jesus de Fuente', 'Si-Woo Choo', 'Xavier Gomez'],
  ['Terrence Jackson', 'Jonah Clemmons', 'Samuel Buono'], ['Franklin Turner', 'Carlos Larios', 'Anthony Herndon'],
  {'Aoi Watanabe': A, 'Victor Maravilla': A, 'Terrence Jackson': ['Silver'], 'Jonah Clemmons': ['Silver'], 'Samuel Buono': ['Silver', 'Navy Blue'],
   'Franklin Turner': ['Bronze', 'Gold'], 'Anthony Herndon': ['Bronze']}),
 ('Americas Next Top Hooker', 'America’s Next Top Hooker', 24, 12, [],
  ['Kalvyn', 'Chastity', 'Crystal', 'Diego', 'Skyla', 'Bambi'], [], ['Boris', 'Kalisha', 'Drake', 'Beverly', 'Angel', 'Sapphire'],
  {'Chastity': A, 'Crystal': A, 'Skyla': A, 'Bambi': A, 'Boris': ['Silver'], 'Kalisha': ['Bronze', 'Gold'], 'Drake': ['Bronze', 'Gold'],
   'Beverly': ['Gold'], 'Angel': ['Bronze'], 'Sapphire': ['Bronze']}),
 ('Backyard Wrestling', 'Catch amateur', 12, 7, [],
  ['Chico Bonez', 'Judas Sterling', 'BAM Shovel', 'Blood Smith', 'L. Heavy', 'J.D. Wild', 'Danny McLean', 'Axel Hughes', "Cherry O'Glade", 'Chrissy Deangelo', 'Katie K', 'Luke X'], [], [],
  {k: A for k in ['Chico Bonez', 'Judas Sterling', 'BAM Shovel', 'Blood Smith', 'L. Heavy', 'J.D. Wild', 'Danny McLean']}),
 ('Los Santos Pounders', 'Los Santos Pounders', 24, 13, ['Silver', 'Deep Red', 'Yellow'],
  ['Granian Beach', 'Zander Paton', 'Lionel Taber', 'Tyson Brooks', 'Benjamin Quintana', 'Bingo Johnson'],
  ['Sione Apa', 'Dravy Mease', 'Maximus Goldbart'], ['Rider Butler', 'Laki Maivia', 'Randolph Topolski'],
  {'Granian Beach': A, 'Zander Paton': A, 'Lionel Taber': A, 'Benjamin Quintana': A, 'Bingo Johnson': A, 'Sione Apa': ['Deep Red'],
   'Dravy Mease': ['Deep Red', 'Yellow'], 'Maximus Goldbart': ['Silver'], 'Rider Butler': ['Silver'], 'Laki Maivia': ['Bronze', 'Gold'], 'Randolph Topolski': ['Silver']}),
 ('Los Santos Panic', 'Los Santos Panic', 24, 3, ['Silver', 'Purple', 'Yellow'],
  ['Carl Camp', 'Lloyd Robinson', 'Marquise Bernard', 'Santiago Lopez', 'Oluwa Mohammed', 'Jackson Belton'],
  ['Nikkander Orlov', 'Damarion Carter', 'Jakob Markic'], ['Chibuike Bello', 'Quinton Allen', 'Terrance Ericks'],
  {'Marquise Bernard': A, 'Santiago Lopez': A, 'Nikkander Orlov': ['Silver']}),
 # deux cartes trouvées n'ont pas pu être nommées : une femme au nom effacé et « Officer XXX »
 ('Delights', 'Artistes du Delights', 18, 12, [],
  ['Vicki', 'Nicole', 'Harley', 'Thelma', 'Tracy', 'Nevaeh', 'Daisy', 'Lucky', 'Cyrus', 'Chip', 'Cleo', 'Amber', 'Crystal', 'Kandi', 'Perla', 'Jason', 'Lance', 'Mario'], [], [],
  {k: A for k in ['Vicki', 'Nicole', 'Harley', 'Thelma', 'Tracy', 'Nevaeh', 'Daisy', 'Lucky', 'Cyrus', 'Chip']}),
 ('Jack Of Hearts', 'Danseuses du Jack of Hearts', 36, 13, ['Deep Red', 'Purple', 'Pink'], [],
  ['Kadisha', 'Kelly', 'Brianna Blue', 'Malena', 'Christel', 'Jemila'], ['MonaLi$a', 'Lexi Campbell', 'Vanessa', 'Pricilla Pace', 'Jada Watts', 'Zaria RI RI Luckett'],
  {'Kadisha': ['Purple'], 'Kelly': ['Deep Red'], 'Brianna Blue': A, 'Malena': ['Deep Red', 'Pink'], 'MonaLi$a': ['Silver'], 'Lexi Campbell': ['Gold'],
   'Vanessa': ['Bronze'], 'Pricilla Pace': ['Bronze'], 'Jada Watts': ['Bronze', 'Gold']}),
 ('Nine1nine', 'Danseuses du Nine1Nine', 36, 12, ['Pink', 'Purple', 'Deep Red'], [],
  ['Amie', 'Braelynn', 'Chrissie', 'Lavinia', 'Lenora', 'Georgia'], ['Clarissa', 'Meghan', 'Serena', 'Julia', 'Jesenia', 'Louise'],
  {'Amie': ['Pink', 'Deep Red'], 'Braelynn': ['Purple', 'Deep Red'], 'Chrissie': ['Pink'], 'Georgia': ['Purple', 'Deep Red'], 'Clarissa': ['Silver'],
   'Meghan': ['Silver'], 'Serena': ['Bronze', 'Gold'], 'Julia': ['Bronze']}),
 ('Legends Of Ratface', 'Les Légendes de Ratface', 36, 11, ['Purple', 'Maroon', 'Blue'], [],
  ['Ratface', 'Captain Kreuks', 'Diddler', 'Illuminaughty', 'iFred', 'Swallow', 'Ratster', 'Todd Lang', 'Wokester', 'Death of Swallow', 'Disastrous Duo', 'Silver Age Betrayal'], [],
  {'Illuminaughty': ['Purple'], 'Swallow': ['Purple'], 'Ratster': A, 'Todd Lang': ['Purple', 'Blue'], 'Wokester': ['Blue'],
   'Death of Swallow': ['Maroon', 'Blue'], 'Silver Age Betrayal': ['Purple']}),
 ('Ed Comics', 'Univers ED Comics', 36, 1, ['Pink', 'Light Blue', 'Orange'], [],
  ['Capsule', 'Diagnosis', 'Dr. Placebo', 'Funny Bones', 'General Surgeon', 'Mr. I', 'Side Effect', 'The Fornicator', 'Vaccerine'], ['Femi-Nemesis', 'Ratface', 'Rightwing'],
  {'Vaccerine': ['Orange']}),
 ('Right Wing', 'Right Wing : les héros de l’Amérique', 36, 10, ['Red', 'White', 'Blue'], [],
  ['Flamer', 'Right Wing', 'They', 'Great Uncle Sam', 'The Educated Woman', 'Burning Desire', 'President Quinn', 'Immigrantasma', 'President Blunt', 'Right Wing vs Left Wing', "Right Wing's Truck", 'Red White & Boom'], [],
  {'Flamer': ['White'], 'Right Wing': ['Red', 'Blue'], 'Great Uncle Sam': ['Red', 'Blue'], 'The Educated Woman': ['White'], 'President Quinn': ['White'],
   'Immigrantasma': ['Red'], 'Right Wing vs Left Wing': ['Blue'], 'Red White & Boom': ['White']}),
]
ALIAS = {'Antoine Bell': 'Antoine Bello', 'Back R. Heffer': 'Beck R. Heffer', 'Jacob Snowman': 'Jacob Schneeman', 'Junior Taufua': 'Tusi Taufua',
         'Emma Groydon': 'Emma Croydon', 'L.Heavy': 'L. Heavy', 'Benjamin Guintana': 'Benjamin Quintana', 'Atonga Alaatatoa': 'Atonga Alaalatoa',
         'Si Woo Chod': 'Si-Woo Choo', 'Captain Krueks': 'Captain Kreuks', 'The Diddler': 'Diddler', 'Todd': 'Todd Lang', 'The Vermin Vigilante': 'Ratface',
         'Red White Boom': 'Red White & Boom'}
# rangées ailleurs dans la base
MOVE = {'collectible-card-119': 'Americas Next Top Hooker', 'collectible-card-113': 'Los Santos Panic', 'card-ed-comics-015': 'Right Wing'}
ALIAS_S = {('Los Santos Panic', 'Quinton'): 'Quinton Allen'}
# couleurs lues sur les captures de la communauté quand le nom ne la donne pas
COLOR = {'card-vice-city-flamingos-002': 'Pink', 'card-vice-city-narcos-011': 'Teal', 'card-vice-city-narcos-006': 'Gold',
         'card-liberty-city-penetrators-012': 'Silver', 'card-americas-next-top-hooker-006': 'Bronze', 'card-liberty-city-wrath-009': 'Deep Red',
         'card-los-santos-corkers-017': 'Silver', 'card-los-santos-pounders-001': 'Gold', 'card-los-santos-pounders-004': 'Deep Red',
         'card-legends-of-ratface-016': 'Blue', 'card-legends-of-ratface-020': 'Purple', 'card-legends-of-ratface-001': 'Maroon',
         'card-right-wing-013': 'White', 'card-right-wing-024': 'Blue', 'card-right-wing-005': 'White'}
# carte lisible sur la photo du lieu
NAME = {'card-los-santos-panic-012': 'Los Santos Panic card: Chibuike Bello (Gold)'}
# ordre des couleurs du Club de Fútbol déduit et non lu : on garde ces lieux en « peut-être » plutôt que de les cacher
MAYBE = {'card-vice-city-club-de-futbol-016', 'card-vice-city-club-de-futbol-010', 'card-vice-city-club-de-futbol-013'}
MAYBE_WHO = {'Delights': {'Amber': 'une de ces cartes est peut-être celle au nom effacé de ta vidéo', 'Crystal': '', 'Kandi': '', 'Perla': '',
                          'Jason': 'une de ces cartes est peut-être « Officer XXX », que tu as', 'Lance': '', 'Mario': ''}}


def norm(s):
    return re.sub(r'[^a-z0-9$&]', '', unicodedata.normalize('NFD', s).lower())


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def main():
    d = json.loads(zlib.decompress(base64.b64decode(open(os.path.join(D, 'collectibles.dat')).read())))
    kc = next(i for i, k in enumerate(d['kinds']) if k['key'] == 'card')
    raw = [i for i in d['items'] if i[1] == kc]
    series, where, slots = [], {}, {}
    for si, (t, name, total, got, spec, simple, sp, cl, found) in enumerate(S):
        sl = {(p, None): p in found for p in simple}
        for p, cs in [(p, spec) for p in sp] + [(p, CL) for p in cl] + ([('Badge', CL + ['Dusty Pink', 'Teal'])] if 'Futbol' in t else []):
            for c in cs:
                sl[(p, c)] = found.get(p) == A or c in found.get(p, [])
        assert set(found) <= {p for p, _ in sl}, (t, set(found) - {p for p, _ in sl})
        assert len(sl) == total, (t, len(sl), total)
        unnamed = 2 if t == 'Delights' else 0
        assert sum(sl.values()) + unnamed == got, (t, sum(sl.values()), got)      # contrôle avec « CARTES TROUVÉES » du jeu
        slots[t] = sl
        where[t] = (si, {norm(p): p for p, _ in sl})
        series.append({'nom': name, 'total': total, 'trouvees': got})

    items, groups, unknown = {}, collections.defaultdict(list), []
    alea = {i[0] for i in raw if i[6].startswith('Contenu aléatoire')}
    for id_, _, x, y, name, typ, *_r in raw:
        t = MOVE.get(id_, typ[:-5])
        name = NAME.get(id_, name)
        n = re.sub(r'^.*?card: ', '', name).split(' · ')[0]
        m = re.match(r'(.*?)(?:\s*\(([^)]*)\))?$', n)
        who, col = m[1].strip(), COLOR.get(id_, m[2])
        who = ALIAS_S.get((t, who), ALIAS.get(who, who))
        si, names = where.get(t, (None, {}))
        p = names.get(norm(who)) or next((v for k, v in names.items() if norm(ALIAS.get(who.title(), who)) == k), None)
        if p is None:
            unknown.append((id_, t, n)); items[id_] = [si, 'Carte non précisée' if si is not None else 'Carte inconnue', '', 1]; continue
        groups[(t, p)].append((id_, col))

    hidden = 0
    for (t, p), locs in groups.items():
        si, sl = where[t][0], slots[t]
        cols = {c: ok for (q, c), ok in sl.items() if q == p}
        if None in cols:
            ok = cols[None]
            for id_, _ in locs:
                if ok: hidden += 1
                else: items[id_] = [si, p, f'{si}/{p}', 1 if p in MAYBE_WHO.get(t, {}) else 0]
            continue
        rest = [c for c in cols if c not in {c2 for _, c2 in locs}]
        blind = [i for i, c in locs if c not in cols]
        for id_, c in locs:
            if c not in cols and len(blind) == len(rest) == 1:
                c = rest[0]                                                          # seule couleur possible
            if c in cols:
                st = 'found' if cols[c] else 'miss'
            else:
                c = None
                pool = [cols[r] for r in rest] if len(blind) == len(rest) else list(cols.values())
                st = 'found' if all(pool) else 'miss' if not any(pool) else 'maybe'
            if id_ in MAYBE: st, c = 'maybe', None
            if st == 'found': hidden += 1; continue
            items[id_] = [si, p + (f' ({FR[c]})' if c else ''), f'{si}/{p}/{c}' if c else '', 1 if st == 'maybe' else 0]

    for id_ in alea & set(items): items[id_][3] = 2                                 # boîte au contenu aléatoire : pas la même carte à chaque fois

    # cartes manquantes sans aucun lieu connu
    for t, sl in slots.items():
        si = where[t][0]; none = []
        for (p, c), ok in sl.items():
            if ok: continue
            key = f'{si}/{p}/{c}' if c else f'{si}/{p}'
            if not any(v[2] == key or (v[0] == si and not v[2] and v[1] == p) for v in items.values()):
                none.append(p + (f' ({FR[c]})' if c else ''))
        series[si]['sansLieu'] = none
        # album : toutes les cartes de la série [nom, couleur, état (1 trouvée, 0 manquante, 2 peut-être trouvée), visuel]
        # visuels dans img/cartes : <n° de série>-<nom>.webp, et <n° de série>-dos.webp quand la carte n'a pas de visuel
        series[si]['cartes'] = [[p, FR[c] if c else '', 1 if ok else 2 if p in MAYBE_WHO.get(t, {}) else 0,
                                 slug(f'{si}/{p}') if os.path.exists(os.path.join(D, '..', 'img', 'cartes', slug(f'{si}/{p}') + '.webp')) else '',
                                 f'{si}/{p}/{c}' if c else f'{si}/{p}'] for (p, c), ok in sl.items()]
        if t == 'Delights': series[si]['flou'] = 2                                   # trouvées dont le nom est illisible
    json.dump({'date': '2026-12-25', 'series': series, 'items': items}, open(os.path.join(D, 'cartes.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    print(f'{len(raw)} lieux : {hidden} cachés (déjà trouvées), {sum(not v[3] for v in items.values())} manquants, {sum(v[3] > 0 for v in items.values())} peut-être')
    print('non reconnus :', *unknown, sep='\n  ')
    for si, s in enumerate(series):
        v = [x for x in items.values() if x[0] == si]
        print(f"{s['nom']:36} {s['trouvees']:2}/{s['total']}  lieux {sum(not x[3] for x in v):3} + {sum(x[3] > 0 for x in v)} ?  sans lieu : {', '.join(s['sansLieu'])}")


if __name__ == '__main__':
    main()
