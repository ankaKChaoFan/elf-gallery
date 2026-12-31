"""Shared layout in metres. Blender +Y runs uphill, +Z is elevation."""

from bisect import bisect_right
from math import tan, radians

post_lean = tan(radians(3))

rise = 0.168
flights = [(0.3, 6), (4.55, 15), (13.1, 16), (21.55, 13)]
steps = [y + 0.40 * i for y, count in flights for i in range(count)]
gates = [(3.42, 1), (11.68, 0.735), (20.25, 0.69)]
lamps = [-0.16, 1.87, 5.64, 8.52, 10.88, 14.82, 18.63, 22.72, 26.9, 29.7]
# Three courses separate the upper step from the sanctuary.
temple = steps[-1] + 3 * (37 - steps[-1]) / round((37 - steps[-1]) / 0.76)


def level(y):
    return rise * bisect_right(steps, y)


def occupied(x, y, margin=0):
    return any(
        (abs(x) - 1.99 * s) ** 2 + (y - gy) ** 2 < (0.55 * s + margin) ** 2 for gy, s in gates
    ) or (
        abs(abs(x) - 1.67) < 0.34 + margin
        and any(abs(y - ly - (0.04 if x > 0 else -0.04)) < 0.34 + margin for ly in lamps[1:])
    )
