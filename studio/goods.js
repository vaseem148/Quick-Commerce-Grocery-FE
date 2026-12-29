// The goods: shapes in centimetres, and the labels of the Baqala own brand.
import * as THREE from 'three/webgpu';

const PI = Math.PI,
  { sin, cos, abs, min, max, pow, exp, floor, sqrt, hypot, round } = Math;
const mix = (a, b, t) => a + (b - a) * t;
const clamp = (x, a = 0, b = 1) => min(b, max(a, x));
const ease = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- noise

function hash(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise(x, y = 0, z = 0) {
  const X = floor(x),
    Y = floor(y),
    Z = floor(z),
    f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const u = f(x - X),
    v = f(y - Y),
    w = f(z - Z);
  const at = (i, j, k) => hash(X + i, Y + j, Z + k);
  return (
    mix(
      mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v),
      mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v),
      w,
    ) *
      2 -
    1
  );
}
function fbm(x, y, z, n = 4) {
  let s = 0,
    a = 0.5,
    f = 1;
  for (let i = 0; i < n; i++) {
    s += a * noise(x * f, y * f, z * f);
    f *= 2.03;
    a *= 0.5;
  }
  return s;
}
const dice = (seed) => {
  let s = seed * 9301 + 49297;
  return () => (s = (s * 16807 + 11) % 2147483647) / 2147483647;
};

// ---------------------------------------------------------------- surfaces

const colour = (c) => (c instanceof THREE.Color ? c : new THREE.Color(c));
const blend = (a, b, t) => colour(a).clone().lerp(colour(b), clamp(t));

function surface(nu, nv, at, { closed = false, tint } = {}) {
  const n = (nu + 1) * (nv + 1),
    pos = new Float32Array(n * 3),
    uv = new Float32Array(n * 2),
    col = tint && new Float32Array(n * 3);
  for (let j = 0, k = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++, k++) {
      const u = i / nu,
        v = j / nv,
        p = at(u, v);
      pos.set(p, k * 3);
      uv.set([u, v], k * 2);
      if (tint) {
        const c = tint(u, v, p);
        col.set([c.r, c.g, c.b], k * 3);
      }
    }
  const idx = new Uint32Array(nu * nv * 6);
  for (let j = 0, k = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i,
        b = a + 1,
        c = a + nu + 1,
        d = c + 1;
      idx.set([a, b, d, a, d, c], k);
      k += 6;
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeVertexNormals();
  const nor = g.attributes.normal.array;
  const same = (list) => {
    let x = 0,
      y = 0,
      z = 0;
    for (const k of list) {
      x += nor[k * 3];
      y += nor[k * 3 + 1];
      z += nor[k * 3 + 2];
    }
    const l = hypot(x, y, z) || 1;
    for (const k of list) nor.set([x / l, y / l, z / l], k * 3);
  };
  if (closed) for (let j = 0; j <= nv; j++) same([j * (nu + 1), j * (nu + 1) + nu]);
  for (const j of [0, nv]) {
    const a = j * (nu + 1) * 3,
      m = (a / 3 + (nu >> 1)) * 3;
    if (hypot(pos[a] - pos[m], pos[a + 1] - pos[m + 1], pos[a + 2] - pos[m + 2]) < 1e-5)
      same(Array.from({ length: nu + 1 }, (_, i) => j * (nu + 1) + i));
  }
  return g;
}

// a line of [radius, height, corner] turned round the upright axis
function rounded(pts, n = 6) {
  const out = [];
  pts.forEach(([r, y, c = 0], i) => {
    if (!c || !i || i === pts.length - 1) return out.push([r, y]);
    const back = pts[i - 1],
      next = pts[i + 1];
    const la = hypot(back[0] - r, back[1] - y),
      lb = hypot(next[0] - r, next[1] - y),
      k = min(c, la * 0.49, lb * 0.49);
    const a = [r + ((back[0] - r) / la) * k, y + ((back[1] - y) / la) * k],
      b = [r + ((next[0] - r) / lb) * k, y + ((next[1] - y) / lb) * k];
    for (let s = 0; s <= n; s++) {
      const t = s / n,
        q = 1 - t;
      out.push([q * q * a[0] + 2 * q * t * r + t * t * b[0], q * q * a[1] + 2 * q * t * y + t * t * b[1]]);
    }
  });
  return out;
}
const turned = (line, { seg = 160, wob, tint, warp } = {}) =>
  surface(
    seg,
    line.length - 1,
    (u, v) => {
      const [r, y] = line[round(v * (line.length - 1))],
        a = (u - 0.5) * 2 * PI,
        k = wob ? wob(a, y, v) : 1;
      const p = [r * k * sin(a), y, r * k * cos(a)];
      return warp ? warp(p, a, v) : p;
    },
    { closed: true, tint },
  );
const turn = (pts, mat, opt) => new THREE.Mesh(turned(rounded(pts), opt), mat);
const curve = (pts, n = 90) =>
  new THREE.CatmullRomCurve3(
    pts.map(([r, y]) => new THREE.Vector3(r, y, 0)),
    false,
    'centripetal',
  )
    .getPoints(n)
    .map((p) => [max(0, p.x), p.y]);

function tube(path, radius, mat, { n = 60, seg = 20, tint } = {}) {
  const c = new THREE.CatmullRomCurve3(path.map((p) => new THREE.Vector3(...p))),
    f = c.computeFrenetFrames(n, false);
  const g = surface(
    seg,
    n,
    (u, v) => {
      const i = round(v * n),
        p = c.getPointAt(v),
        a = -u * 2 * PI,
        r = typeof radius === 'function' ? radius(v, a) : radius;
      const N = f.normals[i],
        B = f.binormals[i];
      return [
        p.x + r * (cos(a) * N.x + sin(a) * B.x),
        p.y + r * (cos(a) * N.y + sin(a) * B.y),
        p.z + r * (cos(a) * N.z + sin(a) * B.z),
      ];
    },
    { closed: true, tint },
  );
  return new THREE.Mesh(g, mat);
}

// ---------------------------------------------------------------- materials

const paint = (c, o = {}) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.42, side: THREE.DoubleSide, ...o });
const skin = (o = {}) => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide, ...o });
const metal = (c = 0xd9d9d6, rough = 0.26) => paint(c, { metalness: 1, roughness: rough });
const clear = (c, far, o = {}) =>
  new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.02,
    transmission: 1,
    ior: 1.42,
    thickness: 1,
    attenuationColor: colour(c),
    attenuationDistance: far,
    ...o,
  });
function print(canvas, o = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.42, side: THREE.DoubleSide, ...o });
}
const film = (canvas, o = {}) => print(canvas, { roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.16, ...o });

// ---------------------------------------------------------------- labels

const art = {
  maamoul: ['#f4b9c4', '#6b1f33', '#8f2743', '#fff3e6', 'star'],
  toast: ['#ffcf4a', '#7a2a10', '#d8472b', '#fff6df', 'wheat'],
  milk: ['#1766dc', '#ffffff', '#ffffff', '#0d4bb0', 'drop'],
  laban: ['#c8ecdc', '#0a5a48', '#0c8f70', '#ffffff', 'wave'],
  yoghurt: ['#f7f3ea', '#1b3a9f', '#2a55cf', '#ffffff', 'wave'],
  labneh: ['#ffd650', '#154236', '#1c5a49', '#fffbe8', 'leaf'],
  butter: ['#ffe28c', '#b3301b', '#dc4629', '#fff8e4', 'wheat'],
  halloumi: ['#0f6f5b', '#fff3d9', '#fff3d9', '#0a5142', 'star'],
  slices: ['#ffb300', '#5e1c00', '#e4502a', '#fff3d6', 'cube'],
  eggs: ['#e5432d', '#fff3da', '#fff3da', '#b32c19', 'sun'],
  hummus: ['#f3d59b', '#7a3812', '#d97328', '#fff6e2', 'grain'],
  juice: ['#fff4df', '#dc5200', '#ff8412', '#ffffff', 'citrus'],
  chicken: ['#fac3b0', '#7c1c17', '#d63a2f', '#fff2ea', 'wheat'],
  rice: ['#1d3a8a', '#ffe7b0', '#f4b63c', '#fff6e0', 'grain'],
  flour: ['#f1e6d0', '#1d3f7d', '#3b70bd', '#ffffff', 'wheat'],
  sugar: ['#f9f5ec', '#c01a5c', '#e24a80', '#ffffff', 'cube'],
  penne: ['#17694a', '#ffe9b0', '#e5442f', '#fff6e0', 'penne'],
  lentils: ['#ef6c25', '#fff2d8', '#fff2d8', '#c04a0c', 'grain'],
  chickpeas: ['#f0c04e', '#33240f', '#2b6f5a', '#fff4d8', 'grain'],
  tuna: ['#0d69a8', '#ffffff', '#ffffff', '#094d7e', 'wave'],
  oil: ['#ffd01c', '#8a2a0c', '#e9531d', '#fff8dc', 'sun'],
  'olive-oil': ['#f3ecd4', '#3d4a14', '#6b7b1c', '#fcf9ec', 'leaf'],
  tahina: ['#c4833a', '#fff5e1', '#fff5e1', '#94591c', 'grain'],
  honey: ['#fff2c8', '#8a4806', '#e59a14', '#ffffff', 'hive'],
  jam: ['#ffe4e2', '#b0132a', '#d62a40', '#ffffff', 'berry'],
  salt: ['#12356e', '#ffffff', '#7fcbf2', '#ffffff', 'cube'],
  zaatar: ['#5c7a2b', '#fff3cc', '#fff3cc', '#3c561c', 'leaf'],
  oats: ['#f1d8b0', '#7a3c1a', '#c75f28', '#fff7e8', 'wheat'],
  cornflakes: ['#ffc71f', '#cf361b', '#cf361b', '#fff6d8', 'sun'],
  dates: ['#4b2016', '#f9dba4', '#e2a339', '#fff1d4', 'star'],
  water: ['#1a8de2', '#ffffff', '#ffffff', '#0c69b6', 'drop'],
  sparkling: ['#dcf3ef', '#0a5e5a', '#17a199', '#ffffff', 'bubble'],
  cola: ['#2b1410', '#ffb23c', '#ffb23c', '#fff1d8', 'bubble'],
  lemonmint: ['#c4e24a', '#0d5a38', '#0f8b54', '#f7fcdb', 'citrus'],
  mango: ['#ffa01a', '#7a1c00', '#dc3219', '#fff3d8', 'drop'],
  tea: ['#b2241c', '#ffe9c4', '#f3b43e', '#fff4de', 'leaf'],
  karak: ['#e27626', '#fff4de', '#7a2c10', '#ffe3b6', 'star'],
  coffee: ['#1c2b2a', '#ecca8a', '#cb983d', '#f8ecd2', 'bean'],
  crisps: ['#2f9fe6', '#ffffff', '#ffd23e', '#ffffff', 'chip'],
  chocolate: ['#3a1912', '#ff9f5c', '#ff9f5c', '#ffe8d4', 'cube'],
  biscuits: ['#da4427', '#ffecc8', '#ffecc8', '#a72e17', 'wheat'],
  cashews: ['#12614e', '#ffe3ac', '#f1b145', '#fff4dc', 'bean'],
  peas: ['#3ea332', '#ffffff', '#ffffff', '#28781f', 'pod'],
  fries: ['#ffce20', '#bf2418', '#bf2418', '#fff7dc', 'fries'],
  berries: ['#7a1b5b', '#ffd9ec', '#f267a4', '#ffeaf4', 'berry'],
  paratha: ['#f6e6ca', '#8a390f', '#d5691b', '#ffffff', 'swirl'],
  samosas: ['#ea4e2b', '#fff0d0', '#ffc63e', '#fff6df', 'tri'],
  icecream: ['#cfe9b2', '#2b5a27', '#5c9b47', '#fcfff4', 'leaf'],
  dish: ['#effff5', '#0a784a', '#17b269', '#ffffff', 'bubble'],
  laundry: ['#ffffff', '#1b3da8', '#ff6a3b', '#ffe9df', 'bubble'],
  rolls: ['#2b6ae0', '#ffffff', '#ffffff', '#1a4bb0', 'check'],
  tissues: ['#f8a9c0', '#7c0f3f', '#da386f', '#fff2f6', 'check'],
  binbags: ['#ffce20', '#161616', '#161616', '#fff5cf', 'check'],
  toothpaste: ['#14b2c8', '#ffffff', '#ffffff', '#0a889e', 'wave'],
  nappies: ['#93d6c6', '#0f4a44', '#ff8656', '#fff7ee', 'star'],
};

const list = new Map();
export async function ready() {
  if (list.size) return;
  const text = await (await fetch('goods.csv')).text();
  for (const line of text.trim().split('\n').slice(1)) {
    const [id, name, arabic, size] = line.trim().split(',');
    list.set(id, { id, name, arabic, size });
  }
  await Promise.all(
    ['900 40px Gabarito', '700 40px Gabarito', '900 40px Zain', '700 40px Zain'].map((f) =>
      document.fonts.load(f, /Zain/.test(f) ? 'لبن' : 'Milk'),
    ),
  );
}

