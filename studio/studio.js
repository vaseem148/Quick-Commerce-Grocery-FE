// Lights, a floor, a camera, and what a darkroom does afterwards.
import * as THREE from 'three/webgpu';
import { WebGPUPathTracer, OIDNDenoiser } from 'three-gpu-pathtracer/webgpu';
import { initUNetFromURL } from 'oidn-webgpu';
import * as goods from './goods.js';

const rad = Math.PI / 180;
let renderer, tracer, target, scene, camera, stage, floor;

function sky() {
  const w = 1024,
    h = 512,
    data = new Float32Array(w * h * 4);
  // azimuth 0 is the camera's side, positive to its right
  const boxes = [
    { az: -52, el: 38, w: 30, h: 32, soft: 5, i: 9.0 },
    { az: 68, el: 24, w: 9, h: 40, soft: 3, i: 6.0 },
    { az: -150, el: 40, w: 24, h: 26, soft: 8, i: 3.2 },
    { az: 150, el: 36, w: 24, h: 26, soft: 8, i: 2.4 },
  ];
  const d = new THREE.Vector3();
  const step = (e, x) => {
    const t = Math.min(1, Math.max(0, (e - x) / 1 + 0.5));
    return t * t * (3 - 2 * t);
  };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const phi = ((x + 0.5) / w - 0.5) * 2 * Math.PI,
        el = ((y + 0.5) / h - 0.5) * Math.PI;
      d.set(Math.cos(phi) * Math.cos(el), Math.sin(el), Math.sin(phi) * Math.cos(el));
      let v = 0.42 + 0.42 * Math.max(0, d.y);
      const top = Math.max(0, d.y - 0.8) / 0.2;
      v += 1.6 * top * top;
      const az = Math.atan2(d.x, d.z) / rad,
        elev = el / rad;
      for (const b of boxes) {
        let da = az - b.az;
        if (da > 180) da -= 360;
        if (da < -180) da += 360;
        da *= Math.cos(el);
        v += b.i * step((b.w - Math.abs(da)) / b.soft, 0) * step((b.h - Math.abs(elev - b.el)) / b.soft, 0);
      }
      const i = (y * w + x) * 4;
      data[i] = v;
      data[i + 1] = v * 0.995;
      data[i + 2] = v * 0.985;
      data[i + 3] = 1;
    }
  const t = new THREE.DataTexture(
    data,
    w,
    h,
    THREE.RGBAFormat,
    THREE.FloatType,
    THREE.EquirectangularReflectionMapping,
    THREE.RepeatWrapping,
    THREE.ClampToEdgeWrapping,
    THREE.LinearFilter,
    THREE.LinearFilter,
  );
  t.needsUpdate = true;
  return t;
}

async function init() {
  if (renderer) return;
  renderer = new THREE.WebGPURenderer({ antialias: false });
  renderer.setPixelRatio(1);
  renderer.setSize(64, 64);
  document.body.append(renderer.domElement);
  await renderer.init();
  scene = new THREE.Scene();
  scene.environment = sky();
  scene.background = new THREE.Color(1, 1, 1);
  floor = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 1, metalness: 0 }),
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  camera = new THREE.PerspectiveCamera(11, 1, 1, 20000);
  tracer = new WebGPUPathTracer(renderer);
  tracer.renderToCanvas = false;
  tracer.synchronizeRenderSize = false;
  tracer.dynamicLowRes = false;
  tracer.renderDelay = 0;
  tracer.fadeDuration = 0;
  tracer.targetFrameTime = 120;
  tracer.frameBudget = 2000000;
  tracer.maxBounces = 10;
  tracer.setDenoiser(new OIDNDenoiser({ initUNetFromURL, auxWeightsUrl: './node_modules/oidn-weights/rt_hdr_alb_nrm.tza' }));
}

