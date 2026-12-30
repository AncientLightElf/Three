"""Medieval town, wizard tower, portal, harbour and ships -> one GLB each.   usage: python medieval.py <outdir>"""
import math
import random
from kit import Kit, Matrix, V

random.seed(11)
TAU = math.tau
rot = lambda p, a: V((p[0] * math.cos(a) - p[1] * math.sin(a), p[0] * math.sin(a) + p[1] * math.cos(a), p[2]))


def gable(k, c, w, d, h, mat, over=.55, rz=0., thick=.16, sag=.10):
    """steep gabled roof, ridge along x, slightly sagging, with verge boards; returns nothing"""
    M = Matrix.Translation(c) @ Matrix.Rotation(rz, 4, "Z"); X, Y = w / 2 + over, d / 2 + over; n = 12; m = 5; sl = h / (d / 2)
    def p(i, j, s, up=0.): x = -X + 2 * X * i / n; t = j / m; y = Y * t; return M @ V((x, s * y, h - y * sl - sag * math.sin(math.pi * i / n) * (1 - t) + .22 * t * t * t + up + .015 * math.sin(i * 2.1 + j * 1.3)))
    L = math.hypot(Y, Y * sl)
    for s in (-1, 1):
        for i in range(n):
            for j in range(m):
                q = [(i, j), (i, j + 1), (i + 1, j + 1), (i + 1, j)]; q = q if s < 0 else q[::-1]
                k.face([p(a, b, s, thick) for a, b in q], mat, False, [(2 * X * a / n / 2, -L * b / m / 2) for a, b in q]); k.face([p(a, b, s) for a, b in q[::-1]], "woodDark")
            q = [(i, m), (i + 1, m)]; k.face([p(i, m, s, thick), p(i, m, s), p(i + 1, m, s), p(i + 1, m, s, thick)][::1 if s < 0 else -1], mat)
        for i in (0, n):
            for j in range(m): a, b = p(i, j, s, .02), p(i, j + 1, s, .02); k.beam(a, b, .10, .34, "woodDark")
    for i in range(n): k.cyl(p(i, 0, 1, thick), p(i + 1, 0, 1, thick), .15, .15, mat, 7, False)


def window(k, c, w, h, rz=0., shutters=True):
    M = Matrix.Translation(c) @ Matrix.Rotation(rz, 4, "Z"); P = lambda x, y, z: M @ V((x, y, z))
    k.face([P(-w / 2, -.05, -h / 2), P(w / 2, -.05, -h / 2), P(w / 2, -.05, h / 2), P(-w / 2, -.05, h / 2)], "paper", uvs=[(0, 0), (1, 0), (1, 1), (0, 1)])
    for x in (-w / 2, 0, w / 2): k.box(P(x, -.09, 0), (.09, .12, h + .1), "woodDark", rz)
    for z in (-h / 2, h / 2): k.box(P(0, -.10, z), (w + .22, .16, .10), "woodDark", rz)
    for i in range(1, 4): k.box(P(0, -.07, -h / 2 + h * i / 4), (w, .03, .03), "iron", rz)
    if shutters:
        for s in (-1, 1): k.box(P(s * (w / 2 + w * .27), -.09, 0), (w * .46, .05, h), "wood", rz, grain=2); k.box(P(s * (w / 2 + w * .27), -.13, h * .28), (w * .42, .03, .07), "woodDark", rz); k.box(P(s * (w / 2 + w * .27), -.13, -h * .28), (w * .42, .03, .07), "woodDark", rz)


def door(k, c, w, h, rz=0.):
    M = Matrix.Translation(c) @ Matrix.Rotation(rz, 4, "Z"); P = lambda x, y, z: M @ V((x, y, z)); n = 5
    for i in range(n): k.box(P(-w / 2 + (i + .5) * w / n, -.06, h / 2), (w / n - .015, .08, h), "wood", rz, grain=2)
    for z in (.22, .78): k.box(P(0, -.12, h * z), (w * .94, .04, .09), "iron", rz)
    for x in (-w / 2 - .1, w / 2 + .1): k.box(P(x, -.08, h / 2 + .05), (.2, .24, h + .1), "woodDark", rz)
    k.box(P(0, -.08, h + .14), (w + .5, .26, .22), "woodDark", rz); k.lathe(P(w * .32, -.14, h * .48), [(.06, -.03), (.06, .03), (0, .04)], "iron", 8)


