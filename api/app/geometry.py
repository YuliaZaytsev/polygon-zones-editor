"""Image-space polygon checks. Keep endpoint choices and arithmetic in sync with Angular."""

from itertools import combinations, pairwise
from sys import float_info

type Point = tuple[float, float]
type Edge = tuple[Point, Point]


def _orientation(a: Point, b: Point, c: Point) -> int:
    left = (b[0] - a[0]) * (c[1] - a[1])
    right = (b[1] - a[1]) * (c[0] - a[0])
    cross = left - right
    if abs(cross) <= 8 * float_info.epsilon * (abs(left) + abs(right)):
        return 0
    return -1 if cross < 0 else 1


def _double_area(points: list[Point]) -> float:
    # Translate to the same stable origin and use Neumaier summation as in TypeScript.
    x0, y0 = min(points)
    total = correction = 0.0
    x, y = points[-1]
    for u, v in points:
        term = (x - x0) * (v - y0) - (y - y0) * (u - x0)
        new = total + term
        correction += total - new + term if abs(total) >= abs(term) else term - new + total
        total = new
        x, y = u, v
    return total + correction


def _in_bounds(p: Point, a: Point, b: Point) -> bool:
    return a[0] <= p[0] <= b[0] and min(a[1], b[1]) <= p[1] <= max(a[1], b[1])


def geometry_error(points: list[Point]) -> str | None:
    """Classify a ring of at least three finite, in-bounds vertices."""
    if len(set(points)) != len(points):
        return "duplicate_vertex"
    low, high = min(points), max(points)
    if all(_orientation(low, high, p) == 0 for p in points):
        return "zero_area"

    # Order endpoints lexicographically so winding doesn't change near-zero determinants.
    edges = [(min(a, b), max(a, b)) for a, b in pairwise([*points, points[0]])]
    touches: set[tuple[Edge, Point]] = set()
    covered: set[tuple[Edge, Point]] = set()
    has_overlap = False
    for ab, cd in combinations(edges, 2):
        a, b = ab
        c, d = cd
        abc, abd = _orientation(a, b, c), _orientation(a, b, d)
        cda, cdb = _orientation(c, d, a), _orientation(c, d, b)
        collinear = abc == abd == cda == cdb == 0
        overlap = collinear and max(a, c) < min(b, d)
        has_overlap |= overlap
        if collinear and max(a, c) > min(b, d):
            continue
        contact = False
        for edge, p, side in ((ab, c, abc), (ab, d, abd), (cd, a, cda), (cd, b, cdb)):
            if side == 0 and _in_bounds(p, *edge):
                contact = True
                if p not in edge:
                    (covered if overlap else touches).add((edge, p))
        if collinear or contact:
            continue

        # Resolve cancellation outside the segment from the opposite endpoint.
        across_ab = (abc or -_orientation(b, a, c)) * (abd or -_orientation(b, a, d)) < 0
        across_cd = (cda or -_orientation(d, c, a)) * (cdb or -_orientation(d, c, b)) < 0
        if across_ab and across_cd:
            return "self_intersection"

    # A vertex incident to an overlap can also be seen from its other edge.
    if touches - covered:
        return "self_touching"
    if has_overlap:
        return "overlapping_edges"
    return "zero_area" if _double_area(points) == 0 else None