function draw(kind, x, cx, cy, s, a, b) {
  x.save();
  x.translate(cx, cy);
  x.scale(s, s);
  x.fillStyle = a;
  x.strokeStyle = a;
  x.lineWidth = 0.12;
  x.lineCap = 'round';
  x.lineJoin = 'round';
  const dot = (px, py, r, c = a) => {
    x.fillStyle = c;
    x.beginPath();
    x.arc(px, py, r, 0, 7);
    x.fill();
  };
  const oval = (px, py, rx, ry, t, c = a) => {
    x.fillStyle = c;
    x.beginPath();
    x.ellipse(px, py, rx, ry, t, 0, 7);
    x.fill();
  };
  const poly = (...p) => {
    x.beginPath();
    p.forEach(([u, v], i) => (i ? x.lineTo(u, v) : x.moveTo(u, v)));
    x.closePath();
    x.fill();
  };
  const leaf = (t, l, w, c = a) => {
    x.save();
    x.rotate(t);
    x.fillStyle = c;
    x.beginPath();
    x.moveTo(0, 0);
    x.quadraticCurveTo(w, -l / 2, 0, -l);
    x.quadraticCurveTo(-w, -l / 2, 0, 0);
    x.fill();
    x.restore();
  };
  const kinds = {
    drop() {
      x.beginPath();
      x.moveTo(0, -1);
      x.bezierCurveTo(0.35, -0.35, 0.72, 0, 0.72, 0.36);
      x.arc(0, 0.36, 0.72, 0, PI);
      x.bezierCurveTo(-0.72, 0, -0.35, -0.35, 0, -1);
      x.fill();
      x.strokeStyle = b;
      x.beginPath();
      x.arc(0, 0.36, 0.44, 0.25, 1.3);
      x.stroke();
    },
    wave() {
      for (const k of [-0.62, 0, 0.62]) {
        x.lineWidth = 0.3;
        x.strokeStyle = k ? a : b;
        x.beginPath();
        for (let i = 0; i <= 40; i++) x.lineTo(-1 + i / 20, k + 0.17 * sin((i / 20) * 2 * PI));
        x.stroke();
      }
    },
    leaf() {
      x.translate(0, 0.95);
      leaf(0.62, 1.9, 0.62);
      leaf(-0.62, 1.9, 0.62, b);
      leaf(0, 1.35, 0.42);
    },
    wheat() {
      x.scale(0.86, 0.86);
      x.beginPath();
      x.moveTo(0, 1);
      x.lineTo(0, -0.6);
      x.stroke();
      for (let i = 0; i < 4; i++) for (const d of [-1, 1]) oval(d * 0.3, 0.45 - i * 0.38, 0.13, 0.3, d * 0.62, i % 2 ? b : a);
      oval(0, -0.88, 0.13, 0.28, 0);
    },
    star() {
      for (const t of [0, PI / 4]) {
        x.save();
        x.rotate(t);
        x.fillRect(-0.7, -0.7, 1.4, 1.4);
        x.restore();
      }
      x.fillStyle = b;
      for (const t of [0, PI / 4]) {
        x.save();
        x.rotate(t);
        x.fillRect(-0.38, -0.38, 0.76, 0.76);
        x.restore();
      }
    },
    cube() {
      poly([0, -1], [0.87, -0.5], [0, 0], [-0.87, -0.5]);
      x.fillStyle = b;
      poly([-0.87, -0.42], [-0.04, 0.06], [-0.04, 1], [-0.87, 0.52]);
      x.globalAlpha = 0.75;
      x.fillStyle = a;
      poly([0.87, -0.42], [0.04, 0.06], [0.04, 1], [0.87, 0.52]);
    },
    sun() {
      for (let i = 0; i < 12; i++) {
        x.save();
        x.rotate((i * PI) / 6);
        x.fillStyle = i % 2 ? b : a;
        x.beginPath();
        x.moveTo(-0.15, -0.62);
        x.lineTo(0.15, -0.62);
        x.lineTo(0, -1);
        x.fill();
        x.restore();
      }
      dot(0, 0, 0.52);
    },
    grain() {
      x.scale(0.84, 0.84);
      for (const [px, py, t, k] of [
        [-0.55, 0.42, 0.7, 0],
        [0, 0.55, 0, 1],
        [0.55, 0.42, -0.7, 0],
        [-0.32, -0.32, 0.45, 1],
        [0.32, -0.32, -0.45, 0],
        [0, -0.78, 0, 1],
      ])
        oval(px, py, 0.17, 0.38, t, k ? b : a);
    },
    citrus() {
      dot(0, 0, 1);
      dot(0, 0, 0.86, b);
      x.fillStyle = a;
      for (let i = 0; i < 8; i++) {
        x.save();
        x.rotate((i * PI) / 4);
        x.beginPath();
        x.moveTo(0, -0.1);
        x.arc(0, 0, 0.74, -PI / 2 - 0.31, -PI / 2 + 0.31);
        x.closePath();
        x.fill();
        x.restore();
      }
    },
    hive() {
      for (const [px, py, c] of [
        [0, -0.52, a],
        [-0.47, 0.3, b],
        [0.47, 0.3, a],
      ]) {
        x.fillStyle = c;
        poly(...Array.from({ length: 6 }, (_, i) => [px + 0.5 * sin((i * PI) / 3), py + 0.5 * cos((i * PI) / 3)]));
      }
    },
    berry() {
      for (const [px, py, c] of [
        [-0.42, -0.3, a],
        [0.14, -0.46, b],
        [0.6, -0.12, a],
        [-0.62, 0.28, b],
        [-0.04, 0.16, a],
        [0.38, 0.5, b],
        [-0.2, 0.72, a],
      ])
        dot(px, py, 0.33, c);
    },
    bubble() {
      dot(-0.3, 0.32, 0.56);
      dot(0.52, -0.2, 0.34, b);
      dot(-0.12, -0.7, 0.2);
      dot(0.42, 0.7, 0.16);
    },
    bean() {
      oval(-0.12, 0, 0.62, 0.95, 0.5);
      x.strokeStyle = b;
      x.lineWidth = 0.13;
      x.beginPath();
      x.moveTo(0.3, -0.72);
      x.bezierCurveTo(-0.35, -0.3, 0.15, 0.3, -0.52, 0.74);
      x.stroke();
    },
    chip() {
      oval(-0.3, 0.3, 0.68, 0.42, 0.5);
      oval(0.34, 0.1, 0.68, 0.42, -0.4, b);
      oval(-0.02, -0.46, 0.68, 0.42, 0.1);
    },
    pod() {
      oval(0, 0, 1.02, 0.42, -0.5);
      for (let i = -2; i <= 2; i++) dot(i * 0.34 * cos(0.5), -i * 0.34 * sin(0.5), 0.17 - abs(i) * 0.02, b);
    },
    fries() {
      for (const [px, t, h, c] of [
        [-0.48, -0.2, 1.5, a],
        [-0.16, -0.06, 1.85, b],
        [0.16, 0.08, 1.65, a],
        [0.48, 0.22, 1.4, b],
      ]) {
        x.save();
        x.translate(px, 0.9);
        x.rotate(t);
        x.fillStyle = c;
        x.fillRect(-0.12, -h, 0.24, h);
        x.restore();
      }
    },
    swirl() {
      x.lineWidth = 0.2;
      x.beginPath();
      for (let i = 0; i <= 120; i++) {
        const t = (i / 120) * 5.2 * PI,
          r = 0.08 + (i / 120) * 0.84;
        x.lineTo(r * cos(t), r * sin(t));
      }
      x.stroke();
    },
    tri() {
      poly([0, -0.92], [1, 0.72], [-1, 0.72]);
      x.strokeStyle = b;
      x.lineWidth = 0.12;
      x.beginPath();
      x.moveTo(0, -0.46);
      x.lineTo(0.55, 0.46);
      x.lineTo(-0.55, 0.46);
      x.closePath();
      x.stroke();
    },
    penne() {
      for (const [px, py, c] of [
        [-0.4, 0.12, a],
        [0.36, -0.12, b],
      ]) {
        x.save();
        x.translate(px, py);
        x.rotate(0.5);
        x.fillStyle = c;
        poly([-0.24, -0.62], [0.24, -0.92], [0.24, 0.62], [-0.24, 0.92]);
        x.restore();
      }
    },
    check() {
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          x.fillStyle = (i + j) % 2 ? b : a;
          x.fillRect(-0.9 + i * 0.45, -0.9 + j * 0.45, 0.45, 0.45);
        }
    },
  };
  kinds[kind]();
  x.restore();
}

function awning(x, x0, y0, w, h, n, a, b) {
  const s = w / n;
  for (let i = 0; i < n; i++) {
    x.fillStyle = i % 2 ? b : a;
    x.fillRect(x0 + i * s, y0, s + 0.6, h);
  }
  for (let i = 0; i < n; i++) {
    x.fillStyle = i % 2 ? b : a;
    x.beginPath();
    x.arc(x0 + (i + 0.5) * s, y0 + h - 0.5, s / 2, 0, PI);
    x.fill();
  }
  const g = x.createLinearGradient(0, y0, 0, y0 + h + s / 2);
  g.addColorStop(0, 'rgba(0,0,0,.10)');
  g.addColorStop(0.35, 'rgba(0,0,0,0)');
  x.fillStyle = g;
  x.fillRect(x0, y0, w, h);
}

// text as large as the space allows, its upper edge at `top` or its last line on `base`
function words(
  x,
  lines,
  { left, right, base, top, wide, tall, font = 'Gabarito', weight = 900, lead = 0.88, rtl = false, centre = false, fill },
) {
  x.font = `${weight} 100px ${font}`;
  const w = max(...lines.map((l) => x.measureText(l).width)),
    size = min((wide / w) * 100, tall / (lines.length * lead));
  x.font = `${weight} ${size}px ${font}`;
  x.fillStyle = fill;
  x.textBaseline = 'alphabetic';
  x.direction = rtl ? 'rtl' : 'ltr';
  x.textAlign = centre ? 'center' : rtl ? 'right' : 'left';
  const last = base ?? top + size * (rtl ? 0.8 : 0.72) + (lines.length - 1) * size * lead;
  lines.forEach((l, i) =>
    x.fillText(l, centre ? (left + right) / 2 : rtl ? right : left, last - (lines.length - 1 - i) * size * lead),
  );
  return { size, tall: size * ((rtl ? 1.12 : 0.95) + (lines.length - 1) * lead), wide: (w * size) / 100 };
}
// two lines of about the same length
function split(name) {
  const w = name.split(' ');
  if (w.length < 2) return [name];
  const cuts = w.slice(1).map((_, i) => [w.slice(0, i + 1).join(' '), w.slice(i + 1).join(' ')]);
  return cuts.sort((a, b) => max(a[0].length, a[1].length) - max(b[0].length, b[1].length))[0];
}

// one printed face; w and h in centimetres
let fine = 1; // still lifes need less detail per label
function face(
  id,
  w,
  h,
  {
    res = min(70, 1300 / max(w, h)) * fine,
    stripes,
    glyph = true,
    lines,
    plain = false,
    middle,
    awn = true,
    foot = true,
    wide,
    low = 0,
    awnTall,
  } = {},
) {
  const [bg, ink, a, b, kind] = art[id],
    g = list.get(id),
    W = round(w * res),
    H = round(h * res),
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = bg;
  x.fillRect(0, 0, W, H);
  const m = middle ? middle * res : W,
    s = min(m, H * 1.1),
    n = stripes ?? max(5, 2 * round(w / 1.8 / 2) + 1),
    sw = W / n,
    top = awn ? (awnTall ? awnTall * res : min(H * 0.15, s * 0.17)) : 0;
  if (awn) awning(x, 0, 0, W, top, n, a, b);
  if (plain) return c;
  const pad = m * (middle ? 0.01 : 0.08),
    left = (W - m) / 2 + pad,
    right = (W + m) / 2 - pad,
    inner = right - left;
  const line = foot ? min(max(H * 0.044, s * 0.056), m * 0.1) : 0,
    under = H - max(s * 0.055, H * 0.045) - low * res;
  if (foot) {
    x.font = `700 ${line}px Gabarito`;
    x.fillStyle = ink;
    x.textBaseline = 'alphabetic';
    x.textAlign = 'left';
    x.direction = 'ltr';
    x.fillText(g.size, left, under);
    x.font = `900 ${line * 1.06}px Gabarito`;
    x.textAlign = 'right';
    x.fillText('Baqala', right, under);
  }
  const floorY = under - line * 1.5,
    open = top + (awn ? sw / 2 + s * 0.035 : s * 0.05),
    space = floorY - open;
  const pale = (q) => {
    const k = colour(q);
    return 0.3 * k.r + 0.6 * k.g + 0.1 * k.b;
  };
  const c1 = abs(pale(a) - pale(bg)) < 0.08 ? ink : a,
    c2 = abs(pale(b) - pale(bg)) < 0.22 ? `#${blend(c1, bg, 0.5).getHexString()}` : b;
  if (wide ?? inner / space > 2.1) {
    // both names on one line
    const side = (list1, o) => {
      const e = words(x, list1, { left, right, base: 0, ...o, fill: 'rgba(0,0,0,0)' }),
        up = o.rtl ? 0.8 : 0.72,
        high = e.size * (up + (list1.length - 1) * (o.lead ?? 0.88));
      return words(x, list1, { left, right, base: open + (space + high) / 2, ...o, fill: ink });
    };
    const e = side(lines ?? (g.name.length > 9 ? split(g.name) : [g.name]), { wide: inner * 0.56, tall: space * 0.98 });
    side(g.arabic.split(' ').length > 2 ? split(g.arabic) : [g.arabic], {
      wide: inner * 0.38,
      tall: min(space * 0.98, e.size * 1.15 * (g.arabic.split(' ').length > 2 ? 1.7 : 1)),
      font: 'Zain',
      lead: 1.06,
      rtl: true,
    });
    return c;
  }
  if (space / inner > 2.6) {
    // a narrow side: the name runs upwards
    const k = words(x, g.arabic.split(' ').length > 1 ? g.arabic.split(' ') : [g.arabic], {
      left,
      right,
      top: open,
      wide: inner,
      tall: inner * 0.9,
      font: 'Zain',
      lead: 1,
      rtl: true,
      fill: ink,
    });
    x.save();
    x.translate(left, floorY);
    x.rotate(-PI / 2);
    const long = space - k.tall - inner * 0.25,
      e = words(x, [g.name], { left: 0, right: long, base: 0, wide: long, tall: inner * 1.02, fill: 'rgba(0,0,0,0)' });
    words(x, [g.name], { left: 0, right: long, base: inner / 2 + e.size * 0.27, wide: long, tall: inner * 1.02, fill: ink });
    x.restore();
    return c;
  }
  const en = lines ?? split(g.name),
    ar = g.arabic.split(' ').length > 2 ? split(g.arabic) : [g.arabic];
  const e = words(x, en, { left, right, base: floorY, wide: inner, tall: space * (en.length > 1 ? 0.5 : 0.36), fill: ink });
  const room = space - e.tall,
    k = words(x, ar, {
      left,
      right,
      top: open,
      wide: inner * (glyph ? 0.8 : 0.9),
      tall: min(e.size * 1.1, room * (glyph ? 0.5 : 0.8)) * (ar.length > 1 ? 1.5 : 1),
      font: 'Zain',
      lead: 1.06,
      rtl: true,
      fill: ink,
    });
  if (glyph) {
    const y0 = open + k.tall + space * 0.015,
      y1 = floorY - e.tall - space * 0.03,
      r = min((y1 - y0) / 2.1, inner * 0.27);
    if (r > s * 0.09) draw(kind, x, left + r, (y0 + y1) / 2, r, c1, c2);
    else if (inner - e.wide > e.tall * 0.8) {
      const q = min((inner - e.wide) * 0.36, e.tall * 0.52);
      draw(kind, x, right - q, floorY - e.tall * 0.44, q, c1, c2);
    } else if (inner - k.wide > k.tall * 0.7) {
      const q = min((inner - k.wide) * 0.36, k.tall * 0.42);
      draw(kind, x, left + q, open + k.tall * 0.46, q, c1, c2);
    }
  }
  return c;
}

