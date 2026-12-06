"""Guitar tab mapping: Viterbi optimisation over chord groups."""
from itertools import product
TUNINGS = {"standard": [40,45,50,55,59,64], "dropd": [38,45,50,55,59,64],
           "dadgad": [38,45,50,55,57,62]}

def group_notes(notes, tol=0.03):
    groups = []
    for n in sorted(notes, key=lambda n: (n["start"], n["pitch"])):
        if groups and n["start"] - groups[-1][0]["start"] <= tol: groups[-1].append(n)
        else: groups.append([n])
    return groups

def _candidates(pitches, tuning, capo, maxfret, cap=60):
    opts = []
    for p in pitches:
        o = [(s, p - t - capo) for s, t in enumerate(tuning) if 0 <= p - t - capo <= maxfret]
        if not o: return []
        opts.append(o)
    out = []
    for combo in product(*opts):
        if len({s for s, _ in combo}) == len(combo): out.append(combo)
    def spread(c):
        f = [x for _, x in c if x > 0]
        return (max(f) - min(f)) if f else 0
    out.sort(key=spread)
    return out[:cap]

def _center(c):
    f = [x for _, x in c if x > 0]
    return sum(f) / len(f) if f else 0.0

def _cost(prev, cur, pos):
    f = [x for _, x in cur if x > 0]
    span = (max(f) - min(f)) if f else 0
    c = span * 2.0 + (abs(_center(cur) - pos) * 0.5 if pos is not None else 0)
    if prev:
        c += abs(_center(cur) - _center(prev)) * 1.0
        ps = sum(s for s, _ in prev) / len(prev); cs = sum(s for s, _ in cur) / len(cur)
        c += abs(cs - ps) * 0.3
    return c

def map_to_tab(notes, tuning="standard", capo=0, max_fret=24, position=None):
    """Return notes with added string/fret. Unplayable notes get string=None."""
    t = TUNINGS[tuning] if isinstance(tuning, str) else list(tuning)
    groups = group_notes(notes)
    layers, playable = [], []
    for g in groups:
        c = _candidates([n["pitch"] for n in g], t, capo, max_fret)
        if not c and len(g) > 1:  # drop to singles that fit
            c = []
        layers.append(c); playable.append(bool(c))
    # Viterbi over playable groups
    idx = [i for i, ok in enumerate(playable) if ok]
    best = []  # per layer: list of (cost, backptr)
    for k, i in enumerate(idx):
        row = []
        for cand in layers[i]:
            if k == 0: row.append((_cost(None, cand, position), -1))
            else:
                prev = layers[idx[k-1]]
                row.append(min((best[k-1][j][0] + _cost(prev[j], cand, position), j) for j in range(len(prev))))
        best.append(row)
    choice = {}
    if idx:
        j = min(range(len(best[-1])), key=lambda j: best[-1][j][0])
        for k in range(len(idx)-1, -1, -1):
            choice[idx[k]] = layers[idx[k]][j]; j = best[k][j][1]
    out = []
    for i, g in enumerate(groups):
        if i in choice:
            # candidates follow input order of g (pitch-sorted inside group)
            for n, (s, f) in zip(g, choice[i]): out.append({**n, "string": s, "fret": f})
        else:
            for n in g: out.append({**n, "string": None, "fret": None})
    return out
