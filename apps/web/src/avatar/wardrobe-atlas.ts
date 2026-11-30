import type { Texture, Vector3 } from "three";

export const avatarAtlasIds = ["ginkgo", "hanfu", "academy"] as const;
export type AvatarAtlasId = typeof avatarAtlasIds[number];
export type AtlasSamplers = Record<"wardrobeMap0" | "wardrobeMap1" | "wardrobeMap2", { value: Texture | null }>;
export type WardrobePaint = AtlasSamplers & { wardrobeReady: { value: Vector3 } };

export function atlasTile(pack: AvatarAtlasId, column: number, row: number, u: number, v: number) {
  const inset = 3 / 128;
  const inside = (value: number) => inset + Math.min(1, Math.max(0, value)) * (1 - 2 * inset);
  const slot = avatarAtlasIds.indexOf(pack);
  return [(slot + (column + inside(u)) / 2) / 4, (row + inside(v)) / 2] as const;
}

export const atlasFragment = `
uniform sampler2D wardrobeMap0, wardrobeMap1, wardrobeMap2;
uniform vec3 wardrobeReady;
vec3 wardrobeColor(vec3 base, vec2 encoded){
  if(encoded.x<=0.) return base;
  float slot=encoded.x*4.;
  vec2 uv=vec2(fract(slot),encoded.y);
  vec4 paint;
  if(slot<1.){ if(wardrobeReady.x<.5) return base; paint=texture2D(wardrobeMap0,uv); }
  else if(slot<2.){ if(wardrobeReady.y<.5) return base; paint=texture2D(wardrobeMap1,uv); }
  else { if(wardrobeReady.z<.5) return base; paint=texture2D(wardrobeMap2,uv); }
  float strength=uv.x<.5 && uv.y<.5 ? .65 : .84;
  return mix(base,paint.rgb,strength*paint.a);
}`;
