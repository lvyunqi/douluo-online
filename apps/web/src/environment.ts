import { ForestShadow, forestShadowGLSL } from "./environment-shadows";
import {
  BackSide,
  Texture,
  Color,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  Vector4,
} from "three";

import type { WorldClock } from "./world-clock";
import type { Effects } from "./demo-controls";
import { cloudField, cloudShader, cloudStrip } from "./sky-clouds";
import { streamMask } from "./stream";
import { Creek, waterShader } from "./creek-art";
import type { GaussianSplat } from "@game-engine/render-gaussian";

type ShadowUniforms = ForestShadow["uniforms"];
export interface EnvironmentUniforms extends ShadowUniforms {
  uKeyDirection: { value: Vector3 };
  uLeafPigment: { value: number };
  uDirectVisibility: { value: number };
  uTime: { value: number };
  uSunDirection: { value: Vector3 };
  uMoonDirection: { value: Vector3 };
  uDaylight: { value: number };
  uNight: { value: number };
  uTwilight: { value: number };
  uMoonPhase: { value: number };
  uAmbientColor: { value: Vector3 };
  uKeyColor: { value: Vector3 };
  uFogColor: { value: Color };
  uLamps: { value: Vector4[] };
  uLampEnergy: { value: Vector4 };
  uTreeClearanceSq: { value: number };
  uClouds: { value: number };
  uStars: { value: number };
  uLampGain: { value: number };
}

const skyVertex = `varying vec3 vDirection;
void main(){vDirection=position;vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=clip.xyww;}`;

