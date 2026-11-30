import {
  Box3, BufferAttribute, DataTexture, DoubleSide, DynamicDrawUsage, Frustum, GLSL3, Group,
  InstancedBufferAttribute, InstancedBufferGeometry, Matrix4, Mesh, NearestFilter,
  RedIntegerFormat, ShaderMaterial, UnsignedShortType, Vector2, Vector3, Vector4,
  type Camera,
} from "three";
import { TerrainLod, type TerrainTile } from "../terrain-lod.ts";

/** Shared grid geometry, integer height texture and 2:1 edge morphing. */
export class TerrainSurface {
  readonly group = new Group();
  private readonly heightTexture: DataTexture;
  private readonly geometry: InstancedBufferGeometry;
  private readonly material: ShaderMaterial;
  private readonly tileData: InstancedBufferAttribute;
  private readonly edgeData: InstancedBufferAttribute;
  private readonly encodedTiles: TerrainTile[] = [];
  private readonly encodedEdges: Uint8Array;
  private readonly frustum = new Frustum();
  private readonly matrix = new Matrix4();
  private readonly box = new Box3();
  private readonly lod: TerrainLod;
  private visibleTiles = 0;
  private readonly grid: number;

  get count() { return this.visibleTiles; }
  get triangles() { return this.count * this.grid * this.grid * 2; }
  get heightBytes() { return this.lod.field.heights.byteLength; }

