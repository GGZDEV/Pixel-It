import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { STRUCT_CLIP, material, worldUV } from './textures.js';
import { CATALOG } from './furniture.js';
import { loadModel } from './models.js';
import {
  ceilingAt, floorFaces, isHanging, itemCorners, planBounds, pointInPolygon, profileHeightAt, snapItemToWalls,
  surfacePlane, wallBase, wallEnds, wallLength, wallNormal, wallOffset, wallProfile,
} from './geometry.js';

/**
 * Pixel-art 3D view, rendered at 1/pixelSize resolution and scaled up with nearest-neighbour.
 *
 * Two layers, rebuilt independently so editing stays smooth:
 *  - structure (floor, walls, openings, ceilings): rebuilt only when one of them changes;
 *  - furniture: each piece is cached and rebuilt only when that piece changes.
 *
 * Visibility rules (settings.walls / settings.roof):
 *  - "coupe": a wall or a roof facet is hidden when the camera is on its OUTER side,
 *    i.e. it stands between you and the room. Turn around the room and the near side opens.
 *  - "tous" / "visible": everything shown.  "bas": walls cut at 35 cm (like a floor plan).
 *  - Elements marked "masqué" in the panel are never shown in 3D.
 */
export function createScene3D(container, hooks) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.BasicShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.localClippingEnabled = true;
  renderer.domElement.className = 'pixel-canvas';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#1c1a2e');
  const persp = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
  const ortho = new THREE.OrthographicCamera(-5, 5, 5, -5, -100, 200);
  let camera = persp;
  persp.position.set(6, 7, 9);
  // Camera: orbit around a target, but zoom toward the mouse (the target follows), smooth inertia,
  // and constant-speed "fly" when you are already close, so it never crawls to a stop.
  const controls = new OrbitControls(camera, renderer.domElement);
  Object.assign(controls, {
    enableDamping: true, dampingFactor: 0.2, zoomToCursor: true, screenSpacePanning: true,
    rotateSpeed: 0.75, zoomSpeed: 1.15, panSpeed: 1,
    minDistance: 0.5, maxDistance: 60, minZoom: 0.15, maxZoom: 25, maxPolarAngle: Math.PI * 0.97,
  });
  controls.target.set(3, 0.8, 2);
  controls.addEventListener('change', () => { dirty = true; });
  renderer.domElement.addEventListener('wheel', ev => {
    if (walking || camera !== persp || !controls.enabled) return;
    if (ev.deltaY < 0 && camera.position.distanceTo(controls.target) < 1.8) {
      ev.preventDefault(); ev.stopImmediatePropagation();
      setRay(ev);
      let step = Math.min(0.7, 0.12 + 0.25 * Math.min(4, Math.abs(ev.deltaY) / 100));
      // stop just before whatever is under the mouse (wall, floor, furniture)
      const hit = ray.intersectObjects([structure, furniture], true).find(h => h.object.isMesh && isVisible(h.object));
      if (hit) step = Math.min(step, Math.max(0, hit.distance - 0.35));
      if (camera.position.y + ray.ray.direction.y * step < 0.15) step = Math.max(0, (camera.position.y - 0.15) / -ray.ray.direction.y);
      if (step < 0.01) return;
      camera.position.addScaledVector(ray.ray.direction, step);
      controls.target.addScaledVector(ray.ray.direction, step);
      dirty = true;
    }
  }, { capture: true, passive: false });

  const hemi = new THREE.HemisphereLight('#fff6e8', '#5b4a6e', 1.6);
  const sun = new THREE.DirectionalLight('#fff1d6', 1.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.002;
  scene.add(hemi, sun, sun.target);

  const structure = new THREE.Group(), furniture = new THREE.Group();
  scene.add(structure, furniture);
  let project = null;
  let structSig = '';
  const objects = new Map();       // id -> Object3D (structure ids + item ids)
  const itemCache = new Map();     // item id -> { sig, obj }
  let wallInfo = [], surfaceInfo = [];
  let selectedId = null;
  let dirty = true;
  const selBox = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color('#ffcc4d'));
  selBox.visible = false;
  scene.add(selBox);
  let pixelSize = 3;
  const syncCbs = [], renderCbs = [];
  let display = null;   // { walls, roof } override (dashboard / Interactif tab)

  const LINE = new THREE.LineBasicMaterial({ color: '#1a1424', transparent: true, opacity: 0.55 });
  const LINE_S = new THREE.LineBasicMaterial({ color: '#1a1424', transparent: true, opacity: 0.55, clippingPlanes: [STRUCT_CLIP] });
  const SM = (style, color, extra = {}) => material(style, color, { ...extra, structure: true });

  // ---------------------------------------------------------------- helpers
  function disposeTree(o) { o.traverse(c => { if (c.geometry && !c.userData.shared) c.geometry.dispose(); }); }
  function outline(obj, lineMat = LINE) {
    if (!project?.settings.outlines) return;
    const lines = [];
    obj.traverse(c => {
      if (c.isMesh && !c.userData.noOutline && c.geometry.getAttribute('position').count < 30000) {
        const e = new THREE.LineSegments(new THREE.EdgesGeometry(c.geometry, 35), lineMat);
        e.position.copy(c.position); e.rotation.copy(c.rotation); e.scale.copy(c.scale);
        if (!c.matrixAutoUpdate) { e.matrixAutoUpdate = false; e.matrix.copy(c.matrix); }
        lines.push([c.parent, e]);
      }
    });
    for (const [p, e] of lines) p.add(e);
  }
  function tag(obj, id) { obj.traverse(c => { c.userData.pickId = id; }); obj.userData.id = id; }
  const wallBasis = (w, off) => {
    const L = wallLength(w), dx = (w.b[0] - w.a[0]) / L, dz = (w.b[1] - w.a[1]) / L;
    const u = new THREE.Vector3(dx, 0, dz), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3().crossVectors(u, up);
    return new THREE.Matrix4().makeBasis(u, up, n).setPosition(w.a[0] + n.x * off, 0, w.a[1] + n.z * off);
  };

  /** outline of an opening in wall coordinates (t along the wall, h up) */
  function openingOutline(o, top, inset = 0) {
    const t0 = o.t - o.width / 2 + inset, t1 = o.t + o.width / 2 - inset, y0 = o.sill + (o.sill > 0.01 ? inset : 0), y1 = top - inset;
    if (o.type !== 'arch') return [[t0, y0], [t1, y0], [t1, y1], [t0, y1]];
    const r = o.width / 2 - inset, spring = top - o.width / 2;
    const pts = [[t0, y0], [t1, y0], [t1, spring]];
    for (let i = 1; i < 16; i++) { const a = (i / 16) * Math.PI; pts.push([o.t + r * Math.cos(a), spring + r * Math.sin(a)]); }
    pts.push([t0, spring]);
    return pts;
  }

  // ---------------------------------------------------------------- walls
  function buildWall(w) {
    const L = wallLength(w);
    if (L < 0.01) return null;
    const profile = wallProfile(project, w);
    const [b0, b1] = wallBase(w), hanging = isHanging(w);
    const th = w.thickness ?? project.settings.wallThickness;
    const [e0, e1] = wallEnds(project, w);
    const ops = project.openings.filter(o => o.wall === w.id).sort((a, b) => a.t - b.t);
    const shape = new THREE.Shape();
    shape.moveTo(-e0, b0);
    if (!hanging) for (const o of ops) if (o.sill <= 0.01) {
      const t0 = Math.max(0.01, o.t - o.width / 2), t1 = Math.min(L - 0.01, o.t + o.width / 2);
      const top = Math.min(o.height, profileHeightAt(profile, o.t) - 0.05);
      shape.lineTo(t0, 0); shape.lineTo(t0, top); shape.lineTo(t1, top); shape.lineTo(t1, 0);
    }
    shape.lineTo(L + e1, b1);
    shape.lineTo(L + e1, Math.max(b1 + 0.01, profile[profile.length - 1][1]));
    for (let i = profile.length - 1; i >= 0; i--) shape.lineTo(profile[i][0], Math.max(profile[i][1], i === 0 ? b0 + 0.01 : 0));
    shape.lineTo(-e0, Math.max(b0 + 0.01, profile[0][1]));
    for (const o of ops) if (o.sill > 0.01 && !hanging) {
      const top = o.sill + o.height, t0 = o.t - o.width / 2, t1 = o.t + o.width / 2;
      const limit = Math.min(profileHeightAt(profile, t0), profileHeightAt(profile, t1), profileHeightAt(profile, o.t)) - 0.03;
      if (t0 < 0.02 || t1 > L - 0.02 || top > limit) continue;
      shape.holes.push(new THREE.Path(openingOutline(o, top).map(([x, y]) => new THREE.Vector2(x, y))));
    }
    const geo = new THREE.ExtrudeGeometry(shape, { depth: th, bevelEnabled: false, curveSegments: 16 });
    const off = wallOffset(project, w);
    geo.translate(0, 0, -th / 2);
    geo.applyMatrix4(wallBasis(w, off));
    geo.computeVertexNormals();
    worldUV(geo);
    const mesh = new THREE.Mesh(geo, SM(w.style, w.color));
    mesh.castShadow = mesh.receiveShadow = true;
    const g = new THREE.Group(); g.add(mesh);
    tag(mesh, w.id);
    for (const o of ops) {
      if (hanging) continue;
      const og = buildOpening(o, w, th, profile, off);
      if (og) { tag(og, o.id); objects.set(o.id, og); g.add(og); }
    }
    outline(g, LINE_S);
    return g;
  }

  /** frame = ring (outline minus inset outline) through the wall; glass; bars; sill board */
  function buildOpening(o, w, th, profile, off) {
    const g = new THREE.Group();
    const frameMat = SM('uni', o.color);
    const top = o.sill <= 0.01 ? Math.min(o.height, profileHeightAt(profile, o.t) - 0.05) : o.sill + o.height;
    const f = 0.055;
    const box = (wid, hei, dep, t, y0, z, mat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(wid, hei, dep), mat);
      m.position.set(t, y0 + hei / 2, z); m.castShadow = true; worldUV(m.geometry); g.add(m); return m;
    };
    const ring = (outer, inner, depth, z, mat) => {
      const s = new THREE.Shape(outer.map(([x, y]) => new THREE.Vector2(x, y)));
      if (inner) s.holes.push(new THREE.Path(inner.map(([x, y]) => new THREE.Vector2(x, y))));
      const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 16 });
      geo.translate(0, 0, z - depth / 2); worldUV(geo);
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; g.add(m); return m;
    };
    if (o.type === 'window' || o.type === 'arch') {
      const outer = openingOutline(o, top), inner = openingOutline(o, top, f);
      ring(outer, inner, th * 0.6, 0, frameMat);
      const glass = new THREE.MeshBasicMaterial({ color: '#bfe3ff', transparent: true, opacity: 0.5, clippingPlanes: [STRUCT_CLIP] });
      const gm = ring(inner, null, 0.01, 0, glass); gm.userData.noOutline = true; gm.castShadow = false;
      const bars = Math.max(0, Math.round(o.bars ?? 1));
      for (let i = 1; i <= bars; i++) {
        const t = o.t - o.width / 2 + (o.width * i) / (bars + 1);
        const r = o.width / 2, spring = top - r;
        const yTop = o.type === 'arch' ? spring + Math.sqrt(Math.max(0, r * r - (t - o.t) ** 2)) - f : top - f;
        box(0.04, yTop - o.sill - f, 0.05, t, o.sill + f, 0, frameMat);
      }
      box(o.width + 0.08, 0.03, th + 0.08, o.t, o.sill - 0.03, 0.02, frameMat);   // sill board
    } else if (o.type === 'door') {
      const t0 = o.t - o.width / 2, t1 = o.t + o.width / 2;
      box(f, top + f, th + 0.03, t0 - f / 2, 0, 0, frameMat); box(f, top + f, th + 0.03, t1 + f / 2, 0, 0, frameMat);
      box(o.width + 2 * f, f, th + 0.03, o.t, top, 0, frameMat);
      box(o.width - 0.01, top - 0.01, 0.04, o.t, 0, th / 2 - 0.03, SM('uni', '#f5f5f2'));
      box(0.12, 0.02, 0.03, t1 - 0.12, 1.0, th / 2 + 0.01, SM('metal', '#9a9a9a'));
    } else if (o.type === 'niche') {
      box(o.width, top, 0.02, o.t, 0, -th / 2 - 0.4, SM('uni', '#2c2a2a')).userData.noOutline = true;
    }
    g.matrixAutoUpdate = false;
    g.matrix.copy(wallBasis(w, off));
    return g;
  }

  // ---------------------------------------------------------------- ceilings
  function buildSurface(s) {
    if (s.pts.length < 3) return null;
    const contour = s.pts.map(p => new THREE.Vector2(p[0], p[1]));
    let tris;
    try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch { return null; }
    const h = surfacePlane(s), pos = [];
    for (const t of tris) for (const i of t) pos.push(s.pts[i][0], h(s.pts[i][0], s.pts[i][1]), s.pts[i][1]);
    if (!pos.length) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    worldUV(geo);
    const mesh = new THREE.Mesh(geo, SM(s.style, s.color, { double: true }));
    mesh.castShadow = true; mesh.receiveShadow = true;
    const g = new THREE.Group(); g.add(mesh);
    outline(g, LINE_S);
    // facing info for the cutaway: centre + normal pointing down into the room
    const c = s.pts.reduce((a, p) => [a[0] + p[0] / s.pts.length, a[1] + p[1] / s.pts.length], [0, 0]);
    const center = new THREE.Vector3(c[0], h(c[0], c[1]), c[1]);
    const n = new THREE.Vector3().fromBufferAttribute(geo.getAttribute('normal'), 0);
    if (n.y > 0) n.negate();
    return { g, center, inward: n };
  }

  // ---------------------------------------------------------------- floor (with stair openings)
  function stairHoles() {
    return project.items.filter(i => i.type === 'escalier' && i.dir === 'descend' && !i.hidden).map(i => itemCorners(i));
  }
  function buildFloor() {
    const faces = project.settings.floorMode === 'rect' ? [] : floorFaces(project);
    let polys = faces.map(f => f.pts);
    if (!polys.length) {
      const b = planBounds(project.walls.length ? { ...project, surfaces: [] } : project);
      polys = [[[b.x0 - 0.1, b.y0 - 0.1], [b.x1 + 0.1, b.y0 - 0.1], [b.x1 + 0.1, b.y1 + 0.1], [b.x0 - 0.1, b.y1 + 0.1]]];
    }
    const holes = stairHoles();
    const geos = polys.map(pts => {
      const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1])));
      for (const h of holes) {
        const c = h.reduce((a, p) => [a[0] + p[0] / 4, a[1] + p[1] / 4], [0, 0]);
        if (pointInPolygon(c, pts)) shape.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], -p[1]))));
      }
      return new THREE.ShapeGeometry(shape);
    });
    const geo = geos.length === 1 ? geos[0] : mergeGeometries(geos);
    geo.rotateX(-Math.PI / 2);
    geo.computeVertexNormals();
    worldUV(geo);
    const m = new THREE.Mesh(geo, material(project.settings.floorStyle, project.settings.floorColor));
    m.receiveShadow = true; m.userData.noOutline = true;
    return m;
  }

  // ---------------------------------------------------------------- structure layer
  function structureSignature(p) {
    const s = p.settings;
    return JSON.stringify([p.walls, p.surfaces, p.openings, s.ceiling, s.wallThickness, s.floorStyle, s.floorColor, s.floorMode, s.outlines, stairHoles()]);
  }
  function buildStructure() {
    for (const o of structure.children) disposeTree(o);
    structure.clear();
    for (const k of [...objects.keys()]) if (!itemCache.has(k)) objects.delete(k);
    wallInfo = []; surfaceInfo = [];
    structure.add(buildFloor());
    const b = planBounds(project), cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2;
    for (const w of project.walls) {
      if (w.hidden) continue;
      const g = buildWall(w);
      if (!g) continue;
      g.userData.id = w.id; objects.set(w.id, g); structure.add(g);
      // inward = the side the thickness is NOT on (or toward the room centre)
      const mid = new THREE.Vector3((w.a[0] + w.b[0]) / 2, 1, (w.a[1] + w.b[1]) / 2);
      const [nx, nz] = wallNormal(w), off = wallOffset(project, w);
      const n = new THREE.Vector3(nx, 0, nz);
      if (off > 1e-4) n.negate();
      else if (Math.abs(off) <= 1e-4 && n.dot(new THREE.Vector3(cx - mid.x, 0, cz - mid.z)) < 0) n.negate();
      // interior partitions (a floor area on both sides, e.g. the stair box) are never cut away:
      // only the walls around the outside of the plan open up toward the camera
      const faces = floorFaces(project), probe = s => faces.some(f => pointInPolygon([mid.x + nx * s, mid.z + nz * s], f.pts));
      const interior = probe(0.15) && probe(-0.15);
      wallInfo.push({ group: g, mid, inward: n, hanging: isHanging(w), interior });
    }
    for (const s of project.surfaces) {
      if (s.hidden) continue;
      const r = buildSurface(s);
      if (!r) continue;
      tag(r.g, s.id); objects.set(s.id, r.g); structure.add(r.g);
      surfaceInfo.push({ group: r.g, center: r.center, inward: r.inward });
    }
    const size = Math.max(b.x1 - b.x0, b.y1 - b.y0, 4);
    sun.position.set(cx + size * 0.6, 8, cz + size * 0.9);
    sun.target.position.set(cx, 0, cz);
    Object.assign(sun.shadow.camera, { left: -size, right: size, top: size, bottom: -size, near: 0.5, far: 40 });
    sun.shadow.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- furniture layer
  function itemSignature(it) {
    const extra = it.type === 'suspension' ? ceilingAt(project, it.x, it.y) : 0;
    return JSON.stringify(it) + extra + project.settings.outlines;
  }
  function buildItem(it) {
    const def = CATALOG[it.type] ?? CATALOG.boite;
    const g = def.build(it, {
      ceilingAt: (X, Y) => ceilingAt(project, X, Y),
      loadModel,
      decorate: obj => { outline(obj); tag(obj, it.id); if (selectedId === it.id) highlight(it.id); dirty = true; },
    });
    g.position.set(it.x, it.elev ?? 0, it.y);
    g.rotation.y = ((it.rot ?? 0) * Math.PI) / 180;
    outline(g); tag(g, it.id);
    return g;
  }
  function syncItems() {
    const alive = new Set();
    for (const it of project.items) {
      if (it.hidden) continue;
      alive.add(it.id);
      const sig = itemSignature(it), cached = itemCache.get(it.id);
      if (cached && cached.sig === sig) continue;
      if (cached) { disposeTree(cached.obj); cached.obj.removeFromParent(); }
      const obj = buildItem(it);
      furniture.add(obj); itemCache.set(it.id, { sig, obj }); objects.set(it.id, obj);
    }
    for (const [id, c] of itemCache) if (!alive.has(id)) { disposeTree(c.obj); c.obj.removeFromParent(); itemCache.delete(id); objects.delete(id); }
  }

  /** bring the 3D view in line with the project, rebuilding only what changed */
  function sync(p) {
    project = p;
    const sig = structureSignature(p);
    if (sig !== structSig) {
      structSig = sig; buildStructure();
      // suspensions depend on the ceiling height: their signature includes it, so syncItems catches them
    }
    syncItems();
    for (const cb of syncCbs) cb();
    sun.intensity = 1.8 * p.settings.sun;
    if (pixelSize !== p.settings.pixelSize) setPixelSize(p.settings.pixelSize);
    highlight(selectedId);
    dirty = true;
  }
  function rebuild(p) { structSig = ''; for (const c of itemCache.values()) c.sig = ''; sync(p); }

  function highlight(id) {
    selectedId = id;
    const o = id ? objects.get(id) : null;
    dirty = true;
    if (!o) { selBox.visible = false; return; }
    o.updateMatrixWorld(true);
    selBox.box.setFromObject(o);
    selBox.visible = !selBox.box.isEmpty();
  }

  // ---------------------------------------------------------------- view
  function setPixelSize(px) { pixelSize = Math.max(1, Math.min(8, px || 3)); resize(); }
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(1 / pixelSize);
    renderer.setSize(w, h, true);
    persp.aspect = w / h; persp.updateProjectionMatrix();
    Object.assign(ortho, { left: -5 * w / h, right: 5 * w / h, top: 5, bottom: -5 });
    ortho.updateProjectionMatrix();
    dirty = true;
  }
  new ResizeObserver(resize).observe(container);

  function setIso(on) {
    const target = controls.target.clone();
    const next = on ? ortho : persp;
    if (next === camera) return;
    const dir = camera.position.clone().sub(target).normalize();
    if (on) { ortho.position.copy(target).addScaledVector(new THREE.Vector3(1, 0.82, 1).normalize(), 20); ortho.zoom = 1; ortho.updateProjectionMatrix(); }
    else persp.position.copy(target).addScaledVector(dir, 9);
    camera = next; controls.object = camera; controls.update(); dirty = true;
  }
  function frame() {
    if (!project) return;
    const b = planBounds(project);
    const c = new THREE.Vector3((b.x0 + b.x1) / 2, 0.8, (b.y0 + b.y1) / 2);
    const size = Math.max(b.x1 - b.x0, b.y1 - b.y0, 3);
    controls.target.copy(c);
    persp.position.set(c.x + size * 0.55, size * 1.0, c.z + size * 1.05);
    ortho.position.copy(c).add(new THREE.Vector3(1, 0.82, 1).normalize().multiplyScalar(20));
    ortho.zoom = 13 / size;
    ortho.updateProjectionMatrix();
    controls.update(); dirty = true;
  }

  let walking = false, yaw = 0, pitch = 0;
  const keys = new Set();
  function setWalk(on) {
    walking = on;
    controls.enabled = !on;
    if (on) {
      if (camera !== persp) setIso(false);
      const t = controls.target;
      persp.position.set(t.x, 1.6, t.z);
      yaw = 0; pitch = 0;
    } else frame();
    dirty = true;
  }
  window.addEventListener('keydown', e => { if (walking && !e.target.closest('input,select,textarea')) { keys.add(e.code); dirty = true; } });
  window.addEventListener('keyup', e => keys.delete(e.code));

  // ---------------------------------------------------------------- picking / dragging furniture
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down = null, drag = null;
  function setRay(ev) {
    const r = renderer.domElement.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
  }
  const isVisible = o => { for (let c = o; c; c = c.parent) if (!c.visible) return false; return true; };
  function pick(ev) {
    setRay(ev);
    const hits = ray.intersectObjects([structure, furniture], true).filter(h => h.object.isMesh && isVisible(h.object) && h.object.userData.pickId);
    // with walls down, ignore hits above the cut
    const cut = project?.settings.walls === 'bas' ? 0.36 : Infinity;
    return hits.find(h => h.point.y <= cut || furniture.getObjectById(h.object.id)) ?? null;
  }
  function floorPoint(ev, y) {
    setRay(ev);
    const p = new THREE.Vector3();
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p) ? p : null;
  }
  const el = renderer.domElement;
  el.addEventListener('pointerdown', ev => {
    down = { x: ev.clientX, y: ev.clientY };
    if (walking) { el.setPointerCapture(ev.pointerId); return; }
    if (ev.button !== 0) return;
    const hit = pick(ev);
    const id = hit?.object.userData.pickId;
    const it = id && project.items.find(i => i.id === id);
    if (it && id === selectedId && hooks.canDrag?.() !== false) {
      const p = floorPoint(ev, it.elev ?? 0);
      if (p) { drag = { it, dx: it.x - p.x, dz: it.y - p.z }; controls.enabled = false; el.setPointerCapture(ev.pointerId); }
    }
  });
  el.addEventListener('pointermove', ev => {
    if (walking && down) { yaw -= ev.movementX * 0.005; pitch = Math.max(-1.3, Math.min(1.3, pitch - ev.movementY * 0.005)); dirty = true; return; }
    if (!drag) return;
    const p = floorPoint(ev, drag.it.elev ?? 0);
    if (!p) return;
    const snap = project.settings.snap || 0.01;
    drag.it.x = Math.round((p.x + drag.dx) / snap) * snap;
    drag.it.y = Math.round((p.z + drag.dz) / snap) * snap;
    if (project.settings.magnet && !ev.altKey) snapItemToWalls(project, drag.it);
    hooks.onItemDrag?.(drag.it);
  });
  // double-click: glide to the clicked spot and orbit around it
  let tween = null;
  el.addEventListener('dblclick', ev => {
    if (walking) return;
    setRay(ev);
    const hit = ray.intersectObjects([structure, furniture], true).find(h => h.object.isMesh && isVisible(h.object));
    if (!hit) return;
    const off = camera.position.clone().sub(controls.target);
    if (camera === persp) off.setLength(Math.min(off.length(), 2.6));
    hit.point.y = Math.max(0, hit.point.y);
    tween = { t: 0, fromT: controls.target.clone(), toT: hit.point.clone(), fromP: camera.position.clone(), toP: hit.point.clone().add(off), fromZ: ortho.zoom, toZ: camera === ortho ? Math.max(ortho.zoom, 3.5) : ortho.zoom };
    dirty = true;
  });
  el.addEventListener('pointerup', ev => {
    const moved = down && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 4;
    if (drag) { hooks.onItemDragEnd?.(drag.it); drag = null; controls.enabled = !walking; }
    else if (!moved && !walking && ev.button === 0) hooks.onPick?.(pick(ev)?.object.userData.pickId ?? null);
    down = null;
  });

  // ---------------------------------------------------------------- loop
  const clock = new THREE.Clock();
  const tmp = new THREE.Vector3(), camDir = new THREE.Vector3();
  function applyVisibility() {
    const s = { ...(project?.settings ?? {}), ...(display ?? {}) };
    const cam = camera.position;
    camera.getWorldDirection(camDir);
    const outside = (mid, inward) => (camera === ortho ? camDir.dot(inward) > 0.05 : tmp.copy(cam).sub(mid).dot(inward) < -0.05);
    // inside the room (on the floor, under the roof): show everything, like walking around
    const inside = camera === persp && project && floorFaces(project).some(f => pointInPolygon([cam.x, cam.z], f.pts)) && cam.y > 0 && cam.y < ceilingAt(project, cam.x, cam.z) - 0.02;
    STRUCT_CLIP.constant = !walking && s.walls === 'bas' ? 0.35 : 1e6;
    for (const w of wallInfo) w.group.visible = walking || inside || s.walls !== 'coupe' || w.hanging || w.interior || !outside(w.mid, w.inward);
    for (const f of surfaceInfo) {
      if (walking || inside || s.roof === 'visible') f.group.visible = true;
      else if (s.roof === 'cache' || s.walls === 'bas') f.group.visible = false;
      else f.group.visible = !outside(f.center, f.inward);
    }
  }
  function tick() {
    const dt = Math.min(0.05, clock.getDelta());
    if (walking) {
      const fwd = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const v = new THREE.Vector3();
      if (keys.has('KeyW') || keys.has('ArrowUp') || keys.has('KeyZ')) v.add(fwd);
      if (keys.has('KeyS') || keys.has('ArrowDown')) v.sub(fwd);
      if (keys.has('KeyD') || keys.has('ArrowRight')) v.add(right);
      if (keys.has('KeyA') || keys.has('ArrowLeft') || keys.has('KeyQ')) v.sub(right);
      if (v.lengthSq()) { persp.position.addScaledVector(v.normalize(), dt * 1.8); dirty = true; }
      persp.position.y = 1.6;
      persp.rotation.set(pitch, yaw, 0, 'YXZ');
    }
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / 0.35);
      const k = 1 - (1 - tween.t) ** 3;
      controls.target.lerpVectors(tween.fromT, tween.toT, k);
      camera.position.lerpVectors(tween.fromP, tween.toP, k);
      if (camera === ortho) { ortho.zoom = tween.fromZ + (tween.toZ - tween.fromZ) * k; ortho.updateProjectionMatrix(); }
      if (tween.t >= 1) tween = null;
      dirty = true;
    }
    if (!walking && controls.enabled && controls.update()) dirty = true;
    if (dirty && project) {
      dirty = false;
      applyVisibility();
      renderer.render(scene, camera);
      for (const cb of renderCbs) cb(camera, container.clientWidth, container.clientHeight);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);

  function screenshot() {
    applyVisibility(); renderer.render(scene, camera);
    const src = renderer.domElement;
    const c = document.createElement('canvas');
    c.width = src.width * pixelSize; c.height = src.height * pixelSize;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
    g.drawImage(src, 0, 0, c.width, c.height);
    return c.toDataURL('image/png');
  }

  /**
   * Camera presets, framed on the room:
   *  iso-se / iso-so / iso-ne / iso-no : isometric from a corner (S = bottom of the plan)
   *  dessus : straight from above      3d : perspective three-quarter view
   */
  const PRESET_DIRS = { 'iso-se': [1, 0.9, 1], 'iso-so': [-1, 0.9, 1], 'iso-ne': [1, 0.9, -1], 'iso-no': [-1, 0.9, -1], dessus: [0, 1, 0.012] };
  function roomBox() {
    const b = planBounds(project);
    let top = project.settings.ceiling;
    for (const s of project.surfaces) top = Math.max(top, s.hRef ?? 0, s.hFar ?? 0);
    return { b, top, c: new THREE.Vector3((b.x0 + b.x1) / 2, top * 0.35, (b.y0 + b.y1) / 2) };
  }
  function fitOrtho() {
    const { b, top } = roomBox();
    camera.updateMatrixWorld(true);
    const inv = camera.matrixWorldInverse, v = new THREE.Vector3();
    let mx = 0, my = 0;
    const t = controls.target.clone().applyMatrix4(inv);
    for (const X of [b.x0, b.x1]) for (const Y of [b.y0, b.y1]) for (const H of [0, top]) {
      v.set(X, H, Y).applyMatrix4(inv);
      mx = Math.max(mx, Math.abs(v.x - t.x)); my = Math.max(my, Math.abs(v.y - t.y));
    }
    const aspect = (container.clientWidth || 1) / (container.clientHeight || 1);
    ortho.zoom = Math.max(0.1, Math.min((5 * aspect) / (mx * 1.08 || 1), 5 / (my * 1.12 || 1)));
    ortho.updateProjectionMatrix();
  }
  function setPreset(name) {
    if (!project) return;
    const { c, b } = roomBox();
    if (name === '3d') { setIso(false); controls.target.copy(c); const size = Math.max(b.x1 - b.x0, b.y1 - b.y0, 3); persp.position.set(c.x + size * 0.55, size * 0.95, c.z + size * 1.0); controls.update(); dirty = true; return; }
    const d = PRESET_DIRS[name] ?? PRESET_DIRS['iso-se'];
    setIso(true);
    controls.target.copy(c);
    ortho.position.copy(c).add(new THREE.Vector3(...d).normalize().multiplyScalar(25));
    ortho.up.set(0, 1, 0);
    controls.update();
    fitOrtho();
    controls.update(); dirty = true;
  }
  /** turn the camera around the room by `deg` (keeps the framing) */
  function rotateAround(deg) {
    const off = camera.position.clone().sub(controls.target);
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), (deg * Math.PI) / 180);
    camera.position.copy(controls.target).add(off);
    controls.update(); if (camera === ortho) fitOrtho(); dirty = true;
  }

  /** camera state, to save the dashboard's starting view */
  function getView() {
    return { iso: camera === ortho, pos: camera.position.toArray(), target: controls.target.toArray(), zoom: ortho.zoom };
  }
  function setView(v) {
    if (!v) return;
    setIso(!!v.iso);
    camera.position.fromArray(v.pos); controls.target.fromArray(v.target);
    if (v.iso && v.zoom) { ortho.zoom = v.zoom; ortho.updateProjectionMatrix(); }
    controls.update(); dirty = true;
  }

  return {
    sync, rebuild, highlight, frame, setIso, setWalk, screenshot, resize, getView, setView,
    getObject: id => objects.get(id),
    setPreset, rotateAround, getCamera: () => camera,
    setDisplay: d => { display = d; dirty = true; },
    applyVisibility: () => applyVisibility(),
    onSync: cb => syncCbs.push(cb),
    onRender: cb => renderCbs.push(cb),
    setCursor: c => { renderer.domElement.style.cursor = c; },
    pickAt: ev => pick(ev)?.object.userData.pickId ?? null,
    updateItem: p => sync(p),
    redraw: () => { dirty = true; },
    isIso: () => camera === ortho, isWalking: () => walking,
  };
}
