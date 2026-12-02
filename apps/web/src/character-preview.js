import { CircleGeometry, Group, Mesh, OrthographicCamera, Scene, ShaderMaterial, WebGLRenderer } from "three";
import { ResourceScope } from "@worldforge/web";
import { prepareAvatar, prepareAvatarPaint, valleyAvatar } from "../../../demo/apps/asset-lab/src/avatar";
import { defaults } from "../../../demo/apps/asset-lab/src/contracts";

const views = {
  face: { height: 9.1, minimumWidth: 6.6, center: 14.1, tilt: 0.2 },
  full: { height: 25.2, minimumWidth: 9, center: 8.65, tilt: 2.1 },
};
const frontAngle = -0.13;

export async function mountCharacterPreview(container, { signal } = {}) {
  signal?.throwIfAborted();
  await prepareAvatar();
  signal?.throwIfAborted();

  const scope = new ResourceScope();
  const input = new AbortController();
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0;
  let disposed = false;
  let renderer;

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    input.abort();
    signal?.removeEventListener("abort", dispose);
    scope.dispose();
    renderer?.forceContextLoss();
    renderer?.domElement.remove();
  }

  signal?.addEventListener("abort", dispose, { once: true });

  try {
    renderer = scope.own(new WebGLRenderer({ alpha: true, antialias: true }));
    renderer.setClearColor(0, 0);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.6));
    renderer.domElement.setAttribute("aria-hidden", "true");
    container.append(renderer.domElement);

    const scene = new Scene();
    const actor = new Group();
    actor.rotation.y = frontAngle;
    scene.add(actor);
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 85);
    const shadow = new Mesh(scope.own(new CircleGeometry(5, 36)), scope.own(new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 foot;
        void main() {
          foot = 2.0 * uv - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        varying vec2 foot;
        void main() {
          float alpha = 0.25 * (1.0 - smoothstep(0.12, 1.0, length(foot)));
          gl_FragColor = vec4(0.10, 0.19, 0.15, alpha);
          #include <colorspace_fragment>
        }`,
    })));
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.y = 0.6;
    shadow.position.y = -0.07;
    scene.add(shadow);

    let ready = false;
    let view = "face";
    let width = 0;
    let height = 0;
    let previousTime;
    let seconds = 0;
    let dirty = true;
    let drag;
    const settings = { ...defaults(valleyAvatar.controls), heading: 0, wind: 0.25 };
    const specimen = valleyAvatar.mount({ scene: actor, scope, redraw: requestDraw }, 0, 0);
    specimen.apply(settings);
    specimen.sample({ seconds: 0, dt: 0, reset: true });
    await Promise.all([specimen.select(), prepareAvatarPaint(scope)]);
    signal?.throwIfAborted();
    if (specimen.inspect().status !== "就绪") throw new Error("Cannot load avatar preview rig");
    ready = true;
    setView(view);

    function requestDraw() {
      if (disposed || !ready) return;
      if (!frame) frame = requestAnimationFrame(draw);
    }

    function draw(now) {
      frame = 0;
      if (disposed) return;
      const animate = !reduceMotion.matches;
      const elapsed = previousTime === undefined ? 0 : (now - previousTime) / 1000;
      if ((dirty || animate && elapsed >= 1 / 32) && width && height) {
        const dt = animate ? Math.min(0.05, elapsed) : 0;
        previousTime = now;
        seconds += dt;
        specimen.sample({ seconds, dt, reset: false });
        renderer.render(scene, camera);
        dirty = false;
      }
      if (animate) requestDraw();
    }

    function redraw() {
      dirty = true;
      requestDraw();
    }

    function resize() {
      width = container.clientWidth;
      height = container.clientHeight;
      if (!width || !height) return;
      renderer.setSize(width, height, false);
      const { height: span, minimumWidth, center, tilt } = views[view];
      const aspect = width / height;
      const halfHeight = Math.max(span, minimumWidth / aspect) / 2;
      const halfWidth = halfHeight * aspect;
      camera.left = -halfWidth;
      camera.right = halfWidth;
      camera.top = halfHeight;
      camera.bottom = -halfHeight;
      camera.position.set(0, center + tilt, 42);
      camera.lookAt(0, center, 0);
      camera.updateProjectionMatrix();
      redraw();
    }

    function setView(next) {
      view = Object.hasOwn(views, next) ? next : "face";
      shadow.visible = view === "full";
      resize();
    }

    function horizontal(event) {
      return container.closest(".landscape-fallback") ? event.clientY : event.clientX;
    }

    const listener = { signal: input.signal };
    container.addEventListener("pointerdown", (event) => {
      if (drag || event.button !== 0) return;
      drag = { id: event.pointerId, coordinate: horizontal(event) };
      container.setPointerCapture(drag.id);
    }, listener);
    container.addEventListener("pointermove", (event) => {
      if (drag?.id !== event.pointerId) return;
      const coordinate = horizontal(event);
      actor.rotation.y += (coordinate - drag.coordinate) * 0.012;
      drag.coordinate = coordinate;
      redraw();
    }, listener);
    container.addEventListener("lostpointercapture", (event) => {
      if (drag?.id === event.pointerId) drag = undefined;
    }, listener);
    reduceMotion.addEventListener("change", redraw, listener);
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    scope.defer(() => observer.disconnect());

    return {
      apply(look) {
        Object.assign(settings, look);
        specimen.apply(settings);
        redraw();
      },
      setView,
      resetView() {
        actor.rotation.y = frontAngle;
        redraw();
      },
      turn() {
        actor.rotation.y += Math.PI / 4;
        redraw();
      },
      dispose,
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
