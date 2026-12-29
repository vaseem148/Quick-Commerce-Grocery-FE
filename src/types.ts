/** Seconds since midnight before the first day of the store. */
export type Time = number;
export type Zone = 'dry' | 'produce' | 'chilled' | 'frozen';
export type Point = [number, number];

export interface Good {
  id: string;
  name: string;
  arabic: string;
  size: string;
  shelf: string;
  zone: Zone;
  price: number;
  cost: number;
  life: number;
  weight: number;
  litres: number;
  pack: number;
  code: string;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface Bin {
  code: string;
  zone: Zone;
  place: Rect;
  level: number;
  litres: number;
}
export interface Floor {
  size: Point;
  racks: Rect[];
  rooms: { zone: Zone; place: Rect; door: Point }[];
  benches: Rect[];
  hatch: Rect;
  dock: Rect;
  bins: Bin[];
}
export interface Place {
  goods: Good[];
  floor: Floor;
  suppliers: { name: string; comes: Time; every: number }[];
  shop: Point;
}
/** number, street, x, y */
export type Door = [number, string, number, number];

export interface Town {
  source: string;
  size: Point;
  names: string[];
  points: number[];
  streets: number[][];
  signs: number[][];
  houses: number[][];
  water: number[][];
  parks: number[][];
  rails: number[][];
  places: [string, number, number][];
}

export type State = 'booked' | 'waiting' | 'picking' | 'packed' | 'riding' | 'delivered' | 'cancelled';
export interface Order {
  id: number;
  customer: string;
  street: string;
  flat: number;
  house: Point;
  state: State;
  slot: Time | null;
  opens: Time;
  due: Time;
  eta: Time;
  placed: Time;
  ready: Time;
  delivered: Time | null;
  units: number;
  items: [number, number][];
  short: number;
  total: number;
  fee: number;
  picker: number | null;
  trip: number | null;
  mine: boolean;
  first: boolean;
}
export interface Other {
  rider: number;
  free: Time;
  done: Time;
  late: number;
  cost: number;
}
export interface OrderPage extends Order {
  lines: { item: number; want: number; got: number; price: number; swap: number | null; short: number; bin: string }[];
  log: [Time, string][];
  note: string;
  swaps: boolean;
  code: number;
  litres: number;
  work: number;
  way: Trip | null;
  why: { cost: number; saves: number; others: Other[] } | null;
  choices: Other[];
}
export interface TrackPage extends Omit<OrderPage, 'picker'> {
  before: number;
  picker: string | null;
  rider: string | null;
}
export interface Picker {
  id: number;
  name: string;
  on: boolean;
  you: boolean;
  shift: [number, number];
  orders: number;
  units: number;
  metres: number;
  since: Time;
  work: { order: number; next: number; of: number; bin: number | null; leave: Time; arrive: Time; way: Point[] } | null;
}
export interface Rider {
  id: number;
  name: string;
  on: boolean;
  you: boolean;
  shift: [number, number];
  trip: number | null;
  free: Time;
  orders: number;
  trips: number;
  metres: number;
}
export interface Leg {
  leave: Time;
  arrive: Time;
  way: Point[];
}
export interface Trip {
  id: number;
  rider: number;
  orders: number[];
  given: number;
  done: Time[];
  leave: Time;
  back: Time;
  over: boolean;
  legs: Leg[];
}
export interface Item {
  id: number;
  onHand: number;
  held: number;
  free: number;
  price: number;
  now: number;
  off: number;
  ends: Time | null;
  lasts: number;
  coming: number;
  comes: Time;
  /** bin, units, how full from 0 to 1, end of the oldest */
  bins: [number, number, number, Time | null][];
}
export interface Slot {
  from: Time;
  open: boolean;
  rounds: number;
  used: { stops: { order: number | null; house: Point }[]; takes: number }[];
  orders: number;
  work: [number, number];
  riding: [number, number];
}
export interface Buy {
  id: number;
  supplier: number;
  sent: Time;
  due: Time;
  came: Time | null;
  stage: 'ordered' | 'arrived' | 'stowing' | 'stored';
  lines: { item: number; units: number; came: number; ends: Time; stored: boolean }[];
}
export interface Sums {
  placed: number;
  delivered: number;
  on_time: number;
  quick: number;
  cancelled: number;
  lost: number;
  missed: number;
  short: number;
  sales: number;
  cost: number;
  waste: number;
  wasted: number;
  picked: number;
  picking: number;
  walked: number;
  unsorted: number;
  took: number;
  trips: number;
  carried: number;
  metres: number;
  riding: number;
  pickers: number;
  riders: number;
  punctual: number | null;
  minutes: number | null;
}
export interface Worry {
  kind: 'late' | 'dock' | 'out' | 'low' | 'old';
  text: string;
  more: string;
  link: string;
  item: number | null;
}
export interface Summary {
  today: Sums;
  recent: Sums;
  yesterday: Sums;
  promise: number | null;
  worries: Worry[];
  news: { at: Time; kind: string; text: string; link: string }[];
}
export interface Frame {
  rev: number;
  now: Time;
  part: number;
  speed: number;
  day: number;
  rain: boolean;
  rush: number;
  gone: number;
  orders: Order[];
  pickers: Picker[];
  riders: Rider[];
  trips: Trip[];
  items: Item[];
  slots?: Slot[];
  buys?: Buy[];
  summary?: Summary;
}
export interface Advice {
  item: number;
  supplier: number;
  comes: Time;
  next: Time;
  need: number;
  spare: number;
  free: number;
  coming: number;
  most: number;
  units: number;
}
export interface ItemPage {
  id: number;
  shelves: { bin: number; batch: number; units: number; came: Time; ends: Time; listed: number }[];
  /** at, units, from, to, order, batch */
  moves: [Time, number, string, string, number, number][];
  advice: Advice;
  expected: [Time, number][];
  asked: [Time, number][];
  instead: number[];
}
export interface Report {
  first: number;
  days: { day: number; sum: Sums; hours: Sums[] }[];
  sold: number[];
}
export type Band = [number, number, number];
export interface LookSide {
  points: { at: Time; waiting: Band; packed: Band; pickers: Band; riders: Band; minutes: Band }[];
  /** The average of one run. */
  sum: Sums;
}
export interface Look {
  same: LookSide;
  changed: LookSide | null;
  runs: number;
  hours: number;
  took: number;
}
export interface Times {
  now: { ready: Time; eta: Time; due: Time } | null;
  fee: number;
  worth: number;
  clock: Time;
  slots: { from: Time; fee: number | null; more: number | null; open: boolean }[];
}
export interface PickerPage {
  id: number;
  name: string;
  you: boolean;
  orders: number;
  units: number;
  metres: number;
  waiting: number;
  work: {
    order: number;
    customer: string;
    due: Time;
    note: string;
    next: number;
    way: Point[];
    metres: number;
    steps: { item: number; units: number; bin: string; ends: Time; there: number; done: boolean; place: Rect; level: number }[];
  } | null;
}
export interface RiderPage {
  id: number;
  name: string;
  you: boolean;
  orders: number;
  trips: number;
  metres: number;
  packed: number;
  trip:
    | (Trip & {
        plan: Point[][];
        stops: {
          order: number;
          customer: string;
          street: string;
          flat: number;
          house: Point;
          due: Time;
          note: string;
          units: number;
          given: boolean;
          eta: Time;
          total: number;
          litres: number;
        }[];
      })
    | null;
}
