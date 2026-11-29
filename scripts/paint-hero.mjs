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
      "24474f",
      "30626a",
      "428686",
      "69aba4",
      "94cbc1",
      "b9e1cd",
      "8c4350",
      "ba6370",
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
        [0, "#394762"],
        [0.4, "#3c5474"],
        [0.7, "#567496"],
        [1, "#7cb8b6"],
      ]);
      function leg(x, y) {
        g.save();
        g.translate(x, y);
        path("M-4 0 Q-5 7 -3 13 L-3 21 Q0 25 4 21 L4 11 L5 0Z", skin);
        path("M-3 8 Q0 10 4 8 L4 21 L-3 21Z", "#36415a");
        line("M-3 10 L3 12 L-2 16 L4 18", gold, 1.15);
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
        "M34 37 Q28 42 28 55 Q29 72 16 83 Q22 83 27 77 Q23 87 14 92 Q25 92 32 84 Q39 76 39 65 Q40 53 47 44Z",
        hairpaint,
      );
      path(
        "M64 36 Q74 43 73 57 Q71 69 76 77 Q83 84 91 82 Q87 90 77 85 L82 93 Q71 90 66 82 Q60 70 63 56Z",
        hairpaint,
      );
      line("M32 55 Q28 78 21 82 M32 72 Q29 88 22 91", shine, 1.35);
      line("M69 49 Q68 61 69 70 Q71 80 85 84", "#7d9faf", 1.4);
      path("M28 59 Q32 61 39 59 L38 63 Q32 65 28 63Z", gold, "#7e594a", 0.7);
      path("M64 53 Q68 56 73 54 L72 57 Q68 59 64 57Z", gold, "#7e594a", 0.7);
      path(
        "M31 62 Q30 78 20 86 L24 85 L21 91 Q32 82 34 63Z",
        "#428686",
        "#30626a",
        0.7,
      );
      line("M34 65 Q32 81 25 87", "#b9e1cd", 0.85);
      g.restore();
      // Split travelling coat and an ivory pleated underskirt.
      layer = "skirt";
      g.save();
      g.translate(three ? 1 : 0, 0);
      path(
        "M39 73 Q36 82 31 90 L20 106 L30 103 L26 110 L39 107 L44 113 L52 108 L60 111 L66 105 L77 108 L74 101 L82 103 Q69 86 63 74Z",
        "#9cbabd",
      );
      path(
        "M38 75 Q34 90 21 104 L34 100 L31 107 Q42 104 47 100 L50 106 Q62 104 68 99 L77 103 Q70 88 63 74Z",
        grad(31, 76, 68, 108, [
          [0, "#24474f"],
          [0.5, "#30626a"],
          [1, "#69aba4"],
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
          "M39 74 Q51 78 61 73 Q57 85 50 94 L36 109 L38 99 L31 103 Q41 87 39 74Z",
          silk,
          "#65798a",
        );
        path(
          "M58 76 Q62 88 70 95 L66 95 L70 101 Q58 94 53 84Z",
          "#426d78",
          "#32425a",
          0.9,
        );
        path(
          "M41 76 Q46 79 53 77 Q45 92 36 101 Q41 90 41 76Z",
          "#c6c9cf",
          null,
        );
        line("M34 102 Q46 92 56 77 M60 82 Q63 90 67 94", gold, 1.45);
        line(
          "M39 96 q8 -3 12 -13 m-7 9 q-4 -1 -3 -4 m6 0 q2 -5 6 -5",
          "#548293",
          1.25,
        );
        path(
          "M55 76 Q55 87 60 98 L59 102 L63 99 L65 106 Q62 89 59 76Z",
          "#aa5967",
          "#785d6a",
          0.8,
        );
        g.restore();
      } else {
        path("M44 76 Q46 83 38 98 L43 95 L46 99 Q53 84 52 77Z", "#758ba7");
        path("M54 76 Q56 86 62 91 L60 85 L65 86 Q61 78 58 75Z", jade);
      }
      g.restore();
      layer = "bodice";
      path("M41 53 Q49 50 60 53 L65 60 L62 73 Q53 79 39 73 L36 60Z", coat);
      if (!back) {
        path("M40 53 L48 52 L61 60 L58 71 L42 68Z", "#428686");
        path(
          "M43 52 L51 56 L58 52 L61 54 L50 64 L40 70 L41 64 L52 57Z",
          silk,
          "#63758a",
          1.05,
        );
        line("M41 68 L54 59 L60 54 M57 70 l4 -9", gold, 1.25);
        path("M49 60 L51 58 L53 60 L51 64Z", "#94cbc1", "#b18d61", 0.7);
        dot(55, 66, 2, 2, "#b9e1cd");
      } else line("M40 55 Q51 62 61 55", gold, 1.1);
      path("M39 70 Q50 74 62 69 L62 76 Q50 80 39 75Z", "#39445e");
      line("M40 71 Q50 74 61 70", gold);
      path("M38 69 L60 73 L60 76 L38 73Z", "#8c4350", "#5d4051", 0.8);
      path("M48 71 L52 70 L55 73 L51 76 L48 74Z", gold, "#5a493e", 0.8);
      dot(50, 72, 2, 2, "#b9e1cd");
      dot(56, 72, 2, 2, "#f4d49a");
      // Arm and blade track the leg cycle. The contact pose carries the full extension.
      function arm(x, y, angle, left) {
        layer = left ? "leftArm" : "rightArm";
        g.save();
        g.translate(x, y);
        g.rotate(angle);
        path("M-3 -1 Q-6 -1 -6 4 L-4 13 L1 15 Q4 8 3 3Z", coat);
        path("M-4 -2 Q2 -3 4 3 L3 7 L-5 6Z", "#428686", "#344360", 1);
        line("M-4 3 L2 5 M-3 7 L1 8", gold, 0.9);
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
      g.scale(0.97, 1.02);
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
          g.scale(w * mirror, attack ? 0.66 : 0.79);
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
            "#30626a",
            null,
          );
          path(
            "M-2.5 2.4 Q-.8 3.1 2.4 1.7 Q1.4 4.3 -.6 4 Q-1.8 4 -2.5 3.6Z",
            "#69aba4",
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
            : "M29 33 Q28 19 42 13 Q57 6 66 15 Q72 20 70 31 Q64 28 61 20 Q61 26 57 29 L58 22 Q51 27 44 29 L47 23 Q41 30 35 34 L37 28 L29 38Z",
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
      // A half-up knot, a leaf-shaped hairpin and a free vermilion tie.
      path("M46 13 Q40 9 45 5 Q49 1 56 5 Q61 9 56 15Z", "#414665", ink, 1.1);
      line("M45 8 Q49 4 54 6 M46 10 Q50 6 55 8", "#789ebc", 1.1);
      path(
        "M43 11 Q49 8 57 12 L55 14 Q49 11 44 14Z",
        "#8c4350",
        "#58405a",
        0.8,
      );
      path(
        "M43 12 Q36 13 31 21 L33 21 L29 28 Q39 22 45 14Z",
        "#ba6370",
        "#785d6a",
        0.8,
      );
      line("M38 16 Q35 19 33 22", "#e8b4a5", 1);
      line("M33 24 L54 9 L62 6", "#735a49", 2.4);
      line("M34 23 L55 9 L62 6", "#f4d49a", 1.1);
      path("M55 10 Q57 4 64 5 Q63 9 55 10Z", "#94cbc1", "#548293", 0.85);
      path("M34 21 Q27 19 25 16 Q32 16 35 19Z", "#f6eee1", "#b18d61", 0.8);
      path("M34 21 Q29 26 26 25 Q28 21 34 20Z", "#b9e1cd", "#548293", 0.8);
      dot(32, 20, 2, 2, gold);
      line("M31 23 Q28 26 29 30", gold, 0.9);
      path("M29 29 l2 3 -2 3 -2 -3Z", "#69aba4", "#405576", 0.65);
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
  async function writeSkin(path, palette, indices = png.indices) {
    const bytes = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header),
      chunk("PLTE", Buffer.from(palette)),
      chunk("tRNS", Buffer.from([0])),
      chunk("IDAT", deflateSync(Buffer.from(indices), { level: 9 })),
      chunk("IEND", Buffer.alloc(0)),
    ]);
    await writeFile(path, bytes);
  }
  await writeSkin("apps/web/src/assets/tide-swordswoman.png", png.palette);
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
    46: "4e3246",
    47: "784351",
    48: "a15a64",
    49: "be7b79",
    50: "d7a494",
    51: "f0c9b1",
  };
  for (const [index, hex] of Object.entries(swatches))
    for (let c = 0; c < 3; c++)
      autumn[(Number(index) + 1) * 3 + c] = parseInt(
        hex.slice(2 * c, 2 * c + 2),
        16,
      );
  await writeSkin("apps/web/src/assets/maple-swordswoman.png", autumn);
  // A paintable value study. Every transparent texel and each pose stays aligned to v1.
  const guide = Buffer.from(png.indices);
  const ramps = [
    ["33404c", "5d7380", "889ea7", "b6c7cc", "e3eae8"], // body, limbs
    ["34404d", "56677a", "8499ab", "afc4cc", "dee8e8"], // hair and expressions
    ["324b50", "4f7375", "82a09b", "adc6bb", "dfe9d7"], // cloth
    ["4b4351", "766a7a", "a89fa4", "c8bfc0", "ece4df"], // blade
  ];
  for (let y = 0; y < png.h; y++) {
    for (let x = 0; x < png.w; x++) {
      const i = y * (png.w + 1) + x + 1,
        index = guide[i];
      if (!index) continue;
      const [r, g, b] = png.palette.slice(index * 3, index * 3 + 3);
      const value = 0.213 * r + 0.715 * g + 0.072 * b;
      const slot = Math.floor(x / layout.cell);
      const ramp =
        slot === 7
          ? 3
          : slot === 3 || slot === 4
            ? 2
            : slot === 2 || slot >= 8
              ? 1
              : 0;
      guide[i] = 1 + ramp * 5 + Math.min(4, Math.floor(value / 51));
    }
  }
  const guideColors = [
    0,
    0,
    0,
    ...ramps
      .flat()
      .flatMap((h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))),
  ];
  await mkdir("apps/web/public/skins", { recursive: true });
  await writeSkin(
    "apps/web/public/skins/hero-template-v1.png",
    guideColors,
    guide,
  );
} finally {
  await browser.close();
}
