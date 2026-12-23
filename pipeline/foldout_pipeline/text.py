"""Turn positioned characters into words and lines."""

from __future__ import annotations

from collections.abc import Iterable

Box = list[float]


def union(boxes: Iterable[Box]) -> Box:
    boxes = list(boxes)
    return [
        round(min(b[0] for b in boxes), 2),
        round(min(b[1] for b in boxes), 2),
        round(max(b[2] for b in boxes), 2),
        round(max(b[3] for b in boxes), 2),
    ]


def lines(chars: list[list]) -> list[list[list]]:
    """Group characters into baselines, each sorted left to right."""
    out: list[list[list]] = []
    for c in sorted(chars, key=lambda c: (c[4], c[1])):
        if out and abs(out[-1][0][4] - c[4]) < 2.5:
            out[-1].append(c)
        else:
            out.append([c])
    return [sorted(line, key=lambda c: c[1]) for line in out]


def words(line: list[list], gap: float = 0.3) -> list[tuple[str, Box]]:
    """Split one line on horizontal gaps wider than `gap` times the font size."""
    out: list[list[list]] = []
    for c in line:
        if out and c[1] - out[-1][-1][3] < gap * c[5]:
            out[-1].append(c)
        else:
            out.append([c])
    return [("".join(c[0] for c in w), union(c[1:5] for c in w)) for w in out]


def line_text(line: list[list], gap: float = 0.2) -> str:
    """The line as printed, with a space wherever the PDF has one or the gap shows one."""
    out = ""
    for i, c in enumerate(line):
        out += c[0]
        if i + 1 < len(line) and (c[7] or line[i + 1][1] - c[3] >= gap * c[5]):
            out += " "
    return out


def is_bold(line: list[list]) -> bool:
    return sum("Bold" in c[6] for c in line) * 2 > len(line)


def inside(box: Box, region: Box, slack: float = 0) -> bool:
    """Whether the middle of a box falls in a region."""
    x, y = (box[0] + box[2]) / 2, (box[1] + box[3]) / 2
    return region[0] - slack <= x <= region[2] + slack and region[1] - slack <= y <= region[3] + slack
