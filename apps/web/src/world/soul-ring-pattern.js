const TAU = Math.PI * 2;

const recipes = [
  ["霜枝", ({ line, curve }) => {
    line([[-.38, .18], [-.12, .43], [.08, .56], [.38, .82]], 2, .076);
    for (let i = 0; i < 3; i++) {
      const u = i * .16;
      curve((t) => [-.17 + u + t * .24, .37 + u * .88 + .22 * Math.sin(t * 2.3)], 4);
      curve((t) => [-.02 + u - t * .23, .50 + u * .88 - .21 * Math.sin(t * 2.3)], 4, 0);
    }
  }],
  ["日晷", ({ line, diamond }) => {
    diamond(0, .51, .26, .38, 1, .077);
    diamond(0, .51, .13, .19, 2);
    for (const dir of [-1, 1]) {
      line([[dir * .14, .34], [dir * .32, .34], [dir * .43, .55]], 0);
      line([[dir * .15, .68], [dir * .33, .68], [dir * .43, .55]], 2);
    }
  }],
  ["星蕊", ({ line }) => {
    const points = Array.from({ length: 13 }, (_, i) => {
      const a = i * Math.PI / 6;
      const r = i % 2 === 0 ? 1 : .40;
      return [Math.cos(a) * r * .34, .5 + Math.sin(a) * r * .36];
    });
    line(points, 2, .069);
    line([[-.40, .48], [-.32, .64], [-.22, .49]], 0);
    line([[.22, .49], [.32, .35], [.40, .48]], 0);
  }],
  ["鳞波", ({ curve, line }) => {
    for (const [shift, tone] of [[0, 2], [.25, 0], [-.25, 0]]) {
      curve((t) => [-.42 + t * .84, .26 + shift + .31 * Math.sin(t * Math.PI) ** 1.6], 8, tone, .070);
    }
    line([[-.30, .28], [0, .12], [.30, .28]], 1);
  }],
  ["流火羽纹", ({ curve, detail }) => {
    curve((t) => [-.39 + t * .78, .19 + .64 * t ** (1.05 + detail * .24)], 9, 2, .079);
    for (let i = 1; i <= 4; i++) {
      const s = i * .16;
      for (const side of [-1, 1]) {
        curve((t) => [-.39 + s * .78 - t * (.24 - s * .09),
          .19 + .64 * s ** (1.05 + detail * .24) + side * (.24 - s * .12) * Math.sin(t * 2.24)], 4, side > 0 ? 1 : 0);
      }
    }
  }],
  ["双绞", ({ curve }) => {
    for (const side of [-1, 1]) {
      curve((t) => [-.49 + t * .98, .49 + side * .33 * Math.sin(t * TAU)], 14, side > 0 ? 1 : 2, .076);
      curve((t) => [-.48 + t * .96, .49 + side * .19 * Math.sin(t * TAU)], 9, 0);
    }
  }],
  ["水涡", ({ curve }) => {
    for (const side of [-1, 1]) {
      curve((t) => {
        const a = t * Math.PI * 1.55;
        return [side * (.15 + Math.cos(a) * .265 * (1 - t)), .5 + side * Math.sin(a) * .53 * (1 - t)];
      }, 12, side > 0 ? 2 : 1, .075);
    }
  }],
  ["回轨", ({ line }) => {
    for (const side of [-1, 1]) {
      line([[0, .35], [side * .14, .20], [side * .40, .20], [side * .40, .81],
        [side * .11, .81], [side * .11, .58], [side * .28, .58]], side > 0 ? 1 : 2, .070);
      line([[side * .21, .36], [side * .31, .36], [side * .31, .48]], 0);
    }
  }],
  ["裂晶", ({ line, diamond, detail }) => {
    diamond(0, .52, .14, .35, 2, .079);
    line([[-.38, .18], [-.25, .55], [-.17, .44], [0, .86]], 1, .07);
    line([[.39, .76], [.24, .40], [.15, .53], [0, .17]], 1, .07);
    diamond(.34 - detail * .05, .31, .055, .12, 0);
  }],
];