// ---------------------------------------------------------------- packs

const group = (...m) => {
  const g = new THREE.Group();
  const parts = m.flat().filter(Boolean);
  if (parts.length) g.add(...parts);
  return g;
};
const put = (m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
};
function settle(m, sink = 0) {
  m.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(m, true);
  m.position.y -= b.min.y + sink;
  return m;
}

function carton(w, h, d, mats, { r = 0.14, puff = 0, crease = 0, n = 26, seed = 0 } = {}) {
  const X = w / 2,
    Y = h / 2,
    Z = d / 2,
    V = (x, y, z) => new THREE.Vector3(x, y, z);
  const sides = {
    front: [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)],
    right: [V(0, 0, -1), V(0, 1, 0), V(1, 0, 0)],
    left: [V(0, 0, 1), V(0, 1, 0), V(-1, 0, 0)],
    back: [V(-1, 0, 0), V(0, 1, 0), V(0, 0, -1)],
    top: [V(1, 0, 0), V(0, 0, -1), V(0, 1, 0)],
    bottom: [V(1, 0, 0), V(0, 0, 1), V(0, -1, 0)],
  };
  const size = V(X, Y, Z),
    at = (v) => abs(v.x) * X + abs(v.y) * Y + abs(v.z) * Z;
  const steps = (len) => {
    const e = min(r / len, 0.45),
      out = [];
    for (let i = 0; i <= 6; i++) out.push(-1 + e * (i / 6));
    for (let i = 1; i < n; i++) out.push(-1 + e + (2 - 2 * e) * (i / n));
    for (let i = 6; i >= 0; i--) out.push(1 - e * (i / 6));
    return out;
  };
  const seen = new Map(),
    meshes = [];
  for (const [name, [A, B, N]] of Object.entries(sides)) {
    const la = at(A),
      lb = at(B),
      ln = at(N),
      us = steps(la),
      vs = steps(lb);
    const g = surface(us.length - 1, vs.length - 1, (u, v) => {
      const s = us[round(u * (us.length - 1))],
        t = vs[round(v * (vs.length - 1))];
      const p = V(0, 0, 0)
        .addScaledVector(A, s * la)
        .addScaledVector(B, t * lb)
        .addScaledVector(N, ln);
      const q = p.clone().clamp(size.clone().subScalar(r).negate(), size.clone().subScalar(r));
      p.sub(q).normalize().multiplyScalar(r).add(q);
      if (puff || crease) {
        const sx = p.x / X,
          sy = p.y / Y,
          sz = p.z / Z;
        const k = puff * (1 - pow(abs(sy), 2.4));
        p.x += sx * k * (1 - sz * sz * 0.8) * 0.8;
        p.z += sz * k * (1 - sx * sx * 0.8);
        const c = crease * fbm(p.x * 0.55 + seed, p.y * 0.4, p.z * 0.55 + 7, 4);
        p.x += sx * c;
        p.z += sz * c;
        p.y += (sy > 0 ? sy : 0) * c;
      }
      return [p.x, p.y + Y, p.z];
    });
    const uv = g.attributes.uv;
    for (let j = 0, k = 0; j < vs.length; j++)
      for (let i = 0; i < us.length; i++, k++) uv.setXY(k, (us[i] + 1) / 2, (vs[j] + 1) / 2);
    const pos = g.attributes.position,
      nor = g.attributes.normal;
    for (let k = 0; k < pos.count; k++) {
      const key = `${round(pos.getX(k) * 500)},${round(pos.getY(k) * 500)},${round(pos.getZ(k) * 500)}`;
      let e = seen.get(key);
      if (!e) seen.set(key, (e = { n: V(0, 0, 0), at: [] }));
      e.n.add(V(nor.getX(k), nor.getY(k), nor.getZ(k)));
      e.at.push([nor, k]);
    }
    meshes.push(new THREE.Mesh(g, mats[name] ?? mats.rest));
  }
  for (const { n: v, at: l } of seen.values()) {
    v.normalize();
    for (const [nor, k] of l) nor.setXYZ(k, v.x, v.y, v.z);
  }
  return group(meshes);
}
// a printed box: front with the label, plain sides with the awning running round
function box(id, w, h, d, { o = {}, shape = {}, side = {}, top, lidFace } = {}) {
  const { label, ...rest } = o,
    m = { roughness: 0.46, clearcoat: 0.12, clearcoatRoughness: 0.35, ...rest },
    [bg] = art[id];
  const flank = print(face(id, d, h, { plain: true, stripes: max(3, 2 * round(d / 1.7 / 2) + 1), ...side }), m);
  return carton(
    w,
    h,
    d,
    {
      front: print(face(id, w, h, label), m),
      back: print(face(id, w, h, { plain: true }), m),
      right: flank,
      left: flank,
      ...(lidFace ? { top: print(face(id, w, d, { awn: false, foot: false, wide: true }), m) } : {}),
      rest: paint(top ?? art[id][2] ?? bg, m),
    },
    shape,
  );
}

function bag(id, w, h, t, { stand = true, o = {}, wild = 1, label = {}, seed = 1, teeth = false } = {}) {
  const seal = 0.055,
    sideSeal = 0.955;
  const thick = (v) =>
    stand
      ? (v < 0.1 ? mix(0.86, 1, ease(0, 0.1, v)) : pow(1 - ease(0.06, 1 - seal, v) * 0.999, 0.72)) * (v > 1 - seal ? 0 : 1)
      : pow(max(0, sin(PI * clamp((v - seal) / (1 - 2 * seal)))), 0.62);
  const lat = (s) => (abs(s) >= sideSeal ? 0 : pow(1 - pow(abs(s) / sideSeal, stand ? 2.6 : 2.2), 0.72));
  const make = (dir) =>
    surface(200, 260, (u, v) => {
      const s = (2 * u - 1) * dir,
        T = thick(v),
        L = lat(s);
      let x = (s * w * (1 - 0.055 * T * (stand ? 0.6 : 1.15))) / 2,
        y = v * h,
        z = (t / 2) * T * L;
      const nearTop = exp(-(1 - v) * 9),
        nearFoot = stand ? 0 : exp(-v * 9);
      const fold =
        (nearTop + nearFoot) * 0.34 * noise(x * 1.15 + seed * 9, v * 2.2 + dir) +
        0.12 * fbm(x * 0.32 + seed, y * 0.22, dir * 3 + seed, 3) +
        0.05 * fbm(x * 1.2 + seed, y * 0.7, dir * 5, 3);
      z += fold * wild * min(1, L * 2) * (0.35 + T * 0.65) * (t / 6 + 0.5);
      if (v > 1 - seal || (!stand && v < seal)) z = 0.045 + 0.022 * sin(y * 16);
      if (abs(s) >= sideSeal) z = 0.045;
      if (teeth && (v === 0 || v === 1)) y += (v ? 1 : -1) * 0.16 * abs(((x * 2.2 + 50) % 1) - 0.5) * 2;
      return [x, y + (teeth ? 0.16 : 0), z * dir];
    });
  const m = { ...o };
  return group(
    new THREE.Mesh(make(1), film(face(id, w, h, label), m)),
    new THREE.Mesh(make(-1), film(face(id, w, h, { plain: true }), m)),
  );
}

const lid = (r, h, c, { ribs = 72, deep = 0.018, o = {} } = {}) =>
  turn(
    [
      [0, 0],
      [r, 0, 0.08],
      [r, h, h * 0.16],
      [r * 0.86, h, 0.05],
      [0, h],
    ],
    paint(c, { roughness: 0.38, ...o }),
    { seg: ribs * 6, wob: (a, y) => (y > h * 0.1 && y < h * 0.86 ? 1 + deep * Math.tanh(3 * sin(a * ribs)) : 1) },
  );
function wrap(id, r0, r1, y0, y1, { arc = PI * 2, o = {}, label = {}, turnBy = 0 } = {}) {
  const w = ((r0 + r1) / 2) * arc,
    h = y1 - y0,
    m = print(face(id, w, h, { middle: arc > 4 ? (r0 + r1) * 0.76 : undefined, ...label }), {
      roughness: 0.42,
      clearcoat: 0.15,
      ...o,
    });
  return new THREE.Mesh(
    surface(
      160,
      2,
      (u, v) => {
        const a = (u - 0.5) * arc + turnBy,
          r = mix(r0, r1, v);
        return [r * sin(a), mix(y0, y1, v), r * cos(a)];
      },
      { closed: arc > 6.2 },
    ),
    m,
  );
}

function tub(id, r0, r1, h, lidColour, { top = true, white = '#fbfaf5' } = {}) {
  const gap = 0.25,
    g = group(
      turn(
        [
          [0, 0],
          [r0, 0, 0.35],
          [r1, h, 0.05],
          [0, h],
        ],
        paint(white, { roughness: 0.35 }),
      ),
      wrap(id, mix(r0, r1, gap / h) + 0.03, mix(r0, r1, 1 - gap / h) + 0.03, gap, h - gap, {
        o: { roughness: 0.36, clearcoat: 0.3 },
        label: { awn: h > 4, glyph: h > 6 },
      }),
      put(
        turn(
          [
            [0, 0],
            [r1 + 0.28, 0, 0.1],
            [r1 + 0.32, 0.85, 0.22],
            [r1 - 0.2, 0.85, 0.12],
            [r1 - 0.42, 0.62, 0.12],
            [0, 0.62],
          ],
          paint(lidColour, { roughness: 0.36, clearcoat: 0.25 }),
        ),
        0,
        h - 0.12,
        0,
      ),
    );
  if (top) {
    const R = r1 - 0.62,
      c = disc(id, R);
    g.add(
      put(
        new THREE.Mesh(new THREE.CircleGeometry(R, 96), print(c, { roughness: 0.38, clearcoat: 0.25 })),
        0,
        h + 0.515,
        0,
        -PI / 2,
        0,
        0,
      ),
    );
  }
  return g;
}
function disc(id, r) {
  const res = 90,
    S = round(2 * r * res),
    c = document.createElement('canvas'),
    [bg, ink, a, b] = art[id],
    g = list.get(id);
  c.width = c.height = S;
  const x = c.getContext('2d');
  x.fillStyle = bg;
  x.fillRect(0, 0, S, S);
  x.save();
  x.beginPath();
  x.arc(S / 2, S / 2, S / 2, 0, 7);
  x.clip();
  awning(x, 0, 0, S, S * 0.15, 7, a, b);
  x.restore();
  x.direction = 'rtl';
  words(x, [g.arabic], {
    left: S * 0.2,
    right: S * 0.8,
    base: S * (g.name.length > 9 ? 0.41 : 0.53),
    wide: S * 0.56,
    tall: S * (g.name.length > 9 ? 0.17 : 0.22),
    font: 'Zain',
    lead: 1,
    centre: true,
    fill: ink,
  });
  words(x, g.name.length > 9 ? split(g.name) : [g.name], {
    left: S * 0.14,
    right: S * 0.86,
    base: S * (g.name.length > 9 ? 0.83 : 0.76),
    wide: S * 0.68,
    tall: S * (g.name.length > 9 ? 0.34 : 0.27),
    centre: true,
    fill: ink,
  });
  return c;
}

function drinkCan(id) {
  const steel = metal(0xdedede, 0.22);
  return group(
    turn(
      [
        [0, 0.5],
        [1.9, 0.35],
        [2.35, 0, 0.12],
        [2.62, 0.25, 0.1],
        [3.12, 1.15, 0.5],
        [3.3, 1.25, 0.2],
      ],
      steel,
    ),
    wrap(id, 3.3, 3.3, 1.2, 10.5, { o: { metalness: 0.12, roughness: 0.34, clearcoat: 0.55, clearcoatRoughness: 0.1 } }),
    turn(
      [
        [3.3, 10.48],
        [3.3, 10.6, 0.3],
        [2.72, 11.45, 0.1],
        [2.72, 11.65, 0.06],
        [2.6, 11.75, 0.06],
        [2.48, 11.6, 0.06],
        [2.42, 11.2, 0.1],
        [0, 11.28],
      ],
      steel,
    ),
    put(
      new THREE.Mesh(
        surface(60, 8, (u, v) => {
          const a = u * 2 * PI,
            k = v * 2 * PI,
            R = 0.62 + 0.1 * cos(k);
          return [R * cos(a) * 0.8, 0.09 * sin(k), R * sin(a) * 1.25];
        }),
        steel,
      ),
      0,
      11.42,
      0.35,
    ),
  );
}
function foodCan(id, r, h, { top = false, paper = true } = {}) {
  const steel = metal(0xd2d2cf, 0.3),
    ring = (y) => [
      [r + 0.02, y, 0.05],
      [r + 0.16, y + 0.08, 0.07],
      [r + 0.16, y + 0.26, 0.07],
      [r + 0.02, y + 0.34, 0.05],
    ];
  const g = group(
    turn(
      [
        [0, 0.12],
        [r - 0.25, 0.12, 0.05],
        [r - 0.1, 0, 0.05],
        ...ring(0),
        ...ring(h - 0.34),
        [r - 0.02, h, 0.05],
        [r - 0.16, h - 0.28, 0.08],
        [r - 0.6, h - 0.28, 0.1],
        [r - 0.75, h - 0.36, 0.08],
        [r - 1.15, h - 0.36, 0.08],
        [r - 1.3, h - 0.28, 0.08],
        [0, h - 0.28],
      ],
      steel,
    ),
    wrap(id, r + 0.07, r + 0.07, 0.4, h - 0.4, {
      o: paper ? { roughness: 0.5, clearcoat: 0.25 } : { metalness: 0.2, roughness: 0.32 },
      label: h < 5 ? { awn: false, glyph: false, foot: true, middle: r * 1.9 } : {},
    }),
  );
  if (top)
    g.add(
      put(
        new THREE.Mesh(new THREE.CircleGeometry(r - 0.42, 96), print(disc(id, r - 0.42), { roughness: 0.35, metalness: 0.2 })),
        0,
        h - 0.24,
        0,
        -PI / 2,
      ),
    );
  const pull = new THREE.Mesh(
    surface(
      70,
      10,
      (u, v) => {
        const a = u * 2 * PI,
          k = v * 2 * PI,
          R = 0.85 + 0.11 * cos(k);
        return [R * cos(a) * 0.86, 0.08 * sin(k), R * sin(a) * 1.15];
      },
      { closed: true },
    ),
    steel,
  );
  if (!top)
    g.add(
      put(pull, 0, h - 0.13, r * 0.36, 0.06),
      put(
        turn(
          [
            [0, 0],
            [0.34, 0, 0.05],
            [0.34, 0.14, 0.05],
            [0, 0.14],
          ],
          steel,
        ),
        0,
        h - 0.28,
        r * 0.62,
      ),
    );
  return g;
}