def framed(k, x0, x1, y0, y1, z0, h, win=True, seed=0):
    """plaster box with exposed posts, rails and braces"""
    r = random.Random(seed); cx, cy, w, d = (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0; k.box((cx, cy, z0 + h / 2), (w, d, h), "plaster")
    for side, (L, off, rz) in enumerate(((w, d / 2, 0), (w, d / 2, math.pi), (d, w / 2, math.pi / 2), (d, w / 2, -math.pi / 2))):
        n = max(2, round(L / 1.7)); P = lambda u, z, o=.05: V((cx, cy, 0)) + rot((u, -off - o, z), rz)
        for i in range(n + 1): u = -L / 2 + L * i / n; k.beam(P(u, z0), P(u, z0 + h), .2, .2, "woodDark")
        for z in (z0 + .1, z0 + h * .42, z0 + h - .1): k.beam(P(-L / 2, z), P(L / 2, z), .17, .2, "woodDark")
        for i in range(n):
            a, b = -L / 2 + L * i / n, -L / 2 + L * (i + 1) / n; m = (a + b) / 2
            if win and (i % 2 == (n % 2 == 0 and side < 2) or n < 3) and r.random() < .85: window(k, P(m, z0 + h * .69, .02), min(1.0, (b - a) * .55), h * .40, rz, False)
            elif r.random() < .8: s = 1 if i < n / 2 else -1; k.beam(P(a if s > 0 else b, z0 + h * .44), P(b if s > 0 else a, z0 + h - .15), .14, .15, "woodDark")
            if r.random() < .5: k.beam(P(a, z0 + .15), P(b, z0 + h * .4), .13, .14, "woodDark"); (r.random() < .5) and k.beam(P(b, z0 + .15), P(a, z0 + h * .4), .13, .14, "woodDark")


def gable_wall(k, x, y0, y1, z, h, s):
    m = (y0 + y1) / 2; q = [V((x, y0, z)), V((x, y1, z)), V((x, m, z + h))]; k.face(q if s > 0 else q[::-1], "plaster"); o = s * .06
    k.beam((x + o, y0, z + .1), (x + o, y1, z + .1), .16, .2, "woodDark"); k.beam((x + o, m, z), (x + o, m, z + h - .2), .18, .18, "woodDark"); k.beam((x + o, m - (y1 - y0) * .26, z + h * .46), (x + o, m + (y1 - y0) * .26, z + h * .46), .15, .18, "woodDark")
    for t in (-1, 1): k.beam((x + o, m, z + .2), (x + o, m + t * (y1 - y0) * .24, z + h * .48), .13, .14, "woodDark")


def chimney(k, x, y, z0, z1, w=.95):
    k.box((x, y, (z0 + z1) / 2), (w, w, z1 - z0), "stone"); k.box((x, y, z1 + .06), (w + .22, w + .22, .16), "stone")
    for s in (-1, 1): k.cyl((x + s * .2, y, z1), (x + s * .2, y, z1 + .5), .14, .12, "roofRed", 8)


def cottage(name, w, d, floors, mat, seed):
    k = Kit(name); X, Y = w / 2, d / 2; H0, H = 2.7, 2.6
    k.box((0, 0, -.6), (w + .5, d + .5, 1.6), "stone"); k.box((0, 0, .2 + H0 / 2), (w, d, H0), "stone"); door(k, (-X * .35, -Y, .2), 1.15, 2.1); window(k, (X * .42, -Y, 1.75), 1.1, 1.1)
    k.steps((-X * .35, -Y - .1, .2), 1.6, 2)
    for y, rz in ((Y, math.pi),): window(k, (0, y, 1.75), 1.0, 1.0, rz)
    z = .2 + H0; j = .0
    for f in range(floors - 1):
        j += .38
        for i in range(round(w / .9) + 1): x = -X - j + .1 + (w + 2 * j - .2) * i / round(w / .9); k.beam((x, -Y - j - .12, z + .02), (x, Y + j + .12, z + .02), .16, .2, "woodDark")
        framed(k, -X - j, X + j, -Y - j, Y + j, z + .12, H, True, seed + f); z += H + .12
    h = (d + 2 * j) * .62; gable(k, (0, 0, z), w + 2 * j, d + 2 * j, h, mat, .55, 0, .3 if mat == "thatch" else .14)
    for s in (-1, 1): gable_wall(k, s * (X + j), -Y - j, Y + j, z, h, s); window(k, (s * (X + j + .03), 0, z + h * .26), .7, .8, s * math.pi / 2, False)
    chimney(k, X * .55, Y * .55, z, z + h + .9)
    if floors > 1:  # dormer
        zz = z + h * .28; k.box((-X * .3, -Y * .62 - j, zz + .45), (1.5, 1.9, 1.5), "plaster"); window(k, (-X * .3, -Y * .62 - j - .97, zz + .6), .9, .8, 0, False); gable(k, (-X * .3, -Y * .55 - j, zz + 1.15), 2.3, 1.5, .95, mat, .22, math.pi / 2, .1, 0)
    return k


def sword(k, p, L, a, M):
    q = lambda u, v, y=0.: M @ (V(p) + V((u * math.cos(a) - v * math.sin(a), y, u * math.sin(a) + v * math.cos(a))))
    k.face([q(0, -.09, -.06), q(L * .86, -.07, -.06), q(L, 0, -.06), q(L * .86, .07, -.06), q(0, .09, -.06)], "iron"); k.beam(q(-.02, -.34, -.07), q(-.02, .34, -.07), .09, .09, "gold"); k.beam(q(-.05, 0, -.07), q(-.5, 0, -.07), .08, .08, "woodDark"); k.box(q(-.54, 0, -.07), (.15, .1, .15), "gold")


def crest(k, c, s, rz=0.):
    """shield with two crossed swords, no lettering"""
    M = Matrix.Translation(c) @ Matrix.Rotation(rz, 4, "Z") @ Matrix.Scale(s, 4); O = [(-.6, .7), (0, .8), (.6, .7), (.6, 0), (.36, -.52), (0, -.86), (-.36, -.52), (-.6, 0)]
    for e, y, m in ((1.12, .0, "gold"), (1., -.04, "cloth")): k.face([M @ V((x * e, y, z * e)) for x, z in O[::-1]], m); k.face([M @ V((x * e, y + .06, z * e)) for x, z in O], "woodDark")
    sword(k, (-.55, -.04, -.62), 1.75, .86, M); sword(k, (.55, -.05, -.62), 1.75, math.pi - .86, M)


def banner(k, x, y, z, w=.9, L=3., rz=0.):
    M = Matrix.Translation((x, y, z)) @ Matrix.Rotation(rz, 4, "Z"); k.beam(M @ V((-w * .65, 0, 0)), M @ V((w * .65, 0, 0)), .06, .06, "gold"); n = 6
    P = lambda i, s: M @ V((s * w / 2, -.05 - .05 * math.sin(i * 1.3), -L * i / n))
    for i in range(n): k.face([P(i + 1, -1), P(i + 1, 1), P(i, 1), P(i, -1)], "cloth", True); k.face([P(i, -1), P(i, 1), P(i + 1, 1), P(i + 1, -1)], "cloth", True)
    k.face([P(n, -1), M @ V((0, -.05, -L - w * .5)), P(n, 1)], "gold")


def turret(k, x, y, z0, z1, r, mat="roof", n=16):
    k.lathe((x, y, 0), [(r * 1.1, z0), (r, z0 + 1), (r, z1 - .6), (r * 1.22, z1 - .1), (r * 1.22, z1 + .35)], "stone", n); k.lathe((x, y, 0), [(r * 1.55, z1 + .2), (r * 1.18, z1 + r * 1.1), (r * .55, z1 + r * 2.7), (0, z1 + r * 4.6)], mat, n); k.lathe((x, y, 0), [(0, z1 + .15), (r * 1.55, z1 + .2)], "woodDark", n); k.lathe((x, y, z1 + r * 4.5), [(.09, 0), (.16, .2), (.05, .4), (0, 1.4)], "gold", 8)
    for i in range(4): a = i * TAU / 4 + .4; window(k, (x + math.cos(a) * r, y + math.sin(a) * r, z1 - 1.7), .6, 1.1, a + math.pi / 2, False)


def guild():
    k = Kit("guild"); X, Y = 9.5, 6.; H0 = 4.2
    k.box((0, 0, -.7), (20.4, 13.4, 2.), "stone"); k.box((0, 0, .3 + H0 / 2), (2 * X, 2 * Y, H0), "stone"); k.box((0, 0, .3 + H0), (2 * X + .3, 2 * Y + .3, .3), "stone")
    for x in (-X, -5.2, 5.2, X): k.box((x, -Y - .1, 1.9), (.9, .8, 4.2), "stone", taper=.86)
    for x in (-7.3, 7.3, ): window(k, (x, -Y, 2.5), 1.7, 2.0)
    for x in (-6.5, -2.2, 2.2, 6.5): window(k, (x, Y, 2.5), 1.4, 1.8, math.pi)
    # porch bay with grand doors
    k.box((0, -Y - 1.4, .3 + H0 / 2 + .2), (6.4, 3.2, H0 + .4), "stone"); [door(k, (s * .92, -Y - 3.0, .3), 1.75, 3.1) for s in (-1, 1)]; k.steps((0, -Y - 3.0, .3), 5., 4)
    z = .3 + H0 + .15; framed(k, -X - .5, X + .5, -Y - .5, Y + .5, z, 3., True, 3); framed(k, -3.7, 3.7, -Y - 3.7, -Y, z + .25, 3.1, True, 8)
    z2 = z + 3.0; framed(k, -X - .8, X + .8, -Y - .8, Y + .8, z2 + .1, 2.7, True, 5); z3 = z2 + 2.8; h = 8.; gable(k, (0, 0, z3), 2 * X + 1.6, 2 * Y + 1.6, h, "roofRed", .7)
    for s in (-1, 1): gable_wall(k, s * (X + .8), -Y - .8, Y + .8, z3, h, s); window(k, (s * (X + .84), 0, z3 + 2.4), 1.1, 1.3, s * math.pi / 2, False)
    zp = z + 3.35; hp = 6.2; gable(k, (0, -Y - 1.0, zp), 6.6, 7.4, hp, "roofRed", .5, math.pi / 2)
    q = [V((-3.7, -Y - 3.72, zp)), V((3.7, -Y - 3.72, zp)), V((0, -Y - 3.72, zp + hp))]; k.face(q, "plaster")
    for a, b in (((-3.7, .1), (3.7, .1)), ((0, 0), (0, hp - .3)), ((-1.9, hp * .46), (1.9, hp * .46)), ((-3.2, .3), (-1.5, hp * .5)), ((3.2, .3), (1.5, hp * .5))): k.beam((a[0], -Y - 3.8, zp + a[1]), (b[0], -Y - 3.8, zp + b[1]), .16, .2, "woodDark")
    crest(k, (0, -Y - 3.98, zp + 1.9), 1.25)
    for x in (-X * .62, X * .62): banner(k, x, -Y - .98, z3 - .3, 1.1, 3.6)
    for x in (-3., 3.): k.lantern((x * .8, -Y - 3.35, 4.3), .25, 1.4)
    turret(k, X + .6, -Y - .4, -1.2, 15.5, 2.0, "roofRed"); turret(k, -X - .4, Y + .2, -1.2, 11.5, 1.6, "roofRed"); chimney(k, -5, 2.4, z3 + 2, z3 + h + 1.4, 1.3); chimney(k, 5.5, 2.4, z3 + 2, z3 + h + 1., 1.1)
    k.beam((3.6, -Y - 4.4, 5.2), (3.6, -Y - 5.6, 5.2), .1, .1, "iron"); crest(k, (3.6, -Y - 5.1, 4.45), .55, math.pi / 2)
    return k


def wizard():
    """~118 m tower; an outer stair climbs one and a half turns to the first gallery"""
    k = Kit("wizard_tower"); n = 24; R = lambda z: 6.6 + 3.2 * max(0, 1 - z / 14) ** 2 - .018 * z; prof = [(R(z), z) for z in (-3, 0, 1.5, 3, 5, 8, 12, 17, 22, 28, 34, 40, 46, 52, 58, 64, 70, 76)]
    k.lathe((0, 0, 0), prof, "stone", n)
    for z in (15, 34, 50, 64): k.lathe((0, 0, z), [(R(z), -.5), (R(z) + .45, -.2), (R(z) + .45, .3), (R(z), .6)], "stone", n)
    for i in range(8):  # ribs, slightly twisted
        pr = None
        for j in range(20): z = j / 19 * 74; a = i * TAU / 8 + z * .010; p = V((math.cos(a) * (R(z) + .12), math.sin(a) * (R(z) + .12), z)); pr and k.beam(pr, p, .7 - .015 * j, .55, "stone"); pr = p
    door(k, (0, -R(1.8) - .12, 0), 2.1, 3.4); k.box((0, -R(1) - .1, 1.9), (3.6, 1.6, 4.6), "stone", taper=.9); door(k, (0, -R(1) - .95, 0), 2.1, 3.3); k.steps((0, -R(0) - .8, .0), 4.2, 4)
    for i in range(34): z = 19 + i * 1.62; a = i * 1.15 + .6; window(k, (math.cos(a) * (R(z) + .02), math.sin(a) * (R(z) + .02), z), .9, 1.9, a + math.pi / 2, False)
    # stair
    N, Z1 = 132, 26.; a0, a1 = -math.pi / 2 + .42, -math.pi / 2 + .42 + TAU * 1.18
    for i in range(N):
        z = Z1 * (i + 1) / N; a = a0 + (a1 - a0) * i / N; da = (a1 - a0) / N * .56; ri, ro = R(z) - .3, max(R(z) + 2.1, 9.0 if z < 10 else 0)
        P = lambda r, t, y: V((math.cos(t) * r, math.sin(t) * r, y)); A = [P(ri, a - da, z), P(ro, a - da, z), P(ro, a + da, z), P(ri, a + da, z)]; B = [V((p.x, p.y, p.z - .55)) for p in A]
        k.face(A, "stone"); k.face(B[::-1], "stone"); k.face([B[1], B[2], A[2], A[1]], "stone"); k.face([B[0], B[1], A[1], A[0]], "stone")
        if i % 6 == 3: k.beam(P(ri, a, z - 2.6), P(ro - .3, a, z - .5), .3, .4, "stone")
        if i % 3 == 0: k.box(P(ro - .14, a, z + .55), (.12, .12, 1.1), "iron", a)
        if i: pz = Z1 * i / N; pa = a0 + (a1 - a0) * (i - 1) / N; po = max(R(pz) + 2.1, 9.0 if pz < 10 else 0); k.beam(P(po - .14, pa, pz + 1.08), P(ro - .14, a, z + 1.08), .1, .08, "iron")
    def gallery(z, o, gap=None):
        r = R(z); k.lathe((0, 0, z), [(r, -2.4), (r + o * .5, -1.3), (r + o, -.5), (r + o, 0), (r - .2, 0)], "stone", n); m = 48
        for i in range(m):
            a = i * TAU / m
            if gap and abs((a - gap + math.pi) % TAU - math.pi) < .30: continue
            p = V((math.cos(a) * (r + o - .2), math.sin(a) * (r + o - .2), z)); k.box(p + V((0, 0, .55)), (.42, .5, 1.1), "stone", a)
            i % 2 or k.box(p + V((0, 0, 1.25)), (.42, .75, .4), "stone", a)
    gallery(26., 3.4, a1 + .02); gallery(58., 2.2)
    # flared head
    rh = R(74); k.lathe((0, 0, 0), [(rh, 70), (rh + .6, 73), (rh + 2.2, 76), (rh + 3.4, 77.5), (rh + 3.4, 79), (rh + 2.4, 79), (rh + 2.4, 87), (rh + 3.6, 88.4), (rh + 3.6, 89.6)], "stone", n)
    for i in range(12): a = i * TAU / 12 + .13; window(k, (math.cos(a) * (rh + 2.42), math.sin(a) * (rh + 2.42), 83), 1.5, 5.2, a + math.pi / 2, False)
    k.lathe((0, 0, 0), [(rh + 5.0, 89.2), (rh + 3.2, 92), (rh + .6, 98), (rh - 2.0, 105), (1.6, 113), (.35, 121), (0, 126)], "roof", n); k.lathe((0, 0, 0), [(0, 89), (rh + 5., 89.2)], "woodDark", n)
    for z, r in ((92.2, rh + 3.2), (105, rh - 1.95)): k.lathe((0, 0, z), [(r + .05, -.2), (r + .2, 0), (r + .0, .25)], "gold", n)
    k.lathe((0, 0, 125), [(.3, 0), (.5, .7), (.15, 1.4), (.35, 2.), (0, 4.4)], "gold", 10)
    for i in range(3):
        a = i * TAU / 3 + .5; r = rh + 3.2; x, y = math.cos(a) * r, math.sin(a) * r; z0 = 66 + i * 3; k.lathe((x, y, 0), [(0, z0 - 6), (1.1, z0 - 2), (1.9, z0 + 1.), (1.9, z0 + 1.2)], "stone", 14); turret(k, x, y, z0, z0 + 11 + i * 3, 1.75)
    for i in range(3): a = i * TAU / 3 + 1.6; z = 38 + i * 6; r = R(z) + 1.0; x, y = math.cos(a) * r, math.sin(a) * r; k.lathe((x, y, 0), [(0, z - 4), (.8, z - 1.5), (1.4, z)], "stone", 12); turret(k, x, y, z - .5, z + 7, 1.35)
    for i in range(4): a = -math.pi / 2 + (i - 1.5) * .34; banner(k, math.cos(a) * (R(24) + 3.55), math.sin(a) * (R(24) + 3.55), 25.4, 1.1, 5., a + math.pi / 2)
    return k


def portal():
    k = Kit("portal"); R0 = 2.5; n = 26
    k.lathe((0, 0, 0), [(4.4, -1.4), (4.4, .16), (4.1, .16), (4.1, .32), (3.8, .32), (3.8, .46), (0, .46)], "stone", 28); c = V((0, 0, 3.15))
    for i in range(n):
        a = i * TAU / n; r = R0 + .34; p = c + V((math.cos(a) * r, 0, math.sin(a) * r)); M = Matrix.Rotation(-a, 4, "Y")
        k.box(p, (.78 + .10 * (i % 2), .92 + .14 * (i % 2), TAU * r / n * .97), "stone", 0, M)
        if i % 2: k.box(c + V((math.cos(a) * r, -.56, math.sin(a) * r)), (.2, .07, .34), "glow", 0, M); k.box(c + V((math.cos(a) * r, .56, math.sin(a) * r)), (.2, .07, .34), "glow", 0, M)
    for s in (-1, 1):
        k.box((s * 3.1, 0, .9), (1.1, 1.5, 1.3), "stone", taper=.8)
        for t in (-1, 1): x, y = s * 3.35, t * 2.2; k.box((x, y, .7), (.75, .75, .9), "stone", taper=.8); k.lathe((x, y, 1.15), [(.0, 0), (.2, .25), (.24, .6), (.0, 1.35)], "glow", 6)
    for r in (3.3, 2.1): k.lathe((0, 0, .465), [(r, 0), (r + .1, .006), (r + .2, 0)], "gold", 40)
    k.steps((0, -4.0, .32), 3.4, 2, .16); k.steps((0, 4.0, .32), 3.4, 2, .16, .34, math.pi)
    return k


def wall():
    k = Kit("wall"); L = 6.; k.box((0, 0, 1.6), (L + .1, 1.7, 5.6), "stone", taper=.98); k.box((0, .0, 4.45), (L + .1, 2.3, .3), "stone"); k.box((0, -.95, 5.0), (L + .1, .42, .9), "stone")
    for i in range(3): k.box((-L / 2 + (i + .5) * L / 3, -.95, 5.85), (1.15, .42, .9), "stone")
    k.box((-L / 2, -.95, 1.4), (1.1, .7, 5.2), "stone", taper=.8)
    return k


def gatehouse():
    k = Kit("gatehouse")
    for s in (-1, 1): turret(k, s * 5., 0, -1.5, 10.5, 2.3, "roof"); k.box((s * 2.85, 0, 2.6), (1.5, 4.2, 6.6), "stone")
    k.box((0, 0, 7.6), (7.2, 4.2, 3.6), "stone"); m = 7
    for i in range(m):  # arch voussoirs
        a = math.pi * (i + .5) / m; k.box((math.cos(a) * 2.35, 0, 4.0 + math.sin(a) * 1.9), (.7, 4.5, 1.1), "stone", 0, Matrix.Rotation(-a, 4, "Y"))
    for s in (-1, 1):
        for i in range(5): k.box((s * (-2.8 + i * 1.4), 0, 9.75), (.8, 4.4, .8), "stone")
        k.box((s * 2.05, 1.0 + .9, 2.2), (.12, 2.0, 4.0), "wood", grain=2)
        for z in (.9, 2.3, 3.5): k.box((s * 1.97, 1.9, z), (.05, 1.9, .14), "iron")
    for i in range(9): k.box((-1.8 + i * .45, -1.2, 5.2), (.09, .09, 1.5), "iron")
    crest(k, (0, -2.2, 7.5), 1.1); banner(k, -2.6, -2.2, 8.9, .9, 3.); banner(k, 2.6, -2.2, 8.9, .9, 3.); k.lantern((-1.6, -2.3, 5.8), .3, 1.4); k.lantern((1.6, -2.3, 5.8), .3, 1.4)
    return k


def fountain():
    k = Kit("fountain"); k.lathe((0, 0, 0), [(4.2, -.5), (4.2, .25), (3.7, .25), (3.7, .95), (3.95, .95), (3.95, 1.12), (3.35, 1.12), (3.35, .3), (0, .3)], "stone", 28); k.lathe((0, 0, .3), [(.75, 0), (.5, .4), (.42, 1.5), (.7, 1.8), (1.9, 2.15), (1.95, 2.32), (1.7, 2.3), (.3, 2.0), (.24, 3.0), (.45, 3.15), (.9, 3.4), (.9, 3.5), (0, 3.35)], "stone", 24); k.lathe((0, 0, 3.6), [(.0, 0), (.26, .3), (.3, .7), (0, 1.6)], "glow", 6)
    return k


def stall():
    k = Kit("stall")
    for x in (-1.6, 1.6):
        for y, h in ((-1.1, 2.35), (1.1, 2.9)): k.cyl((x, y, -.2), (x, y, h), .07, .06, "wood", 8)
    k.box((0, -.7, .9), (3.3, .95, .08), "wood", grain=0); k.box((0, -1.1, .5), (3.2, .06, .8), "wood", grain=0); n = 8
    for i in range(n):
        a, b = -1.95 + 3.9 * i / n, -1.95 + 3.9 * (i + 1) / n; mt = "canvas" if i % 2 else "cloth"; q = [V((a, -1.75, 2.18)), V((b, -1.75, 2.18)), V((b, 1.35, 2.98)), V((a, 1.35, 2.98))]; k.face(q, mt); k.face(q[::-1], mt); q = [V((a, -1.75, 1.86)), V((b, -1.75, 1.86)), V((b, -1.75, 2.18)), V((a, -1.75, 2.18))]; k.face(q, mt); k.face(q[::-1], mt)
    for i in range(4): x = -1.2 + i * .8; k.box((x, -.7, 1.02), (.6, .6, .2), "woodDark"); [k.lathe((x + random.uniform(-.2, .2), -.7 + random.uniform(-.2, .2), 1.14), [(0, 0), (.08, .06), (.07, .13), (0, .16)], random.choice(["roofRed", "gold", "cloth"]), 7) for _ in range(9)]
    barrel(k, 2.1, .7); crate(k, -2.1, .6, .4)
    return k


def barrel(k, x, y, z=0., s=1.): k.lathe((x, y, z), [(0, 0), (.30 * s, 0), (.38 * s, .28 * s), (.40 * s, .5 * s), (.38 * s, .72 * s), (.30 * s, 1. * s), (.27 * s, .96 * s), (0, .95 * s)], "wood", 14); [k.lathe((x, y, z + h * s), [(r * s, -.03), (r * s + .012, 0), (r * s, .03)], "iron", 14) for h, r in ((.16, .352), (.84, .352))]
def crate(k, x, y, rz=0., s=.8, z=0.):
    k.box((x, y, z + s / 2), (s, s, s), "wood", rz); 
    for a in (-1, 1):
        for b in (-1, 1): p = rot((a * s / 2, b * s / 2, z + s / 2), rz); k.box((x + p.x, y + p.y, p.z), (.09, .09, s + .04), "woodDark", rz)
        for zz in (.04, s - .04):
            p = rot((0, a * s / 2, z + zz), rz); k.box((x + p.x, y + p.y, p.z), (s, .09, .09), "woodDark", rz); p = rot((a * s / 2, 0, z + zz), rz); k.box((x + p.x, y + p.y, p.z), (.09, s, .09), "woodDark", rz)


def cargo():
    k = Kit("cargo"); [barrel(k, *p) for p in ((0, 0), (.85, .1), (.4, .75), (3.2, -.4))]; barrel(k, .42, .28, 1.); crate(k, 2.1, .3, .2, 1.); crate(k, 2.0, .35, .5, .7, 1.); crate(k, -1.2, .4, -.3, .9)
    for i in range(9): k.lathe((-1.1 + .1 * math.cos(i), -.9, .06 * i), [(.42 - .015 * i, 0), (.48 - .015 * i, .03), (.42 - .015 * i, .06)], "thatch", 14)
    return k


def hull(k, L, W, H, sheer, bow, deck=None, m=8, n=26, mat="woodDark", full=.55):
    """carvel hull, bow at -y"""
    def pt(i, j, o=0.):
        t = i / n; f = abs(j) / m; e = max(0, min(1, (1 - abs(2 * t - 1.06) ** (2.4 if t < .53 else 3.4)))) ** .7; w = (W / 2 - o) * (e * .96 + .04); a = f * math.pi / 2; rise = sheer * (abs(2 * t - 1) ** 2.4)
        y = L * (t - .5) - bow * (1 - t) ** 5 * f * 1.2; return V(((1 if j > 0 else -1) * w * math.sin(a) ** full, y, -H * .55 + rise * (.25 + .75 * f) + H * (1 - math.cos(a)) ** .8 + o))
    for i in range(n):
        for j in range(-m, m):
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]; uv = [(p[1] * .32, p[0] / n * L * .5) for p in q]; k.face([pt(*p) for p in q], mat, True, uv); k.face([pt(*p, .07) for p in q[::-1]], "wood", True, uv[::-1])
        for s in (-1, 1): k.beam(pt(i, s * m) + V((0, 0, .03)), pt(i + 1, s * m) + V((0, 0, .03)), .15, .11, "wood"); k.beam(pt(i, s * m * .72), pt(i + 1, s * m * .72), .06, .10, "wood")
        if deck is not None:
            a, b = pt(i, m), pt(i + 1, m); a2, b2 = pt(i, -m), pt(i + 1, -m); z = V((0, 0, -deck)); k.face([p + z for p in (a2, a, b, b2)], "wood", uvs=[(p.x * .5, p.y * .5) for p in (a2, a, b, b2)])
    for a, b in (((0, m), (0, -m)), ((n, -m), (n, m))): pass
    k.beam(pt(0, 0), pt(0, m) + V((0, -.05, .55)), .16, .24, "wood"); k.beam(pt(n, 0), pt(n, m) + V((0, .05, .3)), .16, .24, "wood"); return pt


