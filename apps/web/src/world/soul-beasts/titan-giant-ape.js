import { soulGlow } from "./glow-markings.js";

function coarseFur(x, y, z, index) {
  const grain = Math.sin(36 * x + 11 * y + 13 * z) * Math.sin(23 * z - 9 * y);
  if (grain < -0.54) return "#25232b";
  if (y > 0.12 && grain > 0.35) return "#68514a";
  if (index % 13 === 0) return "#63524c";
  return y > 0.48 ? "#55443f" : "#3f3537";
}

function bareSkin(x, y, z) {
  const wrinkles = Math.sin(y * 27 + 2.5 * Math.abs(x) + 2 * z);
  return wrinkles > 0.37 ? "#6c5a51" : "#544a46";
}

export function makeTitanGiantApe(toolkit) {
  const { ellipsoid, dot } = toolkit;
  const sculpt = (center, radii, count, color = coarseFur, rotation) =>
    ellipsoid({ center, radii, count, color, rotation, softness: 0.99, alpha: 0.98 });

  function furStreaks(center, radii, count, rotation) {
    const coat = ellipsoid({ center, radii: radii.map((radius) => radius * 1.032), count, rotation, alpha: 0.84,
      color(x, y, z, index) {
        const stripe = Math.sin(39 * x + 22 * z + 0.9 * Math.sin(19 * y));
        if (stripe < 0.1 || y < -0.76) return null;
        return index % 7 === 0 ? "#99715a" : y > 0.24 ? "#836051" : "#604d46";
      },
    });
    for (const { s } of coat) {
      s[0] *= 0.27;
      s[1] *= 1.33;
      s[2] *= 0.52;
    }
    return coat;
  }

  const torso = [
    ...sculpt([0, 0.97, 0.22], [0.52, 0.50, 0.58], 470, coarseFur, [-0.37, 0, 0]),
    ...sculpt([0, 1.25, -0.12], [0.64, 0.45, 0.38], 450, coarseFur, [0.10, 0, 0]),
    ...furStreaks([0, 1.25, -0.12], [0.64, 0.45, 0.38], 420, [0.10, 0, 0]),
    ...sculpt([0, 0.68, 0.51], [0.41, 0.35, 0.35], 270),
    ...sculpt([0, 1.37, -0.36], [0.33, 0.32, 0.31], 220),
    ...soulGlow(toolkit, { center: [0, 1.25, -0.12], radii: [0.64, 0.45, 0.38],
      rotation: [0.10, 0, 0], count: 1800, color: "#ffb654",
      pattern: (x, y, z) => z < -0.45 && Math.abs(y - 0.17 - Math.abs(x) * 0.83) < 0.052 }),
  ];
  const head = [
    ...sculpt([0, 0.08, -0.025], [0.254, 0.255, 0.249], 290),
    ...furStreaks([0, 0.08, -0.025], [0.254, 0.255, 0.249], 250),
    ...sculpt([0, 0.015, -0.173], [0.195, 0.181, 0.117], 168, bareSkin),
    ...sculpt([0, -0.079, -0.215], [0.183, 0.114, 0.136], 180, bareSkin),
    ...sculpt([0, -0.130, -0.272], [0.136, 0.043, 0.047], 66, "#62544f"),
    ...sculpt([0, -0.104, -0.321], [0.129, 0.011, 0.029], 54, "#282427"),
    ...sculpt([0, -0.001, -0.320], [0.109, 0.058, 0.039], 88, "#363032"),
    ...soulGlow(toolkit, { center: [0, 0.08, -0.025], radii: [0.254, 0.255, 0.249],
      count: 1000, color: "#ffc16c",
      pattern: (x, y, z) => z < -0.30 && y > 0.3 && Math.abs(x) < 0.09 + 0.065 * y }),
  ];
  const parts = [
    { id: "torso", points: torso },
    { id: "head", parent: "torso", at: [0, 1.45, -0.45], points: head },
  ];

  for (const side of [-1, 1]) {
    const flank = side < 0 ? "left" : "right";
    torso.push(...sculpt([side * 0.211, 1.193, -0.408], [0.25, 0.202, 0.112], 162,
      (x, y, z) => y > 0.4 + Math.sin(7 * x) * 0.18 ? "#70574c" : bareSkin(x, y, z), [0.22, 0, side * 0.19]));
    head.push(
      ...sculpt([side * 0.220, 0.027, 0.009], [0.063, 0.086, 0.060], 63),
      ...sculpt([side * 0.248, 0.027, -0.029], [0.035, 0.052, 0.022], 40, "#615047"),
      ...sculpt([side * 0.116, -0.057, -0.177], [0.098, 0.122, 0.091], 88, coarseFur, [0, 0, side * 0.43]),
      ...sculpt([side * 0.102, 0.045, -0.244], [0.080, 0.045, 0.039], 75, "#262126"),
      ...sculpt([side * 0.110, 0.039, -0.277], [0.042, 0.024, 0.016], 62, "#241b20"),
      ...sculpt([side * 0.099, 0.040, -0.292], [0.023, 0.020, 0.008], 38,
        (x, y) => y > 0.37 ? "#e8b25a" : x < 0 ? "#a45e28" : "#d79336"),
      ...sculpt([side * 0.098, 0.039, -0.299], [0.008, 0.015, 0.003], 18, "#2b211d"),
      dot([side * 0.099 - 0.006, 0.048, -0.302], 0.005, "#fff1c3"),
      ...sculpt([side * 0.105, 0.085, -0.252], [0.127, 0.041, 0.062], 110, bareSkin, [0, 0, side * 0.22]),
      ...sculpt([side * 0.048, -0.022, -0.352], [0.038, 0.019, 0.012], 32, "#201c20", [0, 0, side * 0.24]),
    );

    const arm = [
      ...sculpt([side * 0.033, -0.104, -0.004], [0.28, 0.33, 0.285], 309, coarseFur, [0.08, 0, side * 0.29]),
      ...furStreaks([side * 0.033, -0.104, -0.004], [0.28, 0.33, 0.285], 520, [0.08, 0, side * 0.29]),
      ...sculpt([side * 0.175, -0.354, -0.030], [0.213, 0.337, 0.208], 235, coarseFur, [-0.16, 0, side * 0.37]),
      ...sculpt([side * 0.260, -0.695, -0.163], [0.212, 0.340, 0.214], 285, coarseFur, [0.28, 0, side * 0.075]),
      ...furStreaks([side * 0.260, -0.695, -0.163], [0.212, 0.340, 0.214], 420, [0.28, 0, side * 0.075]),
      ...sculpt([side * 0.239, -0.989, -0.273], [0.161, 0.180, 0.163], 130, bareSkin, [0.21, 0, 0]),
    ];
    const hind = [
      ...sculpt([side * 0.067, -0.089, 0.015], [0.236, 0.285, 0.295], 155, coarseFur, [0.2, 0, side * 0.14]),
      ...sculpt([side * 0.106, -0.359, 0.110], [0.170, 0.260, 0.172], 134, coarseFur, [-0.28, 0, -side * 0.10]),
      ...sculpt([side * 0.122, -0.560, 0.054], [0.150, 0.117, 0.206], 101, bareSkin),
    ];
    for (let i = 0; i < 4; i++) {
      const x = side * (0.125 + i * 0.071);
      const taper = 1 - Math.abs(i - 1.5) * 0.11;
      arm.push(...sculpt([x, -1.121, -0.330 + i * 0.019], [0.052, 0.115 * taper, 0.067], 49, bareSkin,
        [0.32, 0, -side * 0.12]));
      hind.push(...sculpt([side * (0.026 + i * 0.072), -0.622, -0.093 + i * 0.019],
        [0.046, 0.053, 0.100 * taper], 36, bareSkin));
    }
    arm.push(...sculpt([side * 0.102, -1.051, -0.241], [0.065, 0.126, 0.067], 72, bareSkin,
      [0, 0, -side * 0.48]));
    parts.push(
      { id: `${flank}-arm`, parent: "torso", at: [side * 0.571, 1.23, -0.239], points: arm },
      { id: `${flank}-leg`, parent: "torso", at: [side * 0.28, 0.675, 0.576], points: hind },
    );
  }

  return {
    parts,
    pose(seconds, moving, joints) {
      const breath = moving ? Math.sin(seconds * 2.6) : 0;
      joints.torso.scale.set(1 + 0.013 * breath, 1 + 0.012 * breath, 1 + 0.008 * breath);
      joints.head.rotation.set(-0.065 + 0.036 * breath,
        moving ? 0.15 * Math.sin(seconds * 1.33) : 0, moving ? 0.042 * Math.sin(seconds * 1.9) : 0);
    },
  };
}
