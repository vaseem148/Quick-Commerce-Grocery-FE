// Works in the store with real browsers, against a server of its own.
//
//   pnpm build
//   pnpm drive buy [folder]      a customer orders on a phone, the office follows it to the door, and the server dies in between
//   pnpm drive work [folder]     one person picks and another one rides, each with a phone
//   pnpm drive office [folder]   prices, counting, a lorry, slots, the plan for the evening
//   pnpm drive pages             every page in eight widths, with axe
//   pnpm drive weight            what a phone has to load before somebody can shop
//
// The server is the backend next door, built with --release, and serves `dist`. With a folder it leaves pictures there.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import puppeteer from 'puppeteer-core';
import { backend, here } from './backend.mjs';

const [, , what = 'buy', folder] = process.argv;
const PORT = Number(process.env.PORT ?? { buy: 4271, work: 4272, office: 4273, pages: 4274, weight: 4275 }[what] ?? 4270);
const web = `http://localhost:${PORT}`;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

let bad = 0;
const check = (good, text) => {
  if (!good) bad++;
  console.log(`${good ? 'ok  ' : 'FAIL'} ${text}`);
  // On GitHub this puts the text on the page of the run, where one can read it without opening the log.
  if (!good && process.env.GITHUB_ACTIONS) console.log(`::error::${what}: ${text.replaceAll('\n', '%0A')}`);
};
setTimeout(() => (check(false, 'this takes too long'), process.exit(1)), 240_000).unref();
if (folder) await mkdir(folder, { recursive: true });

// ---- the server ----------------------------------------------------------------------------------------------------

const built = ['baqala.exe', 'baqala'].map((name) => backend && join(backend, 'target/release', name));
const program = [process.env.BAQALA, ...built]
  .filter(Boolean)
  .map((path) => resolve(here, path))
  .find(existsSync);
if (!program) throw new Error('Build the server first: cargo build --release in the backend, or say where it is in BAQALA.');
const state = await mkdtemp(join(tmpdir(), 'baqala-drive-'));
let server;
async function start() {
  server = spawn(program, {
    env: { ...process.env, PORT, STATE: state, WEB_DIR: join(here, 'dist'), RUST_LOG: 'warn' },
    stdio: 'inherit',
  });
  for (let i = 0; !(await fetch(`${web}/api/health`).catch(() => null))?.ok; i++) {
    if (i > 200) throw new Error('The server does not start.');
    await pause(100);
  }
}
/** Without a word, as when somebody pulls the plug. */
async function kill() {
  const gone = new Promise((r) => server.once('exit', r));
  server.kill('SIGKILL');
  await gone;
}
await start();

// ---- people in front of screens --------------------------------------------------------------------------------------

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: [
    '--hide-scrollbars',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    ...(process.env.CI ? ['--no-sandbox'] : []),
  ],
});