function frame(box, { up = 14, fill = 0.78, aspect = 1 }) {
  camera.aspect = aspect;
  camera.fov = 11;
  const size = box.getSize(new THREE.Vector3()),
    mid = box.getCenter(new THREE.Vector3());
  const corners = [];
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
  const look = new THREE.Vector3(0, Math.sin(up * rad), Math.cos(up * rad));
  let dist = size.length() * 6;
  const aim = mid.clone();
  for (let k = 0; k < 12; k++) {
    camera.position.copy(aim).addScaledVector(look, dist);
    camera.lookAt(aim);
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    let x0 = 9,
      x1 = -9,
      y0 = 9,
      y1 = -9;
    for (const c of corners) {
      const p = c.clone().project(camera);
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    const span = Math.max((x1 - x0) / 2, (y1 - y0) / 2);
    dist *= span / fill;
    const h = Math.tan((camera.fov / 2) * rad) * dist;
    aim.addScaledVector(new THREE.Vector3(1, 0, 0), ((x0 + x1) / 2) * h * aspect);
    aim.addScaledVector(new THREE.Vector3(0, Math.cos(up * rad), -Math.sin(up * rad)), ((y0 + y1) / 2 + 0.02) * h);
  }
  camera.near = dist / 10;
  camera.far = dist * 100;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

async function expose(w, h, samples) {
  target?.dispose();
  target = new THREE.RenderTarget(w, h, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    colorSpace: THREE.LinearSRGBColorSpace,
  });
  tracer.setSize(w, h);
  tracer.maxSamples = samples;
  await tracer.setScene(scene, camera);
  tracer.reset();
  const t = performance.now();
  while (!tracer.complete) {
    tracer.renderSample();
    await new Promise((done) => requestAnimationFrame(done));
    if (performance.now() - t > 240_000) throw new Error('This takes too long.');
  }
  tracer.renderTo(target);
  const px = await renderer.readRenderTargetPixelsAsync(target, 0, 0, w, h);
  return { px, ms: performance.now() - t };
}

const half = THREE.DataUtils.fromHalfFloat;
let whites = new Map();

window.shoot = async (id, { w = 560, h = 560, ss = 1, samples = 64, up, fill, quality = 0.84, small = true } = {}) => {
  await init();
  await goods.ready();
  if (stage) {
    scene.remove(stage);
    stage.traverse((o) => {
      o.geometry?.dispose();
    });
  }
  stage = null;
  const made = goods.make(id);
  stage = made.group;
  up ??= made.up ?? 14;
  fill ??= made.fill ?? 0.78;
  stage.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(stage, true);
  frame(box, { up, fill, aspect: w / h });
  const W = w * ss,
    H = h * ss;
  // the empty floor once per size and angle: dividing by it makes the ground pure white
  const key = `${up}`;
  if (!whites.has(key)) {
    const e = await expose(160, 160, 40);
    let r = 0,
      g = 0,
      b = 0,
      n = 0;
    for (let i = 0; i < e.px.length; i += 4 * 97) {
      r += half(e.px[i]);
      g += half(e.px[i + 1]);
      b += half(e.px[i + 2]);
      n++;
    }
    whites.set(key, [r / n, g / n, b / n]);
  }
  const white = whites.get(key);
  scene.add(stage);
  const { px, ms } = await expose(W, H, samples);
  const out = new OffscreenCanvas(W, H),
    g = out.getContext('2d'),
    img = g.createImageData(W, H);
  const knee = 0.78,
    one = knee + (1 - knee) * (1 - Math.exp(-1));
  const curve = (x) => {
    x = x * 1.012;
    if (x > knee) x = knee + (1 - knee) * (1 - Math.exp(-(x - knee) / (1 - knee)));
    return x / one;
  };
  const srgb = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(Math.min(1, x), 1 / 2.4) - 0.055);
  const rowPad = px.length / 4 / H;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = (y * rowPad + x) * 4,
        o = (y * W + x) * 4;
      // towards the edges only pure white is left
      const e = Math.min(x, W - 1 - x, y, H - 1 - y) / (0.075 * Math.min(W, H)),
        veil = e >= 1 ? 0 : 1 - e * e * (3 - 2 * e);
      const p = [0, 1, 2].map((c) => Math.max(0, half(px[i + c]) / white[c])),
        lum = Math.max(1e-4, 0.25 * p[0] + 0.65 * p[1] + 0.1 * p[2]),
        deep = Math.min(1, Math.pow(lum, 0.16));
      for (let c = 0; c < 3; c++) {
        const v = Math.min(1, srgb(curve(Math.pow(p[c], 1.06) * deep)));
        img.data[o + c] = Math.round(255 * (v + (1 - v) * veil));
      }
      img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const save = async (cw, ch, q) => {
    let src = out;
    while (src.width / 2 >= cw * 1.01) {
      const n = new OffscreenCanvas(Math.round(src.width / 2), Math.round(src.height / 2));
      const c = n.getContext('2d');
      c.imageSmoothingQuality = 'high';
      c.drawImage(src, 0, 0, n.width, n.height);
      src = n;
    }
    const n = new OffscreenCanvas(cw, ch),
      c = n.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.fillStyle = '#fff';
    c.fillRect(0, 0, cw, ch);
    c.drawImage(src, 0, 0, cw, ch);
    const blob = await n.convertToBlob({ type: 'image/webp', quality: q });
    const b = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
    return btoa(s);
  };
  return { ms: Math.round(ms), big: await save(w, h, quality), small: small ? await save(128, 128, 0.8) : null };
};
window.ready = true;
