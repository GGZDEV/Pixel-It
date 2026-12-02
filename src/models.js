import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { uid } from './model.js';

// Imported 3D models (.glb / .gltf / .obj). Files live in IndexedDB (too big for localStorage);
// the project only stores their ids. Exported .json files embed them so a plan stays portable.

const DB = 'pixel-planner', STORE = 'models';
let dbPromise = null;
function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction(STORE, mode), store = t.objectStore(STORE);
    const req = fn(store);
    t.oncomplete = () => resolve(req?.result);
    t.onerror = () => reject(t.error);
  });
}
const getRecord = id => tx('readonly', s => s.get(id));
const putRecord = rec => tx('readwrite', s => s.put(rec));
export const deleteModel = id => { parsed.delete(id); return tx('readwrite', s => s.delete(id)); };
/** library entries without the file data: [{ id, name, size: [w, d, h] }] */
export async function listModels() {
  const all = (await tx('readonly', s => s.getAll())) ?? [];
  return all.map(({ id, name, size }) => ({ id, name, size })).sort((a, b) => a.name.localeCompare(b.name));
}

// ---------------------------------------------------------------- parsing
function parse(ext, data) {
  if (ext === 'obj') return Promise.resolve(new OBJLoader().parse(typeof data === 'string' ? data : new TextDecoder().decode(data)));
  return new Promise((resolve, reject) => new GLTFLoader().parse(data, '', g => resolve(g.scene), reject));
}

/** center on X/Z, stand on y = 0; returns the size in meters (guessing cm/mm units) */
function normalize(obj) {
  obj.updateMatrixWorld(true);
  let box = new THREE.Box3().setFromObject(obj);
  let size = box.getSize(new THREE.Vector3());
  const big = Math.max(size.x, size.y, size.z);
  const unit = big > 200 ? 0.001 : big > 15 ? 0.01 : 1;
  const root = new THREE.Group();
  obj.scale.multiplyScalar(unit);
  obj.updateMatrixWorld(true);
  box = new THREE.Box3().setFromObject(obj);
  const c = box.getCenter(new THREE.Vector3());
  obj.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
  root.add(obj);
  root.updateMatrixWorld(true);
  size = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.userData.shared = true; } });
  return { root, size: [size.x, size.z, size.y].map(v => +Math.max(0.01, v).toFixed(3)) };
}

const parsed = new Map(); // id -> Promise<{ root, size }>
const embedded = new Map(); // id -> record, for the Home Assistant card (no IndexedDB there)
export function registerEmbeddedModels(packed) {
  for (const [id, m] of Object.entries(packed ?? {})) embedded.set(id, { ...m, data: m.b64 ? fromB64(m.data) : m.data });
}
export function loadModel(id) {
  if (!parsed.has(id)) {
    parsed.set(id, (async () => {
      const rec = embedded.get(id) ?? await getRecord(id);
      if (!rec) throw new Error(`Modèle introuvable : ${id}`);
      return normalize(await parse(rec.ext, rec.data));
    })());
  }
  return parsed.get(id);
}

/** import user files; returns the new library entries */
export async function importFiles(files) {
  const added = [], errors = [];
  for (const f of files) {
    const ext = f.name.split('.').pop().toLowerCase();
    if (!['glb', 'gltf', 'obj'].includes(ext)) { errors.push(`${f.name} : format non géré`); continue; }
    try {
      const data = ext === 'obj' || ext === 'gltf' ? await f.text() : await f.arrayBuffer();
      const { size } = normalize(await parse(ext, data));
      const rec = { id: uid(), name: f.name.replace(/\.[^.]+$/, ''), ext, data, size };
      await putRecord(rec);
      added.push({ id: rec.id, name: rec.name, size });
    } catch (e) {
      errors.push(`${f.name} : ${e?.message ?? 'lecture impossible'} (un .gltf doit avoir ses textures intégrées, préfère le .glb)`);
    }
  }
  return { added, errors };
}

// ---------------------------------------------------------------- portable export
function toB64(buf) {
  const bytes = new Uint8Array(buf); let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(b64) { const s = atob(b64), out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out.buffer; }

/** files of the models a project uses, to embed in an exported .json */
export async function packModels(ids) {
  const out = {};
  for (const id of new Set(ids)) {
    const rec = await getRecord(id);
    if (!rec) continue;
    out[id] = { name: rec.name, ext: rec.ext, size: rec.size, data: typeof rec.data === 'string' ? rec.data : toB64(rec.data), b64: typeof rec.data !== 'string' };
  }
  return out;
}
/** store models embedded in an opened .json (same ids, so items keep working) */
export async function unpackModels(packed) {
  for (const [id, m] of Object.entries(packed ?? {})) {
    parsed.delete(id);
    await putRecord({ id, name: m.name, ext: m.ext, size: m.size, data: m.b64 ? fromB64(m.data) : m.data });
  }
}
