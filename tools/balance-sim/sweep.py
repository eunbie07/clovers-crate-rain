import sim, statistics, itertools
def run(W,H,C,start,rise,dt,pol='greedy',n=250):
    sim.W,sim.H,sim.C=W,H,C
    orig=sim.start_board
    rs=[]
    for s in range(n):
        import random
        rng=random.Random(s)
        sim.start_board=lambda r,rows=start: orig(r,rows)
        rs.append(sim.play(pol,{'rise_sec':rise} if rise else {},s,move_dt=dt))
    sim.start_board=orig
    ko=sum(r['ko'] for r in rs)/n
    multi=statistics.mean(sum(1 for c in r['chains'] if c>=2) for r in rs)
    c3=statistics.mean(sum(1 for c in r['chains'] if c>=3) for r in rs)
    maxc=sorted(max(r['chains'] or [0]) for r in rs)
    k=max(1,int(2.0/dt)); hits=tot=0
    for r in rs:
        mm=r['mm']
        for i in range(len(mm)-k): tot+=1; hits+=any(mm[i:i+k])
    return ko,multi,c3,maxc[n//2],maxc[int(.9*n)],hits/max(tot,1)
print("W H C start rise | KO  2+ch/g 3+ch/g maxmed p90 parry2s   (greedy dt=0.8 | random dt=0.8 KO)")
for W,H,C,start,rise in itertools.product((5,6),(10,12),(3,4),(3,),(6.0,8.0)):
    g=run(W,H,C,start,rise,0.8); r=run(W,H,C,start,rise,0.8,'random',150)
    print(f"{W} {H} {C} {start} {rise:3} | {g[0]:4.0%} {g[1]:5.2f} {g[2]:5.2f} {g[3]:3} {g[4]:3} {g[5]:5.0%} | rnd KO {r[0]:4.0%} 2+ch {r[1]:4.2f}")
