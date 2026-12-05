"""Quick balance sim for Chain Duel v1 rules. Not production code.
Board: W cols x H rows, column stacks (index 0 = bottom). 1x1 drop, 3+ orthogonal match pops, gravity, chains.
"""
import random, statistics, sys

W, H, C = 5, 8, 4

def groups(b):
    seen = set(); out = []
    for x in range(W):
        for y in range(len(b[x])):
            if (x, y) in seen: continue
            col = b[x][y]; st = [(x, y)]; g = []; seen.add((x, y))
            while st:
                cx, cy = st.pop(); g.append((cx, cy))
                for nx, ny in ((cx+1,cy),(cx-1,cy),(cx,cy+1),(cx,cy-1)):
                    if 0 <= nx < W and 0 <= ny < len(b[nx]) and (nx,ny) not in seen and b[nx][ny] == col:
                        seen.add((nx,ny)); st.append((nx,ny))
            if len(g) >= 3: out.append(g)
    return out

def resolve(b):
    """returns (chain_steps, popped_per_step list)"""
    steps = []
    while True:
        gs = groups(b)
        if not gs: break
        kill = {c for g in gs for c in g}
        steps.append(len(kill))
        for x in range(W):
            b[x] = [v for y, v in enumerate(b[x]) if (x, y) not in kill]
    return steps

def rand_row(rng, b):
    for _ in range(200):
        row = [rng.randrange(C) for _ in range(W)]
        nb = [[row[x]] + b[x] for x in range(W)]
        if not groups(nb): return nb
    return [[row[x]] + b[x] for x in range(W)]

def start_board(rng, rows=4):
    b = [[] for _ in range(W)]
    for _ in range(rows): b = rand_row(rng, b)
    return b

def copyb(b): return [c[:] for c in b]

def choose(policy, rng, b, piece):
    cols = [x for x in range(W) if len(b[x]) < H]
    if not cols: return None
    if policy == 'random': return rng.choice(cols)
    best = []; bestv = -1
    for x in cols:
        nb = copyb(b); nb[x].append(piece); st = resolve(nb)
        v = (len(st) * 100 + sum(st)) if st else 0
        if v > bestv: bestv, best = v, [x]
        elif v == bestv: best.append(x)
    return rng.choice(best)

def play(policy, rule, seed, move_dt=0.8, chain_dt=0.25, T=45.0):
    rng = random.Random(seed)
    b = start_board(rng)
    t = 0.0; moves = 0; next_rise = rule.get('rise_sec', None)
    chains = []; pops = 0; match_moves = []
    while t < T:
        piece = rng.randrange(C)
        x = choose(policy, rng, b, piece)
        if x is None: return dict(ko=True, t=t, chains=chains, moves=moves, pops=pops, mm=match_moves)
        b[x].append(piece); moves += 1
        st = resolve(b)
        match_moves.append(1 if st else 0)
        if st:
            chains.append(len(st)); pops += sum(st)
            t += chain_dt * len(st)
        t += move_dt
        rise = False
        if 'rise_moves' in rule and moves % rule['rise_moves'] == 0: rise = True
        if next_rise is not None and t >= next_rise:
            rise = True; next_rise += rule['rise_sec']
        if rise:
            b = rand_row(rng, b)
            if any(len(c) > H for c in b):
                return dict(ko=True, t=t, chains=chains, moves=moves, pops=pops, mm=match_moves)
    return dict(ko=False, t=T, chains=chains, moves=moves, pops=pops, mm=match_moves)

def report(policy, rule, n=400, move_dt=0.8):
    rs = [play(policy, rule, s, move_dt=move_dt) for s in range(n)]
    ko = [r for r in rs if r['ko']]
    allc = [c for r in rs for c in r['chains']]
    multi = [sum(1 for c in r['chains'] if c >= 2) for r in rs]
    maxc = [max(r['chains'] or [0]) for r in rs]
    # parry proxy: P(at least one match within next k moves) at random times
    k = max(1, int(2.0 / move_dt))
    hits = tot = 0
    for r in rs:
        mm = r['mm']
        for i in range(len(mm) - k):
            tot += 1; hits += 1 if any(mm[i:i+k]) else 0
    print(f"{policy:6s} {str(rule):22s} dt={move_dt}: KO {len(ko)/n:5.0%} "
          f"(median KO t={statistics.median([r['t'] for r in ko]) if ko else '-':>5}) "
          f"moves {statistics.mean(r['moves'] for r in rs):4.1f} pops/game {statistics.mean(r['pops'] for r in rs):5.1f} "
          f"2+chains/game {statistics.mean(multi):4.2f} max-chain med {statistics.median(maxc)} p90 {sorted(maxc)[int(.9*n)]} "
          f"| parry(any match in {k} moves) {hits/tot:5.0%}")

if __name__ == '__main__':
    for dt in (0.8, 0.5):
        for pol in ('random', 'greedy'):
            for rule in ({'rise_moves': 4}, {'rise_moves': 6}, {'rise_sec': 5.0}, {'rise_sec': 3.5}):
                report(pol, rule, move_dt=dt)
        print()
