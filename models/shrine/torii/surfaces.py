"""Periodic hinoki grain, lacquer loss and marine encrustation."""

import sys
from pathlib import Path
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lantern"))
from granite import png


def clip(a):
    return np.clip(a, 0, 1)


def mix(a, b, t):
    return a + (b - a) * t[..., None]


def normals(h):
    n = np.stack(
        [
            np.roll(h, 1, 1) - np.roll(h, -1, 1),
            np.roll(h, -1, 0) - np.roll(h, 1, 0),
            np.ones_like(h),
        ],
        2,
    )
    return 0.5 + 0.5 * n / np.linalg.norm(n, axis=2, keepdims=True)


def fields(size, seed):
    rnd = np.random.default_rng(seed)
    y, x = np.indices((size, size), dtype=np.float32) / size

    def f(nx, ny=None, xx=x, yy=y):
        ny = ny or nx
        g = rnd.standard_normal((ny, nx), dtype=np.float32)
        a, b = xx * nx, yy * ny
        i, j = np.floor(a).astype("i"), np.floor(b).astype("i")
        a -= i
        b -= j
        a = a * a * (3 - 2 * a)
        b = b * b * (3 - 2 * b)
        return (1 - b) * ((1 - a) * g[j % ny, i % nx] + a * g[j % ny, (i + 1) % nx]) + b * (
            (1 - a) * g[(j + 1) % ny, i % nx] + a * g[(j + 1) % ny, (i + 1) % nx]
        )

    return x, y, f


def generate(root):
    x, y, f = fields(1024, 604)
    warp = x + 0.007 * f(7, 4) + 0.0015 * f(31, 9)
    # Bend the fibre around small knots.
    for a, b in [(0.31, 0.22), (0.81, 0.58), (0.15, 0.82), (0.62, 0.096)]:
        r = (x - a) ** 2 + ((y - b) * 0.83) ** 2
        warp -= 0.78 * (x - a) * np.exp(-r / 0.0017)
    grain = f(344, 9, warp) * 0.55 + f(138, 6, warp) * 0.44 + f(672, 56, warp) * 0.40
    grit = f(863) * 0.52 + f(466) * 0.39 + f(1024) * 0.36
    crack = clip((f(310, 6, warp) + 0.3 * grain + 0.13 * grit - 1.42) * 3)
    islands = (
        0.58 * f(6)
        + 0.5 * f(13)
        + 0.31 * f(23)
        + 0.24 * f(61)
        + 0.17 * f(172)
        + 0.11 * f(373)
        + 0.13 * grit
    )
    wear = islands + 0.28 * f(40, 5, warp) + 0.14 * grain + 0.15 * crack
    patina = 0.54 * f(7) + 0.44 * f(26) + 0.33 * f(130) + 0.23 * grit
    hollow = clip((patina + 0.4 * grit - 1.36) * 4)
    timber = (0.51 + 0.089 * grain + 0.04 * grit + 0.046 * patina - 0.26 * crack - 0.15 * hollow)[
        ..., None
    ] * [0.85, 0.68, 0.49]
    red = (0.77 + 0.033 * grain + 0.044 * grit + 0.083 * patina - 0.21 * crack - 0.23 * hollow)[
        ..., None
    ] * [1.08, 0.289, 0.147]
    red += clip(-patina * 0.72)[..., None] * [0.039, 0.085, 0.045]
    edge = 0.38
    loss = clip((wear - edge) * 10 + 0.5)
    border = clip(1 - abs(wear - edge + 0.087) * 8)
    paint = mix(red, timber, loss) + border[..., None] * [0.053, 0.071, 0.041]
    paint -= clip(0.9 - abs(wear - edge - 0.08) * 7)[..., None] * 0.14
    shell = clip((patina + 0.42 * grit + 0.35 * loss - 1.2) * 5)
    paint = mix(paint, (0.62 + 0.12 * grit)[..., None] * [0.96, 0.98, 0.83], shell * 0.9)
    png(root / "cinnabar.png", paint)
    # Channels encode wear, bare timber luminance and mineral deposits.
    fibres = clip(
        0.51 + 0.089 * grain + 0.04 * grit + 0.046 * patina - 0.26 * crack - 0.15 * hollow
    )
    salt = clip((patina + 0.42 * grit - 0.85) * 5) * 0.19
    rain = clip((wear - 0.38) / 2.56 + 0.54)
    png(root / "rain.png", np.stack([rain, fibres**2.2, salt], 2))
    print("lacquer at full exposure", np.mean(1 - clip((rain + 0.48 - 0.54) * 21 + 0.5)))
    height = (
        0.105 * grain
        + 0.048 * grit
        + 0.057 * patina
        - 0.31 * crack
        - 0.25 * hollow
        - 0.17 * clip(wear * 5)
        + 0.13 * clip((patina - 1.0) * 6)
    )
    png(root / "grain.png", normals(height))
    rough = clip(0.61 + 0.21 * clip(wear * 2 + 0.35) + 0.075 * grit + 0.065 * patina)
    png(root / "weather.png", np.stack([np.ones_like(x), rough, np.zeros_like(x)], 2))
    x, y, f = fields(512, 182)
    stain = (
        0.53 * f(6) + 0.32 * f(17) + 0.26 * f(36) + 0.23 * f(126) + 0.18 * f(320) + 0.17 * f(512)
    )
    grit = f(512)
    salt = clip((stain + 0.1 * grit - 0.57) * 4)
    tint = (0.65 + 0.19 * stain + 0.057 * grit)[..., None] * [1, 0.98, 0.89]
    png(root / "tide.png", mix(tint, (0.91 + 0.055 * grit)[..., None] * [0.81, 1, 0.95], salt))
    png(root / "pits.png", normals(0.28 * stain + 0.083 * grit + 0.15 * salt))


