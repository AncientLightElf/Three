"""Sansui timber architecture -> one GLB per building.   usage: python architecture.py <outdir>"""
import math
import random
from kit import Kit, V


def brackets(k, x, y, z, rz):
    for i, w in enumerate((.5, .8, 1.1)): k.box((x, y, z + i * .13), (w, .13, .1), "wood", rz); k.box((x, y, z + i * .13), (.13, w * .8, .1), "wood", rz)


def pavilion():
    k = Kit("pavilion"); S = 5.2
    k.box((0, 0, .1), (12.6, 12.6, .8), "stone"); k.box((0, 0, .55), (11.8, 11.8, .18), "stone"); k.box((0, 0, -1.1), (13.2, 13.2, 1.8), "stone")
    k.steps((0, -6.3, .5), 3.2, 5)
    for i in range(-3, 4): k.box((i * 1.55, 0, .67), (1.5, 10.8, .07), "wood", grain=1)
    P = [-4.4, -1.6, 1.6, 4.4]
    for x in P:
        for y in P:
            if abs(x) < 4 and abs(y) < 4: continue
            k.lathe((x, y, .64), [(.34, 0), (.36, .12), (.27, .26), (.24, .3)], "stone"); k.cyl((x, y, .9), (x, y, 4.5), .19, .17, "wood", 14)
            brackets(k, x, y, 4.5, 0)
    for z, t in ((4.15, .26), (3.55, .12)):
        for y in (-4.4, 4.4): k.beam((-4.7, y, z), (4.7, y, z), .16, t, "wood"); k.beam((y, -4.7, z), (y, 4.7, z), .16, t, "wood")
    for a, b in zip(P, P[1:]):
        for y in (-4.4, 4.4):
            if not (y < 0 and abs(a + b) < .1): k.rail((a, y, .68), (b, y, .68))
            k.lattice(((a + b) / 2, y, 3.84), b - a - .3, .46, 0, 9, 3, False)
        for x in (-4.4, 4.4): k.rail((x, a, .68), (x, b, .68)); k.lattice((x, (a + b) / 2, 3.84), b - a - .3, .46, math.pi / 2, 9, 3, False)
    k.roof((0, 0, 4.85), 13.2, 13.2, 1.9, 5.6, .85)
    for x in (-2.6, 2.6):
        for y in (-2.6, 2.6): k.cyl((x, y, .7), (x, y, 7.7), .17, .15, "wood", 12); brackets(k, x, y, 7.5, 0)
    for r in range(4): k.lattice((V((0, -2.6, 6.75)) if r == 0 else V((0, 2.6, 6.75)) if r == 1 else V((-2.6, 0, 6.75)) if r == 2 else V((2.6, 0, 6.75))), 4.9, 1.3, 0 if r < 2 else math.pi / 2, 14, 4)
    k.roof((0, 0, 7.9), 9.0, 9.0, 2.7, .9, .85)
    k.lathe((0, 0, 10.5), [(.32, 0), (.42, .2), (.2, .5), (.3, .75), (.12, 1.1), (.16, 1.25), (0, 1.8)], "gold")
    for x in (-3.0, 3.0): k.lantern((x, -4.4, 4.0), .35, 1.3); k.lantern((x, 4.4, 4.0), .35, 1.3)
    k.box((0, .6, 1.05), (1.7, 1.0, .09), "wood"); k.box((0, .6, .85), (1.2, .6, .36), "woodDark")
    for x in (-1.5, 1.5): k.lathe((x, .6, .7), [(.28, 0), (.3, .2), (.24, .3), (0, .32)], "cloth")
    return k


