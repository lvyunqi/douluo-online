import {
  CanvasTexture,
  CircleGeometry,
  DoubleSide,
  Frustum,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  InstancedMesh,
  PerspectiveCamera,
  PlaneGeometry,
  RingGeometry,
  Scene as Stage,
  Sphere,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { field, Scene as State, SLOT_COUNT } from "./state";
import { brushMaterial, figure, meadow, scenery } from "./forest-art";
import { onBridge, springSite } from "./stream";
import { waterDropMesh } from "./waterfall";
import { GaussianBatch } from "./gaussian";
import { WorldEnvironment } from "./environment";
import { mountainMesh } from "./mountains";
import { InkOutline } from "./ink-outline";
import { shaftDaylight, type WorldClock } from "./world-clock";
import { casterLayer } from "./environment-shadows";
import { Effects } from "./demo-controls";
import { CrownLibrary } from "./leaf-brushes";
import { sunShafts } from "./sun-shafts";
import { PlantWind } from "./plant-wind";
import { MeadowGrass } from "./meadow-grass";
import { FlameSprites } from "./flame-sprites";
import { burstScale } from "./flame";
import type { TreeCamera } from "./tree-camera";
import { StrandFigure, strandAsset } from "./strand-splats";
import { mistDeerStrands } from "./mist-deer";
import { poseAt, heroSheet, heroine, skinRevision, localProfile } from "./hero";
import { jumpLift, jumpProgress } from "./locomotion";
import type { HeroSocket } from "./hero-motion";
import { HeroFigures } from "./hero-model";
import { HeroSplats } from "./hero-splats";
import { Atlas, surface } from "./art";

function label(text: string) {
  const c = surface(176, 40),
    g = c.getContext("2d")!;
  g.fillStyle = "rgba(35,53,52,.79)";
  g.beginPath();
  g.roundRect(5, 2, 166, 35, 12);
  g.fill();
  g.fillStyle = "#f7e4b6";
  g.font = "20px system-ui";
  g.textAlign = "center";
  g.fillText(text, 88, 28);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(
    new SpriteMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  sprite.scale.set(19, 4.4, 1);
  return sprite;
}
function ring(radius: number, width: number, color: string) {
  const mesh = new Mesh(
    new RingGeometry(radius - width, radius, 64),
    new MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.89,
      side: DoubleSide,
      depthWrite: false,
    }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  return mesh;
}
export class HDRenderer {
  readonly effects = new Effects();
  readonly backend = "HD 2.5D · WebGL2";
  private gl: WebGLRenderer;
  private scene = new Stage();
  private camera = new PerspectiveCamera(41, 1, 1, 1450);
  private environment = new WorldEnvironment();
  private mountains?: ReturnType<typeof mountainMesh>;
  private outline = new InkOutline();
  get waterMotion() {
    return this.environment.creek.motion;
  }
  private spring?: ReturnType<typeof waterDropMesh>;
  private matte = brushMaterial(undefined, this.environment.uniforms);
  private wood = brushMaterial(undefined, this.environment.uniforms, true);
  private wind = new PlantWind();
  private plantMaterial = brushMaterial(this.wind, this.environment.uniforms);
  private meadow = new MeadowGrass(this.wind, this.environment.uniforms);
  private world = new Group();
  private map = -1;
  private session?: State;
  private heroArt = new HeroFigures(this.environment.uniforms);
  private pointHero = new HeroSplats();
  private usePoints = false;
  get pointCount() {
    return this.usePoints && this.pointHero.mesh.visible
      ? this.pointHero.mesh.geometry.instanceCount
      : 0;
  }
  get clothPoints() {
    return !this.usePoints && this.pointHero.mesh.visible
      ? this.pointHero.mesh.geometry.instanceCount
      : 0;
  }
  get pointPreview() {
    return this.usePoints;
  }
  togglePointPreview() {
    this.usePoints = !this.usePoints;
    this.invalidate = true;
  }
  private guide = figure("guide").mesh(this.matte);
  private beast = figure("beast").mesh(this.matte);
  private deerStrands?: StrandFigure;
  private frustum = new Frustum();
  private viewProjection = new Matrix4();
  private strandBounds = new Sphere();
  private deerYaw = 0;
  get strandPoints() {
    return this.deerStrands?.mesh.visible && this.beast.visible
      ? this.deerStrands.mesh.geometry.instanceCount
      : 0;
  }
  get windAmplitude() {
    return this.wind.uniform.value.y;
  }
  get skinPointBytes() {
    return this.pointHero.mesh.geometry.userData.pointBytes ?? 0;
  }
  private players = Array.from({ length: SLOT_COUNT }, () =>
    this.heroArt.create(),
  );
  private bearings = new Float32Array(SLOT_COUNT);
  private priorPose = new Int8Array(SLOT_COUNT).fill(-1);
  private shadow = new Mesh(
    new CircleGeometry(1, 18),
    new MeshBasicMaterial({
      color: "#344547",
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    }),
  );
  private contacts = Array.from({ length: SLOT_COUNT + 2 }, () =>
    this.shadow.clone(),
  );
  private ownRing = ring(4, 0.47, "#f8dfa0");
  private warning = ring(48, 0.92, "#e37957");
  private reward = ring(7, 0.75, "#ffda75");
  private arcs = this.players.map(() => {
    const arc = new Mesh(
      new RingGeometry(6.8, 7.9, 24, 1, -1.1, 2.2),
      new MeshBasicMaterial({
        color: "#ffeeac",
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
      }),
    );
    arc.rotation.x = -Math.PI / 2;
    return arc;
  });
  private hp = new Sprite(
    new SpriteMaterial({ color: "#dea575", depthTest: false }),
  );
  private bar = new Sprite(
    new SpriteMaterial({ color: "#504c4a", depthTest: false }),
  );
  private labels = [label("守 林 人"), label("入 林"), label("林 驿")];
  private mist?: GaussianBatch;
  private lamps?: GaussianBatch;
  private fireflies?: GaussianBatch;
  private flameArt = new FlameSprites();
  private campfires: Sprite[] = [];
  private bursts: (Sprite | undefined)[] = [];
  private previewAt = -Infinity;
  private nearFlame = false;
  cameraDistance = 149;
  private cameraTrees!: TreeCamera;
  get flameCount() {
    return (
      this.campfires.filter((s) => s.visible).length +
      this.bursts.filter((s) => s?.visible).length
    );
  }
  previewFlame() {
    this.previewAt = performance.now();
    this.invalidate = true;
  }
  private lastAtmosphere = -Infinity;
  private readonly crowns = new CrownLibrary();
  private shafts?: ReturnType<typeof sunShafts>;
  get forestLighting() {
    const { uKeyDirection, uShadowStrength } = this.environment.uniforms;
    const { shadows } = this.environment;
    return {
      direction: uKeyDirection.value.toArray(),
      strength: uShadowStrength.value,
      captures: shadows.captures,
      nearCaptures: shadows.nearCaptures,
      farCaptures: shadows.farCaptures,
      shaftGain: this.shafts?.material.uniforms.uShaftGain.value ?? 0,
    };
  }
  private groundTexture: CanvasTexture | null = null;
  private aim = new Vector3();
  private temp = new Vector3();
  private cameraYaw = 0;
  private targetYaw = 0;
  private pitch = 0.31;
  private targetPitch = this.pitch;
  private zoom = 1;
  private cap = 1;
  private slow = 0;
  private fast = 0;
  private invalidate = true;
  private sizePending = true;
  private lastVisible = -1;
  private lastOwn = -1;
  private spriteReady = false;
  private lastSkin = -1;
  private previewAtlas?: Atlas;
  private equippedRings = (() => {
    const model = ring(5.6, 0.52, "#ffc858");
    return this.players.map(() => model.clone());
  })();
  motion(id: number) {
    return this.players[id].motion;
  }
  socket(id: number, name: HeroSocket) {
    const body = this.players[id];
    if (!body?.visible || !body.motion.active) return null;
    body.updateMatrixWorld();
    return body.motion
      .socketMatrix(name, new Matrix4())
      .premultiply(body.matrixWorld)
      .toArray();
  }
  get yaw() {
    return this.cameraYaw;
  }
  get viewPitch() {
    return this.pitch;
  }
  get cachedChunks() {
    return this.map >= 0 ? 1 : 0;
  }
  get mountainTriangles() {
    return this.mountains?.visible ? this.mountains.geometry.index!.count / 3 : 0;
  }
  get splatCount() {
    return (
      (this.mist?.mesh.visible ? this.mist.count : 0) +
      (this.lamps?.mesh.visible ? this.lamps.count : 0) +
      this.fireflyCount
    );
  }
  get fireflyCount() {
    return this.fireflies?.mesh.visible ? this.fireflies.count : 0;
  }
  get gaussianBytes() {
    return (
      (this.mist?.instanceBytes ?? 0) +
      (this.lamps?.instanceBytes ?? 0) +
      (this.fireflies?.instanceBytes ?? 0)
    );
  }
  get size() {
    return [this.canvas.width, this.canvas.height];
  }
  constructor(
    readonly canvas: HTMLCanvasElement,
    context: WebGL2RenderingContext,
  ) {
    this.gl = new WebGLRenderer({
      canvas,
      context,
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.gl.outputColorSpace = SRGBColorSpace;
    for (const contact of this.contacts) {
      contact.rotation.x = -Math.PI / 2;
      contact.scale.set(4.5, 2.5, 1);
    }
    this.scene.add(
      this.world,
      this.guide,
      this.beast,
      this.hp,
      this.bar,
      ...this.players,
      this.pointHero.mesh,
      ...this.contacts,
      ...this.labels,
      ...this.arcs,
      ...this.equippedRings,
      this.ownRing,
      this.warning,
      this.reward,
    );
    this.hp.renderOrder = 5;
    this.bar.renderOrder = 4;
    this.scene.add(this.environment.sky);
    this.resize();
  }
  resize() {
    this.invalidate = true;
    this.sizePending = true;
  }
  refreshLighting() {
    this.environment.shadows.invalidate();
    this.invalidate = true;
  }
  private applySize() {
    this.sizePending = false;
    const w = Math.max(1, this.canvas.clientWidth),
      h = Math.max(1, this.canvas.clientHeight);
    const ratio =
      Math.min(devicePixelRatio || 1, 1.65, 1536 / w, 900 / h) * this.cap;
    if (
      this.canvas.width !== Math.floor(w * ratio) ||
      this.canvas.height !== Math.floor(h * ratio)
    )
      this.gl.setDrawingBufferSize(w, h, ratio);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  orbit(delta: number, tilt = 0) {
    this.targetYaw += delta;
    this.targetPitch = Math.max(
      -Math.PI / 2,
      Math.min(Math.PI / 2, this.targetPitch + tilt),
    );
  }
  north() {
    this.targetPitch = 0.31;
    this.targetYaw += Math.atan2(
      -Math.sin(this.targetYaw),
      Math.cos(this.targetYaw),
    );
  }
  magnify(delta: number) {
    this.zoom = Math.min(1.65, Math.max(0.78, this.zoom * Math.exp(delta)));
    this.invalidate = true;
  }
  private changeMap(index: number) {
    for (const obj of this.world.children) {
      if (obj instanceof Mesh) {
        if (obj instanceof InstancedMesh) {
          obj.dispose();
          // Both LODs and the shadow proxy share a material owned by the group.
          if (obj.layers.mask === 1 << casterLayer) obj.material.dispose();
          continue;
        }
        obj.geometry.dispose();
        if (
          obj.material !== this.matte &&
          obj.material !== this.plantMaterial &&
          obj.material !== this.wood &&
          obj.material !== this.meadow.material
        )
          obj.material.dispose();
      }
    }
    this.world.clear();
    this.groundTexture?.dispose();
    this.mist?.dispose();
    this.lamps?.dispose();
    this.fireflies?.dispose();
    this.map = index;
    const art = scenery(index),
      def = field.maps[index];
    this.mountains = def.mountains
      ? mountainMesh(
          field.width,
          field.height,
          def.mountains,
          this.environment.uniforms,
        )
      : undefined;
    if (this.mountains) this.world.add(this.mountains);
    this.cameraTrees = art.cameraTrees;
    this.shafts = sunShafts(
      art.crowns,
      this.environment.uniforms,
      this.environment.cloudUniforms,
    );
    this.world.add(this.shafts);
    this.bearings.fill(0);
    const cast = (mesh: Mesh) => {
      mesh.layers.enable(casterLayer);
      this.world.add(mesh);
    };
    cast(art.props.mesh(this.matte));
    for (const tree of art.trees) cast(tree.mesh(this.wood));
    this.world.add(art.grasses.mesh(this.plantMaterial));
    this.world.add(...this.meadow.build(index));
    this.wind.uniform.value.set(0, 0);
    this.world.add(
      ...this.crowns.build(
        art.crowns,
        this.cameraTrees,
        this.wind,
        this.environment.uniforms,
      ),
    );
    this.groundTexture = meadow(index);
    const terrain = new Mesh(
      new PlaneGeometry(896, 576, 64, 40),
      this.environment.terrainMaterial(this.groundTexture),
    );
    terrain.rotation.x = -Math.PI / 2;
    terrain.position.set(320, -0.02, 192);
    this.world.add(terrain);
    this.environment.setMap(index, art.lamps, art.fireLights);
    this.spring = waterDropMesh(
      springSite(index),
      this.environment.uniforms.uTime,
      this.environment.uniforms.uDaylight,
      this.environment.creek.uniforms.uInflow,
    );
    this.world.add(this.spring);
    this.campfires = art.fireLights.map((light) => {
      const sprite = this.flameArt.create();
      sprite.position.set(light.p[0], 1.4, light.p[2]);
      this.world.add(sprite);
      return sprite;
    });
    this.mist = new GaussianBatch(art.mist, {
      blend: "alpha",
      behindFocus: true,
    });
    this.lamps = new GaussianBatch(art.lamps, { blend: "add", animated: true });
    this.fireflies = art.fireflies.length
      ? new GaussianBatch(art.fireflies, {
          blend: "add",
          animated: true,
          lightPoint: true,
        })
      : undefined;
    this.scene.add(this.mist.mesh, this.lamps.mesh);
    if (this.fireflies) this.scene.add(this.fireflies.mesh);
    this.guide.visible = !!def.guide;
    this.labels[0].visible = !!def.guide;
    this.contacts[SLOT_COUNT].visible = !!def.guide;
    if (def.guide)
      this.contacts[SLOT_COUNT].position.set(
        def.guide[0] + 1,
        0.12,
        def.guide[1],
      );
    if (def.guide) {
      this.guide.position.set(def.guide[0], 0, def.guide[1]);
      this.labels[0].position.set(def.guide[0], 19, def.guide[1]);
    }
    for (let i = 0; i < 2; i++) {
      const sign = this.labels[i + 1];
      sign.visible = i === index;
      sign.position.set(def.gate[0], 31.3, def.gate[1]);
    }
  }
  draw(s: State, now: number, dt: number, clock: WorldClock) {
    // Resizing clears the WebGL buffer. Always paint the replacement in this same frame.
    if (this.sizePending) this.applySize();
    const changed = this.map !== s.map;
    if (changed) this.changeMap(s.map);
    const reset = changed || this.session !== s;
    if (reset) {
      this.waterMotion.clear();
      this.refreshLighting();
    }
    this.session = s;
    const def = field.maps[s.map],
      p = s.player,
      alpha = s.alpha(now),
      localX = s.ready ? s.displayX : def.spawn[0],
      localZ = s.ready ? s.displayY : def.spawn[1];
    const ready = heroine.complete && !!heroine.naturalWidth;
    const fx = this.effects.values;
    this.wind.advance(dt, fx.wind);
    if (reset) this.previewAt = -Infinity;
    const night = 1 - clock.daylight;
    const activeFire =
      fx.flames > 0 && (this.nearFlame || now - this.previewAt < 850);
    const idleInterval =
      fx.flow > 0 || this.wind.uniform.value.y > 0.01 ? 32 : 100;
    // The main pass presents the current sun and reprojected shadows together.
    // Coalesce idle draws only when the inspector has paused the orbit.
    const settled =
      clock.rate === 0 &&
      !activeFire &&
      (night <= 0.04 || fx.fireflies === 0) &&
      now - this.lastAtmosphere < idleInterval &&
      s.map === 0 &&
      !reset &&
      !this.invalidate &&
      ready === this.spriteReady &&
      this.lastSkin === skinRevision &&
      s.count === this.lastVisible &&
      s.own === this.lastOwn &&
      Math.abs(this.targetYaw - this.cameraYaw) < 0.00008 &&
      Math.abs(this.targetPitch - this.pitch) < 0.00008 &&
      Math.abs(this.aim.x - localX) + Math.abs(this.aim.z - localZ) < 0.015;
    if (
      settled &&
      s.actors.every((a) => {
        const body = this.players[a.id];
        return (
          body.visible === a.active &&
          (!a.active ||
            (Math.abs(
              body.position.x -
                (a === p ? localX : a.fromX + (a.x - a.fromX) * alpha),
            ) +
              Math.abs(
                body.position.z -
                  (a === p ? localZ : a.fromY + (a.y - a.fromY) * alpha),
              ) <
              0.008 &&
              this.equippedRings[a.id].visible === (a.phase === 3) &&
              !body.motion.unsettled &&
              now - a.jumpAt >= 700 &&
              body.motion.profile ===
                (a === p ? localProfile : a.male ? "male" : "female") &&
              this.priorPose[a.id] === poseAt(now, a.id, false, a.swingAt)))
        );
      })
    )
      return false;
    this.lastAtmosphere = now;
    this.environment.selectLamps(localX, localZ);
    this.environment.update(clock, fx);
    if (this.mountains) {
      this.mountains.visible = fx.mountains > 0;
      this.mountains.scale.y = fx.mountains;
    }
    const gain = shaftDaylight(clock, fx.sunShafts);
    this.shafts!.material.uniforms.uShaftGain.value = gain;
    this.shafts!.visible = gain > 0.002;
    this.wood.uniforms.uRootPigment.value = fx.rootPigment;
    this.waterMotion.expire(clock.seconds);
    this.spring!.visible = fx.inflow > 0;
    this.spriteReady = ready;
    this.lastSkin = skinRevision;
    this.invalidate = false;
    this.lastVisible = s.count;
    this.lastOwn = s.own;
    const orbitBlend = -Math.expm1(-dt * 14);
    this.cameraYaw += (this.targetYaw - this.cameraYaw) * orbitBlend;
    this.pitch += (this.targetPitch - this.pitch) * orbitBlend;
    if (Math.abs(this.targetPitch - this.pitch) < 0.00008)
      this.pitch = this.targetPitch;
    this.temp.set(localX, 6.3, localZ);
    if (reset) this.aim.copy(this.temp);
    else this.aim.lerp(this.temp, -Math.expm1(-dt * 10));
    // Ease from the exploration radius into a low shoulder shot as the finger rises.
    // Both poles retain an explicit yaw basis, also when the player pinches mid-swipe.
    const u = Math.min(1, Math.max(0, (0.31 - this.pitch) / 1.06)),
      approach = u * u * (3 - 2 * u),
      early = Math.min(1, Math.max(0, (0.31 - this.pitch) / 0.5)),
      shoulder = early * early * (3 - 2 * early),
      distance = (149 - 78 * shoulder - 47 * approach) / this.zoom,
      armAngle = Math.max(0, this.pitch),
      horizontal = distance * Math.cos(armAngle);
    this.camera.position.set(
      this.aim.x + Math.sin(this.yaw) * horizontal,
      this.aim.y - 3.8 * shoulder + Math.sin(armAngle) * distance,
      this.aim.z + Math.cos(this.yaw) * horizontal,
    );
    this.cameraTrees.resolve(
      this.aim,
      this.camera.position,
      fx.treeClearance,
      dt,
    );
    this.camera.rotation.set(-this.pitch, this.yaw, 0, "YXZ");
    this.camera.updateMatrixWorld();
    this.environment.sky.position.copy(this.camera.position);
    this.cameraDistance = this.camera.position.distanceTo(this.aim);
    this.viewProjection.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse,
    );
    this.frustum.setFromProjectionMatrix(this.viewProjection);
    this.crowns.cull(this.frustum, this.camera.position);
    this.meadow.update(this.camera.position, fx.meadow);
    this.nearFlame = false;
    this.flameArt.sample(clock.seconds);
    for (const sprite of this.campfires) {
      this.flameArt.size(sprite, fx.flames > 0 ? 12 * Math.sqrt(fx.flames) : 0);
      this.strandBounds.center.copy(sprite.position);
      this.strandBounds.radius = sprite.scale.y;
      this.nearFlame ||=
        sprite.visible && this.frustum.intersectsSphere(this.strandBounds);
    }
    this.mist!.mesh.material.uniforms.tint.value.copy(
      this.environment.groundTint,
    );
    this.mist!.update(this.camera, this.cameraDistance, clock.seconds, fx.mist);
    this.lamps!.update(
      this.camera,
      distance,
      clock.seconds,
      (0.3 + night * 2.2) * fx.lamps,
    );
    if (this.fireflies)
      this.fireflies.mesh.material.uniforms.pixelSigma.value =
        1.6 / this.canvas.height;
    this.fireflies?.update(
      this.camera,
      distance,
      clock.seconds,
      night * 1.35 * fx.fireflies,
    );
    const sun = this.environment.uniforms.uKeyDirection.value;
    const shadowX = -sun.x * (2.7 * clock.daylight);
    const shadowZ = -sun.z * (2.7 * clock.daylight);
    this.shadow.material.opacity = 0.18 + 0.18 * clock.daylight;
    if (def.guide)
      this.contacts[SLOT_COUNT].position.set(
        def.guide[0] + shadowX,
        0.12,
        def.guide[1] + shadowZ,
      );
    for (const a of s.actors) {
      const body = this.players[a.id],
        arc = this.arcs[a.id],
        shadow = this.contacts[a.id],
        equipped = this.equippedRings[a.id];
      const points = a.id === s.own && ready;
      body.visible = a.active;
      shadow.visible = a.active;
      if (a.id === s.own) this.pointHero.mesh.visible = a.active && points;
      arc.visible = false;
      equipped.visible = a.active && a.phase === 3;
      let sprite = this.bursts[a.id];
      if (!a.active) {
        this.waterMotion.retire(a.id);
        if (sprite) sprite.visible = false;
        body.motion.active = false;
        continue;
      }
      const predicted = a === p ? s.prediction : undefined;
      const x = a === p ? localX : a.fromX + (a.x - a.fromX) * alpha,
        z = a === p ? localZ : a.fromY + (a.y - a.fromY) * alpha,
        dx = predicted ? (predicted.dx * 30) / 64 : a.vx,
        dz = predicted ? (predicted.dy * 30) / 64 : a.vz;
      const speed =
        predicted || now - s.last < s.period
          ? Math.min(1, Math.hypot(dx, dz) / 84)
          : 0;
      const deck = onBridge(x, z) ? 1.9 : 0;
      const jump = a.down ? 1 : jumpProgress(now, a.jumpAt),
        lift = jumpLift(jump);
      this.waterMotion.track(
        a.id,
        x,
        z,
        clock.seconds,
        !a.down && lift < 0.2 && fx.ripples > 0,
      );
      body.position.set(x, deck + lift, z);
      const burstAge =
        (now -
          Math.max(
            a === p ? this.previewAt : -Infinity,
            s.map !== 0 && a.phase === 3 ? a.swingAt : -Infinity,
          )) /
        1000;
      const flare = a.down ? 0 : burstScale(burstAge) * fx.flames;
      if (flare > 0) {
        if (!sprite) {
          sprite = this.bursts[a.id] = this.flameArt.create();
          this.scene.add(sprite);
        }
        sprite.position.set(
          x + a.face * (4 + Math.min(1, burstAge * 3) * 6),
          deck + 2.2,
          z,
        );
        this.flameArt.size(sprite, 15 * flare);
      } else if (sprite) sprite.visible = false;
      shadow.position.set(
        x + shadowX - sun.x * lift,
        deck + 0.08,
        z + shadowZ - sun.z * lift,
      );
      if (Math.abs(dx) + Math.abs(dz) > 0.14)
        this.bearings[a.id] = Math.atan2(dx, dz);
      if (reset || !body.motion.active) this.bearings[a.id] = 0;
      if (now - a.swingAt < 180) this.bearings[a.id] = (a.face * Math.PI) / 2;
      const pose = poseAt(now, a.id, speed > 0.05, a.swingAt);
      this.priorPose[a.id] = pose;
      body.motion.animate(
        this.bearings[a.id],
        a.down ? 0 : speed,
        now - a.swingAt,
        dt,
        reset,
        a === p ? localProfile : a.male ? "male" : "female",
        jump,
        now * 0.001 + a.id * 1.7,
        x,
        z,
      );
      this.heroArt.apply(
        body,
        a === p,
        pose >= 20 ? 3 : pose === 2 ? 1 : pose === 3 ? 2 : 0,
        now - a.hurtAt < 130 ? 0.36 : 0,
      );
      body.rotation.y = body.motion.yaw;
      body.rotation.z = a.down ? 1.35 : now - a.hurtAt < 180 ? 0.17 : 0;
      if (points) this.pointHero.update(body, this.usePoints);
      if (a.id === s.own) this.ownRing.position.set(x, deck + 0.18, z);
      if (equipped.visible) equipped.position.set(x, body.position.y + 1.7, z);
      const elapsed = now - a.swingAt;
      if (elapsed >= 0 && elapsed < 220) {
        arc.visible = true;
        arc.position.set(x, body.position.y + 5, z);
        arc.rotation.z = (a.face < 0 ? Math.PI : 0) + 1 - elapsed * 0.007;
        arc.scale.setScalar(1 + elapsed * 0.003);
      }
    }
    this.ownRing.visible = s.ready;
    const target = def.beast;
    this.beast.visible = !!target && s.beast > 0;
    if (!this.beast.visible && this.deerStrands)
      this.deerStrands.mesh.visible = false;
    this.hp.visible = this.bar.visible = this.beast.visible;
    this.contacts[SLOT_COUNT + 1].visible = this.beast.visible;
    this.warning.visible = !!target && s.windup > 0;
    this.reward.visible = !!target && p.phase === 2;
    if (target) {
      const [x, z] = target;
      this.beast.position.set(x, Math.sin(now * 0.003) * 0.15, z);
      this.contacts[SLOT_COUNT + 1].position.set(
        x + shadowX,
        0.09,
        z + shadowZ,
      );
      this.contacts[SLOT_COUNT + 1].scale.set(5, 3.6, 1);
      this.beast.rotation.y = Math.atan2(localX - x, localZ - z);
      if (this.beast.visible)
        this.animateDeer(dt, reset || dt === 0, s.windup > 0);
      this.bar.position.set(x, 23, z);
      this.bar.scale.set(9, 0.85, 1);
      this.hp.position.copy(this.bar.position);
      this.hp.scale.set((9 * s.beast) / 5, 0.5, 1);
      this.warning.position.set(x, 0.18, z);
      this.reward.position.set(x, 2.8 + Math.sin(now * 0.003) * 0.5, z);
    }
    this.environment.creek.sample(fx);
    this.environment.shadows.capture(
      this.gl,
      this.scene,
      this.environment.uniforms.uKeyDirection.value,
      this.wind.uniform.value,
      this.shafts!.visible,
      now,
      localX,
      localZ,
      this.crowns.cullCasters,
    );
    this.outline.render(
      this.gl,
      this.scene,
      this.camera,
      fx.ink,
      sun,
      clock.sun.y > 0 ? clock.daylight * clock.directVisibility : 0,
    );
    if (dt > 0.035) this.slow += dt;
    else this.slow = Math.max(0, this.slow - dt * 2);
    if (dt > 0 && dt < 0.019) this.fast += dt;
    else this.fast = 0;
    if (this.slow > 1.5 && this.cap > 0.75) {
      this.cap = 0.75;
      this.slow = 0;
      this.resize();
    }
    if (this.fast > 8 && this.cap < 1) {
      this.cap = 1;
      this.fast = 0;
      this.resize();
    }
    return true;
  }
  private animateDeer(dt: number, reset: boolean, charging: boolean) {
    if (!this.deerStrands) {
      this.deerStrands = new StrandFigure(
        strandAsset(mistDeerStrands),
        this.environment.uniforms,
      );
      this.beast.add(this.deerStrands.mesh);
    }
    const strands = this.deerStrands,
      mesh = strands.mesh,
      yaw = this.beast.rotation.y;
    this.strandBounds.copy(mesh.geometry.boundingSphere!);
    this.strandBounds.center.copy(this.beast.position);
    const e = this.camera.matrixWorldInverse.elements,
      p = this.beast.position;
    const viewDepth = -(e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]);
    const pxPerUnit =
      (this.canvas.height * this.camera.projectionMatrix.elements[5]) /
      (2 * Math.max(1, viewDepth));
    if (
      !this.frustum.intersectsSphere(this.strandBounds) ||
      pxPerUnit < (mesh.visible ? 1.2 : 1.6)
    ) {
      mesh.visible = false;
      return;
    }
    const wake = reset || !mesh.visible;
    const turn = wake
      ? 0
      : Math.atan2(Math.sin(yaw - this.deerYaw), Math.cos(yaw - this.deerYaw)) /
        Math.max(0.001, dt);
    this.deerYaw = yaw;
    const wave = this.wind.uniform.value;
    const breeze =
      wave.y *
      Math.sin(
        wave.x + this.beast.position.x * 0.054 + this.beast.position.z * 0.031,
      );
    strands.update(
      dt,
      16 * breeze * (Math.cos(yaw) - 0.4 * Math.sin(yaw)) -
        Math.max(-45, Math.min(45, turn * 9)),
      charging ? 32 : -10,
      16 * breeze * (Math.sin(yaw) + 0.4 * Math.cos(yaw)) - 4,
      wake,
    );
  }
  sheet() {
    return heroSheet(this.plantAtlas());
  }
  plantAtlas() {
    return (this.previewAtlas ??= new Atlas());
  }
}