  constructor(lod: TerrainLod) {
    this.lod = lod;
    const { field, leaf } = lod;
    this.grid = Math.min(16, leaf);
    const grid = this.grid, width = grid + 1;
    const positions = new Float32Array(width * width * 3);
    const indices = new Uint16Array(grid * grid * 6);
    for (let z = 0; z <= grid; z++)
      for (let x = 0; x <= grid; x++) {
        const i = z * width + x;
        positions[i * 3] = x; positions[i * 3 + 2] = z;
        if (x < grid && z < grid) indices.set([i, i + width, i + 1, i + 1, i + width, i + width + 1], (z * grid + x) * 6);
      }
    const capacity = (field.cells / leaf) ** 2;
    this.encodedEdges = new Uint8Array(capacity);
    this.tileData = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    this.edgeData = new InstancedBufferAttribute(new Int8Array(capacity * 4), 4).setUsage(DynamicDrawUsage);
    this.geometry = new InstancedBufferGeometry()
      .setAttribute("position", new BufferAttribute(positions, 3))
      .setAttribute("aTile", this.tileData)
      .setAttribute("aEdges", this.edgeData)
      .setIndex(new BufferAttribute(indices, 1));
    this.geometry.instanceCount = 0;
    this.heightTexture = new DataTexture(field.heights, field.cells + 1, field.cells + 1, RedIntegerFormat, UnsignedShortType);
    this.heightTexture.internalFormat = "R16UI";
    this.heightTexture.minFilter = this.heightTexture.magFilter = NearestFilter;
    this.heightTexture.needsUpdate = true;
    this.material = new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide,
      uniforms: {
        uHeights: { value: this.heightTexture }, uGrid: { value: grid },
        uTerrain: { value: new Vector4(field.base, field.scale, field.spacing, field.cells) },
        uOrigin: { value: new Vector2(...field.origin) },
        uLight: { value: 1 },
        uSun: { value: new Vector3(-.55, .72, -.4).normalize() },
      },
      vertexShader: `
        uniform highp usampler2D uHeights;
        uniform vec4 uTerrain;
        uniform vec2 uOrigin;
        uniform float uGrid;
        in vec4 aTile, aEdges;
        out vec3 vWorld;
        out vec3 vNormal;
        vec3 sampleHeight(vec2 p) {
          vec2 cell = clamp(p, vec2(0.), vec2(uTerrain.w));
          ivec2 at = ivec2(min(floor(cell),vec2(uTerrain.w-1.)));
          vec2 a = cell - vec2(at);
          float h00=float(texelFetch(uHeights,at,0).r), h10=float(texelFetch(uHeights,at+ivec2(1,0),0).r);
          float h01=float(texelFetch(uHeights,at+ivec2(0,1),0).r), h11=float(texelFetch(uHeights,at+ivec2(1,1),0).r);
          float lo=mix(h00,h10,a.x), hi=mix(h01,h11,a.x);
          return vec3(uTerrain.x + uTerrain.y * mix(lo,hi,a.y),
            uTerrain.y*mix(h10-h00,h11-h01,a.y),uTerrain.y*(hi-lo));
        }
        void main() {
          vec2 p = position.xz;
          vec2 point = aTile.xy + p * aTile.z;
          vec2 world = point * uTerrain.z + uOrigin;
          float d = distance(world, cameraPosition.xz);
          float morph = smoothstep(aTile.w*.72,aTile.w,d);
          vec2 m = vec2(morph);
          if (p.x == 0. && aEdges.x >= 0.) m.y = aEdges.x;
          if (p.x == uGrid && aEdges.y >= 0.) m.y = aEdges.y;
          if (p.y == 0. && aEdges.z >= 0.) m.x = aEdges.z;
          if (p.y == uGrid && aEdges.w >= 0.) m.x = aEdges.w;
          point -= mod(p,2.) * m * aTile.z;
          vec3 h = sampleHeight(point);
          vWorld = vec3(point.x*uTerrain.z+uOrigin.x,h.x,point.y*uTerrain.z+uOrigin.y);
          vNormal = normalize(vec3(-h.y,uTerrain.z,-h.z));
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld,1.);
        }`,
      fragmentShader: `
        in vec3 vWorld, vNormal;
        uniform float uLight;
        uniform vec3 uSun;
        out vec4 outColor;
        void main() {
          float mottling = sin(vWorld.x*.31+sin(vWorld.z*.23))*sin(vWorld.z*.41+vWorld.x*.08);
          vec3 green = mix(vec3(.23,.34,.17),vec3(.40,.49,.22),smoothstep(-.65,.75,mottling));
          vec3 rock = mix(vec3(.30,.32,.30),vec3(.45,.43,.36),.5+.5*sin(vWorld.y*1.65));
          vec3 normal = normalize(vNormal);
          vec3 color = mix(rock,green,smoothstep(.55,.88,normal.y));
          color = mix(vec3(.38,.42,.30), color, smoothstep(-.04,1.4,vWorld.y));
          float sun = max(0.,dot(normal,uSun));
          outColor = linearToOutputTexel(sRGBTransferEOTF(vec4(color * (.43 + .47*uLight + .22*sun*uLight),1.)));
        }`,
    });
    const mesh = new Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  setLight(light: number, sun?: { x: number; y: number; z: number }) {
    this.material.uniforms.uLight.value = light;
    if (sun) this.material.uniforms.uSun.value.set(sun.x, sun.y, sun.z).normalize();
  }

  update(camera: Camera) {
    const { spacing, origin } = this.lod.field;
    camera.updateMatrixWorld();
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.matrix);
    const tiles = this.lod.select(camera.position, (tile) => {
      this.box.min.set(origin[0] + tile.x * spacing, tile.minY, origin[1] + tile.z * spacing);
      this.box.max.set(this.box.min.x + tile.size * spacing, tile.maxY, this.box.min.z + tile.size * spacing);
      return this.frustum.intersectsBox(this.box);
    });
    this.visibleTiles = tiles.length;
    this.geometry.instanceCount = tiles.length;
    let first = tiles.length, end = 0;
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i], flags = tile.stitch | (tile.hold << 4);
      if (this.encodedTiles[i] === tile && this.encodedEdges[i] === flags) continue;
      this.encodedTiles[i] = tile;
      this.encodedEdges[i] = flags;
      const maxDistance = tile.size * 2 * this.lod.distanceFactor * spacing;
      this.tileData.setXYZW(i, tile.x, tile.z, tile.size / this.grid, maxDistance);
      const edge = (side: number) => tile.stitch & (1 << side) ? 1 : tile.hold & (1 << side) ? 0 : -1;
      this.edgeData.setXYZW(i, edge(0), edge(1), edge(2), edge(3));
      first = Math.min(first, i);
      end = i + 1;
    }
    if (end > first) {
      for (const data of [this.tileData, this.edgeData]) {
        data.addUpdateRange(first * 4, (end - first) * 4);
        data.needsUpdate = true;
      }
    }
  }

  dispose() {
    this.group.removeFromParent();
    this.group.clear();
    this.heightTexture.dispose(); this.geometry.dispose(); this.material.dispose();
  }
}