def house(name, w, d, floors, thatch=False, porch=True):
    k = Kit(name); H = 2.75; X, Y = w / 2, d / 2
    k.box((0, 0, -.15), (w + 1.5, d + 1.5, 1.1), "stone"); k.box((0, 0, .44), (w + 1.1, d + 1.1, .1), "stone"); k.steps((0, -Y - .75, .4), 1.9, 3)
    z0 = .5
    for f in range(floors):
        ww, dd = (X, Y) if f == 0 else (X - .5, Y - .5); nx, ny = max(3, round(2 * ww / 2.1)), max(2, round(2 * dd / 2.1))
        xs = [-ww + 2 * ww * i / nx for i in range(nx + 1)]; ys = [-dd + 2 * dd * i / ny for i in range(ny + 1)]
        for x in xs:
            for y in (-dd, dd): k.cyl((x, y, z0), (x, y, z0 + H), .13, .12, "wood", 10)
        for y in ys[1:-1]:
            for x in (-ww, ww): k.cyl((x, y, z0), (x, y, z0 + H), .13, .12, "wood", 10)
        for z, t in ((z0 + H - .1, .2), (z0 + .1, .18), (z0 + .95, .1)):
            for y in (-dd, dd): k.beam((-ww, y, z), (ww, y, z), .13, t, "woodDark")
            for x in (-ww, ww): k.beam((x, -dd, z), (x, dd, z), .13, t, "woodDark")
        door = nx // 2
        for side in range(4):
            seq = xs if side < 2 else ys
            for i, (a, b) in enumerate(zip(seq, seq[1:])):
                m, L = (a + b) / 2, b - a - .2; rz = [0, math.pi, math.pi / 2, -math.pi / 2][side]
                at = lambda z: [V((m, -dd, z)), V((m, dd, z)), V((ww, m, z)), V((-ww, m, z))][side]
                if side == 0 and f == 0 and i == door:
                    for s_ in (-1, 1): k.lattice(at(z0 + 1.35) + V((s_ * L / 4, 0, 0)), L / 2 - .04, 2.4, 0, 3, 8)
                    continue
                k.box(at(z0 + .55), (L, .10, .8), "wood" if side == 0 else "plaster", rz)
                if side == 0 or (i % 2 == 0): k.lattice(at(z0 + 1.75), L - .1, 1.45, rz, 5, 6)
                else: k.box(at(z0 + 1.8), (L, .09, 1.65), "plaster", rz)
        z0 += H
        if f < floors - 1:
            k.roof((0, 0, z0 - .05), w + 2.6, d + 2.6, 1.05, w - 1.2, .4, 1.3); k.box((0, 0, z0 + .5), (2 * ww - .9, 2 * dd - .9, .9), "woodDark"); z0 += .55
    m = "thatch" if thatch else "roof"
    k.roof((0, 0, z0 - .02), w + (2.4 if floors == 1 else 1.4), d + (2.6 if floors == 1 else 1.6), 2.5 if not thatch else 3.0, w * .52, .5 if not thatch else .12, 1.45 if not thatch else 1.15, .27 if not thatch else .16, m)
    if porch:
        for x in (-X - .1, -1.5, 1.5, X + .1): k.cyl((x, -Y - 1.0, .45), (x, -Y - 1.0, 3.1), .11, .10, "wood", 10)
        k.beam((-X - .2, -Y - 1.0, 3.0), (X + .2, -Y - 1.0, 3.0), .13, .16, "woodDark")
        k.rail((-X - .1, -Y - 1.0, .49), (-1.5, -Y - 1.0, .49), .7); k.rail((1.5, -Y - 1.0, .49), (X + .1, -Y - 1.0, .49), .7)
        for x in (-1.5, 1.5): k.lantern((x, -Y - 1.02, 2.92), .12, .95)
    return k


