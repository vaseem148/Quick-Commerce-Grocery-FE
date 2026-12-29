import type { Point, Town } from '../types';

/** The middle of the picture in decimetres, and how many pixels a decimetre has. */
export interface View {
  x: number;
  y: number;
  k: number;
}
export interface Size {
  w: number;
  h: number;
}
interface Name {
  text: string;
  rank: number;
  line: Point[];
  long: number;
}
export interface Sheet {
  town: Town;
  houses: Path2D;
  parks: Path2D;
  water: Path2D;
  rails: Path2D;
  streets: Path2D[];
  names: Name[];
}

const unpack = (row: number[], from: number): Point[] => {
  let [x, y] = [row[from]!, row[from + 1]!];
  const points: Point[] = [[x, y]];
  for (let i = from + 2; i < row.length; i += 2) points.push([(x += row[i]!), (y += row[i + 1]!)]);
  return points;
};
const draw = (path: Path2D, points: Point[], closed: boolean) => {
  points.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
  if (closed) path.closePath();
};
const all = (rows: number[][], closed: boolean) => {
  const path = new Path2D();
  for (const row of rows) draw(path, unpack(row, 0), closed);
  return path;
};

export function makeSheet(town: Town): Sheet {
  const streets = [0, 1, 2, 3, 4, 5].map(() => new Path2D());
  const point = (i: number): Point => [town.points[i * 2]!, town.points[i * 2 + 1]!];
  for (const [a, b, rank, , , ...bends] of town.streets) {
    let [x, y] = point(a!);
    const line: Point[] = [[x, y]];
    for (let i = 0; i < bends.length; i += 2) line.push([(x += bends[i]!), (y += bends[i + 1]!)]);
    line.push(point(b!));
    draw(streets[rank!]!, line, false);
  }
  const names = town.signs
    .map((row): Name => {
      const line = unpack(row, 2);
      const long = line.reduce((sum, p, i) => sum + (i ? Math.hypot(p[0] - line[i - 1]![0], p[1] - line[i - 1]![1]) : 0), 0);
      return { text: town.names[row[0]!]!, rank: row[1]!, line, long };
    })
    .sort((a, b) => a.rank - b.rank || b.long - a.long);
  return {
    town,
    houses: all(town.houses, true),
    parks: all(town.parks, true),
    water: all(town.water, true),
    rails: all(town.rails, false),
    streets,
    names,
  };
}

/** Width of a street in metres, and the least number of pixels it is drawn with. */
const wide = [
  [22, 3.6],
  [18, 3],
  [14, 2.4],
  [11, 1.8],
  [8, 1.1],
  [5, 0.5],
] as const;
export const ground = '#f5f2f1';