// printed film round several things; X and Z are half the outer sizes
function belt(id, X, Z, r, y0, h, label = {}) {
  const legs = [
    [-X + r, Z, 1, 0, 2 * X - 2 * r],
    [X - r, Z - r, 0],
    [X, Z - r, 0, -1, 2 * Z - 2 * r],
    [X - r, -Z + r, 1],
    [X - r, -Z, -1, 0, 2 * X - 2 * r],
    [-X + r, -Z + r, 2],
    [-X, -Z + r, 0, 1, 2 * Z - 2 * r],
    [-X + r, Z - r, 3],
  ];
  const per = 4 * (X + Z - 2 * r) + 2 * PI * r,
    shift = (X - r) / per - 0.5;
  const run = (u) => {
    let d = u * per;
    for (const l of legs) {
      const straight = l.length === 5,
        len = straight ? l[4] : (PI * r) / 2;
      if (d <= len + 1e-6) {
        if (straight) return [l[0] + l[2] * d, l[1] + l[3] * d];
        const t = (d / len) * (PI / 2) + (l[2] * PI) / 2;
        return [l[0] + r * sin(t), l[1] + r * cos(t)];
      }
      d -= len;
    }
    return [-X + r, Z];
  };
  const c = face(id, per, h, {
    stripes: 2 * round(per / 2.1 / 2) + 1,
    middle: (2 * X - r) * 1.02,
    res: min(40, 2600 / per),
    ...label,
  });
  return new THREE.Mesh(
    surface(
      420,
      16,
      (u, v) => {
        const [x, z] = run((((u + shift) % 1) + 1) % 1),
          k = 1 + 0.006 * noise(u * 40, v * 3);
        return [x * k, y0 + v * h, z * k];
      },
      { closed: true },
    ),
    film(c),
  );
}

// a printed roll lying on its side, its ends gathered or open
function log(id, r, len, { ends = true, o = {} } = {}) {
  const round1 = 2 * PI * r,
    c = document.createElement('canvas'),
    res = 46;
  c.width = round(len * res);
  c.height = round(round1 * res);
  const x = c.getContext('2d'),
    f = face(id, len, r * 2.05, { res, wide: true, stripes: 2 * round(len / 1.7 / 2) + 1, awnTall: r * 0.36 });
  x.fillStyle = art[id][0];
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(f, 0, c.height * 0.5 - f.height * 0.56);
  const g = surface(200, 160, (u, v) => {
    const a = (v - 0.5) * 2 * PI + 0.12,
      e = ends ? pow(clamp(1 - pow(abs(2 * u - 1), 26)), 0.5) : 1,
      k = r * e * (1 + 0.004 * noise(u * 30, v * 9));
    return [(u - 0.5) * len, r + k * sin(a), k * cos(a)];
  });
  return new THREE.Mesh(g, film(c, o));
}

function jar(id, r, h, fill, lidColour, { lidTall = 1.7 } = {}) {
  const glass = clear('#ffffff', 60, { ior: 1.5 });
  return group(
    turn(
      [
        [0, 0],
        [r - 0.35, 0, 0.35],
        [r, 0.7, 0.5],
        [r, h - 2.4, 1.1],
        [r - 0.75, h - 1.0, 0.5],
        [r - 0.75, h - 0.4, 0.05],
        [0, h - 0.4],
      ],
      fill,
    ),
    turn(
      [
        [r - 0.7, h - 1.2],
        [r - 0.7, h + 0.3],
      ],
      glass,
    ),
    wrap(id, r + 0.03, r + 0.03, 1.1, h - 2.7, { o: { roughness: 0.5 } }),
    put(lid(r - 0.35, lidTall, lidColour, { ribs: 60, deep: 0.01 }), 0, h - 0.9, 0),
  );
}

// ---------------------------------------------------------------- fruit and vegetables

const stalk = (pts, r, c, o = {}) =>
  tube(pts, (v) => r * (1 + 0.5 * pow(abs(v - 0.4), 2)), paint(c, { roughness: 0.75, ...o }), { n: 24, seg: 12 });
const middle = (m, half) => {
  m.position.y = -half;
  return group(m);
};
function heap(make, spots) {
  return group(
    spots.map(([x, z, rx = 0, ry = 0, rz = 0, y = 0, k = 1], i) => {
      const m = make(i);
      m.scale.setScalar(k);
      put(m, x, 0, z, rx, ry, rz);
      settle(m, 0.04);
      m.position.y += y;
      return m;
    }),
  );
}