export const SOUL_RING_MOTIFS = recipes.map(([name]) => name);

export function soulRingTipFraction(slot, detail) {
  return 1.43 + (slot - 1) * .014 + detail * .045;
}

export function createSoulRingPattern(design) {
  const strokes = [], nodes = [];
  const { phase, sectors, slot, detail, motifIndex, accentIndex, tipStyle } = design;
  const pitch = TAU / sectors;
  let center = phase, offset = 0, span = 1, across = 1, weight = 1;
  function line(points, tone = 1, width = .05) {
    strokes.push({ points: points.map(([u, v]) => [center + u * pitch * across, offset + v * span]), tone,
      width: width * weight });
  }
  const curve = (fn, count, tone, width) =>
    line(Array.from({ length: count + 1 }, (_, i) => fn(i / count)), tone, width);
  const diamond = (u, v, du, dv, tone, width) =>
    line([[u, v + dv], [u + du, v], [u, v - dv], [u - du, v], [u, v + dv]], tone, width);

  // The continuous frame uses darker metallic ink. The two engraving bands can be read independently.
  for (const [radius, tone, width] of [[.02, 0, .093], [.22, 1, .054], [.76, 0, .064], [.99, 1, .098]]) {
    const ripple = radius > .9 ? .032 + detail * .020 : .014;
    const points = Array.from({ length: sectors * 8 + 1 }, (_, index) => {
      const u = index / 8;
      return [phase + u * pitch, radius + ripple * (radius > .9 ? -1 : 1) * Math.sin(Math.PI * u) ** 2];
    });
    strokes.push({ points, tone, width });
  }

  for (let sector = 0; sector < sectors; sector++) {
    center = phase + sector * pitch;
    offset = .25; span = .49; across = 1; weight = 1.25;
    recipes[motifIndex][1]({ line, curve, diamond, detail });

    center += pitch * .5;
    offset = .048; span = .18; across = .67; weight = .86;
    recipes[accentIndex][1]({ line, curve, diamond, detail });

    center -= pitch * .5;
    offset = 0; span = 1; across = 1; weight = 1;
    const major = sector % (sectors % 4 === 0 ? sectors / 4 : sectors / 6) === 0;
    const tip = major ? soulRingTipFraction(slot, detail) : 1.085 + detail * .105;
    const shoulder = major ? .25 : .135;
    if (!major || tipStyle === 0) {
      line([[0, .75], [-shoulder, .95], [-shoulder * .48, 1.06], [0, tip],
        [shoulder * .48, 1.06], [shoulder, .95], [0, .75]], major ? 1 : 0, major ? .082 : .060);
    } else if (tipStyle === 1) {
      for (const side of [-1, 1]) {
        line([[side * .30, .84], [side * .19, .98], [side * .135, tip - .13],
          [side * .067, 1.06], [0, tip]], 1, .078);
        line([[side * .20, .82], [side * .14, .90], [side * .08, 1.02]], 0, .075);
      }
    } else {
      for (const side of [-1, 1]) {
        curve((t) => [side * .37 * (1 - t) ** 1.53, .83 + (tip - .83) * t], 8, 1, .085);
        curve((t) => [side * .20 * Math.sin(t * Math.PI), .79 + (tip - .79) * t], 8, 0, .068);
      }
    }
    line([[0, .89], [0, tip - .033]], 2, major ? .081 : .051);
    if (major) {
      diamond(0, .975, .105, .11, 2, .071);
      line([[-.37, .86], [-.24, .84], [-.16, .93]], 1);
      line([[.37, .86], [.24, .84], [.16, .93]], 1);
      nodes.push({ angle: center, bandT: .99, weight: 1 }, { angle: center, bandT: tip - .045, weight: .72 });
    } else if (sector % 2 === 0) {
      diamond(.48, .851, .10, .07, 1, .057);
      nodes.push({ angle: center, bandT: .91, weight: .48 });
    }
  }
  return { strokes, nodes };
}