def sail(k, y, z0, h, w, belly=.9, top=.8, rz=0.):
    n = 10; P = lambda u, v: V((0, y, 0)) + rot(((u - .5) * w * (1 + (top - 1) * v), belly * -math.sin(math.pi * u) * math.sin(math.pi * (.15 + .8 * v)), z0 + h * v + .12 * math.sin(math.pi * u) * (1 - v)), rz)
    for i in range(n):
        for j in range(n): q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]; p = [P(a / n, b / n) for a, b in q]; uv = [(a / n * w / 2, b / n * h / 2) for a, b in q]; k.face(p, "canvas", True, uv); k.face(p[::-1], "canvas", True, uv[::-1])
    k.cyl(P(-.03, 1) + V((0, 0, .06)), P(1.03, 1) + V((0, 0, .06)), .09, .09, "wood", 8); return P


def fishing():
    k = Kit("fishing_boat"); pt = hull(k, 9.5, 3.0, 1.5, .85, .5, .42); k.cyl((0, -.8, 0), (0, -.8, 7.6), .13, .08, "wood", 10); sail(k, -.9, 1.9, 4.9, 4.2, .7, .72, .25); k.lathe((0, -.8, 7.5), [(.08, 0), (.14, .1), (0, .3)], "gold", 8)
    for s in (-1, 1): k.cyl((0, -.8, 7.2), (s * 1.35, .9, .8), .02, .02, "thatch", 4, False)
    k.box((0, 2.5, 1.25), (1.7, 1.9, 1.5), "wood", grain=1); gable(k, (0, 2.5, 2.0), 1.9, 2.1, .55, "thatch", .2, math.pi / 2, .1, 0); k.lantern((0, 1.35, 2.15), .1, .9); barrel(k, .7, -2.2, .35, .7); crate(k, -.6, .7, .3, .55, .35)
    for i in range(7): k.lathe((.5, .55, .4 + i * .05), [(.5 - .03 * i, 0), (.55 - .03 * i, .025), (.5 - .03 * i, .05)], "thatch", 12)
    return k


