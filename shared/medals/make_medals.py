"""Draws the Rockary medal PNGs (shared spec, section 9).

Run: python shared/medals/make_medals.py
Standard library only. Output next to this file:
- medal-<name>.png: 1024x1024, ribbon and medal together (the full graphic).
- disc-<name>.png: the medal and its hanger loop only, no ribbon, cropped tight. The website
  draws the ribbon itself and hangs this at the point where the two ribbon arms meet.
"""
import math
import struct
import zlib
from pathlib import Path

SIZE = 1024
SUB = 4  # subsamples per pixel row, for anti-aliasing
CX, CY, R = 512, 770, 230  # medal disc


def rgb(h):
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


# ribbon, ribbon stripe, rim, face, inner ring, emblem light, emblem dark
STYLES = {
    "gold": ("c0392b", "f6d365", "a87412", "f2b824", "d99c14", "fde08a", "b98210"),
    "silver": ("2d5f9a", "e8edf2", "77828f", "c3ccd6", "a3aebb", "eef2f6", "8792a0"),
    "bronze": ("2f7a55", "efd9b4", "7a4a24", "c47d43", "a5622f", "e3a66f", "8a5128"),
    "diamond": ("5b4fb0", "d9f4ff", "5aa6c9", "bfe9fa", "93d2ee", "f2fcff", "6fbfe0"),
    "bad-rock": ("8d8a84", "a9a6a0", "55565a", "86878a", "75767a", "9c9da0", "626367"),
}


def circle(cx, cy, r, n=180):
    return [(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n))
            for i in range(n)]


def stone(cx, cy, r):
    """Lumpy outline for the bad rock medal."""
    bumps = [1.0, .97, 1.03, .95, 1.01, .98, 1.04, .96, 1.0, .94, 1.02, .99,
             1.03, .96, 1.01, .97]
    n = len(bumps)
    return [(cx + r * b * math.cos(2 * math.pi * i / n), cy + r * b * math.sin(2 * math.pi * i / n))
            for i, b in enumerate(bumps)]


def star(cx, cy, outer, inner, points):
    out = []
    for i in range(points * 2):
        r = outer if i % 2 == 0 else inner
        a = -math.pi / 2 + math.pi * i / points
        out.append((cx + r * math.cos(a), cy + r * math.sin(a)))
    return out


def line(pts, width):
    """A polyline as one quad per segment."""
    quads = []
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        length = math.hypot(x2 - x1, y2 - y1)
        nx, ny = -(y2 - y1) / length * width / 2, (x2 - x1) / length * width / 2
        quads.append([(x1 + nx, y1 + ny), (x2 + nx, y2 + ny), (x2 - nx, y2 - ny), (x1 - nx, y1 - ny)])
    return quads


def fill(canvas, poly, color, alpha=1.0):
    r, g, b = color
    ys = [p[1] for p in poly]
    edges = list(zip(poly, poly[1:] + poly[:1]))
    for y in range(max(0, int(min(ys))), min(SIZE, int(math.ceil(max(ys))))):
        cover = {}
        for s in range(SUB):
            sy = y + (s + .5) / SUB
            xs = sorted(x1 + (sy - y1) / (y2 - y1) * (x2 - x1)
                        for (x1, y1), (x2, y2) in edges if (y1 <= sy) != (y2 <= sy))
            for a, z in zip(xs[::2], xs[1::2]):
                a, z = max(a, 0), min(z, SIZE)
                for x in range(int(a), int(math.ceil(z))):
                    cover[x] = cover.get(x, 0) + (min(z, x + 1) - max(a, x)) / SUB
        for x, c in cover.items():
            sa = min(c, 1) * alpha
            px = canvas[y * SIZE + x]
            keep = px[3] * (1 - sa)
            oa = sa + keep
            if oa:
                px[0] = (r * sa + px[0] * keep) / oa
                px[1] = (g * sa + px[1] * keep) / oa
                px[2] = (b * sa + px[2] * keep) / oa
                px[3] = oa