const shapes = {
  apples() {
    const line = curve(
      [
        [0, 0.75],
        [0.7, 0.3],
        [1.7, 0],
        [3.0, 0.9],
        [3.75, 2.7],
        [3.8, 4.4],
        [3.1, 6.0],
        [1.9, 6.6],
        [0.9, 6.3],
        [0.3, 5.7],
        [0, 5.55],
      ],
      110,
    );
    const g = turned(line, {
      seg: 260,
      wob: (a, y) => 1 + 0.018 * cos(5 * a) * (1 - ease(0, 5, y)) + 0.012 * noise(cos(a) * 1.6, y * 0.3, sin(a) * 1.6),
      tint: (u, v, [x, y, z]) => {
        const a = Math.atan2(x, z),
          streak = fbm(a * 9, y * 0.35, 3, 4) * 0.9 + noise(a * 26, y * 0.5, 9) * 0.3,
          side = noise(cos(a) * 0.9 + 4, y * 0.12, sin(a) * 0.9);
        const c = blend('#e9b23c', '#b81c1c', 0.78 + streak * 0.6 + side * 0.4);
        c.lerp(colour('#c9b04a'), 0.85 * exp(-pow(hypot(x, z) / 0.95, 2)) * (y > 4 ? 1 : 0.6));
        if (noise(x * 7, y * 7, z * 7) > 0.8) c.lerp(colour('#f3d7a0'), 0.3);
        return c;
      },
    });
    const one = () =>
      group(
        new THREE.Mesh(g, skin({ roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.22 })),
        stalk(
          [
            [0, 5.3, 0],
            [0.08, 6.3, 0.05],
            [0.4, 7.4, 0.1],
          ],
          0.12,
          '#5b3d22',
        ),
      );
    return {
      group: heap(one, [
        [-3.7, 1.2, 0.12, 0.4, -0.1],
        [3.9, 0.6, 0.1, 2.2, 0.12],
        [0.3, -4.6, 0.05, 4, 0.02, 0, 1.02],
      ]),
      up: 17,
    };
  },
  oranges() {
    const line = curve(
      [
        [0, 0.12],
        [1.3, 0.1],
        [2.7, 0.95],
        [3.7, 3.4],
        [2.9, 5.95],
        [1.3, 6.85],
        [0.35, 6.8],
        [0, 6.7],
      ],
      230,
    );
    const g = turned(line, {
      seg: 460,
      wob: (a, y) => 1 + 0.0048 * noise(cos(a) * 27, y * 7.4, sin(a) * 27) + 0.012 * noise(cos(a) * 1.2, y * 0.35, sin(a) * 1.2),
      tint: (u, v, [x, y, z]) => {
        const c = blend('#f07c08', '#f79a1c', 0.5 + fbm(x * 0.35, y * 0.35, z * 0.35, 3));
        return hypot(x, z) < 0.42 && y > 5 ? blend('#5c6b2a', '#8a7a3a', noise(x * 9, z * 9) + 0.5) : c;
      },
    });
    const one = () => new THREE.Mesh(g, skin({ roughness: 0.36, clearcoat: 0.35, clearcoatRoughness: 0.3 }));
    return {
      group: heap(one, [
        [-3.8, 1.4, -1.5, 0, 0.25],
        [3.8, 1.2, -1.9, 0, -0.35],
        [0, -4.9, 0.3, 2, 0.1],
        [0.05, -0.9, 0.62, 3, -0.3, 5.75],
      ]),
      up: 16,
    };
  },
  lemons() {
    const line = curve(
      [
        [0, 0],
        [0.35, 0.12],
        [0.75, 0.6],
        [1.9, 1.5],
        [2.6, 3.1],
        [2.65, 4.5],
        [2.0, 6.3],
        [1.0, 7.3],
        [0.62, 7.9],
        [0.3, 8.25],
        [0, 8.3],
      ],
      190,
    );
    const g = turned(line, {
      seg: 380,
      wob: (a, y) => 1 + 0.008 * noise(cos(a) * 11, y * 3.6, sin(a) * 11) + 0.02 * noise(cos(a) * 1.4, y * 0.35, sin(a) * 1.4),
      tint: (u, v, [x, y, z]) =>
        blend('#f6c90e', '#ffdf3a', 0.5 + fbm(x * 0.4, y * 0.4, z * 0.4, 3)).lerp(
          colour('#b9b830'),
          0.55 * (ease(7.3, 8.3, y) + ease(0.7, 0, y)),
        ),
    });
    const one = () => middle(new THREE.Mesh(g, skin({ roughness: 0.33, clearcoat: 0.35, clearcoatRoughness: 0.3 })), 4.15);
    return {
      group: heap(one, [
        [-3.7, -1.5, PI / 2, 0, 0.95],
        [4.1, -1.7, PI / 2, 0, -0.75],
        [0.3, 3.5, PI / 2, 0, 1.8],
      ]),
      up: 20,
    };
  },
  tomatoes() {
    const line = curve(
      [
        [0, 0.35],
        [1.0, 0.1],
        [2.3, 0.25],
        [3.55, 1.7],
        [3.75, 3.3],
        [3.1, 4.9],
        [1.9, 5.6],
        [0.9, 5.45],
        [0.3, 5.05],
        [0, 4.95],
      ],
      100,
    );
    const g = turned(line, {
      seg: 240,
      wob: (a, y) => 1 + 0.022 * cos(5 * a + 0.6) * ease(1.5, 5, y) + 0.014 * noise(cos(a) * 1.5, y * 0.3, sin(a) * 1.5),
      tint: (u, v, [x, y, z]) =>
        blend('#c9150c', '#e33a12', 0.45 + 0.6 * fbm(x * 0.3, y * 0.3, z * 0.3, 3)).lerp(
          colour('#d9772a'),
          0.6 * exp(-pow(hypot(x, z) / 1.0, 2)) * ease(3, 5, y),
        ),
    });
    const green = paint('#3f7a2a', { roughness: 0.62 });
    const calyx = () =>
      group(
        Array.from({ length: 6 }, (_, i) => {
          const t = (i / 6) * 2 * PI + hash(i, 3, 1) * 0.35,
            l = 2.1 + hash(i, 1, 7) * 0.6;
          const m = new THREE.Mesh(
            surface(8, 18, (u, v) => {
              const w = 0.36 * pow(1 - v, 0.7) * (0.75 + v),
                s = 2 * u - 1;
              return [s * w, 5.2 + 0.48 * sin(v * 2.4) - 0.05 * v + 0.12 * (1 - s * s) + 0.5 * v * v * hash(i, 2, 2), v * l];
            }),
            green,
          );
          m.rotation.y = t;
          return m;
        }),
        stalk(
          [
            [0, 5.0, 0],
            [0.05, 5.9, 0],
            [0.3, 6.8, 0.15],
          ],
          0.17,
          '#4b7f30',
        ),
      );
    const one = () => group(new THREE.Mesh(g, skin({ roughness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.08 })), calyx());
    return {
      group: heap(one, [
        [-3.9, 1.5, 0.35, 0.2, -0.18],
        [3.8, 1.8, 0.42, 1.4, 0.2],
        [0.1, -4.7, 0.25, 3, 0.05],
      ]),
      up: 17,
    };
  },
  cucumbers() {
    const L = 19,
      one = (i) =>
        tube(
          Array.from({ length: 9 }, (_, k) => {
            const t = k / 8;
            return [(t - 0.5) * L, 0.9 * sin(PI * t) * (0.7 + 0.3 * i), 0];
          }),
          (v, a) => {
            const end = pow(clamp(1 - pow(abs(2 * v - 1), 7)), 0.5);
            return 2.05 * end * (1 + 0.012 * cos(a * 9) + (noise(v * 60, a * 5, i) > 0.62 ? 0.03 : 0)) + 0.001;
          },
          skin({ roughness: 0.33, clearcoat: 0.45, clearcoatRoughness: 0.25 }),
          {
            n: 260,
            seg: 150,
            tint: (u, v) => {
              const a = u * 2 * PI,
                s = 0.5 + 0.5 * cos(a * 9 + 2 * noise(v * 5, a, i)),
                c = blend('#1d4a18', '#4d8a2c', 0.18 + 0.55 * pow(s, 4) + 0.3 * noise(v * 22, a * 3, i));
              return c.lerp(colour('#c3cf6a'), 0.7 * ease(0.1, 0, v) + 0.3 * ease(0.95, 1, v));
            },
          },
        );
    const g = group(
      [0, 1, 2].map((i) => {
        const m = one(i);
        put(m, [0.3, -0.4, 0.2][i], 0, [3.1, -1.3, 0.8][i], [0.5, -0.4, 0.2][i], [0.05, -0.1, 0.06][i], 0);
        settle(m, 0.03);
        return m;
      }),
    );
    g.children[2].position.y += 3.35;
    return { group: g, turn: 26, up: 20 };
  },
  bananas() {
    const g = group(),
      mat = skin({ roughness: 0.4, clearcoat: 0.2, clearcoatRoughness: 0.4 });
    for (let i = 0; i < 5; i++) {
      const L = 20.5 - abs(i - 2) * 0.6,
        bend = 1.72,
        R = L / bend;
      const path = Array.from({ length: 15 }, (_, k) => {
        const t = k / 14,
          a = bend * t;
        return [R * sin(a), -R * (1 - cos(a)), 0];
      });
      const m = tube(
        path,
        (v, a) => {
          const body = 1.66 * pow(ease(0.02, 0.3, v), 0.85) * (1 - 0.8 * pow(ease(0.76, 0.985, v), 1.5)),
            neck = 0.55 * (1 - ease(0.05, 0.22, v)),
            tip = v > 0.975 ? 0.32 : 0;
          return (max(body, neck, tip) + 0.03) * (1 + 0.045 * cos(5 * a + 0.5) * ease(0.08, 0.3, v)) * (v > 0.997 ? 0.5 : 1);
        },
        mat,
        {
          n: 150,
          seg: 60,
          tint: (u, v) => {
            const a = u * 2 * PI,
              c = blend('#f5c518', '#ffd83a', 0.5 + 0.5 * noise(v * 3, cos(a) * 1.4, i * 3));
            c.lerp(colour('#a3b534'), 0.8 * (1 - ease(0.05, 0.3, v)) + 0.3 * ease(0.86, 0.97, v));
            c.lerp(colour('#caa21a'), 0.22 * pow(max(0, cos(5 * a + 0.5)), 8));
            if (noise(v * 95, a * 7, i * 5) > 0.83 && v > 0.3) c.lerp(colour('#9a6a22'), 0.4);
            if (v > 0.965) c.lerp(colour('#33241a'), 0.92);
            return c;
          },
        },
      );
      const fan = new THREE.Group();
      fan.add(m);
      m.rotation.set((i - 2) * 0.12, 0, 0.05 + 0.04 * (i % 2));
      fan.rotation.y = (i - 2) * 0.2;
      fan.position.set(0, 0.24 * abs(i - 2), (i - 2) * -0.55);
      g.add(fan);
    }
    g.add(
      put(
        turn(
          [
            [0, -0.9],
            [1.0, -0.8, 0.3],
            [1.15, 0.6, 0.4],
            [0.7, 1.1, 0.2],
            [0, 1.15],
          ],
          paint('#8e8a34', { roughness: 0.7 }),
          { seg: 40, wob: (a) => 1 + 0.16 * sin(3 * a) },
        ),
        -0.5,
        -0.2,
        0,
        0,
        0,
        1.2,
      ),
    );
    const all = group(g);
    g.rotation.set(0, 0, 0.82);
    settle(g);
    return { group: all, turn: -34, up: 18 };
  },
  grapes() {
    const g = group(),
      rnd = dice(5),
      spots = [];
    const one = new THREE.SphereGeometry(1.12, 40, 28),
      mats = ['#5a1230', '#6e1838', '#47102c', '#7f2442'].map((c) =>
        paint(c, {
          roughness: 0.3,
          clearcoat: 0.5,
          clearcoatRoughness: 0.3,
          sheen: 0.6,
          sheenColor: colour('#b9a6c8'),
          sheenRoughness: 0.5,
        }),
      );
    const wide1 = (x) => 4.9 * sqrt(max(0, 1 - pow(abs((x + 1.6) / (x < -1.6 ? 5.4 : 9.4)), 2.1)));
    for (let k = 0; k < 4; k++)
      for (let row = 0; row < 12; row++)
        for (let q = -4; q <= 4; q++) {
          const px = -6.6 + row * 1.72 + (k % 2) * 0.9 + 0.3 * (rnd() - 0.5),
            pz = (q + (row % 2) * 0.5 + (k % 2) * 0.3) * 1.95 + 0.3 * (rnd() - 0.5),
            room = wide1(px) - k * 1.25;
          if (abs(pz) < room) spots.push([px, 1.15 + k * 1.52 + 0.25 * (rnd() - 0.5), pz]);
        }
    spots.forEach((p, i) => {
      const m = new THREE.Mesh(one, mats[i % 4]);
      put(m, ...p, rnd() * 3, rnd() * 3, rnd() * 3);
      m.scale.set(1, 1.12, 1);
      g.add(m);
    });
    g.add(
      stalk(
        [
          [-4.5, 5, 0],
          [-6.4, 5.6, 0.2],
          [-8.4, 5.4, 0.5],
          [-9.6, 6, 0.4],
        ],
        0.26,
        '#7d7a35',
      ),
      stalk(
        [
          [-6.8, 5.5, 0.2],
          [-7.2, 5.0, 1.6],
          [-7.6, 5.2, 2.5],
        ],
        0.17,
        '#85823a',
      ),
    );
    return { group: g, up: 26, turn: -30 };
  },
  watermelon() {
    const R = 11.5,
      g = surface(
        420,
        260,
        (u, v) => {
          const a = (u - 0.5) * 2 * PI,
            t = (v - 0.5) * PI,
            k = 1 + 0.006 * noise(cos(a) * 3, t * 2, sin(a) * 3);
          return [R * 1.17 * sin(t) * k, R * cos(t) * cos(a) * k, -R * cos(t) * sin(a) * k];
        },
        {
          closed: true,
          tint: (u, v, [x, y, z]) => {
            const a = u * 2 * PI,
              jag = 0.32 * fbm(x * 0.35, a * 3, 2, 4) + 0.14 * noise(x * 1.6, a * 9),
              s = cos(a * 11 + jag * 5.5),
              c = blend('#7fb04a', '#a9c96a', 0.5 + fbm(x * 0.5, y * 0.5, z * 0.5, 3));
            return c.lerp(
              blend('#123a17', '#1f5722', 0.5 + noise(x, y, z)),
              ease(-0.05, 0.32, s + 0.35 * fbm(x * 1.1, a * 12, 5, 3)),
            );
          },
        },
      );
    return {
      group: group(
        new THREE.Mesh(g, skin({ roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.18 })),
        stalk(
          [
            [-R * 1.15, 0, 0],
            [-R * 1.24, 0.3, 0.2],
            [-R * 1.31, 1.2, 0.3],
          ],
          0.3,
          '#6d6a35',
        ),
      ),
      turn: -24,
      up: 14,
      fill: 0.76,
    };
  },
  avocados() {
    const line = curve(
      [
        [0, 0],
        [1.5, 0.2],
        [2.9, 1.3],
        [3.4, 3.2],
        [3.05, 5.4],
        [2.15, 7.6],
        [1.45, 9.1],
        [0.7, 10],
        [0.2, 10.15],
        [0, 10.15],
      ],
      170,
    );
    const g = turned(line, {
      seg: 340,
      wob: (a, y) => 1 + 0.02 * fbm(cos(a) * 8, y * 2.4, sin(a) * 8, 3) + 0.012 * noise(cos(a) * 20, y * 6, sin(a) * 20),
      tint: (u, v, [x, y, z]) => {
        const k = noise(x * 5, y * 5, z * 5),
          c = blend('#2c3d18', '#59722a', 0.45 + 0.8 * fbm(x * 0.5, y * 0.5, z * 0.5, 3));
        return c.lerp(colour('#93a548'), 0.45 * ease(0.42, 0.8, k));
      },
    });
    const one = () =>
      middle(
        group(
          new THREE.Mesh(g, skin({ roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 })),
          stalk(
            [
              [0, 10, 0],
              [0, 10.35, 0],
            ],
            0.36,
            '#8a6b3c',
          ),
        ),
        5,
      );
    return {
      group: heap(one, [
        [-4.3, 1.4, PI / 2 - 0.1, 0, 1.15],
        [4.0, 2.4, PI / 2 - 0.1, 0, -0.85],
        [0.3, -4.0, 0.05, 0.4, 0.04, 0, 1.02],
      ]),
      up: 17,
    };
  },
  peppers() {
    const line = curve(
      [
        [0, 0.75],
        [0.8, 0.35],
        [1.7, 0],
        [2.8, 0.8],
        [3.3, 3.2],
        [3.9, 6.6],
        [3.75, 8.3],
        [2.7, 9.1],
        [1.4, 8.8],
        [0.6, 8.1],
        [0, 7.9],
      ],
      120,
    );
    const g = (k) =>
      turned(line, {
        seg: 260,
        wob: (a, y) =>
          0.86 + 0.15 * pow(abs(cos(1.5 * a + k + 0.02 * y)), 0.55) + 0.05 * noise(cos(a) * 1.2 + k * 3, y * 0.22, sin(a) * 1.2),
      });
    const one = (i) =>
      group(
        new THREE.Mesh(
          g(i * 1.3),
          paint(['#d3160f', '#f7b40c', '#2f7d1f'][i], { roughness: 0.2, clearcoat: 0.8, clearcoatRoughness: 0.09 }),
        ),
        turn(
          [
            [0, 7.9],
            [0.95, 8.1, 0.15],
            [1.15, 8.5, 0.15],
            [0.55, 8.85, 0.2],
            [0.42, 10.4, 0.1],
            [0.5, 11, 0.08],
            [0, 11.05],
          ],
          paint('#4f7d2a', { roughness: 0.6 }),
          {
            seg: 50,
            wob: (a, y) => 1 + 0.1 * sin(5 * a) * (y < 8.8 ? 1 : 0.4),
            warp: ([x, y, z]) => [x + 0.05 * pow(max(0, y - 8.6), 2), y, z],
          },
        ),
      );
    return {
      group: heap(one, [
        [-4.2, 0.8, 0.05, 0.4, 0.08],
        [4.4, 1.6, 0.05, 1.4, -0.1],
        [0.6, -5.2, 0, 2.4, 0.02, 0, 1.03],
      ]),
      up: 16,
    };
  },
  aubergine() {
    const line = curve(
        [
          [0, 0],
          [1.7, 0.25],
          [3.5, 1.9],
          [4.05, 4.8],
          [3.5, 9],
          [2.7, 13],
          [2.15, 16],
          [1.75, 17.6],
          [0.6, 18],
          [0, 18],
        ],
        130,
      ),
      bend = ([x, y, z]) => [x + 0.013 * pow(y - 7, 2), y, z];
    const one = () => {
      const cap = surface(
        120,
        26,
        (u, v) => {
          const a = (u - 0.5) * 2 * PI,
            l = 1 + 0.45 * pow(abs(cos(2.5 * a)), 3),
            y = 18.25 - v * 3.1 * l,
            r = v < 0.001 ? 0 : 0.35 + (mix(1.75, 2.45, clamp((17.6 - y) / 3)) + 0.12) * pow(clamp(v * 1.7), 0.5) - 0.3 * (1 - v);
          return bend([r * sin(a), y, r * cos(a)]);
        },
        { closed: true },
      );
      return group(
        new THREE.Mesh(
          turned(line, { seg: 200, warp: bend }),
          paint('#23092b', { roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.05 }),
        ),
        new THREE.Mesh(cap, paint('#5d7a35', { roughness: 0.66 })),
        stalk(
          [
            [1.6, 18, 0],
            [2.0, 19.6, 0],
            [2.9, 21, 0],
          ],
          0.5,
          '#6a8440',
        ),
      );
    };
    const g = group(
      [
        [0, 2.6, -1.38, 0.1],
        [0.6, -4.6, -1.5, -0.28],
      ].map(([x, z, rz, ry]) => {
        const o = group(one());
        o.children[0].rotation.set(0.2, 0, rz);
        const w = group(o);
        w.rotation.y = ry;
        put(w, x, 0, z, 0, ry, 0);
        settle(w, 0.03);
        return w;
      }),
    );
    return { group: g, turn: 16, up: 20 };
  },
  carrots() {
    const one = (i) => {
      const L = 17.5 - (i % 3),
        bend = [0.5, -0.35, 0.2, -0.5, 0.4][i];
      const m = tube(
        Array.from({ length: 8 }, (_, k) => {
          const t = k / 7;
          return [t * L, 0.25 * sin(t * 3), bend * sin(t * PI)];
        }),
        (v, a) =>
          (v < 0.02
            ? mix(0.5, 1.55, ease(0, 0.02, v))
            : v < 0.86
              ? mix(1.78, 0.62, pow(v, 1.15))
              : mix(0.72, 0.06, ease(0.86, 1, v))) *
          (1 + 0.02 * noise(cos(a) * 2, v * 9, i) - 0.05 * pow(max(0, noise(v * 38, a * 0.7, i * 3)), 2)),
        skin({ roughness: 0.5, clearcoat: 0.15 }),
        {
          n: 220,
          seg: 60,
          tint: (u, v) => {
            const c = blend('#ec6a10', '#f98a22', 0.5 + noise(v * 6, u * 5, i));
            c.lerp(colour('#b9480a'), 0.4 * pow(max(0, noise(v * 40, u * 4, i * 3)), 1.4));
            return c.lerp(colour('#7a8a35'), 0.7 * ease(0.03, 0, v));
          },
        },
      );
      const tops = Array.from({ length: 5 }, (_, k) =>
        stalk(
          [
            [0.1, 0, 0],
            [-1.1 - hash(i, k, 1) * 0.7, 0.35 * (hash(i, k, 3) - 0.2), 0.7 * (hash(i, k, 2) - 0.5)],
          ],
          0.16,
          '#5f8f34',
        ),
      );
      return group(m, ...tops);
    };
    const spots = [
      [-8, 4.6, 0.1],
      [-8.6, 0.9, -0.05],
      [-7.6, -3.2, 0.12],
      [-7.4, 2.7, 0.02],
      [-8.2, -1.1, -0.1],
    ];
    const g = group(
      spots.map(([x, z, ry], i) => {
        const m = one(i);
        put(m, x, 0, z, 0, ry, 0);
        settle(m, 0.05);
        if (i > 2) m.position.y += 2.75;
        return m;
      }),
    );
    return { group: g, turn: -28, up: 26 };
  },
  potatoes() {
    const one = (i) =>
      new THREE.Mesh(
        surface(
          220,
          140,
          (u, v) => {
            const a = (u - 0.5) * 2 * PI,
              t = (v - 0.5) * PI,
              d = [cos(t) * sin(a), sin(t), cos(t) * cos(a)],
              k =
                1 +
                0.16 * fbm(d[0] * 1.1 + i * 7, d[1] * 1.1, d[2] * 1.1, 2) +
                0.006 * noise(d[0] * 26, d[1] * 26, d[2] * 26 + i) -
                0.05 * pow(max(0, noise(d[0] * 3.4 + i, d[1] * 3.4, d[2] * 3.4)), 3) * 4;
            return [d[0] * 4.9 * k, d[1] * 3.0 * k, d[2] * 3.5 * k];
          },
          {
            closed: true,
            tint: (u, v, [x, y, z]) => {
              const c = blend('#b98a4a', '#dcb676', 0.5 + 0.9 * fbm(x * 0.7 + i, y * 0.7, z * 0.7, 4));
              if (noise(x * 4.5, y * 4.5, z * 4.5 + i) > 0.52) c.lerp(colour('#8a5f30'), 0.45);
              return c;
            },
          },
        ),
        skin({ roughness: 0.78 }),
      );
    return {
      group: heap(one, [
        [-5.2, 3, 0, 0.3, 0.05],
        [4.9, 3.4, 0.1, -0.5, -0.06],
        [0.1, -3.6, 0, 0.1, 0.1],
        [9.6, -3.2, 0, 1.0, 0],
        [-8.8, -3.6, 0.1, 0.8, 0],
        [0.2, 0.6, 0.1, 0.25, 0.08, 5.1, 0.96],
      ]),
      up: 20,
    };
  },
  onions() {
    const line = curve(
      [
        [0, 0.05],
        [0.7, 0],
        [2.6, 0.5],
        [4.1, 2.1],
        [4.35, 3.7],
        [3.65, 5.3],
        [2.0, 6.35],
        [0.85, 6.9],
        [0.46, 7.5],
        [0.4, 8.2],
        [0.24, 8.6],
        [0, 8.65],
      ],
      130,
    );
    const one = (i) =>
      group(
        new THREE.Mesh(
          turned(line, {
            seg: 300,
            wob: (a, y) =>
              1 +
              0.006 * sin(a * 23 + 2 * noise(y * 0.4, i)) +
              0.02 * noise(cos(a) * 1.4 + i, y * 0.3, sin(a) * 1.4) +
              0.2 * noise(a * 3, y, i) * ease(6.8, 8.4, y),
            tint: (u, v, [x, y, z]) => {
              const a = Math.atan2(x, z),
                c = blend(
                  '#5c0f35',
                  '#93305a',
                  0.45 +
                    0.55 * noise(a * 13 + 0.5 * noise(y * 0.5, i), y * 0.12, i) +
                    0.4 * noise(cos(a) * 1.2, y * 0.3, sin(a) + i),
                );
              c.lerp(colour('#d9a9b0'), 0.3 * pow(max(0, noise(a * 30, y * 0.2, i)), 1.3));
              return c.lerp(colour('#c99a63'), 0.85 * ease(6.5, 7.8, y) + 0.5 * ease(0.8, 0, y));
            },
          }),
          skin({ roughness: 0.27, clearcoat: 0.55, clearcoatRoughness: 0.2 }),
        ),
        ...Array.from({ length: 16 }, (_, k) => {
          const a = k * 0.4,
            r = 0.3 + hash(k, i, 3) * 0.4;
          return stalk(
            [
              [r * sin(a), 0.1, r * cos(a)],
              [1.7 * r * sin(a), -0.35, 1.7 * r * cos(a)],
              [2.4 * r * sin(a + 0.4), -0.4 - hash(k, 2, i) * 0.4, 2.4 * r * cos(a + 0.4)],
            ],
            0.035,
            '#c9b48a',
          );
        }),
      );
    return {
      group: heap(one, [
        [-4.3, 1.2, 0.1, 0.4, 0.22],
        [4.2, 1.7, 0.05, 1.5, -0.2],
        [0.2, -5, 0, 3, 0.03, 0, 1.03],
      ]),
      up: 17,
    };
  },
};

