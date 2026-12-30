"""Qingyun Peak buildings: hexagonal pavilion, stone arch bridge, stone lantern, stele, tea table, planted sword.
usage: python qingyun_props.py <outdir>"""
import math
from kit import Kit, V  # loads bpy, which provides mathutils
from mathutils import Matrix

T = math.tau


def hexroof(k, z, R, h, lift=.62, curve=1.7, n=6, rows=11, nv=9):
    """pointed roof with concave slopes and corners that sweep up"""
    a0 = T / n / 2; c = [V((math.cos(a0 + i * T / n), math.sin(a0 + i * T / n), 0)) for i in range(n)]
    def pt(i, u, v, b=0.):
        p = c[i].lerp(c[(i + 1) % n], (u + 1) / 2) * (.10 + (R - .10) * v); p.z = z + h * (1 - v) ** curve + lift * abs(u) ** 4 * v ** 2.6 + b; return p
    L = math.hypot(R, h)
    for i in range(n):
        sub = 4; m = rows * sub
        for a in range(m):
            for j in range(nv):
                q = []
                for x, y in ((a, j), (a, j + 1), (a + 1, j + 1), (a + 1, j)): u = -1 + 2 * x / m; v = y / nv; q.append((pt(i, u, v, .06 * abs(math.sin(math.pi * x / sub)) - .01), (u * R * .5 / 1.1, v * L / 1.1)))
                k.face([p for p, _ in q], "roof", True, [t for _, t in q])
        for a in range(8):
            u0, u1 = -1 + a / 4, -1 + (a + 1) / 4
            for v0 in (.1, .4, .7): k.face([pt(i, u, v) - V((0, 0, .13)) for u, v in ((u0, v0), (u1, v0), (u1, v0 + .3), (u0, v0 + .3))], "woodDark")
            k.face([pt(i, u0, 1, .05), pt(i, u0, 1) - V((0, 0, .13)), pt(i, u1, 1) - V((0, 0, .13)), pt(i, u1, 1, .05)], "woodDark")
        for a in range(7): u = -1 + 2 * a / 6; k.beam(pt(i, u, .45) - V((0, 0, .2)), pt(i, u, .98) - V((0, 0, .19)), .07, .10, "woodDark")
        pr = None
        for j in range(10):
            p = pt(i, -1, j / 9) + V((0, 0, .10))
            if pr: k.cyl(pr, p, .10, .10, "roof", 7, False)
            pr = p
        tip = pr + (pr - pt(i, -1, .9)).normalized() * .35 + V((0, 0, .22)); k.cyl(pr, tip, .09, .035, "gold", 7); k.lantern(pr - V((0, 0, .12)), .28, .8)
    k.lathe((0, 0, z + h - .06), [(.34, 0), (.38, .12), (.20, .26), (.16, .40), (.30, .58), (.34, .76), (.22, .98), (.07, 1.12), (.05, 1.45), (0, 1.75)], "gold", 14)