export function drawBase(ctx: CanvasRenderingContext2D, { town, ...sheet }: Sheet, view: View, { w, h }: Size, ratio: number) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = ground;
  ctx.fillRect(0, 0, w * ratio, h * ratio);
  const k = view.k * ratio;
  ctx.setTransform(k, 0, 0, k, (w * ratio) / 2 - view.x * k, (h * ratio) / 2 - view.y * k);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = '#dfe9d5';
  ctx.fill(sheet.parks);
  ctx.fillStyle = '#cfe1ec';
  ctx.fill(sheet.water);
  if (view.k > 0.012) {
    ctx.fillStyle = view.k > 0.05 ? '#e6dfe1' : '#eae4e5';
    ctx.fill(sheet.houses);
  }
  const thick = (rank: number, more: number) =>
    Math.max(wide[rank]![0] * 10, (wide[rank]![1] + more) / view.k) + (more > 1 ? more / view.k / 2 : 0);
  const least = view.k < 0.022 ? 4 : 5;
  for (let rank = least; rank >= 0; rank--) {
    ctx.strokeStyle = rank < 3 ? '#cfc6ca' : '#ddd5d8';
    ctx.lineWidth = thick(rank, 1.6);
    ctx.stroke(sheet.streets[rank]!);
  }
  ctx.strokeStyle = '#fff';
  for (let rank = least; rank >= 0; rank--) {
    ctx.lineWidth = thick(rank, 0);
    ctx.stroke(sheet.streets[rank]!);
  }
  ctx.strokeStyle = '#b9aeb4';
  ctx.lineWidth = 1.2 / view.k;
  ctx.setLineDash([6 / view.k, 4 / view.k]);
  ctx.stroke(sheet.rails);
  ctx.setLineDash([]);

  // The drawing ends somewhere. It fades out there instead of being cut off.
  const [wideTown, highTown] = town.size;
  const edge = 46 / view.k;
  for (const [x, y, u, v] of [
    [0, 0, 1, 0],
    [wideTown, 0, -1, 0],
    [0, 0, 0, 1],
    [0, highTown, 0, -1],
  ] as const) {
    const fade = ctx.createLinearGradient(x, y, x + u * edge, y + v * edge);
    fade.addColorStop(0, ground);
    fade.addColorStop(1, `${ground}00`);
    ctx.fillStyle = fade;
    const far = 40_000;
    if (u) ctx.fillRect(u > 0 ? -far : x - edge, -far, far + edge, highTown + far * 2);
    else ctx.fillRect(-far, v > 0 ? -far : y - edge, wideTown + far * 2, far + edge);
  }

  // Names lie on the picture and not in the town, so that they are always as large.
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const to = ([x, y]: Point): Point => [(x - view.x) * view.k + w / 2, (y - view.y) * view.k + h / 2];
  const taken: [number, number, number][] = [];
  const free = (x: number, y: number, r: number) =>
    x > -r && y > -r && x < w + r && y < h + r && taken.every(([u, v, s]) => Math.hypot(x - u, y - v) > r + s);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgb(250 247 247 / 92%)';
  const write = (text: string, x: number, y: number, turn = 0) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.strokeText(text, 0, 0);
    ctx.fillText(text, 0, 0);
    ctx.restore();
  };
  const family = "'Vend Sans Variable', 'Segoe UI', sans-serif";
  ctx.font = `600 ${view.k > 0.03 ? 15 : 13}px ${family}`;
  ctx.fillStyle = '#83767d';
  for (const [name, x, y] of town.places) {
    const at = to([x, y]);
    const r = ctx.measureText(name).width / 2;
    if (!free(...at, r)) continue;
    taken.push([...at, r]);
    write(name, ...at);
  }
  if (view.k < 0.026) return;
  ctx.font = `500 11.5px ${family}`;
  ctx.fillStyle = '#7a6f75';
  const last = view.k < 0.045 ? 3 : 4;
  for (const { text, rank, line, long } of sheet.names) {
    if (rank > last) break;
    const size = ctx.measureText(text).width + 12;
    if (long * view.k < size) continue;
    const middle = halfway(line, long, size / view.k);
    if (!middle) continue;
    const at = to(middle.at);
    if (!free(...at, size * 0.62)) continue;
    taken.push([...at, size * 0.62]);
    write(text, ...at, middle.turn);
  }
}

/** The middle of a line, if it is straight enough there for a name. */
function halfway(line: Point[], long: number, size: number) {
  const point = (goal: number): Point => {
    let sum = 0;
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1]!, line[i]!];
      const piece = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (sum + piece >= goal && piece > 0)
        return [a[0] + ((b[0] - a[0]) * (goal - sum)) / piece, a[1] + ((b[1] - a[1]) * (goal - sum)) / piece];
      sum += piece;
    }
    return line.at(-1)!;
  };
  const [a, b] = [point((long - size) / 2), point((long + size) / 2)];
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < size * 0.97) return null;
  let turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
  if (turn > Math.PI / 2) turn -= Math.PI;
  if (turn < -Math.PI / 2) turn += Math.PI;
  return { at: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Point, turn };
}