def gate():
    k = Kit("gate")
    for x in (-4.6, -2.3, 2.3, 4.6):
        for y in (-1.1, 1.1):
            k.box((x, y, .1), (.8, .8, 1.0), "stone", taper=.86); k.cyl((x, y, .55), (x, y, 5.4 if abs(x) < 3 else 4.1), .23, .20, "wood", 14)
    for x in (-2.3, 2.3): k.beam((x, -1.3, 4.5), (x, 1.3, 4.5), .18, .26, "wood"); k.beam((x, -1.3, 3.6), (x, 1.3, 3.6), .14, .2, "wood")
    for y in (-1.1, 1.1):
        k.beam((-3.1, y, 5.2), (3.1, y, 5.2), .22, .36, "wood"); k.beam((-2.4, y, 4.35), (2.4, y, 4.35), .16, .26, "wood")
        for s_ in (-1, 1): k.beam((s_ * 2.2, y, 3.8), (s_ * 4.9, y, 3.8), .18, .28, "wood"); k.lattice((s_ * 3.45, y, 3.3), 2.0, .55, 0, 8, 3, False)
        k.lattice((-1.5, y, 4.78), 1.3, .5, 0, 6, 3, False); k.lattice((1.5, y, 4.78), 1.3, .5, 0, 6, 3, False)
        for x in (-2.3, 2.3): brackets(k, x, y, 5.4, 0)
    k.box((0, -1.28, 4.75), (1.5, .1, .8), "woodDark"); k.box((0, -1.34, 4.75), (1.3, .04, .62), "gold")
    for sx in (-1, 1):
        k.box((sx * 3.45, 0, 1.6), (2.05, .22, 3.0), "plaster"); k.box((sx * 3.45, 0, .3), (2.1, .5, 1.0), "stone")
        for i in range(6): k.box((sx * 2.1 - .0, .45 + i * .33, 1.95), (.09, .31, 3.3), "wood", grain=2)
        for z in (.8, 1.95, 3.1): k.box((sx * 2.0, 1.3, z), (.09, 2.0, .14), "woodDark")
        k.roof((sx * 3.7, 0, 4.15), 3.6, 4.2, 1.0, 1.7, .4, 1.35); k.lantern((sx * 1.75, -1.15, 4.2), .4, 1.35)
        k.box((sx * 4.62, -1.38, 2.45), (.62, .02, 2.2), "cloth")
    k.roof((0, 0, 5.75), 7.4, 5.0, 1.9, 3.8, .75, 1.5)
    return k


def tower():
    k = Kit("tower"); B, T, H = 2.5, 1.75, 9.2
    leg = lambda z: B + (T - B) * z / H
    for sx in (-1, 1):
        for sy in (-1, 1): k.box((sx * B, sy * B, .05), (.9, .9, .9), "stone", taper=.85); k.cyl((sx * B, sy * B, .4), (sx * T, sy * T, H), .22, .17, "wood", 12)
    lv = [.9, 3.6, 6.3, H - .15]
    for i, z in enumerate(lv):
        q = leg(z)
        for s_ in (-1, 1): k.beam((-q, s_ * q, z), (q, s_ * q, z), .16, .2, "wood"); k.beam((s_ * q, -q, z), (s_ * q, q, z), .16, .2, "wood")
        if i < 3:
            z2, q2 = lv[i + 1], leg(lv[i + 1])
            for s_ in (-1, 1):
                for a in (-1, 1): k.beam((a * q, s_ * q, z), (-a * q2, s_ * q2, z2), .1, .12, "woodDark"); k.beam((s_ * q, a * q, z), (s_ * q2, -a * q2, z2), .1, .12, "woodDark")
    for i in range(16): k.box((-2.55 + i * .34, 0, H + .08), (.32, 5.3, .1), "wood", grain=1)
    for i in range(7): k.beam((-2.6 + i * .87, -2.65, H - .02), (-2.6 + i * .87, 2.65, H - .02), .12, .14, "woodDark")
    for a, b in (((-2.5, -2.5), (2.5, -2.5)), ((2.5, -2.5), (2.5, 2.5)), ((-2.5, 2.5), (2.5, 2.5)), ((-2.5, -2.5), (-2.5, 2.5))):
        k.rail((*a, H + .13), (*b, H + .13), 1.05)
        d = V(b) - V(a); rz = math.atan2(d.y, d.x); m = (V(a) + V(b)) / 2; k.box((m.x * 1.03, m.y * 1.03, H + .55), (4.9, .05, .72), "woodDark", rz)
    for sx in (-1, 1):
        for sy in (-1, 1): k.cyl((sx * 2.2, sy * 2.2, H + .1), (sx * 2.2, sy * 2.2, H + 3.0), .13, .12, "wood", 10); brackets(k, sx * 2.2, sy * 2.2, H + 2.75, 0)
    for s_ in (-1, 1): k.beam((-2.5, s_ * 2.2, H + 2.9), (2.5, s_ * 2.2, H + 2.9), .15, .2, "wood"); k.beam((s_ * 2.2, -2.5, H + 2.9), (s_ * 2.2, 2.5, H + 2.9), .15, .2, "wood")
    k.roof((0, 0, H + 3.05), 7.0, 7.0, 2.4, .8, .75); k.lantern((0, 0, H + 3.2), .7, 1.7)
    k.lathe((0, 0, H + 5.35), [(.2, 0), (.27, .15), (.12, .35), (.18, .5), (0, .95)], "gold", 10)
    for x in (-.32, .32): k.beam((x, -3.9, .0), (x, -2.62, H + 1.1), .09, .09, "wood")
    for i in range(27): t = (i + .5) / 28; k.beam((-.34, -3.9 + 1.28 * t, (H + 1.1) * t), (.34, -3.9 + 1.28 * t, (H + 1.1) * t), .055, .055, "wood")
    for sx in (-1, 1): k.box((sx * 2.3, -2.72, H - 1.6), (.7, .02, 2.6), "cloth")
    return k