def rowboat():
    k = Kit("rowboat"); hull(k, 4.6, 1.5, .8, .32, .25)
    for y in (-.9, .3, 1.4): k.box((0, y, .02), (1.3 - abs(y) * .15, .26, .05), "wood")
    for s in (-1, 1): k.cyl((s * .2, .2, .25), (s * 1.9, -.5, .12), .03, .03, "wood", 6); k.box((s * 2.05, -.56, .11), (.5, .15, .03), "wood", s * -.4)
    return k


def cog():
    """two-masted trading ship"""
    k = Kit("ship"); hull(k, 27., 8., 5.2, 2.6, 2.2, 1.05, 9, 34, "woodDark", .5)
    for y0, y1, z, h in ((7.6, 13.2, 3.3, 2.4), (-13.4, -9.0, 3.3, 1.5)):
        w = 5.4 if y0 > 0 else 3.8; k.box((0, (y0 + y1) / 2, z + h / 2 - .4), (w, y1 - y0, h), "wood", grain=1); k.box((0, (y0 + y1) / 2, z + h - .35), (w + .4, y1 - y0 + .4, .16), "woodDark"); zz = z + h - .27
        for a, b in (((-w / 2, y0), (w / 2, y0)), ((-w / 2, y1), (w / 2, y1)), ((-w / 2, y0), (-w / 2, y1)), ((w / 2, y0), (w / 2, y1))): k.rail((*a, zz), (*b, zz), .85, 1.4)
        if y0 > 0: [window(k, (x, y1 + .02, z + .8), .9, .9, math.pi, False) for x in (-1.6, 0, 1.6)]; door(k, (0, y0, z - .35), 1.0, 1.9)
    for y, H, s in ((-3.6, 22., 1.), (5.6, 17.5, .78)):
        k.cyl((0, y, 0), (0, y, H), .34 * s, .16 * s, "wood", 12); sail(k, y - .35, 5.2 + (s < 1) * 1.6, 8.2 * s, 10.5 * s, 1.7, .86); sail(k, y - .3, 5.6 + (s < 1) * 1.6 + 8.4 * s, 4.6 * s, 8.6 * s, 1.1, .72); k.lathe((0, y, H * .86), [(.3, -.5), (.75, 0), (.8, .7), (.7, .7), (.65, .05), (0, 0)], "wood", 12)
        for sx in (-1, 1):
            for d in (-1.2, 0, 1.2): k.cyl((0, y, H * .86), (sx * 3.7, y + d + 1., 2.5), .03, .03, "thatch", 4, False)
        q = [V((0, y, H - .1)), V((0, y + 2.6, H - .45)), V((0, y, H - .9))]; k.face(q, "cloth"); k.face(q[::-1], "cloth")
    k.cyl((0, -13., 4.6), (0, -19., 7.4), .22, .1, "wood", 10); k.cyl((0, -18.6, 7.2), (0, -3.6, 18.8), .03, .03, "thatch", 4, False); k.cyl((0, -3.6, 21), (0, 5.6, 16.5), .03, .03, "thatch", 4, False)
    k.lantern((0, 13.6, 7.4), .15, 1.8); [barrel(k, x, y, 1.9, 1.) for x, y in ((1.6, 1.), (2.4, 1.3), (-2., -6.))]; crate(k, -1.5, 2., .3, 1.2, 1.85)
    return k