def pavilion():
    k = Kit("qingyun_pavilion"); n = 6; a0 = T / 12; R = 2.95; C = [V((math.cos(a0 + i * T / n), math.sin(a0 + i * T / n), 0)) for i in range(n)]
    for r, z0, z1 in ((4.3, -.9, .16), (3.75, .16, .42)): k.lathe((0, 0, 0), [(r, z0), (r, z1 - .06), (r - .06, z1), (0, z1)], "stone", 24)
    for p in C:
        q = p * R; k.lathe(q, [(.27, .42), (.29, .50), (.21, .62), (.19, .68)], "stone", 12); k.cyl(q + V((0, 0, .62)), q + V((0, 0, 3.55)), .155, .14, "wood", 12)
    for i in range(n):
        a, b = C[i] * R, C[(i + 1) % n] * R
        for z, w, h, m in ((3.42, .20, .26, "wood"), (3.02, .11, .14, "wood"), (3.68, .24, .16, "woodDark")): k.beam(a + V((0, 0, z)), b + V((0, 0, z)), w, h, m)
        d = (b - a); rz = math.atan2(d.y, d.x)
        for j in range(1, 12): k.box(a + d * j / 12 + V((0, 0, 3.21)), (.035, .035, .30), "woodDark", rz)
        for t in (0, 1):                                                  # carved corner brackets
            for j in range(4): k.beam((a if not t else b) + (d if not t else -d).normalized() * (.10 + .16 * j) + V((0, 0, 2.95)), (a if not t else b) + (d if not t else -d).normalized() * .14 + V((0, 0, 2.86 - .17 * (4 - j) + .1)), .035, .035, "gold")
        for j in range(5): p = a + d * j / 4; o = V((p.x, p.y, 0)).normalized(); k.box(p + V((0, 0, 3.84)), (.20, .34, .12), "gold" if j % 2 else "wood", math.atan2(o.y, o.x) + T / 4); k.beam(p + V((0, 0, 3.92)), p + o * .75 + V((0, 0, 3.98)), .09, .11, "wood")
        if i != 4 and i != 3: k.rail(a + V((0, 0, .42)), b + V((0, 0, .42)), .82, 1.5); k.beam(a * .93 + V((0, 0, .86)), b * .93 + V((0, 0, .86)), .42, .07, "wood")
    hexroof(k, 3.92, 4.75, 2.55); k.lathe((0, 0, .42), [(.34, 0), (.20, .12), (.16, .40), (.52, .52), (.55, .60), (0, .60)], "stone", 14)
    k.lathe((0, 0, 1.02), [(.10, 0), (.16, .06), (.13, .17), (.05, .20), (0, .24)], "gold", 10)
    for i in range(4): a = i * T / 4 + .4; k.lathe((math.cos(a) * 1.12, math.sin(a) * 1.12, .42), [(.17, 0), (.24, .16), (.24, .26), (.18, .42), (0, .42)], "stone", 10)
    k.lantern((0, 0, 3.75), .5, 1.5); k.save()


def bridge():
    """arched, spans 13 m along x"""
    k = Kit("qingyun_bridge"); L, w, n = 13.4, 1.45, 26; top = lambda x: 1.95 * (1 - (2 * x / L) ** 2) + .06; arch = lambda x: -1.9 + 3.35 * math.sqrt(max(0, 1 - (x / 3.9) ** 2)) if abs(x) < 3.9 else -1.9
    E = L / 2 + .5; X = [-E + 2 * E * i / n for i in range(n + 1)]
    for a, b in zip(X, X[1:]):
        m = (a + b) / 2; k.beam((a - .01, 0, top(a) - .11), (b + .01, 0, top(b) - .11), 2 * w + .24, .22, "stone"); d0, d1 = top(a) - .15, top(b) - .15
        for s in (-1, 1): q = [V((a, s * w, arch(a))), V((b, s * w, arch(b))), V((b, s * w, d1)), V((a, s * w, d0))]; k.face(q if s < 0 else q[::-1], "stone")
        if abs(m) < 3.9: k.face([V((a, -w, arch(a))), V((a, w, arch(a))), V((b, w, arch(b))), V((b, -w, arch(b)))], "stone")
    for i in range(15):                                                   # voussoirs
        t = math.pi * (i + .5) / 15; p = V((math.cos(t) * 4.05, 0, -1.9 + math.sin(t) * 3.5))
        for s in (-1, 1): k.box(p + V((0, s * (w + .03), 0)), (.80, .16, .36), "stone", 0, Matrix.Rotation(math.pi / 2 - t, 4, "Y"))
    for s in (-1, 1):
        P = [-L / 2 + .3 + (L - .6) * i / 8 for i in range(9)]
        for i, x in enumerate(P):
            z = top(x); k.box((x, s * (w - .02), z + .46), (.24, .24, .96), "stone"); k.lathe((x, s * (w - .02), z + .94), [(.13, 0), (.17, .07), (.10, .13), (.15, .24), (.10, .36), (0, .44)], "stone", 9)
            if i: x0 = P[i - 1]; z0 = top(x0); [k.beam((x0, s * (w - .02), z0 + h), (x, s * (w - .02), z + h), ww, hh, "stone") for h, ww, hh in ((.80, .15, .13), (.42, .09, .46))]
    k.save()