def fence():
    k = Kit("fence"); L = 3.0; n = 13
    for i in range(n):
        x = -L / 2 + (i + .5) * L / n; r = random.uniform(.095, .12); h = random.uniform(2.25, 2.5); t = random.uniform(-.02, .02)
        k.cyl((x, 0, -.8), (x + t, random.uniform(-.02, .02), h), r, r * .92, "wood", 7, False); k.lathe((x + t, 0, h), [(r * .92, 0), (0, .24)], "wood", 7)
    for z in (.65, 1.75): k.beam((-L / 2, .15, z), (L / 2, .15, z), .09, .13, "woodDark")
    k.box((-L / 2, .02, .9), (.3, .34, 3.6), "wood"); k.box((-L / 2, .02, 2.76), (.4, .44, .12), "woodDark")
    return k


def well():
    k = Kit("well"); k.lathe((0, 0, 0), [(1.05, -.4), (1.05, .8), (1.12, .8), (1.12, .95), (.78, .95), (.78, -.3), (0, -.3)], "stone", 18)
    for x in (-1.15, 1.15): k.cyl((x, 0, 0), (x, 0, 2.7), .1, .09, "wood", 10)
    k.cyl((-1.3, 0, 1.9), (1.3, 0, 1.9), .09, .09, "wood", 10); k.cyl((0, 0, 1.9), (0, 0, 1.15), .015, .015, "thatch", 5); k.lathe((0, 0, .85), [(0, 0), (.15, .01), (.18, .3), (.16, .3), (.13, .04)], "woodDark", 10)
    k.beam((-1.4, 0, 2.7), (1.4, 0, 2.7), .12, .16, "woodDark"); k.roof((0, 0, 2.7), 3.6, 2.8, 1.0, 1.7, .25, 1.35, .24)
    k.box((0, 0, -.15), (4.2, 4.2, .4), "stone")
    return k


def post():
    k = Kit("lanternpost"); k.box((0, 0, .1), (.5, .5, .7), "stone", taper=.8); k.cyl((0, 0, .3), (0, 0, 3.1), .085, .07, "wood", 10)
    k.beam((0, .15, 2.95), (0, -.75, 2.95), .08, .1, "wood"); k.beam((0, 0, 2.45), (0, -.45, 2.92), .06, .06, "wood"); k.lantern((0, -.66, 2.92), .1, 1.3)
    k.roof((0, -.3, 3.05), 1.0, 1.5, .3, .4, .06, 1.2, .16)
    return k


