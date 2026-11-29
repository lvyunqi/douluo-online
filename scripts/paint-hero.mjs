// Original pixel character painted as overlapping masks. Run from the repository
// root with Node and Chrome to regenerate the production sprite atlas.
import { chromium } from "playwright-core";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage();
  const layout = JSON.parse(await readFile("content/hero-skin.json", "utf8"));
  function paint({ layout, frost, male = false }) {
    const W = 104,
      H = 140,
      S = 3,
      rows = layout.directions.length;
    const atlas = document.createElement("canvas");
    atlas.width = layout.width;
    atlas.height = layout.height;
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
      "443956",
      "5a496c",
      "796489",
      "a18bab",
      "cbbbd1",
      "dce5ed",
      "a0b9c8",
      "8096aa",
      "57485c",
      "706174",
      "938097",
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
      function leg(x, y) {
        g.save();
        g.translate(x, y);
        path("M-4 0 Q-5 7 -3 13 L-3 21 Q0 25 4 21 L4 11 L5 0Z", male ? "#405576" : skin);
        if (male) path("M-5 -5 L5 -5 L5 3 L3 9 L-4 9 L-5 2Z", "#405576");
        path("M-3 8 Q0 10 4 8 L4 21 L-3 21Z", "#36415a");
        if (frost) {
          path("M-3 9 L1 7 L4 10 L3 16 L0 19 L-3 15Z", "#a0b9c8", "#5a496c", 1);
          line("M0 10 L1 16", "#dce5ed", 1);
        } else line("M-3 10 L3 12 L-2 16 L4 18", gold, 1.15);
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
      if (!frost && !male) {
        layer = "hair";
        // Long locks fall behind the shoulders. The loose ends move on the hair-tip joints.
        path(
          "M36 34 C32 39 35 51 32 61 C29 71 32 79 27 88 Q36 83 37 73 L36 83 Q42 70 40 60 Q40 49 44 41Z",
          "#405576",
        );
        path(
          "M60 34 Q68 36 67 49 C65 62 71 68 70 80 Q70 87 74 91 Q64 87 62 73 L61 79 Q56 69 59 57 Q62 44 58 40Z",
          "#405576",
        );
        path(
          "M35 44 Q38 49 35 60 Q32 70 34 78 Q35 67 38 61 Q41 50 38 43Z",
          "#62748b",
          null,
        );
        path(
          "M65 45 Q61 60 65 69 Q68 77 67 83 Q71 78 68 68 Q64 57 66 47Z",
          "#64728b",
          null,
        );
        path(
          "M60 42 Q64 44 68 41 L67 45 Q64 48 60 46Z",
          "#548293",
          "#344360",
          0.8,
        );
        path(
          "M64 45 Q63 59 71 65 L68 64 L71 70 Q62 63 61 47Z",
          "#8c4350",
          "#785d6a",
          0.65,
        );
        line("M62 43 L66 44", gold, 1);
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
      }
      // Keep facial landmarks in one bind pose. A blink changes the lids, not the skull.
      layer = { 3: "focus", 4: "blink", 5: "glance" }[pose] ?? "head";
      const hairDark = "#30344d",
        hairMid = frost ? "#a0b9c8" : "#414d67",
        hairLight = frost ? "#dce5ed" : "#687b90";
      const cheek = "#dfb49f";
      g.save();
      // Smaller face anchored at the collar, keeping the eyes in the original head slot.
      g.translate(51, 52);
      g.scale(0.9, 0.93);
      g.translate(-51, -52);
      // The neck remains visible between the jaw and the cross collar.
      path(
        "M46 44 L56 43 L56 51 L60 53 Q55 56 49 54 L44 52 Q47 50 46 44Z",
        cheek,
        "#8c747c",
        0.8,
      );
      const skull = side
        ? "M33 34 Q32 16 45 13 Q59 9 65 19 Q70 27 66 37 L61 43 L38 45Z"
        : "M32 32 C31 20 38 12 48 11 C60 9 68 17 69 28 Q71 38 64 47 L39 47 Q32 44 32 32Z";
      path(skull, hairMid, hairDark, 1.35);
      function lid(x, y, width, mirror) {
        if (layer !== slot) return;
        g.save();
        g.translate(x, y);
        g.scale(width * mirror, male ? 0.91 : attack ? 1 : 1.18);
        // The outer corner is higher than the inner corner, with one sharp lamp reflection.
        if (pose === 4) {
          line("M-3.6 .7 Q.2 2.1 3.7 -.2 L4.4 -.9", "#4b4051", 1.1);
        } else {
          path(
            "M-3.7 .6 Q-.7 -2.4 3.9 -.75 Q2.6 2.6 -.2 2.65 Q-2.4 2 -3.7 .6Z",
            "#f6eee1",
            null,
          );
          const pupilX = (pose === 5 ? 1 : 0.15) * mirror;
          g.translate(pupilX, 0);
          path(
            "M-1.4 -.9 Q.1 -1.9 1.8 -.95 L1.65 1.25 Q.5 2.7 -.9 1.85Z",
            "#34606c",
            null,
          );
          dot(-0.65, -0.8, 1.5, 2.1, "#30344d");
          dot(-0.28, 1.24, 1.2, 0.95, "#69aba4");
          dot(-0.7 * mirror, -0.8, 1, 0.95, "#fff7e5");
          g.translate(-pupilX, 0);
          line(
            "M-3.6 .6 Q-.4 -2.1 3.5 -.8 L4.4 -1.6",
            "#413748",
            attack ? 1.4 : 1,
          );
        }
        g.restore();
      }
      if (!back) {
        const shape = side
          ? "M44 23 Q53 17 62 22 L65 27 L64.5 31 Q64.5 33.5 67 35 L65 36.5 L65.3 39 L64 40.4 Q63.8 44 59 46 L54 47 Q46 44 43 35Z"
          : three
            ? "M35 26 Q41 17 54 19 Q64 19 66 28 L65.6 32 L67 35 L65.4 36 Q65 42 60 45.5 L55.6 48.6 Q51 49.2 44 45.7 Q36 42 34.7 35Z"
            : "M34.5 27 Q37 19 49 18 Q61 18 66 25 L65.8 33 Q65.5 40 61.3 43.5 Q55.6 48.3 51.2 49.1 Q45.5 47.7 40.2 43.4 Q35.2 39.4 35 33Z";
        g.save();
        g.translate(51, 37);
        g.scale(0.95, 0.98);
        g.translate(-51, -37);
        path(
          shape,
          grad(35, 28, 65, 40, [
            [0, "#e4b8a4"],
            [0.32, "#ffe3cb"],
            [0.67, "#f4d3b8"],
            [0.86, "#e4b8a4"],
            [1, "#c89385"],
          ]),
          "#976f72",
          0.9,
        );
        if (side) {
          lid(59.8, 31.5, 0.72, 1);
          line("M57.1 28.8 Q59 27.3 62.6 28.1", "#785d6a", 0.8);
          line("M61 40 Q62.8 40.7 64.5 39.8", "#aa7473", 0.85);
        } else {
          const lx = three ? 47.2 : 43.1,
            rx = three ? 60.7 : 58.5;
          lid(lx, 32.3, 1, -1);
          lid(rx, three ? 31.6 : 32.3, three ? 0.73 : 0.98, 1);
          line(
            `M${lx - 3.1} 28.9 q2.6 -1.4 5.5 -.35 M${rx - 2.1} 28.4 q2.4 -1 4.8 -.15`,
            "#836875",
            0.85,
          );
          const nx = three ? 56.2 : 51;
          line(`M${nx + 0.3} 35.7 l.7 1.3 -1 .3`, "#d8a38d", 0.68);
          const mx = three ? 55.6 : 51.1;
          line(
            `M${mx - 2.4} 41.5 q2.5 1.1 5.1 -.45`,
            "#a87375",
            attack ? 1 : 0.8,
          );
          dot(mx - 0.1, 42.5, 1.55, 0.8, "#e8b4a5");
          line(
            `M${lx - 3} 36.8 q1.3 .6 2.6 .6 M${rx + 0.8} 36.4 q1.2 .2 2.3 -.4`,
            "#e8b4a5",
            1.1,
          );
        }
        g.restore();
        if (male) {
          path("M32 34 Q29 20 41 14 Q47 8 59 13 Q66 16 68 25 L63 22 L66 28 L59 25 L58 19 Q52 27 45 28 L48 22 L38 30 L38 36 L34 32 L34 39Z", "#32425a");
          line("M35 25 Q40 17 47 16 M48 19 Q55 12 61 17", "#687ba1", 1.4);
          if (!side) line("M40 29 l6 -1 M56 28 l5 1", ink, 1.35);
        } else if (!frost) {
          // One broad side part leaves the eyes clear. Each cheek lock has a distinct tapered end.
          path(
            side
              ? "M33 34 Q31 19 43 14 Q57 9 63 19 L65 25 Q61 23 59 19 Q54 26 47 28 L51 22 Q44 27 39 37 L37 42 Q34 40 33 34Z"
              : "M32.4 33 Q30.6 21 41 14 Q51 8.4 60 14 Q67 17 68 27 Q63 24 58 18.5 Q54 24 44 27.2 L47 23.4 Q40 25.2 36.8 35.5 L35.5 40 Q32.5 38 32.4 33Z",
            hairMid,
            hairDark,
            1.1,
          );
          path(
            "M36 25 Q41 16 51 14 Q45 17.5 42.3 21 L44 18.7 Q39.5 22 36 25Z",
            hairLight,
            null,
          );
          path("M52 14 Q60 13.7 64 19 Q60.5 16.3 57 16.7Z", "#586783", null);
          path(
            "M35 27 Q35.8 20.2 42.3 16.6 L39.4 20 Q44 16.1 49.3 15.4 Q44.2 18.6 42.4 20.6 L43.3 18.7 Q38.6 21.4 35 27Z",
            "#64728b",
            null,
          );
          line(
            "M40 23.2 Q47.5 20.5 54.7 15.8 M57 15.8 Q59.2 17.1 61 20.4",
            "#525d84",
            0.95,
          );
          path(
            "M34.4 30 Q33.5 36 37 41.2 Q39.5 46 36.8 50 Q37.3 46.1 34.2 42.8 Q30.7 38 32.1 32Z",
            hairMid,
            hairDark,
            0.85,
          );
          if (!side)
            path(
              "M65.5 26 Q69 31.6 66.3 38.3 Q63.6 43.7 65 48 Q62.1 46.3 62.4 41.7 Q62.6 36.8 65.1 33.7Z",
              hairMid,
              hairDark,
              0.8,
            );
        }
      } else if (male) {
        path("M32 28 Q31 14 48 12 Q63 10 69 26 L65 38 L61 43 L59 39 L56 45 L51 41 L46 45 L43 39 L39 42 L34 36Z", "#32425a");
        line("M38 22 Q45 15 54 15 M49 38 Q57 35 61 26", "#536d93", 1.4);
      } else if (!frost) {
        path(
          "M33 24 Q36.5 13 49 11 Q62 10.2 67.3 20 Q71.2 29.4 65.5 37.2 L58 46 L44 46 Q32.5 38.6 33 24Z",
          hairMid,
          hairDark,
          1,
        );
        path(
          "M37 23 Q42.5 14.5 51 14 Q43.8 17 40.1 22 L42.3 18.9Z",
          hairLight,
          null,
        );
        path(
          "M37 19 Q31.7 30 40.5 38.4 Q44.8 41.8 49.5 42 Q41.1 35.6 40.7 29 Q37.8 29.4 37 19Z",
          "#36415a",
          null,
        );
        path(
          "M52 14.1 Q61.1 13.5 64.2 21.5 Q60.8 19.1 59.3 18.5 Q61.6 23.2 60.8 26 Q58.7 19.1 52 14.1Z",
          "#586783",
          null,
        );
        line(
          "M37 27 Q38 34.7 48 41 M64.5 23 Q65.4 33.9 55.4 41",
          "#536581",
          1.1,
        );
        path(
          "M45 42 Q51 38.8 57.5 42 Q56 51.2 59 58 Q61 64.5 56 73.5 Q57.2 68 54.8 64.1 Q54.6 73.7 48.6 78 Q51.1 72.2 49.3 65.5 Q43.7 55.8 45 42Z",
          hairMid,
          hairDark,
          1,
        );
        line("M49 46 Q46.6 55.5 53 62.8 Q55 68.1 51.6 73.1", hairLight, 1.1);
        path(
          "M44.7 42 Q51 39.8 58 42.1 L57.2 45.4 Q50.7 43.6 45.7 45.4Z",
          "#548293",
          "#344360",
          0.8,
        );
      }
      // The jade clasp is tucked behind the ear, below the crown. No ornament crosses the part.
      if (male) {
        path("M42 15 Q39 12 41 8 Q44 4 50 6 Q57 6 58 12 L54 16Z", "#30344d");
        line("M42 12 Q48 15 57 12", gold, 2);
      } else if (!frost) {
        const ornamentX = side ? 39 : three ? 37 : 34;
        path(
          `M${ornamentX} 30 q-3 -4 -4.8 -3.8 q.6 3.5 4.5 4.2 q-2.7 1.4 -4.1 3.4 q4.1 -.3 5.5 -3.2Z`,
          "#94cbc1",
          "#548293",
          0.75,
        );
        dot(ornamentX - 0.4, 30, 1.6, 1.5, gold);
        line(`M${ornamentX} 32 l-.4 3.5`, "#b18d61", 0.8);
        dot(ornamentX - 0.8, 35.2, 1.7, 1.8, "#d7b17b");
      }
      g.restore();
      if (male) {
        layer = "hair";
        path("M41 34 Q39 43 35 50 L32 58 L37 54 L36 61 Q44 51 46 38Z", "#32425a");
        line("M42 39 L37 53", "#687ba1", 1);
        layer = "bodice";
        path("M36 54 L45 50 L58 50 L66 53 L68 59 L62 70 L62 77 L39 77 L37 67 L33 60Z", "#405576");
        path("M36 54 L44 52 L54 56 L60 51 L66 53 L61 58 L48 64 L39 71 L40 66 L52 58Z", "#adcbd2");
        line("M37 57 L43 57 M43 69 L59 57 M58 69 L62 63", gold, 1.35);
        path("M38 71 L63 70 L62 77 L40 78Z", "#5a493e");
        path("M48 72 L54 71 L55 75 L49 76Z", gold);
        layer = "skirt";
        path("M38 75 L62 74 L67 94 L61 99 L54 96 L51 86 L47 96 L37 101 L34 97Z", "#405576");
        path("M39 76 L51 77 L45 95 L37 98Z", "#548293");
        path("M55 76 L61 75 L65 91 L60 93Z", "#32425a");
        line("M36 95 L43 92 L48 80 M58 82 L62 90", gold, 1.25);
      }
      if (frost) {
        // Paint these garments in the same bind space, onto the same joints.
        const plum = "#5a496c",
          lilac = "#a18bab",
          ice = "#dce5ed",
          silver = "#a0b9c8";
        layer = "hair";
        path(
          "M36 35 Q31 39 33 52 L29 62 L34 58 L35 65 Q40 56 40 47 L44 39Z",
          silver,
        );
        path("M62 35 Q70 41 66 51 L70 59 L65 57 L65 63 Q59 57 60 46Z", silver);
        line("M36 40 Q34 47 36 50 M64 39 Q66 45 64 50", ice, 1.2);
        path(
          "M65 49 Q68 58 75 65 L71 64 L72 69 Q64 63 62 51Z",
          lilac,
          plum,
          0.8,
        );
        layer = "skirt";
        path(
          "M38 73 L63 73 Q63 86 72 101 L70 113 L62 108 L60 101 L53 111 L47 106 L40 113 L31 109 Q37 94 36 82Z",
          plum,
        );
        path(
          "M39 76 Q48 79 54 75 L46 98 L36 107 Q39 94 39 76Z",
          lilac,
          "#796489",
          1,
        );
        path("M54 76 L60 75 L67 99 L63 106 L56 95Z", "#796489", "#443956", 1);
        line("M35 106 L44 101 L53 82 M59 98 L63 104 L66 100", silver, 1.3);
        if (!back) {
          path("M44 75 L58 76 L52 89 L43 94 L45 87 L39 88Z", ice, silver, 1);
          path(
            "M55 75 Q54 88 59 96 L57 96 L60 102 Q53 98 51 90Z",
            "#94cbc1",
            "#548293",
            0.8,
          );
        } else line("M45 82 L51 90 L57 81 M47 83 L51 86 L55 82", ice, 1.3);
        layer = "bodice";
        path("M39 53 Q49 50 61 53 L65 61 L61 75 L39 76 L36 59Z", plum);
        path(
          "M37 53 Q47 51 50 55 Q55 52 62 53 L67 60 L63 59 L63 64 L58 62 L55 68 L49 63 L44 65 L44 61 L35 61Z",
          ice,
          "#8096aa",
          1,
        );
        line("M38 57 Q44 59 49 58 M56 58 L63 56", silver, 1.5);
        path("M38 70 Q51 72 62 69 L61 76 L39 75Z", "#443956");
        line("M39 72 Q52 74 61 71", silver, 1.25);
        path("M48 71 L52 69 L55 72 L52 76Z", "#76acb9", ice, 0.9);
        // A silver fringe and temple feather change the contour of the shared face.
        layer = { 3: "focus", 4: "blink", 5: "glance" }[pose] ?? "head";
        g.save();
        g.translate(51, 52);
        g.scale(0.9, 0.93);
        g.translate(-51, -52);
        if (back) {
          path(
            "M32 28 Q31 14 48 11 Q60 10 68 20 Q71 30 66 44 L63 49 L61 43 L58 50 L56 45 L50 51 L47 46 L44 49 L43 43 L37 47 Q33 41 32 28Z",
            silver,
            "#586178",
            1.1,
          );
          line(
            "M38 21 Q34 31 40 40 M53 16 Q59 23 58 33 M63 24 L64 36",
            ice,
            1.15,
          );
        } else {
          path(
            "M33 30 Q31 19 42 13 Q58 6 66 19 L69 28 L63 23 L65 30 L59 27 L55 22 L56 29 L49 25 L44 30 L44 25 L37 32 L35 39Z",
            silver,
            "#586178",
            1.05,
          );
          path(
            "M33.5 31 Q32 22 38 17.2 Q36 21.6 36.2 23.2 Q39.6 19 44 17 Q39.6 22.2 37.8 29.2 Q35.8 32.3 35.1 38 L34 35Z",
            "#8096aa",
            "#8096aa",
            0.65,
          );
          path(
            "M46.2 15 Q52.7 13 56.9 15 Q52.6 14.7 48.5 18.1 L46 22 L46.6 18.8 L42.2 22.7Z",
            ice,
            null,
          );
          path(
            "M55 17 Q61 18 64.6 23 L65.5 27.2 L61.8 24.4 L62 26 Q58.2 23.4 55 17Z",
            "#8096aa",
            null,
          );
          path(
            "M65.7 23 Q70 27 66.8 39.5 L68 44.8 L65 43.2 L63 47.8 Q60.7 42.8 63 38 Q66.3 32.8 65.7 23Z",
            silver,
            "#64728b",
            0.85,
          );
          line(
            "M33.5 25 Q36.5 16 46.4 13.6 M51 13 Q55.9 12.8 60.2 15.8 M64 40 Q63 42.1 64.1 44",
            ice,
            0.95,
          );
        }
        path(
          "M34 30 Q29 24 29 18 L33 22 L33 17 Q38 22 36 29Z",
          ice,
          silver,
          0.85,
        );
        path("M34 29 L37 26 L38 30 L35 33Z", plum, "#cbbbd1", 0.8);
        g.restore();
      }
      // Upper sleeve, forearm and relaxed palm are painted around the same joint anchors.
      for (const [name, shoulder] of [
        ["leftArm", layout.handRig.leftShoulder],
        ["rightArm", layout.handRig.rightShoulder],
      ]) {
        layer = name;
        const left = name === "leftArm";
        g.save();
        g.translate(shoulder[0] - (!left && side ? 5 : 0), shoulder[1]);
        g.rotate(left ? (side ? 0.13 : 0.24) : -0.2);
        const fabric = frost ? "#5a496c" : coat;
        path(
          "M-4.8 -1.8 Q-.5 -4 3.6 -.7 L4.3 5.3 L2.5 14.3 L-3.3 15.5 L-4.5 9Z",
          fabric,
        );
        path(
          "M-3.5 12.7 Q-1.1 14 2.8 12.9 L2.7 21.3 L1.8 25.6 L-2.4 26.1 L-3.6 21Z",
          frost ? "#938097" : "#405576",
        );
        path(
          frost
            ? "M-5 -2 L2 -3 L4.7 .5 L4.3 6 L1.8 4.8 L-.4 7 L-5 5Z"
            : "M-4.9 -2 Q.2 -3.4 3.7 .6 L3.4 5.8 L-4.4 5Z",
          frost ? "#dce5ed" : "#428686",
          frost ? "#8096aa" : ink,
          0.95,
        );
        path(
          "M-3.6 19.1 Q-.5 20.4 2.8 18.9 L2.1 25.8 Q-.1 27 -2.7 25.8Z",
          frost ? "#a0b9c8" : silk,
          "#64728b",
          0.85,
        );
        line("M-2.6 21 L2 20.4", frost ? "#dce5ed" : gold, 1);
        path(
          "M-2.3 25.9 Q-.2 26.6 1.8 25.6 L2.6 28.7 L3 30.3 Q2.4 31.4 1.7 30.5 L1.1 29.4 L1.4 32.1 Q-.2 33.2 -1.3 32.2 L-2.5 30 Q-3.2 28.4 -2.3 25.9Z",
          skin,
          "#986f71",
          0.85,
        );
        line("M-1.2 27.1 L-.8 29.2", "#ffe3cb", 0.8);
        g.restore();
      }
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
    const shared = new Map();
    // Reject overlaps, including transparent padding inside a declared editable part.
    const occupied = new Uint8Array(atlas.width * atlas.height);
    function reserve(x, y, w, h) {
      if (x < 0 || y < 0 || x + w > atlas.width || y + h > atlas.height)
        throw Error("Skin tile outside atlas");
      for (let j = y; j < y + h; j++)
        for (let i = x; i < x + w; i++) {
          const k = j * atlas.width + i;
          if (occupied[k])
            throw Error("Overlapping skin tiles at " + i + "," + j);
          occupied[k] = 1;
        }
    }
    for (let y = 0; y < rows; y++) {
      let baseHead;
      for (const { name, rect, views } of layout.slots) {
        if (!views[y]) continue;
        const [x, top, w, h] = rect,
          [u, v] = views[y];
        const expression = ["blink", "glance", "focus"].includes(name);
        const part = draw(y, name);
        const ctx = part.getContext("2d"),
          rgba = ctx.getImageData(0, 0, W, H);
        if (name === "head") baseHead = rgba;
        for (let i = 0; i < rgba.data.length; i += 4) {
          if (expression) {
            if (
              rgba.data
                .subarray(i, i + 4)
                .every((val, k) => val === baseHead.data[i + k])
            ) {
              rgba.data.fill(0, i, i + 4);
              continue;
            }
            if (!rgba.data[i + 3])
              throw Error("Expression would erase base head: " + name);
          }
          const px = (i / 4) % W,
            py = Math.floor(i / (4 * W));
          if (
            (px < x || px >= x + w || py < top || py >= top + h) &&
            rgba.data[i + 3]
          )
            throw Error(
              `Skin template clips ${name} in view ${y} at ${px},${py}`,
            );
        }
        if (expression) ctx.putImageData(rgba, 0, 0);
        const tile = ctx.getImageData(x, top, w, h);
        const key = u + "," + v;
        const original = shared.get(key);
        if (original) {
          if (!tile.data.every((val, k) => val === original[k]))
            throw Error("Shared tile has different art: " + name + " " + y);
        } else {
          reserve(u, v, w, h);
          out.putImageData(tile, u, v);
          shared.set(key, tile.data);
        }
      }
    }
    // Continue the front and rear pigments at the two ends of each side strip.
    // The middle uses profile colours and can be repainted independently.
    function rowInk(pixels, y, width) {
      const ink = [];
      for (let x = 0; x < width; x++)
        if (pixels[(y * width + x) * 4 + 3]) ink.push(x);
      return ink;
    }
    for (const { name, rect, views, sides } of layout.slots) {
      if (!sides) continue;
      const [, , w, h] = rect,
        [destX, destY, sw] = sides;
      reserve(destX, destY, sw * 2, h);
      const profile = out.getImageData(...views[2], w, h).data;
      const front = out.getImageData(...views[0], w, h).data;
      const rear = out.getImageData(...views[4], w, h).data;
      const strip = out.createImageData(sw * 2, h);
      for (let j = 0; j < h; j++) {
        const frontInk = rowInk(front, j, w),
          rearInk = rowInk(rear, j, w),
          profileInk = rowInk(profile, j, w);
        const source = profileInk.length
          ? profile
          : rearInk.length
            ? rear
            : front;
        const ink = profileInk.length
          ? profileInk
          : rearInk.length
            ? rearInk
            : frontInk;
        if (!ink.length) continue;
        for (let side = 0; side < 2; side++)
          for (let i = 0; i < sw; i++) {
            const frontness = i / (sw - 1); // back to front, on both sides
            const fraction =
              name === "head"
                ? 0.14 + 0.2 * frontness
                : name === "hair"
                  ? (side ? 0.6 : 0.14) + 0.22 * frontness
                  : 0.18 + 0.65 * frontness;
            let pigment = source,
              x = ink[Math.round(fraction * (ink.length - 1))];
            if (i === 0 || i === sw - 1) {
              const border = i === 0 ? rearInk : frontInk;
              if (border.length) {
                pigment = i === 0 ? rear : front;
                const end = side === 0 ? 0.035 : 0.965;
                x = border[Math.round(end * (border.length - 1))];
              }
            }
            const k = (j * w + x) * 4;
            strip.data.set(
              pigment.subarray(k, k + 4),
              (j * sw * 2 + side * sw + i) * 4,
            );
          }
      }
      out.putImageData(strip, destX, destY);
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
  }
  const png = await page.evaluate(paint, { layout, frost: false });
  const frost = await page.evaluate(paint, { layout, frost: true });
  const ranger = await page.evaluate(paint, { layout, male: true });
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
  header[9] = 3;
  async function writeSkin(path, palette, indices = png.indices) {
    const packed = palette.length <= 16 * 3;
    header[8] = packed ? 4 : 8;
    let scanlines = Buffer.from(indices);
    if (packed) {
      const stride = 1 + Math.ceil(png.w / 2);
      scanlines = Buffer.alloc(stride * png.h);
      for (let y = 0; y < png.h; y++)
        for (let x = 0; x < png.w; x++)
          scanlines[y * stride + 1 + (x >> 1)] |=
            indices[y * (png.w + 1) + 1 + x] << (x % 2 ? 0 : 4);
    }
    const bytes = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      chunk("IHDR", header),
      chunk("PLTE", Buffer.from(palette)),
      chunk("tRNS", Buffer.from([0])),
      chunk("IDAT", deflateSync(scanlines, { level: 9 })),
      chunk("IEND", Buffer.alloc(0)),
    ]);
    await writeFile(path, bytes);
  }
  await writeSkin("apps/web/src/assets/tide-swordswoman.png", png.palette);
  await writeSkin("apps/web/src/assets/pine-ranger.png", ranger.palette, ranger.indices);
  await writeSkin(
    "apps/web/src/assets/frost-swordswoman.png",
    frost.palette,
    frost.indices,
  );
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
  // A paintable value study aligned to the production atlas.
  const guide = Buffer.from(png.indices);
  const ramps = [
    ["33404c", "5d7380", "889ea7", "b6c7cc", "e3eae8"], // body, limbs
    ["34404d", "56677a", "8499ab", "afc4cc", "dee8e8"], // hair and expressions
    ["324b50", "4f7375", "82a09b", "adc6bb", "dfe9d7"], // cloth
  ];
  const groups = new Uint8Array(png.w * png.h);
  for (const { name, rect, views, sides } of layout.slots) {
    const value = ["skirt", "bodice"].includes(name)
      ? 2
      : ["hair", "head", "blink", "glance", "focus"].includes(name)
        ? 1
        : 0;
    const mark = (x, y, w, h) => {
      for (let j = 0; j < h; j++)
        groups.fill(value, (y + j) * png.w + x, (y + j) * png.w + x + w);
    };
    for (const [x, y] of views) mark(x, y, rect[2], rect[3]);
    if (sides) mark(sides[0], sides[1], 2 * sides[2], rect[3]);
  }
  for (let y = 0; y < png.h; y++) {
    for (let x = 0; x < png.w; x++) {
      const i = y * (png.w + 1) + x + 1,
        index = guide[i];
      if (!index) continue;
      const [r, g, b] = png.palette.slice(index * 3, index * 3 + 3);
      const value = 0.213 * r + 0.715 * g + 0.072 * b;
      const ramp = groups[y * png.w + x];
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
    `apps/web/public/skins/hero-template-v${layout.version}.png`,
    guideColors,
    guide,
  );
} finally {
  await browser.close();
}
