import * as T from 'three';

// A scene supplies poses in metres. Only the viewer owns the playback clock,
// orbit controls and focus used for both eyes.
export function createCamera(sceneName, scene, query, canvas, redraw, togglePanel, signal) {
  const { views, tour, constrain, autoplay = false, rememberCamera = true } = scene;
  const camera = new T.PerspectiveCamera(74, 0.5, 0.045, 170);
  const pivot = new T.Vector3(),
    relative = new T.Vector3(),
    offsets = new T.Spherical();
  const storageKey = 'elf.' + sceneName + '.camera';
  const remember = rememberCamera && !query.has('view') && !query.has('still');
  let mode = query.get('camera');
  if (!mode && remember) {
    try {
      mode = localStorage.getItem(storageKey);
    } catch {}
  }
  let moving =
    !!tour &&
    !query.has('view') &&
    !query.has('still') &&
    (mode === 'auto' || (mode !== 'fixed' && autoplay));
  let elapsed = 0,
    checkbox,
    drag,
    hold;

  function pose({ eye, look, fov }) {
    camera.position.fromArray(eye);
    pivot.fromArray(look);
    offsets.setFromVector3(relative.subVectors(camera.position, pivot));
    if (camera.fov !== fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(pivot);
  }
  pose(views[Number(query.get('view')) - 1] || views[0]);

  function toggle() {
    if (!tour) return;
    moving = !moving;
    if (checkbox) checkbox.checked = moving;
    if (remember) {
      try {
        localStorage.setItem(storageKey, moving ? 'auto' : 'fixed');
      } catch {}
    }
    redraw();
  }
  function manual() {
    // Free exploration only affects this visit. Rejoin at the entrance.
    moving = false;
    elapsed = 0;
    if (checkbox) checkbox.checked = false;
    redraw();
  }
  function select(index) {
    if (!views[index]) return;
    manual();
    pose(views[index]);
  }
  function orbit(dx, dy, zoom = 1) {
    manual();
    offsets.theta -= dx * 0.005;
    offsets.phi = T.MathUtils.clamp(offsets.phi - dy * 0.005, 0.13, Math.PI - 0.13);
    offsets.radius = T.MathUtils.clamp(offsets.radius * zoom, 0.55, 28);
    camera.position.setFromSpherical(offsets).add(pivot);
    constrain?.(camera.position);
    camera.lookAt(pivot);
  }
  const contacts = new Map();
  const distance = () => {
    const [a, b] = contacts.values();
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  signal.addEventListener('abort', () => clearTimeout(hold));
  canvas.onpointerdown = (e) => {
    if (contacts.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    contacts.set(e.pointerId, [e.clientX, e.clientY]);
    clearTimeout(hold);
    if (contacts.size === 2) {
      drag = null;
      return;
    }
    drag = contacts.get(e.pointerId);
    if (e.pointerType === 'touch')
      hold = setTimeout(() => {
        drag = null;
        togglePanel();
      }, 650);
  };
  canvas.onpointermove = (e) => {
    if (!contacts.has(e.pointerId)) return;
    const before = contacts.size === 2 ? distance() : 0;
    contacts.set(e.pointerId, [e.clientX, e.clientY]);
    if (contacts.size === 2) {
      const after = distance();
      if (before > 5 && after > 5) orbit(0, 0, before / after);
      return;
    }
    if (!drag) return;
    const dx = e.clientX - drag[0],
      dy = e.clientY - drag[1];
    if (Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 5 : 1)) return;
    clearTimeout(hold);
    orbit(dx, dy);
    drag = contacts.get(e.pointerId);
  };
  canvas.onlostpointercapture =
    canvas.onpointercancel =
    canvas.onpointerup =
      (e) => {
        if (!contacts.delete(e.pointerId)) return;
        clearTimeout(hold);
        drag = contacts.values().next().value;
      };
  canvas.oncontextmenu = (e) => e.preventDefault();
  canvas.onwheel = (e) => {
    e.preventDefault();
    orbit(0, 0, Math.exp(e.deltaY * 0.001));
  };
  canvas.ondblclick = () => select(0);

  return {
    camera,
    views: views.length,
    hasTour: !!tour,
    select,
    toggle,
    mount(root) {
      if (!tour) return;
      const label = document.createElement('label');
      label.className = 'auto-camera';
      checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = moving;
      checkbox.onchange = toggle;
      const key = document.createElement('kbd');
      key.textContent = 'A';
      label.append('自動カメラ', key, checkbox);
      root.append(label);
    },
    frame(dt) {
      if (moving) {
        elapsed += dt;
        pose(tour(elapsed));
      }
      return Math.max(0.55, camera.position.distanceTo(pivot));
    },
  };
}