const skyFragment = `
uniform float uTime,uDaylight,uNight,uTwilight,uMoonPhase,uStars;
uniform vec3 uSunDirection,uMoonDirection;
varying vec3 vDirection;
float hash21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
${cloudShader}
void main(){
  vec3 n=normalize(vDirection);
  float horizon=smoothstep(-.08,.58,n.y);
  vec3 day=mix(vec3(.72,.75,.68),vec3(.16,.43,.62),horizon);
  vec3 night=mix(vec3(.075,.105,.17),vec3(.008,.018,.055),horizon);
  vec3 col=mix(night,day,uDaylight);

  float sunY=uSunDirection.y;
  float sunset=uTwilight*exp(-abs(n.y)*7.5);
  col=mix(col,vec3(.82,.36,.20),clamp(sunset*.58,0.,.72));
  float sunDot=max(0.,dot(n,uSunDirection));
  float sunGlow=pow(sunDot,28.)*uDaylight;
  float sunDisk=smoothstep(.99955,.99991,sunDot);
  vec3 sunColor=mix(vec3(1.,.52,.28),vec3(1.,.91,.70),smoothstep(-.03,.25,sunY));
  col+=sunColor*(sunGlow*.24+sunDisk*.85);

  if(uNight>.001){
  float moonDot=max(0.,dot(n,uMoonDirection));
  float moonDisk=smoothstep(.99938,.99955,moonDot)*uNight;
  vec2 disk=vec2(dot(n,normalize(cross(uMoonDirection,vec3(0.,1.,0.)))),
    dot(n,normalize(cross(cross(uMoonDirection,vec3(0.,1.,0.)),uMoonDirection))))/.033;
  float phaseCos=uMoonPhase*2.-1.;
  float sphereZ=sqrt(max(0.,1.-dot(disk,disk)));
  float lit=smoothstep(-.09,.09,disk.x*sqrt(max(0.,1.-phaseCos*phaseCos))+sphereZ*phaseCos);
  col+=vec3(.56,.69,.92)*(moonDisk*(.09+.91*lit)+pow(moonDot,90.)*.055*uNight*uMoonPhase);

  }
  // A stereographic sky map has no longitude seam above the horizon.
  vec2 uv=n.xz/max(.65,1.+n.y);
  if(uNight>.001){
  vec2 starsUV=uv*140.;
  vec2 cell=floor(starsUV),local=fract(starsUV)-.5;
  float starSeed=hash21(cell);
  float halo=max(.09,fwidth(starsUV.x)*.55);
  float star=step(.975,starSeed)*(1.-smoothstep(.04,.13+halo,length(local)));
  float twinkle=.82+.18*sin(uTime*1.4+starSeed*6.2831853);
  col+=vec3(.66,.78,1.)*star*twinkle*uNight*uStars*smoothstep(-.04,.14,n.y);

  }
  col=paintClouds(col,cameraPosition,n,mix(uMoonDirection,uSunDirection,uDaylight),uDaylight,uTwilight,1.);
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;

export class WorldEnvironment {
  readonly creek = new Creek();
  readonly shadows = new ForestShadow();
  readonly uniforms: EnvironmentUniforms = {
    uTime: { value: 0 },
    uSunDirection: { value: new Vector3(0, 1, 0) },
    uMoonDirection: { value: new Vector3(0, -1, 0) },
    uDaylight: { value: 1 },
    uNight: { value: 0 },
    uTwilight: { value: 0 },
    uMoonPhase: { value: 0.4 },
    uAmbientColor: { value: new Vector3() },
    uKeyColor: { value: new Vector3() },
    uFogColor: { value: new Color() },
    uLamps: { value: Array.from({ length: 4 }, () => new Vector4()) },
    uLampEnergy: { value: new Vector4(1, 1, 1, 1) },
    ...this.shadows.uniforms,
    uKeyDirection: { value: new Vector3(0, 1, 0) },
    uLeafPigment: { value: 1 },
    uDirectVisibility: { value: 1 },
    uTreeClearanceSq: { value: 16 },
    uClouds: { value: 1 },
    uStars: { value: 1 },
    uLampGain: { value: 1 },
  };
  readonly groundTint = new Color();
  readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private lamps: readonly GaussianSplat[] = [];
  private fireLights: readonly GaussianSplat[] = [];
  private readonly nearestLamps: (GaussianSplat | undefined)[] = Array(4);
  private readonly nearestLampDistances = new Float64Array(4);
  private fireSlots = 0;
  private lampX = Infinity;
  private lampZ = Infinity;
  private readonly biomeFog = new Color();
  private readonly nightFog = new Color("#506784");
  private readonly duskFog = new Color("#d18a68");
  private cloudTime?: number;
  private cloudSpeed = 1;
  private readonly cloudDrift = { value: 0 };
  readonly cloudUniforms = {
    cloudMap: { value: cloudStrip() },
    uCloudDrift: this.cloudDrift,
    uCloudShadows: { value: 1 },
    uReflections: { value: 1 },
    uFlow: { value: 1 },
  };

  constructor() {
    this.sky = new Mesh(
      new SphereGeometry(930, 24, 12),
      new ShaderMaterial({
        side: BackSide,
        depthTest: true,
        depthWrite: false,
        uniforms: {
          ...this.uniforms,
          ...this.cloudUniforms,
        },
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
      }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 10;
  }

  dispose() {
    this.sky.geometry.dispose();
    this.sky.material.dispose();
    this.cloudUniforms.cloudMap.value.dispose();
    this.shadows.dispose();
  }

  terrainMaterial(texture: Texture) {
    return new ShaderMaterial({
      uniforms: {
        ...this.uniforms,
        ...this.cloudUniforms,
        ground: { value: texture },
        ...this.creek.uniforms,
        tint: { value: this.groundTint },
      },
      vertexShader:
        lampLight +
        cloudField +
        `
        uniform vec3 uSunDirection,uMoonDirection;
        uniform float uCloudShadows;
        varying vec2 coord,groundXZ; varying float lamp,shade;
        void main(){coord=uv;vec4 world=modelMatrix*vec4(position,1.);
          groundXZ=world.xz;shade=0.;
          if(uClouds>0. && uCloudShadows>0.){
            vec3 light=uSunDirection.y>0.?uSunDirection:uMoonDirection;
            vec2 angular=cloudAngular(deckRay(world.xyz,light));
            float opacity=rankedCoverage(textureLod(cloudMap,cloudUV(angular),2.));
            shade=opacity*uCloudShadows*mix(.32,.07,uNight)*smoothstep(.03,.22,light.y);
          }
          lamp=lamplight(world.xyz);gl_Position=projectionMatrix*viewMatrix*world;}`,
      fragmentShader:
        cloudShader +
        streamMask +
        forestShadowGLSL +
        waterShader +
        `
        uniform sampler2D ground;uniform vec3 tint,uSunDirection,uMoonDirection;
        uniform float uDaylight,uTwilight,uReflections,uFlow,uTime;
        varying vec2 coord,groundXZ;varying float lamp,shade;
        void main(){vec3 lighting=tint*(1.-shade)*shadeTint(forestShade(vec3(groundXZ.x,-.02,groundXZ.y),.7))+lamp*vec3(1.3,.67,.21);
          vec3 base=texture2D(ground,coord).rgb*lighting;
          float across=streamOffset(groundXZ);
          if(abs(across)<11.){
            float water;vec2 tilt;
            base=paintWater(ground,base,lighting,coord,groundXZ,across,uTime,uFlow,uDaylight,tilt,water);
            if(water>0. && uReflections>0. && uClouds>0.){
            vec3 origin=vec3(groundXZ.x,-.02,groundXZ.y);
            vec3 eye=normalize(cameraPosition-origin);
            vec3 reflected=reflect(-eye,normalize(vec3(tilt.x,1.,tilt.y)));
            float grazing=1.-eye.y;
            float gain=water*uReflections*(.10+.48*grazing*grazing);
            base=paintClouds(base,origin,reflected,mix(uMoonDirection,uSunDirection,uDaylight),uDaylight,uTwilight,gain);
            }
          }
          gl_FragColor=vec4(base,1.);
          #include <colorspace_fragment>
        }`,
    });
  }

  setMap(
    map: number,
    lamps: readonly GaussianSplat[],
    fireLights: readonly GaussianSplat[],
  ) {
    this.biomeFog.set(map ? "#b9d8de" : "#d2d2b4");
    this.creek.map(map);
    this.lamps = [...lamps, ...fireLights];
    this.fireLights = fireLights;
    this.lampX = Infinity;
  }

  selectLamps(x: number, z: number) {
    if ((x - this.lampX) ** 2 + (z - this.lampZ) ** 2 < 64) return;
    this.lampX = x;
    this.lampZ = z;
    this.nearestLamps.fill(undefined);
    this.nearestLampDistances.fill(Infinity);
    for (const lamp of this.lamps) {
      const distance = (x - lamp.p[0]) ** 2 + (z - lamp.p[2]) ** 2;
      if (distance >= this.nearestLampDistances[3]) continue;
      let index = 3;
      while (
        index > 0 &&
        distance < this.nearestLampDistances[index - 1]
      ) {
        this.nearestLampDistances[index] =
          this.nearestLampDistances[index - 1];
        this.nearestLamps[index] = this.nearestLamps[index - 1];
        index--;
      }
      this.nearestLampDistances[index] = distance;
      this.nearestLamps[index] = lamp;
    }
    this.fireSlots = 0;
    this.uniforms.uLampEnergy.value.set(1, 1, 1, 1);
    this.uniforms.uLamps.value.forEach((v, i) => {
      const lamp = this.nearestLamps[i];
      if (lamp && this.fireLights.includes(lamp)) this.fireSlots |= 1 << i;
      if (lamp) v.set(...lamp.p, 1 / (32 * 32));
      else v.set(0, 0, 0, 0);
    });
  }

  update(clock: WorldClock, fx: Effects["values"]) {
    const { daylight, twilight, moonPhase, sun } = clock;
    const night = 1 - daylight;
    const u = this.uniforms;

    u.uTime.value = clock.seconds;
    const delta = clock.seconds - (this.cloudTime ?? 0);
    this.cloudDrift.value =
      (this.cloudDrift.value + delta * 0.0011 * this.cloudSpeed) % 1;
    this.cloudTime = clock.seconds;
    this.cloudSpeed = fx.cloudSpeed;
    u.uClouds.value = fx.clouds;
    this.cloudUniforms.uCloudShadows.value = fx.cloudShadows;
    this.cloudUniforms.uReflections.value = fx.reflections;
    this.cloudUniforms.uFlow.value = fx.flow;
    u.uTreeClearanceSq.value = (4 * fx.treeClearance) ** 2;
    if (this.fireSlots) {
      const phase = (clock.seconds * Math.PI * 2) / 1.6;
      const energy =
        fx.flames *
        (0.9 + 0.08 * Math.sin(2 * phase) + 0.06 * Math.cos(3 * phase));
      for (let i = 0; i < 4; i++)
        if (this.fireSlots & (1 << i))
          u.uLampEnergy.value.setComponent(i, energy);
    }
    u.uStars.value = fx.stars;
    u.uLampGain.value = fx.lamps;
    u.uSunDirection.value.set(sun.x, sun.y, sun.z);
    u.uMoonDirection.value.copy(u.uSunDirection.value).negate();
    u.uKeyDirection.value.copy(
      sun.y >= 0 ? u.uSunDirection.value : u.uMoonDirection.value,
    );
    u.uLeafPigment.value = fx.leafPigment;
    u.uDirectVisibility.value = clock.directVisibility;
    u.uDaylight.value = daylight;
    u.uNight.value = night;
    u.uTwilight.value = twilight;
    u.uMoonPhase.value = moonPhase;
    u.uAmbientColor.value.set(
      0.14 + daylight * 0.18 + twilight * 0.035,
      0.19 + daylight * 0.22 + twilight * 0.015,
      0.3 + daylight * 0.2 - twilight * 0.06,
    );
    u.uKeyColor.value.set(
      0.025 + daylight * 0.91 + twilight * 0.22,
      0.045 + daylight * 0.75 + twilight * 0.12,
      0.09 + daylight * 0.49 + twilight * 0.035,
    );
    u.uFogColor.value
      .copy(this.nightFog)
      .lerp(this.biomeFog, daylight)
      .lerp(this.duskFog, twilight * 0.18);
    this.groundTint.setRGB(
      0.16 + daylight * 0.84,
      0.24 + daylight * 0.76,
      0.42 + daylight * 0.58,
    );
    u.uShadowStrength.value = Math.min(
      0.96,
      fx.treeShadows * clock.shadowLevel,
    );
  }
}

// Four finite-radius lamps contribute warm diffuse light at vertices.
// Inactive entries use w = 0. Terrain uses a coarse mesh for interpolation.
export const lampLight = `
uniform vec4 uLamps[4];
uniform vec4 uLampEnergy;
uniform float uNight,uLampGain;
float lamplight(vec3 world){
  float light=0.;
  for(int i=0;i<4;i++){
    vec3 d=world-uLamps[i].xyz;
    float a=max(0.,1.-dot(d,d)*uLamps[i].w);
    light+=uLampEnergy[i]*step(.00001,uLamps[i].w)*a*a;
  }
  return min(light,1.4)*(.06+.82*uNight)*uLampGain;
}
`;