export function make(id) {
  fine = scenes[id] ? 0.5 : 1;
  const made = (scenes[id] ?? shapes[id] ?? packs[id])(id),
    g = made.group ?? made,
    box3 = new THREE.Box3();
  const all = group(g);
  g.rotation.y += ((made.turn ?? -22) * PI) / 180;
  all.updateMatrixWorld(true);
  box3.setFromObject(all, true);
  all.position.y -= box3.min.y;
  return { group: all, up: made.up, fill: made.fill };
}

const packs = {
  milk: (id) => ({
    turn: -10,
    group: group(
      turn(
        [
          [0, 0.3],
          [4.4, 0.3, 0.2],
          [4.9, 0, 0.3],
          [5.45, 0.7, 0.6],
          [5.45, 17.2, 2.2],
          [4.7, 20.2, 2.5],
          [2.5, 24.2, 1.6],
          [2.1, 25.2, 0.4],
          [2.1, 27, 0.1],
          [0, 27],
        ],
        paint('#f7f7f3', { roughness: 0.34, clearcoat: 0.15 }),
      ),
      wrap(id, 5.49, 5.49, 2.0, 16.2, {}),
      put(lid(2.42, 2.1, art.milk[0]), 0, 25.6, 0),
      put(
        turn(
          [
            [2.1, 0],
            [2.62, 0, 0.1],
            [2.62, 0.5, 0.1],
            [2.1, 0.5],
          ],
          paint(art.milk[0]),
        ),
        0,
        25.0,
        0,
      ),
    ),
  }),
  laban: (id) => ({
    turn: -10,
    group: group(
      turn(
        [
          [0, 0.3],
          [3.3, 0.3, 0.2],
          [3.7, 0, 0.3],
          [4.15, 0.6, 0.5],
          [4.15, 14.6, 1.8],
          [3.6, 17.2, 2],
          [2.05, 20.2, 1.2],
          [1.8, 21, 0.3],
          [1.8, 22.6, 0.1],
          [0, 22.6],
        ],
        paint('#fbfbf7', { roughness: 0.34, clearcoat: 0.15 }),
      ),
      wrap(id, 4.19, 4.19, 1.6, 13.8, {}),
      put(lid(2.08, 1.9, '#0c8f70'), 0, 21.1, 0),
    ),
  }),
  eggs: (id) => {
    const pulp = paint('#b9a58c', { roughness: 0.95 }),
      grain = (g, k) => {
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const n = k * fbm(p.getX(i) * 2.4, p.getY(i) * 2.4, p.getZ(i) * 2.4, 3);
          p.setXYZ(i, p.getX(i) + n, p.getY(i), p.getZ(i) + n);
        }
        g.computeVertexNormals();
        return g;
      };
    const W = 29.5,
      D = 10.4;
    const cups = new THREE.Mesh(
      grain(
        surface(
          420,
          50,
          (u, v) => {
            const a = (u - 0.5) * 2 * PI,
              e = 7,
              X = (W / 2) * Math.sign(sin(a)) * pow(abs(sin(a)), 2 / e),
              Z = (D / 2) * Math.sign(cos(a)) * pow(abs(cos(a)), 2 / e);
            const k = mix(0.8, 1, pow(v, 0.7)),
              bump = 0.42 * pow(abs(cos((X / W) * 6 * PI)), 0.6) * sin(v * PI * 0.92),
              front = Math.sign(Z) * bump * (abs(Z) > D * 0.44 ? 1 : 0);
            return [X * mix(0.95, 1, v), v * 3.9, Z * k + front];
          },
          { closed: true },
        ),
        0.05,
      ),
      pulp,
    );
    const top = new THREE.Mesh(
      grain(
        surface(
          420,
          60,
          (u, v) => {
            const a = (u - 0.5) * 2 * PI,
              e = 7,
              X = (W / 2) * Math.sign(sin(a)) * pow(abs(sin(a)), 2 / e),
              Z = (D / 2) * Math.sign(cos(a)) * pow(abs(cos(a)), 2 / e);
            const t = clamp(v / 0.6),
              k = v < 0.6 ? 1 - 0.1 * t * t : mix(0.9, 0, (v - 0.6) / 0.4),
              y = 4.25 + 3.4 * sin((t * PI) / 2);
            return [X * (v < 0.6 ? 1 - 0.035 * t * t : mix(0.965, 0, (v - 0.6) / 0.4)), y, Z * k];
          },
          { closed: true },
        ),
        0.05,
      ),
      pulp,
    );
    const rim = new THREE.Mesh(
      surface(
        300,
        8,
        (u, v) => {
          const a = (u - 0.5) * 2 * PI,
            e = 7,
            k = 1 + 0.035 * sin(v * PI);
          return [
            (W / 2) * k * Math.sign(sin(a)) * pow(abs(sin(a)), 2 / e),
            3.75 + v * 0.62,
            (D / 2) * (k + 0.03 * sin(v * PI)) * Math.sign(cos(a)) * pow(abs(cos(a)), 2 / e),
          ];
        },
        { closed: true },
      ),
      pulp,
    );
    const c = face(id, 21, 8.6, { stripes: 13, awnTall: 4.6, wide: true, foot: false });
    const sticker = new THREE.Mesh(
      surface(40, 40, (u, v) => {
        const s = v * 8.6,
          y0 = 4.55,
          bend = 3.05,
          X = (u - 0.5) * 21; // up the slope, then over the top
        if (s < bend) {
          const t = s / 3.4;
          return [X, y0 + 3.2 * sin(((t * 0.94 + 0.06) * PI) / 2), (D / 2) * (1 - 0.1 * t * t) + 0.09];
        }
        const q = (s - bend) / (8.6 - bend);
        return [X, 7.72, mix((D / 2) * 0.9 - 0.02, -D * 0.12, q)];
      }),
      print(c, { roughness: 0.55 }),
    );
    return { group: group(cups, top, rim, sticker), up: 26, turn: -20 };
  },
  water: (id) => {
    const R = 4.1,
      pet = clear('#cfeefc', 40, { ior: 1.33 }),
      one = () =>
        group(
          turn(
            [
              [0, 0.5],
              [2.4, 0.2, 0.4],
              [3.7, 0, 0.5],
              [R, 0.9, 0.6],
              [R, 5.5, 0.3],
              [R - 0.22, 6.0, 0.3],
              [R, 6.5, 0.3],
              [R, 19, 0.3],
              [R - 0.22, 19.5, 0.3],
              [R, 20, 0.3],
              [R, 23, 2],
              [2.6, 28, 2.4],
              [1.4, 30.4, 0.6],
              [1.35, 31.4],
            ],
            pet,
          ),
          put(lid(1.62, 1.5, '#1a8de2', { ribs: 48 }), 0, 31.2, 0),
        );
    const g = group();
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) g.add(put(one(), (i - 1) * 2 * R, 0, (j - 0.5) * 2 * R));
    g.add(belt(id, 3 * R + 0.12, 2 * R + 0.12, R * 0.8, 6.4, 13.4));
    return { group: g, turn: -24, up: 15 };
  },
  khubz: () => {
    const g = group();
    for (let i = 0; i < 6; i++) {
      const line = rounded(
          [
            [0, 0],
            [10.2, 0.05, 0.4],
            [10.9, 0.45, 0.4],
            [10.3, 0.92, 0.5],
            [0, 0.98],
          ],
          10,
        ),
        dense = [];
      for (let k = 1; k < line.length; k++) {
        const [a, b] = [line[k - 1], line[k]],
          n = max(1, round(hypot(a[0] - b[0], a[1] - b[1]) / 0.16));
        for (let s = 0; s < n; s++) dense.push([mix(a[0], b[0], s / n), mix(a[1], b[1], s / n)]);
      }
      dense.push(line.at(-1));
      const m = new THREE.Mesh(
        turned(dense, {
          seg: 300,
          warp: ([x, y, z]) => {
            const k = 1 + 0.022 * noise(x * 0.14 + i * 3, z * 0.14),
              up = 0.22 * noise(x * 0.16 + i * 5, z * 0.16, i) + 0.07 * fbm(x * 0.7, z * 0.7, i, 3);
            return [x * k, y + up * (y > 0.3 ? 1 : 0.6), z * k];
          },
          tint: (u, v, [x, y, z]) => {
            const d = hypot(x, z) / 10.9,
              c = blend('#eccb92', '#f8e8c8', 0.5 + 0.9 * fbm(x * 0.5, z * 0.5, i, 4)),
              spot = fbm(x * 0.95 + i * 9, z * 0.95, 5, 4) + 0.35 * noise(x * 0.18 + i * 4, z * 0.18, 2);
            if (y > 0.3) c.lerp(colour('#c98a45'), 0.85 * ease(0.08, 0.5, spot));
            c.lerp(colour('#8d5222'), 0.6 * ease(0.38, 0.72, spot));
            c.lerp(colour('#d9a564'), 0.45 * ease(0.9, 1, d));
            return c;
          },
        }),
        skin({ roughness: 0.92 }),
      );
      put(m, 0.35 * noise(i * 3.1, 1), i * 0.98, 0.35 * noise(i * 2.3, 7), 0, i * 1.7, 0);
      g.add(m);
    }
    return { group: g, up: 27, fill: 0.8 };
  },
  cola: (id) => ({ group: drinkCan(id), turn: -12 }),
  lemonmint: (id) => ({ group: drinkCan(id), turn: -12 }),
  crisps: (id) => ({
    group: bag(id, 19, 27, 8.5, {
      stand: false,
      teeth: true,
      o: { roughness: 0.24, clearcoat: 0.9, clearcoatRoughness: 0.1 },
      wild: 1.3,
    }),
    turn: -16,
  }),
  laundry: (id) => {
    const oval = ([x, y, z]) => [x * 1.2, y, z * 0.74],
      blue = paint('#1c4fd8', { roughness: 0.3, clearcoat: 0.3 });
    const body = turn(
      [
        [0, 0.3],
        [6, 0.3, 0.3],
        [6.5, 0, 0.3],
        [7.2, 0.8, 0.7],
        [7.2, 19, 2.6],
        [6, 23.4, 3],
        [2.9, 25.6, 1],
        [2.9, 27, 0.2],
        [0, 27],
      ],
      blue,
      { warp: oval },
    );
    const r = 7.24,
      m = print(face(id, r * 1.2 * 2.1, 16.5, { res: 60 }), { roughness: 0.4 });
    const lab = new THREE.Mesh(
      surface(120, 2, (u, v) => {
        const a = (u - 0.5) * 2.45;
        return oval([r * sin(a), 2 + v * 16.5, (r + 0.05) * cos(a)]);
      }),
      m,
    );
    return { group: group(body, lab, put(lid(3.7, 4.6, '#ff6a3b', { ribs: 56 }), 0, 25.4, 0)), turn: -16 };
  },
  juice: (id) => ({
    turn: -5,
    group: group(
      turn(
        [
          [0, 0.2],
          [3, 0.2, 0.3],
          [3.6, 0, 0.3],
          [4.0, 0.8, 0.5],
          [4.0, 15.5, 2],
          [2.9, 19.4, 2],
          [1.8, 21.3, 0.6],
          [1.75, 21.8],
          [0, 21.8],
        ],
        paint('#ff960f', { roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03 }),
      ),
      turn(
        [
          [1.78, 21.6],
          [1.78, 23.2],
        ],
        clear('#ffffff', 60),
      ),
      wrap(id, 4.03, 4.03, 2.6, 14.2),
      put(lid(2.05, 1.8, '#2f9a48'), 0, 22.2, 0),
    ),
  }),
  oil: (id) => ({
    turn: -5,
    group: group(
      turn(
        [
          [0, 0.25],
          [4, 0.25, 0.3],
          [4.5, 0, 0.3],
          [5, 0.8, 0.5],
          [5, 13.8, 0.5],
          [4.5, 15, 0.8],
          [4.5, 17.2, 0.8],
          [4.9, 18.4, 0.6],
          [4.9, 19.6, 1.6],
          [3, 23.8, 2],
          [1.7, 25.6, 0.5],
          [1.65, 26.2],
          [0, 26.2],
        ],
        clear('#f7c21a', 10, { ior: 1.45 }),
      ),
      wrap(id, 5.04, 5.04, 1.6, 13.4),
      put(lid(2.05, 2.2, '#e9531d', { ribs: 50 }), 0, 25.9, 0),
    ),
  }),
  'olive-oil': (id) => ({
    turn: -5,
    group: group(
      turn(
        [
          [0, 0.4],
          [3, 0.4, 0.4],
          [3.6, 0, 0.3],
          [4.1, 0.7, 0.4],
          [4.1, 14.6, 1.6],
          [2.9, 17.2, 1.6],
          [1.5, 19.4, 1],
          [1.45, 22.4],
          [0, 22.4],
        ],
        clear('#6f8f14', 4.2, { ior: 1.5 }),
      ),
      wrap(id, 4.14, 4.14, 1.7, 13.4, { o: { roughness: 0.62 } }),
      put(
        turn(
          [
            [0, 0],
            [1.78, 0, 0.08],
            [1.78, 3.9, 0.2],
            [0, 3.9],
          ],
          paint('#20241a', { roughness: 0.3, clearcoat: 0.4 }),
        ),
        0,
        21.2,
        0,
      ),
    ),
  }),
  sparkling: (id) => ({
    turn: -5,
    group: group(
      turn(
        [
          [0, 0.6],
          [2.9, 0.4, 0.4],
          [3.8, 0, 0.3],
          [4.3, 0.8, 0.5],
          [4.3, 14.6, 2.4],
          [3, 19, 2.4],
          [1.6, 22.8, 1.4],
          [1.5, 25.6, 0.1],
          [0, 25.6],
        ],
        clear('#8fe0cf', 16, { ior: 1.4 }),
      ),
      wrap(id, 4.34, 4.34, 2, 13.6, { o: { roughness: 0.5 } }),
      put(
        turn(
          [
            [0, 0],
            [1.78, 0, 0.08],
            [1.78, 2.4, 0.2],
            [0, 2.4],
          ],
          metal(0xd8d9d6, 0.3),
        ),
        0,
        24.3,
        0,
      ),
    ),
  }),
  dish: (id) => ({
    turn: -5,
    group: group(
      turn(
        [
          [0, 0.25],
          [2.8, 0.25, 0.3],
          [3.4, 0, 0.3],
          [3.9, 0.8, 0.5],
          [3.9, 7, 2],
          [3.5, 11, 2],
          [3.75, 15, 2],
          [3.3, 18.6, 1.6],
          [1.5, 20.6, 0.6],
          [1.4, 21.2],
          [0, 21.2],
        ],
        clear('#2fc56e', 6, { ior: 1.4 }),
        { warp: ([x, y, z]) => [x * 1.12, y, z * 0.8] },
      ),
      (() => {
        const m = print(face(id, 8.3, 12.6, {}), { roughness: 0.42 });
        return new THREE.Mesh(
          surface(80, 40, (u, v) => {
            const a = (u - 0.5) * 2.0,
              y = 2 + v * 12.6,
              r = y < 7 ? 3.94 : 3.94 - 0.36 * sin(clamp((y - 7) / 8) * PI);
            return [r * 1.12 * sin(a), y, r * 0.8 * cos(a) + 0.04];
          }),
          m,
        );
      })(),
      put(lid(1.85, 2.2, '#ffffff', { ribs: 40 }), 0, 20.9, 0),
      put(
        turn(
          [
            [0, 0],
            [0.62, 0, 0.1],
            [0.5, 1.5, 0.2],
            [0, 1.5],
          ],
          paint('#ffffff'),
        ),
        0,
        23,
        0,
      ),
    ),
  }),
  tahina: (id) => ({
    group: jar(id, 4, 11.5, paint('#c7a573', { roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02 }), '#6b421a'),
    turn: -5,
  }),
  honey: (id) => ({
    group: jar(id, 4.2, 11.2, paint('#d98610', { roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02 }), '#e2a11d'),
    turn: -5,
  }),
  jam: (id) => ({
    group: jar(id, 3.9, 10.8, paint('#8e0c1c', { roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.02 }), '#d42a3e'),
    turn: -5,
  }),
  yoghurt: (id) => ({ group: tub(id, 5.2, 6.3, 11.5, '#2a55cf'), turn: -5, up: 18 }),
  labneh: (id) => ({ group: tub(id, 4.5, 5.3, 7.4, '#1c5a49'), turn: -5, up: 22 }),
  hummus: (id) => ({ group: tub(id, 5, 5.7, 5.2, '#d97328'), turn: -5, up: 30 }),
  icecream: (id) => ({ group: tub(id, 4.1, 5.1, 9.6, '#5c9b47'), turn: -5, up: 20 }),
  chickpeas: (id) => ({ group: foodCan(id, 3.75, 11), turn: -8 }),
  tuna: (id) => ({ group: foodCan(id, 4.25, 3.9, { top: true, paper: false }), turn: -5, up: 34 }),
  salt: (id) => ({
    group: group(
      turn(
        [
          [0, 0],
          [4.05, 0, 0.1],
          [4.05, 15, 0.1],
          [0, 15],
        ],
        paint('#0f2c5c'),
      ),
      wrap(id, 4.08, 4.08, 0.25, 14.6, {}),
      put(
        turn(
          [
            [0, 0],
            [4.15, 0, 0.06],
            [4.15, 0.7, 0.12],
            [3.8, 0.7, 0.05],
            [3.8, 0.45, 0.05],
            [0, 0.45],
          ],
          paint('#7fcbf2'),
        ),
        0,
        14.4,
        0,
      ),
      put(
        turn(
          [
            [4.05, 0],
            [4.15, 0, 0.05],
            [4.15, 0.5, 0.05],
            [4.05, 0.5],
          ],
          paint('#7fcbf2'),
        ),
        0,
        0,
        0,
      ),
    ),
    turn: -5,
    up: 17,
  }),
  oats: (id) => ({
    group: group(
      turn(
        [
          [0, 0],
          [5, 0, 0.1],
          [5, 17, 0.1],
          [0, 17],
        ],
        paint('#e6c795'),
      ),
      wrap(id, 5.03, 5.03, 0.3, 16.6, {}),
      put(
        turn(
          [
            [0, 0],
            [5.25, 0, 0.06],
            [5.25, 1.1, 0.2],
            [4.85, 1.1, 0.08],
            [4.85, 0.75, 0.08],
            [0, 0.75],
          ],
          paint('#c75f28', { roughness: 0.35 }),
        ),
        0,
        16.2,
        0,
      ),
    ),
    turn: -5,
    up: 17,
  }),
  butter: (id) => ({
    group: box(id, 11.5, 4.6, 6.6, {
      o: { roughness: 0.4, clearcoat: 0.3, label: { foot: false } },
      shape: { r: 0.3 },
      lidFace: true,
    }),
    up: 30,
    turn: -24,
  }),
  halloumi: (id) => ({
    group: bag(id, 14, 12.5, 4.6, { stand: false, wild: 0.6, o: { roughness: 0.2, clearcoat: 0.9, clearcoatRoughness: 0.08 } }),
    turn: -18,
  }),
  slices: (id) => ({
    group: box(id, 10, 10, 2.8, {
      o: { roughness: 0.25, clearcoat: 0.8, clearcoatRoughness: 0.1 },
      shape: { r: 0.3, crease: 0.05 },
    }),
    turn: -24,
  }),
  chicken: (id) => {
    const tray = carton(23, 15, 3.6, { rest: paint('#1d1f22', { roughness: 0.35, clearcoat: 0.5 }) }, { r: 1.1 });
    return { group: group(tray, put(box(id, 17.5, 15.3, 4.0, {}), 0, 0, 0)), turn: -20 };
  },
  maamoul: (id) => ({ group: box(id, 19, 15, 5.2, {}), turn: -24 }),
  tea: (id) => ({ group: box(id, 14, 13.5, 8, {}), turn: -28 }),
  karak: (id) => ({ group: box(id, 10.5, 14.5, 7, {}), turn: -28 }),
  cornflakes: (id) => ({ group: box(id, 19.5, 29, 6.5, {}), turn: -24 }),
  samosas: (id) => ({ group: box(id, 20, 15, 5.5, {}), turn: -24 }),
  dates: (id) => {
    const fruit1 = (i) => {
      const line = curve(
        [
          [0, 0],
          [0.7, 0.1],
          [1.15, 0.9],
          [1.2, 2.2],
          [0.95, 3.4],
          [0.4, 3.95],
          [0, 4],
        ],
        80,
      );
      return new THREE.Mesh(
        turned(line, {
          seg: 160,
          wob: (a, y) => 1 + 0.05 * noise(a * 3.2 + i, y * 0.5, i) + 0.03 * noise(cos(a) * 5, y * 2.5, sin(a) * 5 + i),
          tint: (u, v, [x, y, z]) => blend('#5a2a0c', '#a35a1c', 0.45 + 0.8 * fbm(x * 1.2 + i, y * 0.9, z * 1.2, 3)),
        }),
        skin({ roughness: 0.24, clearcoat: 0.7, clearcoatRoughness: 0.15 }),
      );
    };
    const front = [
      [-6.2, 5.2, 0.7],
      [-2.6, 6.4, 1.3],
      [-4.6, 8.6, 1.0],
    ].map(([x, z, ry], i) => {
      const o = group(fruit1(i));
      o.children[0].rotation.z = PI / 2;
      put(o, x, 0, z, 0, ry, 0);
      return settle(o, 0.03);
    });
    return { group: group(box(id, 17, 14, 5, {}), ...front), turn: -22, up: 16 };
  },
  penne: (id) => {
    const piece = () =>
      new THREE.Mesh(
        surface(90, 40, (u, v) => {
          const a = u * 2 * PI,
            k = v < 0.5 ? 1 : 0.72,
            t = v < 0.5 ? v * 2 : 2 - v * 2,
            r = 0.62 * k * (v < 0.5 ? 1 + 0.04 * sin(a * 16) : 1);
          return [(t - 0.5) * 4 + r * sin(a) * 0.95, r * sin(a), r * cos(a)];
        }),
        paint('#efbd58', { roughness: 0.55 }),
      );
    return {
      group: group(
        box(id, 10, 19, 5.6, {}),
        ...[
          [-1.8, 6.2, 1.15],
          [2.4, 6.0, -0.75],
          [0.6, 9.2, 0.9],
        ].map(([x, z, ry], i) => settle(put(piece(i), x, 0, z, 0, ry, 0))),
      ),
      turn: -24,
      up: 14,
    };
  },
  rice: (id) => ({ group: bag(id, 17.5, 27, 8.5, { o: { roughness: 0.4, clearcoat: 0.35 }, seed: 2 }), turn: -18 }),
  lentils: (id) => ({ group: bag(id, 14.5, 21.5, 7, { seed: 3 }), turn: -18 }),
  coffee: (id) => ({
    group: bag(id, 11.5, 20, 7, { o: { roughness: 0.5, clearcoat: 0.15, clearcoatRoughness: 0.4 }, seed: 4, wild: 0.8 }),
    turn: -18,
  }),
  zaatar: (id) => ({ group: bag(id, 12.5, 18, 5.5, { o: { roughness: 0.5, clearcoat: 0.2 }, seed: 5 }), turn: -18 }),
  cashews: (id) => {
    const nut = (i) =>
      tube(
        [
          [-1.25, 0, 0.15],
          [-0.7, 0, -0.45],
          [0, 0, -0.62],
          [0.75, 0, -0.35],
          [1.2, 0, 0.45],
        ],
        (v) => 0.62 * pow(clamp(sin(PI * v)), 0.42) * (1 - 0.18 * v) + 0.002,
        paint(['#e2b77a', '#dcae6e', '#e8c088'][i], { roughness: 0.5, clearcoat: 0.25 }),
        { n: 40, seg: 30 },
      );
    return {
      group: group(
        bag(id, 13, 18.5, 6, { seed: 6 }),
        ...[
          [-2.4, 6.2, 0.4],
          [1.5, 6.9, 2.6],
          [-0.6, 8.6, 1.4],
        ].map(([x, z, ry], i) => settle(put(nut(i), x, 0, z, 0, ry, 0), 0.03)),
      ),
      turn: -18,
      up: 16,
    };
  },
  peas: (id) => ({ group: bag(id, 17, 23, 6.5, { stand: false, seed: 7, wild: 1.1 }), turn: -16 }),
  fries: (id) => ({ group: bag(id, 20, 27, 8, { stand: false, seed: 8, wild: 1.2 }), turn: -16 }),
  berries: (id) => ({ group: bag(id, 16, 21, 6.5, { seed: 9 }), turn: -18 }),
  paratha: (id) => ({ group: bag(id, 21, 23, 4, { stand: false, seed: 10, wild: 0.7 }), turn: -18 }),
  flour: (id) => paper(id),
  sugar: (id) => paper(id),
  mango: (id) => ({
    group: group(
      box(id, 7.8, 20, 7.8, { o: { clearcoat: 0.35, clearcoatRoughness: 0.2 } }),
      put(lid(1.5, 1.3, '#dc3219', { ribs: 40 }), 1.4, 20, 1.6),
    ),
    turn: -26,
    up: 16,
  }),
  chocolate: (id) => {
    const g = group(
      box(id, 8.4, 16.5, 1.1, { o: { roughness: 0.4 }, shape: { r: 0.12 } }),
      put(carton(7.9, 1.4, 0.75, { rest: metal(0xe0a45a, 0.28) }, { r: 0.12, crease: 0.12 }), 0, 16.2, 0),
    );
    return { group: group(g), turn: -24 };
  },
  biscuits: (id) => ({ group: group(put(log(id, 3.6, 23, {}), 0, 0, 0)), turn: -20, up: 18 }),
  binbags: (id) => {
    const black = paint('#17181a', { roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.25 }),
      r = 4.1,
      roll = new THREE.Mesh(
        surface(
          120,
          30,
          (u, v) => {
            const a = -u * 2 * PI,
              k = r * (1 + 0.012 * noise(u * 40, v * 6));
            return [(v - 0.5) * 24, r + k * sin(a), k * cos(a)];
          },
          { closed: true },
        ),
        black,
      );
    const cap = (x) =>
      new THREE.Mesh(
        surface(
          160,
          24,
          (u, v) => {
            const a = u * 2 * PI,
              q = mix(0.9, r, v);
            return [x + 0.12 * sin(v * 60 + a), r + q * sin(a), q * cos(a)];
          },
          { closed: true },
        ),
        black,
      );
    return {
      group: group(
        roll,
        cap(-12),
        cap(12),
        put(log(id, r + 0.06, 17, { ends: false, o: { roughness: 0.5, clearcoat: 0.1 } }), 0, -0.06, 0),
      ),
      turn: -24,
      up: 18,
    };
  },
  rolls: (id) => {
    const R = 5.6,
      sheet = paint('#fbfaf6', { roughness: 0.95 }),
      core = paint('#b48a5c', { roughness: 0.9 });
    const one = () =>
      group(
        turn(
          [
            [2.1, 0.05],
            [R, 0, 0.15],
            [R, 23, 0.15],
            [2.1, 22.95],
          ],
          sheet,
          { seg: 300, wob: (a, y) => 1 + (y > 0.3 && y < 22.7 ? 0.004 * sin(a * 46) * sin(y * 5) : 0) },
        ),
        turn(
          [
            [2.1, 0],
            [2.1, 23.02],
            [1.95, 23.02],
            [1.95, 0],
          ],
          core,
        ),
      );
    return {
      group: group(
        [-1, 0, 1].map((i) => put(one(), i * 2 * R, 0, 0)),
        belt(id, 3 * R + 0.1, R + 0.1, R * 0.98, 5, 13.5),
      ),
      turn: -22,
      up: 20,
    };
  },
  tissues: (id) => {
    const b = box(id, 22.5, 9.5, 11.5, {}),
      paper1 = paint('#ffffff', { roughness: 0.95 });
    const hole = put(
      new THREE.Mesh(
        surface(80, 2, (u, v) => {
          const a = u * 2 * PI;
          return [v * 7.2 * cos(a), 0, -v * 1.7 * sin(a)];
        }),
        paint('#5a1530', { roughness: 0.9 }),
      ),
      0,
      9.53,
      0,
    );
    const cloth = new THREE.Mesh(
      surface(140, 90, (u, v) => {
        const s = 2 * u - 1,
          w = mix(5.4, 7.6, v),
          f = noise(s * 2.6, v * 1.3, 4) * mix(0.35, 2.1, v) + 0.35 * noise(s * 6, v * 2.4, 9) * v;
        return [s * w + 0.7 * v * noise(v * 2, s, 1), v * (6.2 - 2.4 * pow(abs(s), 1.7) + 0.9 * noise(s * 2, 3, 5)), f];
      }),
      paper1,
    );
    return { group: group(b, hole, put(cloth, 0, 9.4, 0)), turn: -24, up: 20 };
  },
  toothpaste: (id) => {
    const T = 17.5,
      c = face(id, 9, T, { res: 60, low: 0.4 }),
      m = print(c, { roughness: 0.3, clearcoat: 0.5 });
    const t = surface(
      160,
      80,
      (u, v) => {
        const a = (u - 0.5) * 2 * PI,
          k = ease(0, 1, v),
          rx = mix(2.15, 3.45, k),
          rz = mix(2.15, 0.09, pow(k, 0.85));
        return [rx * sin(a), 3 + v * T, rz * cos(a)];
      },
      { closed: true },
    );
    const uv = t.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      const a = (uv.getX(i) - 0.5) * 2;
      uv.setX(i, abs(a) < 0.5 ? 0.5 + 0.5 * sin(a * PI) : 0.5 + 0.5 * Math.sign(a) * (2 - abs(sin(a * PI))));
    }
    const tubeOf = group(
      new THREE.Mesh(t, m),
      turn(
        [
          [0, 0],
          [1.9, 0, 0.15],
          [2.1, 3, 0.1],
          [0, 3.05],
        ],
        paint('#ffffff', { roughness: 0.35 }),
        { seg: 240, wob: (a, y) => (y > 0.3 && y < 2.8 ? 1 + 0.012 * sin(a * 40) : 1) },
      ),
    );
    return {
      group: group(
        put(tubeOf, 3.4, 0, 2.4, 0, 0.12, 0),
        put(box(id, 5.4, 20.5, 4.4, { o: { label: { glyph: true } } }), -3.4, 0, -1.2),
      ),
      turn: -18,
    };
  },
  nappies: (id) => ({
    group: group(
      carton(
        25,
        29,
        14,
        {
          front: film(face(id, 25, 29, {})),
          right: film(face(id, 14, 29, { plain: true })),
          left: film(face(id, 14, 29, { plain: true })),
          rest: film(face(id, 25, 14, { plain: true, awn: false })),
        },
        { r: 1.7, puff: 1.5, crease: 0.17, n: 46, seed: 3 },
      ),
    ),
    turn: -24,
  }),
  toast: (id) => {
    const L = 24,
      W = 11.5,
      H = 12,
      prof = (a) => {
        const s = sin(a),
          c = cos(a),
          e = 5,
          k = pow(pow(abs(s), e) + pow(abs(c), e), -1 / e);
        let x = (s * k * W) / 2,
          y = (c * k * H) / 2;
        if (y > H * 0.14) x *= 1 + 0.09 * ease(H * 0.14, H * 0.3, y);
        if (y > 0) y += 0.55 * cos((x / W) * PI);
        return [x, y];
      };
    const c = document.createElement('canvas'),
      per = 2 * (W + H),
      res = 34;
    c.width = round(L * res);
    c.height = round(per * res);
    const x = c.getContext('2d');
    x.fillStyle = art[id][0];
    x.fillRect(0, 0, c.width, c.height);
    const f = face(id, L, H * 0.98, { res, stripes: 15, middle: L * 0.9 });
    x.drawImage(f, 0, c.height * 0.75 - f.height / 2);
    const m = surface(260, 220, (u, v) => {
      // u along the loaf, v round it, starting under the back
      const a = PI - v * 2 * PI,
        [z, y] = prof(a),
        t = u * (L + 5),
        over = clamp((t - L) / 5),
        k =
          t < 0.9
            ? pow(clamp(t / 0.9), 0.4) * 0.5 + 0.5
            : over
              ? mix(1, 0.13, pow(ease(0, 0.55, over), 0.8)) * (over > 0.62 ? 1 + 1.6 * (over - 0.62) : 1)
              : 1;
      const n = 0.1 * fbm(t * 0.5, y * 0.4, z * 0.4, 3) + (over ? 0.28 * over * noise(t * 0.5, v * 40) * (1 - over) * 2 : 0);
      return [t - L / 2, (y + H / 2) * k + (1 - k) * H * 0.5 + n, z * k + n];
    });
    const uv = m.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, min(1, (uv.getX(i) * (L + 5)) / L), uv.getY(i));
    return { group: group(new THREE.Mesh(m, film(c, { roughness: 0.28, clearcoat: 0.7 }))), turn: -20, up: 18 };
  },
};
const paper = (id) => {
  const w = 11,
    h = 17,
    d = 7.4,
    m = { roughness: 0.72, clearcoat: 0 },
    flank = print(face(id, d, h, { plain: true, stripes: 5 }), m),
    plain = paint(art[id][0], m);
  const body = carton(
    w,
    h,
    d,
    {
      front: print(face(id, w, h, {}), m),
      back: print(face(id, w, h, { plain: true }), m),
      right: flank,
      left: flank,
      rest: plain,
    },
    { r: 0.5, puff: 0.42, crease: 0.22, n: 40, seed: id.length },
  );
  return {
    group: group(
      body,
      put(carton(w * 0.93, 0.5, 3.1, { rest: paint(art[id][2], m) }, { r: 0.18, crease: 0.1 }), 0, h - 0.06, 0.5),
    ),
    turn: -26,
    up: 16,
  };
};