def draw(name, with_ribbon=True):
    ribbon, stripe, rim, face, ring, light, dark = (rgb(c) for c in STYLES[name])
    canvas = [[0.0, 0.0, 0.0, 0.0] for _ in range(SIZE * SIZE)]
    bad = name == "bad-rock"
    shade = tuple(int(c * .8) for c in ribbon)

    # V ribbon: ends in the two top corners, meeting at bottom center
    for mirror, color in ((False, ribbon), (True, shade)) if with_ribbon else ():
        def m(pts):
            return [(SIZE - x, y) for x, y in pts] if mirror else pts
        fill(canvas, m([(0, 0), (190, 0), (600, 560), (512, 660), (420, 620)]), color)
        fill(canvas, m([(62, 0), (128, 0), (562, 612), (522, 649)]), stripe)

    # hanger loop
    fill(canvas, [(440, 540), (584, 540), (556, 602), (468, 602)], rim)

    outline = stone if bad else circle
    fill(canvas, outline(CX, CY + 8, R), (0, 0, 0), .18)
    fill(canvas, outline(CX, CY, R), rim)
    fill(canvas, outline(CX, CY, R - 24), face)
    fill(canvas, outline(CX, CY, R - 58), ring)
    fill(canvas, outline(CX, CY, R - 70), face)

    if name == "diamond":
        top = [(442, 690), (582, 690), (640, 756), (384, 756)]
        fill(canvas, top, light)
        fill(canvas, [(384, 756), (640, 756), (512, 902)], dark)
        fill(canvas, [(456, 756), (568, 756), (512, 902)], light)
        fill(canvas, [(512, 690), (568, 756), (456, 756)], dark, .55)
        for sx, sy, s in ((372, 670, 44), (668, 708, 30), (622, 880, 24)):
            fill(canvas, star(sx, sy, s, s * .22, 4), (255, 255, 255))
    elif bad:
        for quad in (line([(560, 562), (528, 650), (562, 712), (505, 792), (527, 862)], 12)
                     + line([(505, 792), (432, 822), (408, 884)], 9)
                     + line([(562, 712), (634, 742)], 8)):
            fill(canvas, quad, (52, 52, 56))
    else:
        # a little rock emblem
        rock = [(392, 838), (420, 748), (478, 690), (562, 702), (626, 768), (640, 838), (566, 872), (452, 870)]
        fill(canvas, rock, dark)
        fill(canvas, [(420, 748), (478, 690), (562, 702), (524, 776), (454, 790)], light)
        fill(canvas, [(562, 702), (626, 768), (640, 838), (524, 776)], ring)

    # shine
    if not bad:
        arc = [(CX + (R - 40) * math.cos(a / 100), CY + (R - 40) * math.sin(a / 100))
               for a in range(345, 456, 5)]
        for quad in line(arc, 14):
            fill(canvas, quad, (255, 255, 255), .7)
    return canvas


# Crop for the disc-only PNG: the hanger loop on top, the medal and its shadow below.
DISC_BOX = (CX - R - 4, 530, CX + R + 4, CY + R + 20)  # left, top, right, bottom


def save(canvas, path, box=(0, 0, SIZE, SIZE)):
    left, top, right, bottom = box
    raw = bytearray()
    for y in range(top, bottom):
        raw.append(0)  # PNG filter type: none
        for r, g, b, a in canvas[y * SIZE + left:y * SIZE + right]:
            raw += bytes((round(r), round(g), round(b), round(a * 255)))

    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data))

    path.write_bytes(b"\x89PNG\r\n\x1a\n"
                     + chunk(b"IHDR", struct.pack(">IIBBBBB", right - left, bottom - top, 8, 6, 0, 0, 0))
                     + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
                     + chunk(b"IEND", b""))


if __name__ == "__main__":
    for name in STYLES:
        out = Path(__file__).parent / f"medal-{name}.png"
        save(draw(name), out)
        print(out.name, out.stat().st_size)
        disc = Path(__file__).parent / f"disc-{name}.png"
        save(draw(name, with_ribbon=False), disc, DISC_BOX)
        print(disc.name, disc.stat().st_size)