def lantern():
    k = Kit("qingyun_lantern"); k.lathe((0, 0, -.25), [(.42, 0), (.42, .30), (.36, .38), (.22, .44), (.13, .56), (.12, .98), (.20, 1.08), (.36, 1.18), (.38, 1.27), (.30, 1.30)], "stone", 6)
    k.lathe((0, 0, 1.05), [(.185, 0), (.185, .36)], "glow_warm", 6)
    for i in range(6): a = i * T / 6; k.box((math.cos(a) * .235, math.sin(a) * .235, 1.23), (.075, .075, .38), "stone", a)
    n = 6
    for i in range(n):                                                    # small curved cap
        a, b = i * T / n, (i + 1) * T / n; f = lambda t, r, z: V((math.cos(t) * r, math.sin(t) * r, z)); R = [(.56, 1.50), (.36, 1.55), (.20, 1.68), (.10, 1.84)]
        for (r0, z0), (r1, z1) in zip(R, R[1:]): m = (a + b) / 2; lo = .09 if r0 > .5 else 0; k.face([f(a, r0, z0 + lo), f(m, r0 * .90, z0), f(m, r1 * .90, z1), f(a, r1, z1)], "stone", True); k.face([f(m, r0 * .90, z0), f(b, r0, z0 + lo), f(b, r1, z1), f(m, r1 * .90, z1)], "stone", True)
        k.face([f(b, .56, 1.59), f((a + b) / 2, .504, 1.50), f(a, .56, 1.59), f((a + b) / 2, .1, 1.42)], "stone")
    k.lathe((0, 0, 1.80), [(.10, 0), (.13, .07), (.06, .13), (.10, .22), (0, .36)], "stone", 8); k.save()


def stele():
    """the inscription is painted at runtime on the face at y = -0.24"""
    k = Kit("qingyun_stele"); k.box((0, 0, .22), (2.3, 1.15, .62), "stone", taper=.92); k.box((0, 0, 2.15), (1.45, .44, 3.3), "stone", taper=.95)
    k.box((0, 0, 3.92), (1.75, .56, .30), "stone"); k.box((0, 0, 4.18), (1.35, .46, .26), "stone", taper=.8); k.lathe((0, 0, 4.28), [(.18, 0), (.22, .1), (.10, .2), (.14, .3), (0, .5)], "gold", 10); k.save()


def table():
    k = Kit("qingyun_table"); k.lathe((0, 0, 0), [(.42, -.1), (.30, .10), (.24, .46), (.72, .58), (.76, .68), (0, .68)], "stone", 14)
    for i in range(4): a = i * T / 4 + .4; k.lathe((math.cos(a) * 1.35, math.sin(a) * 1.35, 0), [(.20, -.1), (.28, .18), (.28, .30), (.21, .46), (0, .46)], "stone", 10)
    k.lathe((.1, 0, .68), [(.10, 0), (.16, .06), (.13, .17), (.05, .20), (0, .24)], "gold", 10); k.save()


def sword():
    k = Kit("qingyun_blade"); w = .075
    for s in (-1, 1): k.face([V((-w, 0, .1)), V((0, s * .018, .1)), V((0, s * .018, 1.25)), V((-w, 0, 1.25))][::s], "iron"); k.face([V((0, s * .018, .1)), V((w, 0, .1)), V((w, 0, 1.25)), V((0, s * .018, 1.25))][::s], "iron")
    k.box((0, 0, 1.28), (.34, .08, .07), "gold"); k.cyl((0, 0, 1.30), (0, 0, 1.60), .028, .026, "woodDark", 8); k.lathe((0, 0, 1.59), [(.03, 0), (.05, .03), (.03, .08), (0, .10)], "gold", 8); k.box((0, 0, .04), (.42, .34, .26), "stone", .4, taper=.7); k.save()


pavilion(); bridge(); lantern(); stele(); table(); sword()
