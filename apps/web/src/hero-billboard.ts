import {
  ClampToEdgeWrapping,
  DoubleSide,
  Mesh,
  NearestFilter,
  PlaneGeometry,
  ShaderMaterial,
  Texture,
} from "three";
import { TILE_W, TILE_H, COLS, ROWS, heroine, artReady } from "./hero";
export class HeroFigures {
  readonly geometry = new PlaneGeometry((23 * TILE_W) / TILE_H, 23);
  readonly texture = new Texture(heroine);
  constructor() {
    this.geometry.translate(0, 23 * (134 / TILE_H - 0.5), 0);
    this.texture.wrapS = this.texture.wrapT = ClampToEdgeWrapping;
    this.texture.magFilter = this.texture.minFilter = NearestFilter;
    this.texture.generateMipmaps = false;
    void artReady.then(() => {
      this.texture.needsUpdate = true;
    });
  }
  create() {
    return new Mesh(
      this.geometry,
      new ShaderMaterial({
        side: DoubleSide,
        uniforms: {
          atlas: { value: this.texture },
          tile: { value: [0, 0, 0] },
          flash: { value: 0 },
        },
        vertexShader: `varying vec2 coord;uniform vec3 tile;void main(){
        coord=(vec2(tile.x,${ROWS - 1}. - tile.y)+vec2(tile.z>0.?1.-uv.x:uv.x,uv.y))/vec2(${COLS}.,${ROWS}.);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec2 coord;uniform sampler2D atlas;uniform float flash;void main(){
        vec4 p=texture2D(atlas,coord);if(p.a<.5)discard;gl_FragColor=vec4(mix(p.rgb,vec3(1.,.86,.72),flash),1.);}`,
      }),
    );
  }
}
