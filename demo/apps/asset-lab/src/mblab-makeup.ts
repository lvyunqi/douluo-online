import { Color, Float32BufferAttribute, MeshStandardMaterial, type SkinnedMesh } from "three";
import { choice } from "./contracts";
import type { MBBody } from "./mblab-shape-controls";

export const mblabMakeupControl = choice("makeup", "妆容", "original", {
  original: "原始白模", warm: "暖肤淡妆 · 琥珀棕眼",
});

export function createMblabMakeup(meshes: readonly SkinnedMesh[], body: MBBody) {
  const strength = { value: 0 };
  const footCut = { value: -1 };
  const skinTone = { value: new Color("#e4b29d") };
  const seen = new Set<MeshStandardMaterial>();
  for (const mesh of meshes) {
    const material = mesh.material;
    if (!(material instanceof MeshStandardMaterial)) continue;
    const name = material.name;
    if (name !== "Matte mannequin" && name !== "Lashes and brows" && name !== "Eyes") continue;
    if (name !== "Eyes") {
      // Stamp the paint coordinates before the face sliders deform the mesh.
      const rest = mesh.geometry.getAttribute("position");
      mesh.geometry.setAttribute("makeupRest", new Float32BufferAttribute(Float32Array.from(rest.array), 3));
    }
    if (seen.has(material)) continue;
    seen.add(material);
    material.customProgramCacheKey = () => `mblab-makeup-${body}-${name}`;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.makeupStrength = strength;
      if (name === "Eyes") {
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform float makeupStrength;")
          .replace("#include <map_fragment>", `
            #include <map_fragment>
            vec3 eye = diffuseColor.rgb;
            float iris = smoothstep(.012, .10, min(eye.g - eye.r, eye.g - eye.b));
            float tone = dot(eye, vec3(.20, .72, .08));
            ${body === "female" ? `
              // The visible eye islands share their vertical position in the atlas.
              float lower = smoothstep(.785, .834, vMapUv.y);
              vec3 amber = tone * mix(vec3(.31, .14, .064), vec3(.86, .47, .22), lower);
              float white = smoothstep(.60, .95, tone) * (1.0 - iris);
              vec3 softened = mix(eye, eye * mix(vec3(.49, .46, .44), vec3(.73, .68, .62), lower), white);
              diffuseColor.rgb = mix(eye, mix(softened, amber, iris), makeupStrength);
              // Paint the reflection on the moving eye instead of the fixed skin decals.
              float irisCenter = vMapUv.x < .5 ? .282 : .718;
              vec2 glint = (vMapUv - vec2(irisCenter - .006, .800)) / vec2(.0048, .0053);
              float shine = 1.0 - smoothstep(.20, 1.0, dot(glint, glint));
              diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.77, .71, .64), shine * .78);
            ` : `
              vec3 amber = tone * vec3(1.25, .63, .23);
              diffuseColor.rgb = mix(eye, amber, iris * makeupStrength);
            `}
          `);
        return;
      }

      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 makeupRest;\nvarying vec3 vMakeupRest;\nvarying vec2 vMakeupUv;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMakeupRest = makeupRest;\nvMakeupUv = uv;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `
        #include <common>
        uniform float makeupStrength;
        varying vec3 vMakeupRest;
        varying vec2 vMakeupUv;
        uniform vec3 makeupSkin, makeupBrow, makeupLip, makeupBlush, makeupLid;
        float makeupFade(vec2 offset) {
          return 1.0 - smoothstep(0.0, 1.0, dot(offset, offset));
        }
      `);
      if (name === "Lashes and brows") {
        shader.uniforms.makeupBrow = { value: new Color("#795746") };
        shader.uniforms.makeupLowerLash = { value: new Color("#976e62") };
        // Both eyebrows sit above the upper lash strips in the source bind poses.
        const browHeight = body === "female" ? 1.591 : 1.634;
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform vec3 makeupLowerLash;")
          .replace("#include <color_fragment>", `
          #include <color_fragment>
          diffuseColor.rgb = mix(diffuseColor.rgb, makeupBrow, makeupStrength * step(${browHeight}, vMakeupRest.y));
          ${body === "female" ? `
            float lowerLash = 1.0 - smoothstep(1.554, 1.568, vMakeupRest.y);
            diffuseColor.rgb = mix(diffuseColor.rgb, makeupLowerLash, .52 * makeupStrength * lowerLash);
          ` : ""}
        `);
        return;
      }

      Object.assign(shader.uniforms, {
        makeupSkin: skinTone, makeupBlush: { value: new Color("#d78883") },
        makeupLip: { value: new Color("#b96c67") }, makeupLid: { value: new Color("#b7897f") },
        footCut,
      });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying float vBodyHeight;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBodyHeight = position.y;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vBodyHeight;\nuniform float footCut;");
      // The female and male meshes share the face atlas layout. Their head
      // landmarks have different heights in the exported bind poses.
      const headOffset = body === "female" ? 0 : .044;
      shader.fragmentShader = shader.fragmentShader.replace("#include <color_fragment>", `
        #include <color_fragment>
        if (vBodyHeight < footCut) discard;
        ${body === "female" ? `
          // This atlas island holds the four original catchlight decals on the skin mesh.
          if (all(greaterThan(vMakeupUv, vec2(.175, .209))) && all(lessThan(vMakeupUv, vec2(.1925, .227)))) discard;
        ` : ""}
        vec3 face = vMakeupRest - vec3(0.0, ${headOffset.toFixed(3)}, 0.0);
        float front = smoothstep(.086, .109, face.z);
        float cheekX = abs(face.x) - .052;
        float blush = makeupFade(vec2(cheekX / .027, (face.y - 1.539 - cheekX * .19) / .020));
        float lid = makeupFade((vec2(abs(face.x), face.y) - vec2(.047, 1.586)) / vec2(.026, .009));
        float lip = makeupFade((vMakeupUv - vec2(.500, .927)) / vec2(.030, .024));
        vec3 tint = sqrt(makeupSkin / vec3(.776, .445, .337));
        vec3 skin = mix(makeupSkin, makeupBlush * tint, .43 * blush * front);
        skin = mix(skin, makeupLid * tint, .28 * lid * front);
        skin = mix(skin, makeupLip * tint, .83 * lip);
        diffuseColor.rgb = mix(diffuseColor.rgb, skin, makeupStrength);
      `).replace("#include <opaque_fragment>", `
        float peak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        outgoingLight /= 1.0 + makeupStrength * .57 * max(0.0, peak - .38);
        #include <opaque_fragment>
      `);
    };
  }
  return (style: unknown, coveredBelow = -1, skin = "#e4b29d") => {
    strength.value = style === "warm" ? 1 : 0;
    footCut.value = coveredBelow;
    skinTone.value.set(skin);
  };
}