def dock():
    """10 m module of the timber quay: walk along +y, deck top at z = 0"""
    k = Kit("dock")
    for i in range(30): k.box((random.uniform(-.03, .03), -5 + (i + .5) / 3, -.05), (4., .315, .1), "wood", random.uniform(-.006, .006), grain=0)
    for x in (-1.6, 0, 1.6): k.beam((x, -5, -.22), (x, 5, -.22), .2, .26, "woodDark")
    for y in (-4.4, 0, 4.4):
        for x in (-1.9, 1.9): k.cyl((x, y, -8), (x, y, .95 if y else .5), .19, .17, "wood", 10); k.lathe((x, y, .95 if y else .5), [(.17, 0), (.21, .05), (0, .16)], "iron", 10)
        k.beam((-2.1, y, -.45), (2.1, y, -.45), .22, .26, "woodDark"); k.beam((-1.9, y, -2.6), (1.9, y, -.6), .12, .16, "woodDark")
    return k


def tavern(): return cottage("med_c", 10.5, 7.4, 3, "roofRed", 31)


for f in (lambda: cottage("med_a", 7.6, 6.0, 2, "roofRed", 21), lambda: cottage("med_b", 6.8, 5.8, 1, "thatch", 25), tavern, guild, wizard, portal, wall, gatehouse, fountain, stall, cargo, fishing, rowboat, cog, dock): f().save()
