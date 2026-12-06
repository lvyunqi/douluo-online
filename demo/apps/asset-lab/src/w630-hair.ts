import { DoubleSide, Mesh, MeshStandardMaterial, SRGBColorSpace, TextureLoader } from "three";
import type { ResourceScope } from "@worldforge/web";

// Each numbered option uses the source tint and its matching geometry.
const styles: [string, string][] = [
  ["01", "12"], ["02", "02"], ["02", "12"], ["02", "06"], ["02", "04"], ["06", "02"],
  ["06", "06"], ["06", "30"], ["09", "06"], ["09", "12"], ["09", "05"], ["12", "02"],
  ["12", "15_2"], ["12", "10"], ["12", "03"], ["16", "02"], ["16", "07"], ["16", "05"],
  ["19", "12"], ["20", "06"], ["21", "12"], ["22", "02"], ["23", "03"], ["24", "06"],
  ["25", "68"], ["26", "05"], ["27", "02"],
];

const colors: Record<string, number> = {
  "02": 0x997b6f, "03": 0xb49a6e, "04": 0xb2866b, "05": 0x9d94a9, "06": 0xaaa095,
  "07": 0x9a929b, "10": 0xaea7af, "12": 0xb28fa2, "15_2": 0xb28fa4, "30": 0x7e8999,
  "68": 0x70777e, bobbyx: 0x70434e,
};
const hairColors: Record<string, number> = {
  "02": 0xd7b8a3, "03": 0xf0ce8e, "04": 0xe8bd97, "05": 0xd7c8eb, "06": 0xe7d9ca,
  "07": 0xd7d0df, "10": 0xe3dbe5, "12": 0xe9c3d7, "15_2": 0xe9c3d7, "30": 0xc2ccd8,
  "68": 0xbac1c8, bobbyx: 0xf2a9b0,
};

const options = Object.fromEntries(styles.map((_, index) => {
  const number = String(index + 1).padStart(2, "0");
  return [`w630-${number}`, `W630 · ${number}`];
}));
export const w630Options = { original: "原有 · 古风高马尾", ...options, "w630-bobbyx": "Bobbyx · 长发" };

export function selectW630Hair(style: string) {
  const suffix = style.slice("w630-".length);
  const [geometry, tone] = suffix === "bobbyx" ? ["bobbyx", "bobbyx"] : styles[Number(suffix) - 1];
  return { geometry, tone };
}

export async function loadW630Hair(style: string, scope: ResourceScope) {
  const suffix = style.slice("w630-".length);
  const { geometry, tone } = selectW630Hair(style);
  const base = `${import.meta.env.BASE_URL}w630-hair/`;
  const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
    import("three/addons/loaders/GLTFLoader.js"), import("three/addons/loaders/DRACOLoader.js"),
  ]);
  const draco = new DRACOLoader().setDecoderPath(`${base}draco/`);
  let scene;
  try {
    ({ scene } = await new GLTFLoader().setDRACOLoader(draco).loadAsync(`${base}${geometry}.glb`));
  } finally {
    draco.dispose();
  }
  const pieces: { mesh: Mesh; isTie: boolean }[] = [];
  let triangles = 0;
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    pieces.push({ mesh: node, isTie: materials.some(material => material.name === "W630 Tie") });
    scope.own(node.geometry);
    for (const material of materials) scope.own(material);
    triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3;
  });
  const map = scope.own(await new TextureLoader().loadAsync(`${base}tone-strands.webp`));
  map.colorSpace = SRGBColorSpace;
  map.flipY = geometry === "25";
  const material = scope.own(new MeshStandardMaterial({
    map, color: hairColors[tone], alphaTest: tone === "bobbyx" ? .08 : .19,
    alphaToCoverage: true, side: DoubleSide, roughness: .9,
  }));
  const tie = pieces.some(piece => piece.isTie)
    ? scope.own(new MeshStandardMaterial({
      color: suffix === "11" || geometry === "22" ? 0x767078 : 0xacb0d3,
      roughness: .84, side: DoubleSide,
    }))
    : undefined;
  for (const piece of pieces) piece.mesh.material = piece.isTie ? tie ?? material : material;
  return { scene, triangles, rootColor: colors[tone] };
}
