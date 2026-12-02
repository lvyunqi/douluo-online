"""Bake the GPT concept's fur values into cylindrical coat charts used by the splat sculpt."""
import argparse
import base64
import json
import subprocess
from pathlib import Path


# Coordinates in the 1536 x 1024 concept, traced inside the coat at each station.
# The sides of the rib cage use the flank. The advancing edge of the ruff uses
# the frontal silver bib, sampled below the jaw so the face only occurs once.
FLANK = [(159, 303, 413), (196, 250, 443), (238, 233, 490), (281, 222, 524),
         (325, 222, 558), (370, 251, 565), (418, 263, 558), (475, 287, 530),
         (532, 308, 493), (585, 305, 470), (645, 304, 480), (699, 311, 508),
         (747, 333, 541), (791, 370, 537), (824, 413, 526)]
BIB = [(0, 1354, 470, 601), (0.3, 1370, 467, 584), (0.6, 1391, 455, 554),
       (0.8, 1414, 425, 526), (1, 1430, 397, 501)]


def interpolate(stations, value):
    for left, right in zip(stations, stations[1:]):
        if value <= right[0]:
            t = (value - left[0]) / (right[0] - left[0])
            return [a + (b - a) * t for a, b in zip(left[1:], right[1:])]
    return stations[-1][1:]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    pixels = subprocess.check_output(["ffmpeg", "-v", "error", "-i", str(args.reference),
                                      "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"])
    if len(pixels) != 1536 * 1024 * 3:
        raise ValueError("Expected the original 1536 x 1024 two-view concept")

    def color(x, y):
        offset = 3 * (int(y) * 1536 + int(x))
        return pixels[offset:offset + 3]

    def fur_value(x, y):
        # Wind is drawn separately in 3D. Interpolate the coat on either side
        # of the cyan strokes instead of baking a second ribbon into the hide.
        def clean(rgb):
            red, green, blue = rgb
            return green - red < 19 or green / max(1, red) < 1.17

        def gray(rgb):
            return 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]

        rgb = color(x, y)
        if clean(rgb):
            return gray(rgb)
        samples = []
        for dx, dy in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            for distance in range(2, 90, 2):
                sample = color(x + dx * distance, y + dy * distance)
                if clean(sample):
                    samples.append((gray(sample), 1 / distance ** 2))
                    break
        return sum(value * weight for value, weight in samples) / sum(w for _, w in samples) if samples else 76

    def chart(width, height, coordinates):
        texels = bytearray()
        for row in range(height):
            for col in range(width):
                x, y = coordinates(col / (width - 1), row / (height - 1))
                texels.append(round(fur_value(x, y)))
        return {"width": width, "height": height, "luminance": base64.b64encode(texels).decode("ascii")}

    def flank(u, v):
        x = FLANK[0][0] + (FLANK[-1][0] - FLANK[0][0]) * u
        top, bottom = interpolate(FLANK, x)
        return x, top + v * (bottom - top)

    def bib(u, v):
        x, top, bottom = interpolate(BIB, u)
        return x, top + v * (bottom - top)

    charts = {"flank": chart(210, 72, flank), "bib": chart(56, 64, bib)}
    args.output.write_text(json.dumps(charts, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