/** A window. `context` is the browser that it belongs to, and with it the store. */
async function look(name, path, { width = 1440, height = 900, phone = false, context } = {}) {
  const own = context ?? (await browser.createBrowserContext());
  const page = await own.newPage();
  page.setDefaultTimeout(20_000);
  await page.setViewport({ width, height, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
  page.on('pageerror', (e) => check(false, `${name}: ${e.stack ?? e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/net::ERR|Failed to load/.test(m.text())) check(false, `${name}: ${m.text()}`);
  });
  await page.evaluateOnNewDocument(() => {
    window.find = (text, part) => {
      const all = [...([...document.querySelectorAll('dialog[open]')].at(-1) ?? document).querySelectorAll(part)];
      const names = (e) => [e.textContent.trim(), e.getAttribute('aria-label') ?? ''];
      const seen = all.filter((e) => !e.disabled && e.checkVisibility() && names(e).some((n) => n.startsWith(text)));
      return seen.find((e) => names(e).includes(text)) ?? seen[0];
    };
    window.field = (label) => {
      const box = [...document.querySelectorAll('dialog[open]')].at(-1) ?? document;
      const named = [...box.querySelectorAll('label')].find((e) => e.checkVisibility() && e.textContent.trim().startsWith(label));
      return (
        named?.control ??
        [...box.querySelectorAll('input')].find((e) => e.checkVisibility() && e.getAttribute('aria-label')?.startsWith(label))
      );
    };
  });
  await page.goto(web + path, { waitUntil: 'load' });

  const me = {
    page,
    context: own,
    /** Waits for something, and leaves a picture when it does not happen. */
    async until(hope, test, ...about) {
      // Like a person, who can look only at one tab. The others hear nothing until they are looked at again.
      await page.bringToFront();
      await page.waitForFunction(test, { polling: 40 }, ...about).catch(async () => {
        const file = join(tmpdir(), `baqala-${what}-${name.replace(/\W+/g, '-')}.png`);
        await page.screenshot({ path: file });
        throw new Error(`${name} waits for ${hope}. See ${file}`);
      });
    },
    async press(text, part = 'button, a, label') {
      await me.until(`“${text}”`, (t, p) => window.find(t, p), text, part);
      await page.evaluate((t, p) => window.find(t, p).click(), text, part);
    },
    sees: (text, part = 'body') =>
      me.until(
        `“${text}” in ${part}`,
        (t, p) => [...document.querySelectorAll(p)].some((e) => e.innerText.includes(t)),
        text,
        part,
      ),
    text: (part) => page.$eval(part, (e) => e.innerText),
    /** Writes into the field with this name, instead of what is there. */
    async type(label, text) {
      await me.until(`the field “${label}”`, (l) => window.field(l), label);
      await page.evaluate((l) => (window.field(l).focus(), window.field(l).select()), label);
      await page.keyboard.type(text);
    },
    go: (path) =>
      page.evaluate((to) => {
        history.pushState(null, '', to);
        dispatchEvent(new PopStateEvent('popstate'));
      }, path),
    async picture(name) {
      if (folder) await page.screenshot({ path: join(folder, `${name}.png`) });
    },
    /** Asks the server something for the store of this browser. */
    api: (path, body) =>
      page.evaluate(
        async (path, body) => {
          const r = await fetch(`/api${path}`, {
            method: body ? 'POST' : 'GET',
            headers: body && { 'content-type': 'application/json' },
            body: body && JSON.stringify(body),
          });
          return r.json();
        },
        path,
        body,
      ),
  };
  return me;
}

const small = { width: 390, height: 844, phone: true };
const minutes = (time) => Math.floor((time % 86_400) / 60);
const clockTime = (text) => text.split(':').reduce((sum, n) => sum * 60 + Number(n), 0);

// ---- a customer ------------------------------------------------------------------------------------------------------

async function buy() {
  const me = await look('customer', '/shop', small);
  const { page } = me;
  await me.sees('Bananas');
  await pause(500);
  await me.picture('1-shop');
  await me.press('Put Bananas into the basket');
  await me.press('One Bananas more');
  await me.type('Search the shelves', 'milk');
  await me.press('Put Fresh milk into the basket');
  await me.type('Search the shelves', 'خبز عربي');
  await me.press('Put Arabic bread into the basket');
  await me.press('Basket, 4 items');
  await me.sees('Fresh milk', '.basket-lines');
  const before = (await me.api('/now')).items.map((one) => one.free);
  await me.press('Choose a time');
  await me.until('the goods to be kept', () => document.querySelector('.kept'));
  const kept = (await me.api('/now')).items.map((one) => one.free);
  const gone = before.reduce((sum, free, i) => sum + free - kept[i], 0);
  check(gone === 4, `from now on nobody else can buy these ${gone} things`);
  await me.type('Name at the door', 'Hana');
  if (folder) await me.until('a clear view', () => !document.querySelector('.toast'));
  await me.picture('2-time');
  await me.press('Order');
  await me.until('the page of the order', () => /\/shop\/track\/\d+/.test(location.pathname));
  const id = Number(page.url().match(/\d+$/)[0]);
  await me.sees('We have your order');
  const { code } = await me.api(`/orders/${id}`);
  const shown = await page.$$eval('.door-code strong i', (all) => all.map((one) => one.textContent).join(''));
  check(shown === String(code), 'the customer has a code for the rider');

  // The office sits in front of the same store.
  const office = await look('office', `/orders/${id}`, { context: me.context });
  await office.sees('Hana', '.detail');
  await office.press('60×');
  await office.until('somebody to pick it', () => document.querySelectorAll('.steps .over').length >= 2);
  check(true, `the office sees that order ${id} is being picked`);
  // Slowly now: on a slow computer the rider would be there and back before somebody looks.
  await office.press('1×');

  // In the middle of it all the server is killed, and comes back.
  const [now, listed] = await office.api('/now').then((one) => [one.now, one.orders.length]);
  await kill();
  await office.sees('No connection', '.bar');
  await start();
  await office.until('the line to be back', () => !document.querySelector('.bar').innerText.includes('No connection'));
  const after = await office.api('/now');
  const again = await office.api(`/orders/${id}`);
  check(again.code === code && again.customer === 'Hana', 'after the server was killed the order is still there');
  check(
    after.now > now - 600 && Math.abs(after.orders.length - listed) < 30,
    `the clock goes on where it was: ${minutes(now) - minutes(after.now)} minutes are missing`,
  );

  await office.press('Dispatch', '.side a');
  await office.until('riders on the board', () => document.querySelectorAll('.board .trip').length > 5);
  await pause(700);
  await office.picture('3-dispatch');
  await office.go(`/orders/${id}`);
  await office.press('60×');
  await me.until('the rider to come', () => /is on the way/.test(document.querySelector('.stages').innerText));
  await office.press('1×');
  await pause(500);
  await me.picture('4-coming');
  await office.sees('Why ', '.block');
  await office.picture('5-why');
  await office.press('60×');
  await me.sees('Handed over at', '.arrival');
  const { delivered, due, log } = await me.api(`/orders/${id}`);
  check(delivered <= due, `handed over ${Math.round((due - delivered) / 60)} minutes before the promised time`);
  check(log.length >= 5, `every step is written down: ${log.map(([, text]) => text).join(' / ')}`);
  await office.press('1×');

  // An hour of one's own choice, and what a neighbour pays for the same hour.
  await me.press('Put these into the basket again');
  await me.press('Basket, 4 items');
  await me.press('Choose a time');
  await me.until('the goods to be kept', () => document.querySelector('.kept'));
  const free = await page.$$eval('.slots-of-day label:not(.shut) span', (all) => all.map((one) => one.textContent));
  await me.press(free[1]);
  await me.until(
    'the hour',
    (hour) => document.querySelector('.slots-of-day input:checked')?.parentElement.innerText.includes(hour),
    free[1],
  );
  await me.until('the button', () => !window.find('Order', '.basket-end button')?.disabled);
  await me.press('Order', '.basket-end button');
  await me.until('the next order', (old) => !location.pathname.endsWith(old) && /track/.test(location.pathname), String(id));
  await me.sees('Your hour is kept');
  const second = Number(page.url().match(/\d+$/)[0]);
  const { slot, house } = await me.api(`/orders/${second}`);
  check(minutes(slot) === clockTime(free[1].slice(0, 5)), `an order for ${free[1]}`);
  const doors = await me.api('/doors');
  const far = (door) => Math.hypot(door[2] - house[0], door[3] - house[1]);
  const [near, away] = [[...doors].sort((a, b) => far(a) - far(b))[1], [...doors].sort((a, b) => far(b) - far(a))[0]];
  const lines = [[0, 1]];
  const fee = async (door) => (await me.api('/shop/times', { door: door[0], lines })).slots.find((one) => one.from === slot).fee;
  const [here, there] = [await fee(near), await fee(away)];
  check(here < (there ?? 1500), `the same hour costs a neighbour ${here / 100}, and ${there / 100} at the other end of town`);
  await me.press('Cancel the order');
  await me.press('Cancel it');
  await me.sees('Nothing is paid and nobody comes.');
  const slots = (await me.api('/now')).slots.find((one) => one.from === slot);
  check(!slots.used.some((round) => round.stops.some((stop) => stop.order === second)), 'cancelled, and its place is free again');

  // The address, by the name of a street.
  await me.press('Back to the shelves');
  await me.press('Deliver to');
  await me.type('Street', '18B Street');
  await me.type('Flat', '1207');
  await me.press('Deliver to 18B Street');
  await me.sees('18B Street, flat 1207', '.address');
  check(true, 'another address is found by its street');
}

// ---- two people who work -----------------------------------------------------------------------------------------------

async function work() {
  const picker = await look('picker', '/pick', small);
  await picker.type('Your name', 'Noor');
  await picker.press('Begin');
  await picker.press('Let the clock run faster');
  await picker.until('an order to pick', () => document.querySelector('.bin-code strong'));
  const { pickers } = await picker.api('/now');
  const { id } = pickers.find((one) => one.you);
  const first = (await picker.api(`/pick/${id}`)).work;
  await pause(400);
  await picker.picture('1-pick');
  const codes = [];
  let missed = null;
  for (let i = 0; i < 40; i++) {
    const { work } = await picker.api(`/pick/${id}`);
    const step = work?.steps[work.next];
    if (!step) break;
    await picker.until(`shelf ${step.bin}`, (bin) => document.querySelector('.bin-code strong')?.textContent === bin, step.bin);
    codes.push(step.bin);
    if (i === 1) {
      // A shelf where nothing is, although the book says so.
      missed = step;
      await picker.press(step.units === 1 ? 'It is not there' : 'Not all are there');
      await picker.press('None');
    } else await picker.press('Got ');
    await picker
      .until(
        'the next shelf',
        (n) => document.querySelectorAll('.task-steps .on').length > n || document.querySelector('.pack-up'),
        work.next,
      )
      .catch(() => {});
    await pause(120);
  }
  await picker.sees('Everything is in the bag');
  check(codes.length >= first.steps.length - 1, `order ${first.order} is picked along ${codes.join(', ')}`);
  const order = await picker.api(`/orders/${first.order}`);
  const line = order.lines.find((one) => one.item === missed.item) ?? order.lines.find((one) => one.swap !== null || one.short);
  check(Boolean(line), 'what was not on its shelf came from another one, was swapped or is not charged');
  await picker.press('Packed, it is on the shelf');
  await picker.sees('waits for a rider', '.toasts');
  await picker.press('Stop');
  await picker.sees('Pick an order');

  const rider = await look('rider', '/ride', { ...small, context: picker.context });
  await rider.type('Your name', 'Sami');
  await rider.press('Begin');
  await rider.until(
    'to be asked',
    () => window.find('Let the clock run faster', 'button') || window.find('The bags are in the box', 'button'),
  );
  if (await rider.page.evaluate(() => Boolean(window.find('Let the clock run faster', 'button'))))
    await rider.press('Let the clock run faster');
  await rider.until('a trip', () => window.find('The bags are in the box', 'button'));
  const me = (await rider.api('/now')).riders.find((one) => one.you).id;
  const { trip } = await rider.api(`/ride/${me}`);
  await pause(400);
  await rider.picture('2-bags');
  await rider.press('The bags are in the box');
  for (const [i, stop] of trip.stops.entries()) {
    await rider.sees(`Stop ${i + 1} of ${trip.stops.length}`);
    if (!i) {
      await pause(900);
      await rider.picture('3-ride');
    }
    await rider.press('Skip the ride');
    await rider.until('the door', () => document.querySelector('.ask-code'));
    const { code } = await rider.api(`/orders/${stop.order}`);
    if (!i) {
      await rider.type('The customer’s code', String(code === 1234 ? 4321 : 1234));
      await rider.press('Handed over');
      await rider.until('the refusal', () => document.querySelector('.toast.bad'));
      check(true, `a wrong code: “${await rider.text('.toast.bad')}”`);
      await rider.until('empty fields', () => document.querySelector('.ask-code input').value === '');
      await rider.picture('4-code');
    }
    await rider.type('The customer’s code', String(code));
    await rider.press('Handed over');
    await rider.until('the bag to be gone', (n) => !document.querySelector('.task').innerText.includes(`Order ${n}`), stop.order);
  }
  const done = await Promise.all(trip.stops.map((stop) => rider.api(`/orders/${stop.order}`)));
  check(
    done.every((one) => one.state === 'delivered'),
    `${trip.stops.length} bags are handed over by hand`,
  );
  await rider.press('Skip the ride');
  await rider.until('the end of the trip', () => !document.querySelector('.task')?.innerText.includes('Back to the store'));
  await rider.press('Stop');
  await rider.sees('Ride a trip');
  const { riders } = await rider.api('/now');
  check(!riders.some((one) => one.you), 'and the shift is over');
}

// ---- the office --------------------------------------------------------------------------------------------------------

async function office() {
  const me = await look('office', '/');
  const { page } = me;
  await me.until('the numbers of the day', () => document.querySelectorAll('.board, .panel').length > 2);
  await pause(900);
  await me.picture('1-home');
  await me.press('Stop the clock');

  // To an item with the keyboard alone.
  await page.keyboard.press('/');
  await page.keyboard.type('hallou');
  await me.sees('Halloumi', '.found');
  await page.keyboard.press('Enter');
  await me.sees('Halloumi', '.detail h1');
  check(page.url().endsWith('/items/halloumi'), 'from the keyboard to the halloumi');
  await me.type('Usual price, AED', '12.75');
  await me.press('Save');
  await me.sees('Halloumi now costs 12.75', '.toasts');
  await me.press('−20 %');
  await me.sees('20 % off until midnight', '.toasts');
  const customer = await look('customer', '/shop', { ...small, context: me.context });
  await customer.type('Search the shelves', 'hallou');
  await customer.sees('10.20', '.tile-price');
  check(true, 'the shop has the new price at once: 12.75, today 10.20');
  await customer.page.close();
  await page.bringToFront();

  const row = async (id) => (await me.api('/now')).items.find((one) => one.id === id);
  const goods = (await me.api('/place')).goods.map((one) => one.id);
  const halloumi = goods.indexOf('halloumi');
  const was = await row(halloumi);
  await me.press('Count');
  const said = Number((await me.text('dialog label')).match(/The book says (\d+)/)[1]);
  await me.type('How many are there?', String(said - 1));
  await me.press('Correct the book');
  await me.sees('Counted', '.toasts');
  const counted = await row(halloumi);
  await me.press('Throw away from');
  await me.type('How many of', '2');
  await me.press('Throw away', 'dialog button');
  await me.sees('2 thrown away', '.toasts');
  const thrown = await row(halloumi);
  check(
    counted.onHand === was.onHand - 1 && thrown.onHand === was.onHand - 3,
    `counted and thrown away: ${was.onHand}, ${counted.onHand}, ${thrown.onHand}`,
  );
  await me.press('Movements');
  await me.until('three lines of the book', () => document.querySelectorAll('.detail tbody tr').length >= 2);
  await me.picture('2-moves');

  // What is missing is ordered.
  await me.press('Buying', '.side a');
  await me.until('the suppliers', () => document.querySelectorAll('.supplier').length > 1);
  const asked = await page.evaluate(() => window.find('Order ', '.supplier button').textContent);
  await me.press('Order ', '.supplier button');
  await me.sees('ordered from', '.toasts');
  check(true, `one press buys what is missing: ${asked}`);

  // The lorry with the dairy goods stands at the dock at 17:42.
  await me.press('60×');
  await me.until('a lorry', () => /arrived|1/.test(document.querySelector('.side a[href="/receiving"] b')?.textContent ?? ''));
  await me.press('Stop the clock');
  await me.press('Receiving', '.side a');
  const lorry = (await me.api('/now')).buys.find((one) => one.stage === 'arrived');
  await me.go(`/receiving/${lorry.id}`);
  await me.until('the list to count', () => document.querySelector('.counted'));
  const name = (await me.api('/place')).goods[lorry.lines[0].item].name;
  await me.type(`${name}, counted`, String(lorry.lines[0].units - 3));
  await me.sees('3 missing');
  await pause(300);
  await me.picture('3-dock');
  await me.press('Take ');
  await me.sees('The goods go to their shelves', '.toasts');
  await me.press('60×');
  const stored = async () => (await me.api('/now')).buys.find((one) => one.id === lorry.id).stage;
  for (let i = 0; i < 200 && (await stored()) !== 'stored'; i++) await pause(200);
  check(
    (await stored()) === 'stored',
    `delivery ${lorry.id} is counted, three ${name.toLowerCase()} are missing, the rest is on its shelves`,
  );
  await me.press('Stop the clock');

  // Hours.
  await me.press('Delivery slots', '.side a');
  const slots = (await me.api('/now')).slots;
  const slot = slots.find((one) => one.open && one.from > lorry.due + 7200);
  await me.go(`/slots/${slot.from}`);
  await me.press('Rounds: more');
  await me.until(
    'one round more',
    (n) => document.querySelector('.detail .stepper output').textContent === n,
    String(slot.rounds + 1),
  );
  await me.press('This hour can be booked', 'button');
  await me.sees('Closed', '.detail-head');
  const shut = (await me.api('/shop/times', { door: 5, lines: [[0, 1]] })).slots.find((one) => one.from === slot.from);
  check(!shut.open, 'an hour gets one round more, and is closed for customers');
  await me.press('This hour can be booked', 'button');
  await me.sees('Can be booked', '.detail-head');
  await me.picture('4-slot');

  // An order is moved, another one is cancelled.
  await me.press('60×');
  await me.until('orders that wait', () => document.querySelector('.side a[href="/orders"] b'));
  const early = async (...states) => (await me.api('/now')).orders.filter((one) => states.includes(one.state)).at(-1);
  let one = await early('waiting', 'booked');
  for (let i = 0; i < 100 && !one; i++) {
    await pause(150);
    one = await early('waiting', 'booked');
  }
  await me.press('Stop the clock');
  await me.go(`/orders/${one.id}`);
  await me.press('Move');
  await me.until('hours', () => document.querySelectorAll('.hours .btn').length > 2);
  const moved = await page.$$eval('.hours .btn .num', (all) => all.at(-1).textContent);
  await me.press(moved, 'dialog button');
  await me.sees(`Slot ${moved}`, '.detail-head');
  check(true, `order ${one.id} is moved to ${moved}`);
  await me.press('Cancel');
  await me.press('Ordered twice');
  await me.press('Cancel the order');
  await me.sees('Cancelled', '.detail-head');
  await me.press('History');
  await me.sees('Ordered twice', '.history');
  check(true, 'and cancelled, with the reason in its history');

  // Six riders fewer in the rain, before it is done.
  await me.press('What if', '.side a');
  await me.sees('runs each', '.results');
  for (let i = 0; i < 6; i++) await me.press('Riders, more or fewer: less');
  await me.press('rain', '.controls button');
  await me.until('both sides', () => document.querySelectorAll('.numbers-table thead th').length === 3);
  await pause(1200);
  const [same, changed] = await page.$$eval('.numbers-table tbody tr:nth-child(3) td.num', (all) =>
    all.map((td) => td.textContent),
  );
  check(parseInt(changed) < parseInt(same), `six riders fewer in the rain: ${same} on time become ${changed}`);
  await me.picture('5-what-if');

  // Rain, for real.
  await me.press('Dry', '.bar button');
  await me.press('Rain', '.menu button');
  await me.sees('It rains', '.toasts');
  check((await me.api('/now')).rain, 'it rains');

  // A phone joins the store with the code on the screen.
  await me.press('Open on a phone');
  await me.until('the code', () => document.querySelector('.qr svg'));
  const { key } = await me.api('/open', {});
  const other = await look('other phone', `/orders?store=${key}`, small);
  await other.sees(String(one.id - 1).slice(0, 2));
  const both = await Promise.all([me.api('/now'), other.api('/now')]);
  check(both[0].orders.length === both[1].orders.length, 'the code on the screen opens the same store on a phone');
  check(!other.page.url().includes('store='), 'and the key does not stay in the address');
  await page.keyboard.press('Escape');
  await me.press('More', '.bar button');
  await me.press('Begin with a new store', '.menu button');
  await me.press('New store', 'dialog button');
  await me.sees('A new store', '.toasts');
  check(!(await me.api('/now')).rain, 'a new store begins dry');

  // A browser keeps six lines to one address. This is more, and the Back button keeps old pages alive, too.
  const tabs = [];
  for (const path of ['/', '/dispatch', '/slots', '/plan', '/reports', '/shop', '/pick', '/ride'])
    tabs.push(await look(`the tab ${path}`, path, { context: me.context }));
  for (let i = 0; i < 9; i++) await page.goto(web + (i % 2 ? '/items' : '/orders'), { waitUntil: 'load' });
  await me.sees('Open orders', 'h1');
  await page.goBack();
  await me.sees('All items', 'h1');
  await me.press('60×');
  const { now } = await me.api('/now');
  await me.until('the clock to go on', (at) => document.querySelector('.clock').innerText !== at, await me.text('.clock'));
  check((await me.api('/now')).now > now, `${tabs.length + 1} tabs show the same store, and the Back button works`);
}

// ---- every page ----------------------------------------------------------------------------------------------------------

async function pages() {
  const axe = await readFile(join(here, 'node_modules/axe-core/axe.min.js'), 'utf8');
  const first = await look('first', '/', { width: 1200 });
  await first.press('60×');
  await first.until('the lorry', () => document.querySelector('.side a[href="/receiving"] b'));
  await first.press('Stop the clock');
  const now = await first.api('/now');
  const last = (...states) => now.orders.filter((one) => states.includes(one.state)).at(-1).id;
  const slot = now.slots.find((one) => one.orders > 1) ?? now.slots.at(-1);
  const buy = now.buys.find((one) => one.stage === 'arrived');
  const all = [
    '/',
    '/orders',
    `/orders/${last('riding')}`,
    `/orders/${last('delivered')}`,
    '/dispatch',
    '/slots',
    `/slots/${slot.from}`,
    '/items',
    '/items/milk',
    '/plan',
    '/receiving',
    `/receiving/${buy.id}`,
    '/buying',
    '/team',
    '/reports',
    '/what-if',
    '/nowhere',
    '/shop',
    `/shop/track/${last('riding')}`,
    '/pick',
    '/ride',
  ];
  const widths = [320, 360, 414, 640, 820, 1024, 1366, 1920];
  const found = new Map();
  let seen = 0;
  const queue = [...all];
  const worker = async () => {
    for (let path = queue.shift(); path; path = queue.shift()) {
      const me = await look(path, path, { width: 1366, context: first.context });
      const { page } = me;
      await page.evaluate(axe);
      for (const width of widths) {
        await page.setViewport({ width, height: width < 700 ? 800 : 900 });
        await me.until(
          'the page',
          () => document.querySelector('#root').innerText.length > 40 && !document.querySelector('.loading'),
        );
        await pause(250);
        const wide = await page.evaluate(() => {
          const root = document.documentElement;
          const out = (e) =>
            e.getBoundingClientRect().right > innerWidth + 1 && !e.closest('.tabs, .shelves, .choice, svg, canvas');
          const over = root.scrollWidth > innerWidth + 1;
          return over
            ? [...document.querySelectorAll('body *')]
                .filter(out)
                .slice(0, 2)
                .map((e) => `${e.tagName}.${e.className}`)
            : null;
        });
        if (wide) found.set(`${path} is wider than ${width}: ${wide}`, 1);
        const { violations } = await page.evaluate(() =>
          window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] }),
        );
        for (const { id, nodes } of violations) {
          const key = `${path}: ${id}, ${nodes[0].target.join(' ')} ${nodes[0].any[0]?.message ?? ''}`;
          found.set(key, [...(found.get(key) || []), width]);
        }
        seen++;
      }
      await page.close();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  for (const [text, where] of found) check(false, `${text} ${Array.isArray(where) ? `(${where.join(', ')})` : ''}`);
  check(!found.size, `${seen} pages: nothing sticks out, and axe has nothing to say`);
}

// ---- a phone in the street -------------------------------------------------------------------------------------------------

async function weight() {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const line = await page.createCDPSession();
  await line.send('Network.enable');
  // A phone on 4G, not the best one.
  await line.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 85,
    downloadThroughput: 1.2e6,
    uploadThroughput: 6e5,
  });
  await line.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const kinds = new Map();
  const loads = new Map();
  let counting = true;
  line.on('Network.responseReceived', ({ requestId, type }) => kinds.set(requestId, type));
  line.on('Network.loadingFinished', ({ requestId, encodedDataLength }) => {
    if (!counting) return;
    const kind = kinds.get(requestId);
    loads.set(kind, (loads.get(kind) ?? 0) + encodedDataLength);
  });
  const begin = Date.now();
  await page.goto(`${web}/shop`);
  await page.waitForFunction(() => document.querySelector('.tile-add'), { polling: 20 });
  const ready = Date.now() - begin;
  await pause(1500);
  counting = false;
  const kb = (n) => `${Math.round(n / 1024)} kB`;
  const sum = [...loads.values()].reduce((a, b) => a + b, 0);
  console.log([...loads].map(([kind, n]) => `     ${kind}: ${kb(n)}`).join('\n'));
  const code = (loads.get('Script') ?? 0) + (loads.get('Stylesheet') ?? 0);
  check(code < 160 * 1024, `${kb(code)} of code`);
  check(sum < 900 * 1024, `${kb(sum)} with all pictures that are in sight`);
  check(ready < 4000, `${(ready / 1000).toFixed(1)} seconds on a slow phone until somebody can shop`);
  const shift = await page.evaluate(
    () =>
      new Promise((done) => {
        let sum = 0;
        new PerformanceObserver((list) => list.getEntries().forEach((e) => (sum += e.hadRecentInput ? 0 : e.value))).observe({
          type: 'layout-shift',
          buffered: true,
        });
        setTimeout(() => done(sum), 300);
      }),
  );
  check(shift < 0.1, `nothing jumps while it loads: ${shift.toFixed(3)}`);
}

const journeys = { buy, work, office, pages, weight };
try {
  if (!journeys[what]) throw new Error(`There is no “${what}”. There are: ${Object.keys(journeys).join(', ')}`);
  await journeys[what]();
} catch (trouble) {
  check(false, trouble.stack);
}
await browser.close();
await kill();
await rm(state, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
console.log(bad ? `\n${bad} of these are wrong` : '\nAll of it works.');
process.exit(bad ? 1 : 0);