def bridge(L=26.0, W=3.4):
    k = Kit("bridge"); n = 40; z = lambda t: 2.3 * math.sin(math.pi * t) ** 1.0
    P = [V((0, -L / 2 + L * i / n, z(i / n))) for i in range(n + 1)]
    for a, b in zip(P, P[1:]):
        k.beam(a, b, W, .12, "wood")
        for x in (-W / 2 + .15, 0, W / 2 - .15): k.beam(a + V((x, 0, -.24)), b + V((x, 0, -.24)), .24, .36, "woodDark")
    for sx in (-1, 1):
        for i in range(0, n + 1, 4):
            p = P[i] + V((sx * (W / 2 - .05), 0, 0)); k.box(p + V((0, 0, .5)), (.16, .16, 1.25), "wood"); k.lathe(p + V((0, 0, 1.12)), [(.09, 0), (.13, .08), (0, .24)], "gold", 8)
        for i in range(0, n, 4):
            for h in (1.0, .55): k.beam(P[i] + V((sx * (W / 2 - .05), 0, h)), P[i + 4] + V((sx * (W / 2 - .05), 0, h)), .08, .09, "wood")
        for y in (-5.2, 5.2): k.cyl((sx * 1.3, y, -5), (sx * 1.3, y, 1.55), .22, .2, "wood", 12)
    for y in (-5.2, 5.2): k.beam((-1.7, y, 1.45), (1.7, y, 1.45), .26, .3, "woodDark"); k.beam((-1.3, y, -2.6), (1.3, y, 1.0), .14, .16, "woodDark"); k.beam((1.3, y, -2.6), (-1.3, y, 1.0), .14, .16, "woodDark")
    for y in (-L / 2 - .4, L / 2 + .4): k.box((0, y, -1.3), (W + 1.2, 2.6, 2.6), "stone", taper=.97)
    return k


def pier():
    k = Kit("pier")
    for i in range(42): k.box((random.uniform(-.03, .03), i * .34, 0), (2.4, .31, .08), "wood", random.uniform(-.008, .008), grain=0)
    for i in range(24): k.box((0, 14.4 + (i - 10) * .0 + i * .2 - 0, 0) if False else (-2.3 + i * .2, 15.2, 0), (.19, 3.4, .08), "wood", grain=1)
    for x in (-1.0, 1.0): k.beam((x, -.2, -.14), (x, 16.6, -.14), .14, .2, "woodDark")
    for y in range(0, 17, 3):
        for x in (-1.15, 1.15): k.cyl((x, y, -5.5), (x, y, .55 if y % 2 else .9), .14, .13, "wood", 9)
    for x in (-2.2, 2.2):
        for y in (13.7, 16.7): k.cyl((x, y, -7), (x, y, .95), .14, .13, "wood", 9)
    # boat
    n, m = 14, 5; L = 5.2; prof = lambda t: (.72 * (1 - abs(2 * t - 1) ** 2.6) + .04, .42 * abs(2 * t - 1) ** 2.4)
    for i in range(n):
        for j in range(-m, m):
            q = []
            for a, b in ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)):
                w, l = prof(a / n); f = b / m; q.append(V((3.6 + w * math.sin(f * math.pi / 2), 9.5 + L * (a / n - .5), -.42 + l + .52 * (1 - math.cos(f * math.pi / 2)))))
            k.face(q, "woodDark", True); k.face([p + V((0, 0, .04)) for p in reversed(q)], "wood", True)
    for t in (.3, .55, .78): w, l = prof(t); k.box((3.6, 9.5 + L * (t - .5), l - .12), (w * 1.75, .24, .05), "wood")
    return k


for f in (pavilion, lambda: house("house_a", 8.4, 6.2, 1), lambda: house("house_b", 8.0, 6.4, 2), lambda: house("barn", 7.4, 6.0, 1, True, False), gate, tower, fence, well, post, bridge, pier): f().save()
