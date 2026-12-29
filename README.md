# Baqala, the office and the phones

![The front page of the office: orders by state, the next promises, and riders on the map of Karama](docs/home.webp)

A grocery without a door delivers from the back streets of Karama in about fourteen minutes. These are its screens: the office
where somebody keeps an eye on everything, the shop on a customer's phone, and the phones of those who pick and ride. All of them
look at the same store, so an order from one phone turns up on the others at the same moment.

React, TypeScript, a map and charts drawn by hand, and
[a server in Rust](https://github.com/vaseem148/Quick-Commerce-Grocery-BE) that decides who does what.

```sh
pnpm install
pnpm dev        # http://localhost:3027, and the server is expected on port 4027
```

The server can also hand out the finished pages itself: `pnpm build` here, then `WEB_DIR=<this folder>/dist cargo run --release`
over there.

## An evening in the office

It is 17:36 when you come in. The dairy lorry is due in six minutes, dinner in an hour. The clock at the top can stop, or run up
to sixty times as fast.

**Dispatch.** Every arrow on the map is a rider, at the place where they are now, and below it lie the trips of all riders on one
time line. Every order says why this rider has got it, and when each of the others would have been at the door. A bag that waits
can also be given to somebody by hand. The list says who would be there when, and who would be late.

![An order on its way, with its five steps, its shelves, and why this rider got it](docs/order.webp)

**Delivery slots.** An hour is made of rounds that somebody can really ride. The map shows them, and with them why a free place is
cheap for one address and not there for another.

![The hour from eight to nine: twelve orders on five rounds](docs/slots.webp)

**Items.** What is free, what is held, how long it lasts, and where every unit came from and went to. A price for the rest of the
day is one press, and the shop has it at once.

![Tomatoes: how many are left hour by hour, two batches, and prices until midnight](docs/item.webp)

**Store plan.** Where everything lies, how full it is and what has to be sold today, with the pickers on their way through the
shelves.

![The store from above, with its cold rooms, and six pickers at work](docs/plan.webp)

**Receiving and buying.** A lorry is counted at the dock, and what is missing is written down before anything goes to a shelf. The
list of what to order next is ready, with the reason for every number.

**What if.** Four riders are ill, or it begins to rain. The server plays the next three hours two dozen times with it and without
it, and shows both evenings on top of each other.

## On a phone

The shop, the picker and the rider have pages of their own. The button at the top right shows a code: whoever scans it stands in
the same store with their own phone.

![The shop, a time to choose, the order on its way, a shelf to pick from, and the next door for a rider](docs/phones.webp)

A picker sees one shelf at a time, in the order of the shortest way, and can say that it is empty. A rider needs the four digits
that only the customer knows. If either of them puts the phone away, the others do the work.

## How it is made

**One line to the server.** A page asks once for everything and then hears only what has changed ([live.ts](src/live.ts)). If the
line breaks it asks again from the last thing it knows. A browser has six lines to one address, and somebody at a dispatch desk
has more tabs than that, so a page that nobody sees gives its line back.

**The map** is two canvases, one on top of the other. The lower one has the streets and 4,528 houses
([base.ts](src/map/base.ts)), and is drawn again only when somebody moves the map. The upper one has riders, ways and doors. Where
a rider is comes from the trip and the clock, not from messages, so an arrow runs smoothly at sixty times the speed as well.

**The pictures of the goods** are not photographs, and nobody had to be asked for them. Each one is a few formulas for a shape and
a label ([goods.js](studio/goods.js)), and a path tracer that takes them on white paper. New goods need a line in the backend's
list and a shape there:

```sh
cd studio && pnpm install
pnpm shoot draft milk        # small and quick, into studio/draft
pnpm shoot milk              # into public/goods
```

## Checked in real browsers

```sh
pnpm typecheck && pnpm lint && pnpm test     # 34 tests
pnpm build
pnpm drive buy                               # an order from a phone to the door, and a server that is killed on the way
pnpm drive work                              # one person picks and another one rides, each with a phone
pnpm drive office                            # prices, counting, a lorry, slots, what if, nine tabs at once
pnpm drive pages                             # 21 pages in 8 widths from 320 to 1920, with axe
pnpm drive weight                            # what a phone has to load
```

The journeys start a server of their own and drive Chrome (`CHROME`). The server is the backend, cloned next to this folder and
built with `cargo build --release`, or the program that `BAQALA` points to. With a folder at the end they leave pictures there.
The last results:

- The server is killed while an order is being picked. Afterwards the order is still there, with the same code, and it is handed
  over before the promised time.
- No page is wider than the screen, and axe finds nothing in all 168 (WCAG 2.1, A and AA).
- The shop weighs 472 KB, of which 105 KB are code. On a phone with 4G and a quarter of the speed of this laptop somebody can put
  something into the basket after two seconds, and nothing jumps while it loads.

Nothing needs a mouse. `/` goes to the search from anywhere, what can be picked on the map or in the store plan can also be found
by its name, and whoever has asked their computer for less motion gets less.

## What lies where

```
src/live.ts    the line to the server, and the clock
src/office/    one file for every page of the office
src/street/    the shop, the picker and the rider
src/map/       the town, the ways, and where on them somebody is
src/ui/        charts, dialogs, icons, small parts
studio/        makes the pictures of the goods
scripts/       the journeys
test/          unit tests
```

## Where it ends

- It is a practice store. Nobody pays, nobody is delivered to, and everybody in it is made up.
- The map knows Karama, Bur Dubai and Oud Metha, and nothing beyond.
- The goods have Arabic names, too, but the pages speak English only.
- The studio needs Chrome with WebGPU and a graphics card. The finished pictures are in the repository.

The code is under [MIT](LICENSE). The map is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The letters
are [Vend Sans](https://fonts.google.com/specimen/Vend+Sans), and on the labels Gabarito and Zain, all under the Open Font
License.
