// Original pixel character painted as overlapping masks. Run from the repository
// root with Node and Chrome to regenerate the production sprite atlas.
import { chromium } from "playwright-core";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  const layout = JSON.parse(await readFile("content/hero-skin.json", "utf8"));
  const png = await page.evaluate((layout) => {
    const W = 104,
      H = 140,
      S = 3,
      cols = layout.slots.length,
      rows = layout.rows;
    const atlas = document.createElement("canvas");
    atlas.width = layout.cell * cols;
    atlas.height = layout.cell * rows;
    const out = atlas.getContext("2d");
    // Dark ink, sapphire hair, porcelain, copper, skin and glazed jade.
    const pal = [
      "252738",
      "30344d",
      "414665",
      "525d84",
      "687ba1",
      "87a4bf",
      "adcbd2",
      "32425a",
      "405576",
      "536d93",
      "6484ab",
      "789ebc",
      "99bed0",
      "b3d3da",
      "36415a",
      "49526a",
      "64728b",
      "8391a6",
      "abb0bd",
      "c6c9cf",
      "e4e0dc",
      "f6eee1",
      "fff7e5",
      "754f50",
      "aa7473",
      "c89385",
      "e4b8a4",
      "f4d3b8",
      "ffe3cb",
      "c58e83",
      "e8b4a5",
      "5a493e",
      "8c694c",
      "b18d61",
      "d9b17b",
      "f4d49a",
      "34606c",
      "548293",
      "76acb9",
      "abd6cd",
      "232b41",
      "3a4158",
      "586178",
      "785d6a",
      "b88494",
      "e9aabb",
    ].map((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)));
    function draw(face, slot) {
      const pose = { focus: 3, blink: 4, glance: 5 }[slot] ?? 0;
      let layer = slot;
      const side = face === 2,
        back = face >= 3,
        three = face === 1 || face === 3,
        attack = pose === 3;
      const c = document.createElement("canvas");
      c.width = W * S;
      c.height = H * S;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.scale(S, S);
      const ink = "#30344d",
        hshadow = "#344360",
        shine = "#87a9c6",
        coat = "#414966",
        silk = "#e8e3dc",
        shade = "#b3b4be",
        skin = "#f7d4b8",
        gold = "#d7b078",
        jade = "#6eaaba";
      const path = (d, col, edge = ink, width = 1.25) => {
        if (layer !== slot) return;
        const p = new Path2D(d);
        g.fillStyle = col;
        g.fill(p);
        if (edge) {
          g.strokeStyle = edge;
          g.lineWidth = width;
          g.lineJoin = "round";
          g.lineCap = "round";
          g.stroke(p);
        }
      };
      const line = (d, col, width = 1) => {
        if (layer !== slot) return;
        g.strokeStyle = col;
        g.lineWidth = width;
        g.lineCap = "round";
        g.lineJoin = "round";
        g.stroke(new Path2D(d));
      };
      const dot = (x, y, w, h, col) => {
        if (layer !== slot) return;
        g.fillStyle = col;
        g.fillRect(x, y, w, h);
      };
      const grad = (x1, y1, x2, y2, stops) => {
        const v = g.createLinearGradient(x1, y1, x2, y2);
        stops.forEach(([p, c]) => v.addColorStop(p, c));
        return v;
      };
      const hairpaint = grad(25, 24, 69, 98, [
        [0, "#607caa"],
        [0.43, "#4d6489"],
        [0.76, "#779bb8"],
        [1, "#a6cbd3"],
      ]);
      function leg(x, y) {
        g.save();
        g.translate(x, y);
        path("M-4 0 Q-5 7 -3 13 L-3 21 Q0 25 4 21 L4 11 L5 0Z", skin);
        path("M-3 9 Q0 11 4 9 L4 20 L-3 21Z", silk);
        line("M-3 11 L3 12", "#a7a8bd");
        path(
          "M-4 16 Q0 18 4 16 L4 23 L7 26 Q7 29 3 29 L-5 28 Q-7 25 -4 22Z",
          "#48516f",
        );
        path("M-4 23 Q0 24 3 22 L6 25 L4 26 L-3 26Z", "#687998", null);
        line("M-4 18 L3 20", gold, 1.2);
        dot(-2, 20, 2, 2, "#f4d49a");
        line("M-4 27 L4 28", "#252738", 1.4);
        g.restore();
      }
      const spread = side ? 3 : three ? 4.6 : 6.8;
      layer = "leftBoot";
      leg(51 - spread, 104);
      layer = "rightBoot";
      leg(51 + spread, 105);
      layer = "hair";
      // Back locks have tapered ink edges and separate blue reflected light.
      g.save();
      path(
        "M33 39 Q29 52 26 64 Q22 79 14 80 Q18 85 26 82 Q24 90 17 93 Q28 95 33 85 Q41 81 44 65 L48 43Z",
        hairpaint,
      );
      path(
        "M65 37 Q74 47 73 60 Q73 73 83 77 L89 77 Q86 84 77 84 Q82 91 86 92 Q75 95 68 85 Q61 76 61 57Z",
        hairpaint,
      );
      line("M32 55 Q28 78 21 82 M32 72 Q29 88 22 91", shine, 1.35);
      line("M70 54 Q69 74 82 80 M69 73 Q74 87 81 90", "#9abbd0", 1.45);
      g.restore();
      // Split travelling coat and an ivory pleated underskirt.
      layer = "skirt";
      g.save();
      g.translate(three ? 1 : 0, 0);
      path(
        "M38 73 Q37 83 29 93 Q26 98 21 103 Q25 106 30 106 Q32 112 38 108 Q43 115 48 110 Q54 115 59 111 Q64 114 68 109 Q73 111 76 106 L81 102 Q70 92 65 74Z",
        silk,
      );
      path(
        "M38 75 Q35 90 22 101 Q28 104 34 103 L37 106 Q42 107 48 105 Q55 110 61 106 Q69 108 77 102 Q68 89 64 75Z",
        grad(31, 76, 68, 108, [
          [0, "#465576"],
          [0.5, "#37415e"],
          [1, "#63728c"],
        ]),
      );
      for (const [dx, shade] of [
        [-16, "#647491"],
        [-8, "#32384f"],
        [4, "#79849d"],
        [14, "#353b55"],
      ]) {
        line(
          "M" +
            (51 + dx * 0.34) +
            " 81 Q" +
            (51 + dx * 0.65) +
            " 94 " +
            (51 + dx) +
            " 102",
          shade,
          1.5,
        );
      }
      line("M25 99 Q32 104 38 101 Q50 106 57 103 Q66 106 75 100", gold, 1.45);
      for (let i = 0; i < 8; i++) {
        const x = 29 + i * 6;
        line("M" + x + " 98 q2 -3 4 0 m-3 -1 l-1 -2", gold, 0.85);
      }
      if (!back) {
        const shift = side ? 7 : three ? 3 : 0;
        g.save();
        g.translate(shift, 0);
        g.scale(side ? 0.84 : 1, 1);
        path(
          "M40 75 Q49 78 61 74 Q61 86 67 96 Q64 102 57 103 Q48 108 39 101 L35 98 Q40 87 40 75Z",
          silk,
        );
        path("M41 78 Q42 89 37 98 Q40 102 45 101 Q42 95 46 80Z", shade, null);
        path("M56 80 Q57 91 63 96 L60 100 Q55 94 54 84Z", "#ccd0d0", null);
        line("M38 97 Q44 104 51 103 Q58 104 64 98", "#fdf4df", 2);
        line("M52 95 q4 -5 7 -3 q-1 4 -7 5 m4 -4 l2 -3", jade, 1.2);
        g.restore();
      } else {
        path("M44 76 Q46 83 38 98 L43 95 L46 99 Q53 84 52 77Z", "#758ba7");
        path("M54 76 Q56 86 62 91 L60 85 L65 86 Q61 78 58 75Z", jade);
      }
      g.restore();
      layer = "bodice";
      path("M41 53 Q49 50 60 53 L65 60 L62 73 Q53 79 39 73 L36 60Z", coat);
      if (!back) {
        path("M42 53 Q50 57 59 53 L59 69 Q52 73 43 68Z", silk);
        for (let i = 0; i < 3; i++)
          line("M" + (46 + i * 4) + " 57 l1 10", "#c3c5cd", 0.8);
        path("M44 52 L50 55 L56 51 L57 56 L52 59 L48 59 L42 55Z", "#537388");
        path("M48 55 L51 53 L54 55 L51 59Z", jade, gold, 0.9);
      } else line("M40 55 Q51 62 61 55", gold, 1.1);
      path("M39 70 Q50 74 62 69 L62 76 Q50 80 39 75Z", "#39445e");
      line("M40 71 Q50 74 61 70", gold);
      dot(47, 73, 3, 2, gold);
      dot(56, 72, 2, 2, "#f4d49a");
      // Arm and blade track the leg cycle. The contact pose carries the full extension.
      function arm(x, y, angle, left) {
        layer = left ? "leftArm" : "rightArm";
        g.save();
        g.translate(x, y);
        g.rotate(angle);
        path("M-3 -1 Q-6 -1 -6 4 L-4 13 L1 15 Q4 8 3 3Z", coat);
        path("M-4 10 L2 11 L2 15 L-4 14Z", silk);
        line("M-4 11 L2 12", gold);
        path("M-4 14 Q-5 18 -2 19 Q0 20 2 17 L2 15Z", skin, "#8d6870", 0.9);
        if (!left) {
          layer = "blade";
          g.save();
          g.translate(0, 17);
          g.rotate(-0.49);
          path("M0 2 L3 2 L4 21 L2 29 L0 21Z", "#b0ced2", "#4b6075", 0.95);
          line("M2 5 L2 23", "#f5f1de", 0.9);
          path(
            "M-3 1 L-1 0 L1 1 L4 -1 L7 0 L4 3 L0 4 L-3 3Z",
            gold,
            "#736052",
            0.8,
          );
          g.restore();
        }
        g.restore();
      }
      arm(39, 55, side ? 0.15 : 0.27, true);
      arm(side ? 58 : 63, 56, -0.22, false);
      // Head is drawn as separate face-appropriate artwork, with stepped blue rim light.
      layer = { 3: "focus", 4: "blink", 5: "glance" }[pose] ?? "head";
      g.save();
      g.translate(three ? 1 : side ? 2 : 0, -1);
      g.translate(51 + (pose === 5 ? 1 : 0), 45);
      g.rotate(
        attack ? -0.07 : pose === 5 ? 0.058 : pose === 4 ? -0.025 : -0.016,
      );
      g.scale(1.05, 1.06);
      g.translate(-51, -45);
      if (face === 3) {
        g.translate(5, 0);
        g.transform(0.92, 0, -0.035, 1, 1, 0);
      }
      path(
        "M28 31 Q28 16 41 11 Q59 4 69 16 Q78 25 72 42 L66 49 L38 51 Q28 46 28 31Z",
        hairpaint,
      );
      if (!back) {
        g.save();
        const mask = side
          ? "M42 22 C51 17 62 19 66 25 Q68 29 66.7 33 L70.2 36.3 Q70 37.5 67.7 37.8 L67.5 40 Q68.5 41.8 66.9 42.5 Q66.8 46.7 63.6 48 Q57.5 50.1 51 46 Q46 43 43 38Z"
          : three
            ? "M32 23 Q44 16 57 19 Q67 21 68 29 L67.4 36 Q67.8 43 61.8 47 Q57 50.7 52.1 50.7 Q39.2 48 35 40 Q31.4 34 32 23Z"
            : "M33 25 Q38 17 51 17 Q64 17 68 26 L67 36 Q66.5 43 60.5 47 Q55 50.5 50.8 51 Q45.5 50 40.8 47 Q34.7 42.9 33.6 37Z";
        path(
          mask,
          grad(37, 33, 66, 40, [
            [0, "#e8bcaa"],
            [0.28, "#ffe3cb"],
            [0.72, "#f9d8bf"],
            [1, "#e9b9a5"],
          ]),
          "#8b6868",
          1,
        );
        function eye(x, y, w, mirror) {
          g.save();
          g.translate(x, y);
          g.scale(w * mirror, attack ? 0.75 : 1);
          if (pose === 4) {
            line("M-4.6 1.5 Q-.3 4 4.8 -.3 M3.4 .8 L5 .5", "#444055", 1.25);
            g.restore();
            return;
          }
          path(
            "M-4.7 1.1 Q-2.5 -2.7 .7 -2.7 Q3.4 -2.7 4.5 -1.2 Q4.2 1.9 2.5 3.9 Q-.1 6 -3.1 3.8 Q-4.2 3 -4.7 1.1Z",
            "#fff5e4",
            null,
          );
          // Both irises move toward the same point even though the lids are mirrored.
          g.save();
          g.translate(
            (pose === 5 ? 1.4 : attack ? 0.9 : three ? 0.62 : 0.23) * mirror,
            0,
          );
          path(
            "M-2.9 -.9 Q-.6 -3 1.7 -1.8 Q3.1 -.9 2.5 1.8 Q2.3 3.8 -.4 4.3 Q-2.8 4.1 -3.2 2Z",
            "#4e6c96",
            null,
          );
          path(
            "M-2.5 2.4 Q-.8 3.1 2.4 1.7 Q1.4 4.3 -.6 4 Q-1.8 4 -2.5 3.6Z",
            "#88bbc8",
            null,
          );
          dot(-0.95, -0.85, 1.9, 2.8, "#30344d");
          dot(-0.8 * mirror - 0.8, -1.6, 1.85, 1.75, "#fff7e5");
          dot(1.2 * mirror, 2.35, 1.1, 1.1, "#c8dedb");
          g.restore();
          line(
            "M-4.8 1.3 Q-2.6 -2.9 .7 -2.8 Q3 -2.9 4.5 -1.6 L5.8 -2.8",
            "#373346",
            1.45,
          );
          line("M3.3 -2.2 l1.4 -1.5", "#434052", 0.85);
          g.restore();
        }
        if (side) {
          eye(62, 33.7, 0.72, 1);
          line("M58.2 29.9 q2.3 -1.8 5.4 -.9", "#806a76", 1);
          line("M63.2 41.6 q1.6 1 3.5 -.3", "#a87579", 0.9);
          line("M57 39.2 l3.2 -.25", "#e8ac9c", 1.45);
        } else {
          const lx = three ? 46 : 42.9,
            rx = three ? 61.8 : 59.1;
          eye(lx, 35, three ? 0.94 : 0.99, -1);
          eye(rx, three ? 33.7 : 34.6, three ? 0.64 : 0.96, 1);
          line(
            "M" +
              (lx - 3.5) +
              " " +
              (pose === 5 ? 29.4 : 30.4) +
              (attack ? " q2 -.3 5.9 1.5" : " q2.8 -1.8 5.9 -.4"),
            "#806778",
            1,
          );
          line(
            "M" +
              (rx - 2.7) +
              " 29.5" +
              (attack ? " q2.3 -.4 4.9 -1.45" : " q2.3 -1.25 4.9 -.15"),
            "#806778",
            1,
          );
          const nose = three ? 57.5 : 51;
          line("M" + nose + " 39.1 l1 .5", "#cf9989", 0.85);
          const mx = three ? 55 : 50;
          if (attack)
            line("M" + (mx - 1) + " 44 q2 -.9 4 -1.5", "#986d74", 1.2);
          else if (pose === 5) {
            path(
              "M" +
                (mx - 2.2) +
                " 43.3 q3.4 .7 5.9 -.9 q-.9 2.9 -3.1 3.1 q-1.7 0 -2.8 -2.2Z",
              "#b97879",
              "#aa7473",
              0.52,
            );
            line("M" + mx + " 45 q.9 .4 1.9 -.3", "#e9aabb", 0.78);
          } else {
            line("M" + (mx - 2.4) + " 43.7 q2.9 1.6 5.7 -.85", "#aa7473", 1.1);
            line("M" + (mx - 0.2) + " 45.05 l1.7 -.15", "#e8b4a5", 0.75);
          }
          line(
            "M" + (lx - 4) + " 40.3 l3 .6 M" + (rx + 1) + " 39.6 l2.4 -.5",
            "#e6a99a",
            1.5,
          );
        }
        g.restore();
        path(
          side
            ? "M29 32 Q28 16 45 12 Q63 7 70 21 Q70 27 67 29 L64 24 Q61 29 57 30 L59 24 Q53 31 48 32 L50 27 Q43 36 37 36 L38 30 L30 39Z"
            : "M30 30 Q32 15 44 12 Q61 6 69 18 Q72 24 69 31 L64 26 L64 29 Q60 26 57 22 Q57 27 51 31 Q51 28 52 24 Q47 32 42 32.4 L44 27 Q39 32 34 34 L35 29 L30 37Z",
          hairpaint,
        );
        path(
          "M34 24 Q39 15 49 14 L44 18 L45 17 L40 22 L39 20Z",
          "#8aa6c1",
          null,
        );
        path(
          "M48 16 Q57 11 63 17 L59 16 L61 19 L54 17 L50 20Z",
          "#7796b7",
          null,
        );
        line("M48 21 Q47 28 43 32 M57 21 Q57 27 52 30", "#416081", 0.9);
        path(
          "M32 29 Q31 40 37 44 Q39 49 33 54 Q35 50 31 47 Q25 43 27 35Z",
          hairpaint,
        );
        path(
          side
            ? "M38 25 Q39 38 34 44 Q33 49 38 52 Q30 53 29 47 Q27 36 31 26Z"
            : "M68 24 Q75 33 69 41 Q65 47 68 50 Q71 52 73 49 Q73 55 67 55 Q59 53 63 45 Q69 38 66 31Z",
          hairpaint,
        );
        line("M28 37 Q28 43 33 46 M67 47 Q65 53 70 53", "#9cbad1", 1);
      } else {
        if (face === 3) {
          path("M62 23 Q70 27 70 34 L72 36 L69 39 Q67 44 64 45 L61 41Z", skin);
          line("M68 33 l2 -.6", ink);
        }
        path(
          "M29 22 Q43 7 58 12 Q72 13 73 31 Q76 41 69 58 Q66 66 73 75 Q65 75 61 70 Q63 79 56 84 Q57 75 52 72 Q49 80 42 82 Q45 74 41 68 Q36 75 31 73 Q37 63 32 52 Q23 38 29 22Z",
          hairpaint,
        );
        line(
          "M36 21 Q29 40 37 52 Q42 60 36 70 M48 20 Q44 40 49 55 Q54 66 48 74 M61 22 Q69 36 62 50 Q57 61 63 69",
          shine,
          1.25,
        );
        for (let i = 0; i < 4; i++)
          line("M" + (35 + i * 7) + " 26 q-3 9 1 19", hshadow, 0.75);
      }
      // Braided silver headband, off-centre shell flower and jade ribbon.
      line("M29 27 Q32 14 44 10 Q59 5 68 17", "#303c58", 2.7);
      line("M30 25 Q36 10 49 10 Q60 8 67 16", "#dfddd9", 1.8);
      const fx = side ? 37 : three ? 34 : 32,
        fy = 22;
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * 0.4,
          px = fx + Math.cos(a) * 3.3,
          py = fy + Math.sin(a) * 3;
        path(
          "M" +
            fx +
            " " +
            fy +
            " Q" +
            (px - 2) +
            " " +
            (py - 3) +
            " " +
            px +
            " " +
            (py - 1) +
            " Q" +
            (px + 2) +
            " " +
            (py + 1) +
            " " +
            fx +
            " " +
            fy +
            "Z",
          "#f7edda",
          "#ada6b4",
          0.7,
        );
      }
      dot(fx - 1, fy - 1, 2, 2, gold);
      path(
        "M" + (fx - 1) + " 25 q-3 4 -7 6 l2 -1 -2 5 q6 -3 8 -9Z",
        jade,
        "#4c7086",
        0.85,
      );
      line("M46 11 Q41 4 47 3 Q53 2 55 6", "#586b90", 1.3);
      g.restore();
      // Collapse subpixel coverage to a transparent, fixed-palette pixel grid.
      const small = document.createElement("canvas");
      small.width = W;
      small.height = H;
      const sm = small.getContext("2d", { willReadFrequently: true });
      sm.imageSmoothingQuality = "high";
      sm.drawImage(c, 0, 0, W, H);
      const data = sm.getImageData(0, 0, W, H),
        p = data.data;
      for (let i = 0; i < p.length; i += 4) {
        if (p[i + 3] < 93) {
          p[i] = p[i + 1] = p[i + 2] = p[i + 3] = 0;
          continue;
        }
        let nearest = 0,
          best = Infinity;
        for (let k = 0; k < pal.length; k++) {
          const [rr, gg, bb] = pal[k],
            d =
              (p[i] - rr) ** 2 +
              1.5 * (p[i + 1] - gg) ** 2 +
              (p[i + 2] - bb) ** 2;
          if (d < best) {
            best = d;
            nearest = k;
          }
        }
        p[i] = pal[nearest][0];
        p[i + 1] = pal[nearest][1];
        p[i + 2] = pal[nearest][2];
        p[i + 3] = 255;
      }
      sm.putImageData(data, 0, 0);
      return small;
    }
    for (let y = 0; y < rows; y++)
      for (const [col, { name, rect }] of layout.slots.entries()) {
        const [x, top, w, h] = rect;
        const part = draw(y, name);
        const rgba = part.getContext("2d").getImageData(0, 0, W, H).data;
        for (let py = 0; py < H; py++)
          for (let px = 0; px < W; px++) {
            if (
              (px < x || px >= x + w || py < top || py >= top + h) &&
              rgba[(py * W + px) * 4 + 3]
            )
              throw Error(
                `Skin template clips ${name} in row ${y} at ${px},${py}`,
              );
          }
        out.drawImage(
          part,
          x,
          top,
          w,
          h,
          col * layout.cell,
          y * layout.cell,
          w,
          h,
        );
      }
    const pixels = out.getImageData(0, 0, atlas.width, atlas.height).data,
      lookup = new Map(
        pal.map((p, i) => [p[0] * 65536 + p[1] * 256 + p[2], i + 1]),
      ),
      indices = [];
    for (let y = 0; y < atlas.height; y++) {
      indices.push(0);
      for (let x = 0; x < atlas.width; x++) {
        const i = (x + y * atlas.width) * 4;
        indices.push(
          pixels[i + 3]
            ? lookup.get(
                pixels[i] * 65536 + pixels[i + 1] * 256 + pixels[i + 2],
              )
            : 0,
        );
      }
    }
    return {
      w: atlas.width,
      h: atlas.height,
      palette: [0, 0, 0, ...pal.flat()],
      indices,
    };
  }, layout);
  await mkdir("apps/web/src/assets", { recursive: true });
  function chunk(name, data) {
    const id = Buffer.from(name),
      header = Buffer.alloc(4),
      tail = Buffer.alloc(4);
    header.writeUInt32BE(data.length);
    let crc = 0xffffffff;
    for (const b of Buffer.concat([id, data])) {
      crc ^= b;
      for (let k = 0; k < 8; k++)
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    tail.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
    return Buffer.concat([header, id, data, tail]);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(png.w);
  header.writeUInt32BE(png.h, 4);
  header[8] = 8;
  header[9] = 3;
  async function writeSkin(name, palette) {
    const bytes = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header),
      chunk("PLTE", Buffer.from(palette)),
      chunk("tRNS", Buffer.from([0])),
      chunk("IDAT", deflateSync(Buffer.from(png.indices), { level: 9 })),
      chunk("IEND", Buffer.alloc(0)),
    ]);
    await writeFile("apps/web/src/assets/" + name + ".png", bytes);
  }
  await writeSkin("tide-swordswoman", png.palette);
  const autumn = png.palette.slice();
  const swatches = {
    7: "452b3c",
    8: "5d3442",
    9: "78444d",
    10: "965962",
    11: "b67876",
    12: "d59c91",
    13: "e7bbaa",
    14: "422e40",
    15: "624250",
    16: "805463",
    17: "a57479",
    18: "c29b99",
    36: "805838",
    37: "ad7543",
    38: "d6a768",
    39: "eed4a0",
  };
  for (const [index, hex] of Object.entries(swatches))
    for (let c = 0; c < 3; c++)
      autumn[(Number(index) + 1) * 3 + c] = parseInt(
        hex.slice(2 * c, 2 * c + 2),
        16,
      );
  await writeSkin("maple-swordswoman", autumn);
} finally {
  await browser.close();
}
