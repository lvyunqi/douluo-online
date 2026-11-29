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
import type { GaussianSplat } from "./gaussian";

export interface EnvironmentUniforms {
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
  uShadowStrength: { value: number };
}

const skyVertex = `varying vec3 vDirection;
void main(){vDirection=position;vec4 clip=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=clip.xyww;}`;

const skyFragment = `
uniform float uTime,uDaylight,uNight,uTwilight,uMoonPhase;
uniform vec3 uSunDirection,uMoonDirection;
varying vec3 vDirection;
float hash21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float valueNoise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  float a=hash21(i),b=hash21(i+vec2(1.,0.)),c=hash21(i+vec2(0.,1.)),d=hash21(i+vec2(1.,1.));
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
}
void main(){
  vec3 n=normalize(vDirection);
  float horizon=smoothstep(-.13,.72,n.y);
  vec3 day=mix(vec3(.80,.69,.56),vec3(.25,.48,.55),horizon);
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
  col+=vec3(.66,.78,1.)*star*twinkle*uNight*smoothstep(-.04,.14,n.y);

  }
  vec2 drift=vec2(uTime*.0018,-uTime*.00025);
  float cloudNoise=valueNoise(uv*vec2(5.,12.)+drift)*.66+
    valueNoise(uv*vec2(10.,24.)+drift*1.7+4.7)*.34;
  float cloud=smoothstep(.45,.67,cloudNoise)*smoothstep(-.12,.13,n.y)*(1.-smoothstep(.6,.87,n.y));
  vec3 cloudColor=mix(vec3(.14,.20,.32),mix(vec3(.35,.49,.56),vec3(.95,.89,.79),smoothstep(.45,.69,cloudNoise)),uDaylight);
  cloudColor=mix(cloudColor,vec3(.76,.42,.36),uTwilight*.36);
  col=mix(col,cloudColor,cloud*(.3+.17*uDaylight));
  gl_FragColor=vec4(col,1.);
  #include <colorspace_fragment>
}`;

export class WorldEnvironment {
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
    uShadowStrength: { value: 0.2 },
  };
  readonly groundTint = new Color();
  readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private lamps: readonly GaussianSplat[] = [];
  private lampX = Infinity;
  private lampZ = Infinity;
  private readonly biomeFog = new Color();
  private readonly nightFog = new Color("#506784");
  private readonly duskFog = new Color("#d18a68");

  constructor() {
    this.sky = new Mesh(
      new SphereGeometry(930, 24, 12),
      new ShaderMaterial({
        side: BackSide,
        depthTest: true,
        depthWrite: false,
        uniforms: { ...this.uniforms },
        vertexShader: skyVertex,
        fragmentShader: skyFragment,
      }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 10;
  }

  terrainMaterial(texture: Texture) {
    return new ShaderMaterial({
      uniforms: {
        ...this.uniforms,
        ground: { value: texture },
        tint: { value: this.groundTint },
      },
      vertexShader:
        lampLight +
        `
        varying vec2 coord; varying float lamp;
        void main(){coord=uv;vec4 world=modelMatrix*vec4(position,1.);
          lamp=lamplight(world.xyz);gl_Position=projectionMatrix*viewMatrix*world;}`,
      fragmentShader: `uniform sampler2D ground;uniform vec3 tint;varying vec2 coord;varying float lamp;
        void main(){gl_FragColor=vec4(texture2D(ground,coord).rgb*(tint+lamp*vec3(1.3,.67,.21)),1.);
          #include <colorspace_fragment>
        }`,
    });
  }

  setMap(map: number, lamps: readonly GaussianSplat[]) {
    this.biomeFog.set(map ? "#b9d8de" : "#d2d2b4");
    this.lamps = lamps;
    this.lampX = Infinity;
  }

  selectLamps(x: number, z: number) {
    if ((x - this.lampX) ** 2 + (z - this.lampZ) ** 2 < 64) return;
    this.lampX = x;
    this.lampZ = z;
    const distance = (p: GaussianSplat) =>
      (x - p.p[0]) ** 2 + (z - p.p[2]) ** 2;
    const nearest = [...this.lamps].sort((a, b) => distance(a) - distance(b));
    this.uniforms.uLamps.value.forEach((v, i) => {
      const lamp = nearest[i];
      if (lamp) v.set(...lamp.p, 1 / (32 * 32));
      else v.set(0, 0, 0, 0);
    });
  }

  update(clock: WorldClock) {
    const { daylight, twilight, moonPhase, orbit } = clock;
    const night = 1 - daylight;
    const altitude = Math.sin(orbit);
    const u = this.uniforms;

    u.uTime.value = clock.seconds;
    u.uSunDirection.value.set(
      Math.cos(orbit),
      altitude * 0.76,
      -altitude * Math.sqrt(1 - 0.76 ** 2),
    );
    u.uMoonDirection.value.copy(u.uSunDirection.value).negate();
    u.uDaylight.value = daylight;
    u.uNight.value = night;
    u.uTwilight.value = twilight;
    u.uMoonPhase.value = moonPhase;
    u.uAmbientColor.value.set(
      0.14 + daylight * 0.3 + twilight * 0.035,
      0.19 + daylight * 0.34 + twilight * 0.015,
      0.3 + daylight * 0.32 - twilight * 0.06,
    );
    u.uKeyColor.value.set(
      0.025 + daylight * 0.74 + twilight * 0.22,
      0.045 + daylight * 0.58 + twilight * 0.12,
      0.09 + daylight * 0.4 + twilight * 0.035,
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
    u.uShadowStrength.value = 0.035 + daylight * 0.23;
  }
}

// Four finite-radius lamps contribute warm diffuse light at vertices.
// Inactive entries use w = 0. Terrain uses a coarse mesh for interpolation.
export const lampLight = `
uniform vec4 uLamps[4];
uniform float uNight;
float lamplight(vec3 world){
  float light=0.;
  for(int i=0;i<4;i++){
    vec3 d=world-uLamps[i].xyz;
    float a=max(0.,1.-dot(d,d)*uLamps[i].w);
    light+=step(.00001,uLamps[i].w)*a*a;
  }
  return min(light,1.4)*(.06+.82*uNight);
}
`;