// ---------------------------------------------------------------- still lifes

function stand(id, x, z, { ry = 0, y = 0, rx = 0, rz = 0 } = {}) {
  const g = (shapes[id] ?? packs[id])(id),
    o = group(g.group ?? g);
  settle(o);
  const w = group(o);
  return put(w, x, y, z, rx, (ry * PI) / 180, rz);
}
const scenes = {
  shelf: () => ({
    turn: 0,
    up: 9,
    fill: 0.9,
    group: group(
      stand('cornflakes', -39, -3, { ry: -10 }),
      stand('milk', -24.5, -4),
      stand('rice', -10.5, -3, { ry: 8 }),
      stand('juice', 1.6, -4),
      stand('crisps', 14, -3, { ry: -8 }),
      stand('oil', 27.5, -4),
      stand('coffee', 38, -3, { ry: 10 }),
      stand('tomatoes', -46.5, 13, { ry: 20 }),
      stand('honey', -30.5, 11),
      stand('cola', -18.3, 11, { ry: -8 }),
      stand('labneh', -3.6, 12),
      stand('lemons', 6.6, 14, { ry: 10 }),
      stand('jam', 21.4, 11),
      stand('peppers', 34, 13, { ry: -24 }),
      stand('tuna', 46.5, 10),
    ),
  }),
  crate: () => {
    const board = paint('#c79a63', { roughness: 0.92 }),
      W = 40,
      H = 15.5,
      D = 27,
      t = 0.35;
    const c = document.createElement('canvas'),
      k = 26;
    c.width = W * k;
    c.height = H * k;
    const x = c.getContext('2d');
    x.fillStyle = '#c79a63';
    x.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 900; i++) {
      x.fillStyle = i % 2 ? 'rgba(110,70,30,.05)' : 'rgba(255,240,210,.06)';
      x.fillRect(hash(i, 1, 1) * c.width, hash(i, 3, 1) * c.height, 4 + 26 * hash(i, 2, 1), 1.5);
    }
    x.fillStyle = '#4a2f17';
    x.font = `900 ${4.6 * k}px Gabarito`;
    x.textAlign = 'left';
    x.textBaseline = 'alphabetic';
    x.fillText('Baqala', 2.6 * k, 12.6 * k);
    x.font = `900 ${4.4 * k}px Zain`;
    x.textAlign = 'right';
    x.direction = 'rtl';
    x.fillText('بقالة', (W - 2.6) * k, 12.4 * k);
    x.beginPath();
    x.roundRect((W / 2 - 4.2) * k, 2.3 * k, 8.4 * k, 2.6 * k, 1.3 * k);
    x.fillStyle = '#38230f';
    x.fill();
    const wall = (w, h, m) => carton(w, h, t, { front: m, rest: board }, { r: 0.08 });
    const flap = (w, h) => carton(w, h, t, { rest: board }, { r: 0.08 });
    const box1 = group(
      put(wall(W, H, print(c, { roughness: 0.92 })), 0, 0, D / 2),
      put(flap(W, H), 0, 0, -D / 2),
      put(flap(D, H), -W / 2, 0, 0, 0, PI / 2),
      put(flap(D, H), W / 2, 0, 0, 0, PI / 2),
      put(carton(W, t, D, { rest: board }), 0, 0, 0),
      put(flap(D - 0.6, 7), -W / 2 - 0.1, H - 0.1, 0, 0, PI / 2, 0).rotateX(-0.95),
      put(flap(D - 0.6, 7), W / 2 + 0.1, H - 0.1, 0, 0, PI / 2, 0).rotateX(0.95),
    );
    return {
      turn: -20,
      up: 15,
      fill: 0.86,
      group: group(
        box1,
        stand('cornflakes', -9.5, -7, { y: 2, ry: 4, rz: 0.05 }),
        stand('milk', 4, -7, { y: 2 }),
        stand('oil', 14, -7, { y: 2 }),
        stand('crisps', 8, 1.5, { y: 3, ry: -6, rx: -0.12 }),
        stand('coffee', -13, -1.5, { y: 4.5, ry: 8, rx: -0.06 }),
        stand('laban', -2.2, 0.5, { y: 0 }),
        stand('peppers', -9.5, 5.6, { y: 10.4, ry: 62 }),
        stand('bananas', 7.4, 6.2, { y: 11.6, ry: 14 }),
      ),
    };
  },
};