if __name__ == "__main__":
    generate(Path(__file__).resolve().parent)


def turf(root):
    """A small cutout atlas for tufts, with irregular branch tips and moist bases."""
    import zlib, struct

    n = 512
    x, y, f = fields(n, 227)
    rng = np.random.default_rng(498)
    shade = np.zeros((n, n))
    for row in range(2):
        for layer in range(3):
            count = 580
            pos = rng.uniform(0.024, 0.976, (1, count))
            h = (
                np.sin(pos * np.pi) ** 0.53
                * rng.uniform(0.35, 0.85, (1, count))
                * (1 - 0.18 * layer)
            )
            t = np.linspace(0, 1, 256)[:, None]
            phase = rng.uniform(-np.pi, np.pi, (1, count))
            dx = (
                0.05 * np.sin(phase + 3 * t)
                + 0.018 * np.cos(phase + 12 * t)
                + 0.011 * np.sin(phase * 2 + 28 * t)
            )
            xx = pos + dx * t
            yy = h * t * (0.86 + 0.14 * np.cos(23 * pos))
            c = rng.uniform(0.5, 1.34, (1, count)) * (0.36 + 0.65 * t)
            for i in [-1, 0, 1]:
                a = np.clip(((1 - yy + row) * n / 2).astype(int) - 1, 0, n - 1)
                b = np.clip((xx * n).astype(int) + i, 0, n - 1)
                shade[a, b] = c
    light = shade * (1 + 0.24 * f(56) + 0.2 * f(238) + 0.13 * f(n))
    rgb = light[..., None] * [0.49, 0.575, 0.184] + 0.036
    rgba = np.concatenate([rgb, (shade > 0)[..., None]], 2)

    def chunk(key, raw):
        return struct.pack("!I", len(raw)) + key + raw + struct.pack("!I", zlib.crc32(key + raw))

    rows = b"".join(b"\0" + row.tobytes() for row in np.clip(rgba * 255, 0, 255).astype("uint8"))
    (root / "turf.png").write_bytes(
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack("!IIBBBBB", n, n, 8, 6, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(rows, 7))
        + chunk(b"IEND", b"")
    )
