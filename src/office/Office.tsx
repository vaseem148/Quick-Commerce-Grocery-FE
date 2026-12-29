import '../office.css';
import { type ComponentType, useEffect } from 'react';
import { Link, Route, Switch, useLocation } from 'wouter';
import { useLive } from '../live';
import { open } from '../ui/parts';
import { Icon, type IconName, Mark } from '../ui/Icon';
import { Menu } from '../ui/overlay';
import { Bar } from './Bar';
import { Buying } from './Buying';
import { Dispatch } from './Dispatch';
import { Home } from './Home';
import { Items } from './Items';
import { Orders } from './Orders';
import { Plan } from './Plan';
import { Receiving } from './Receiving';
import { Reports } from './Reports';
import { Slots } from './Slots';
import { Team } from './Team';
import { WhatIf } from './WhatIf';

type Page = [path: string, icon: IconName, name: string, page: ComponentType<{ id?: string }>];
const groups: [string, Page[]][] = [
  [
    'Today',
    [
      ['/', 'store', 'Home', Home],
      ['/orders', 'bag', 'Orders', Orders],
      ['/dispatch', 'arrow', 'Dispatch', Dispatch],
      ['/slots', 'clock', 'Delivery slots', Slots],
    ],
  ],
  [
    'Stock',
    [
      ['/items', 'box', 'Items', Items],
      ['/plan', 'plan', 'Store plan', Plan],
      ['/receiving', 'dock', 'Receiving', Receiving],
      ['/buying', 'list', 'Buying', Buying],
    ],
  ],
  [
    'Business',
    [
      ['/team', 'shifts', 'Team', Team],
      ['/reports', 'bars', 'Reports', Reports],
      ['/what-if', 'fork', 'What if', WhatIf],
    ],
  ],
];
const pages = groups.flatMap(([, list]) => list);
const faces = [
  ['/shop', 'basket', 'Customer shop'],
  ['/pick', 'scan', 'Picker’s phone'],
  ['/ride', 'phone', 'Rider’s phone'],
] as const;

function Count({ path }: { path: string }) {
  const count = useLive((live) => {
    if (path === '/orders') return [...live.orders.values()].filter(open).length;
    if (path === '/receiving') return live.buys.filter((buy) => buy.stage === 'arrived').length;
    if (path === '/') return live.summary.worries.length;
    return 0;
  });
  if (!count) return null;
  return <b className={path === '/orders' ? 'num' : 'num hot'}>{count}</b>;
}

export default function Office() {
  const [path] = useLocation();
  const here = pages.find(([to]) => (to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`)));
  useEffect(() => {
    document.title = here ? `${here[2]} · Baqala` : 'Baqala';
  }, [here]);
  return (
    <div className="office">
      <a className="skip" href="#page">
        Skip to the page
      </a>
      <nav className="side" aria-label="Pages">
        <Link href="/" className="brand">
          <Mark size={30} />
          <span>
            <b>Baqala</b> <small>Karama store</small>
          </span>
        </Link>
        {groups.map(([name, list]) => (
          <div key={name}>
            <p>{name}</p>
            {list.map(([to, icon, text]) => (
              <Link key={to} href={to} aria-current={here?.[0] === to ? 'page' : undefined}>
                <Icon name={icon} size={19} />
                <span>{text}</span>
                <Count path={to} />
              </Link>
            ))}
          </div>
        ))}
        <div className="faces">
          <p>Other screens</p>
          {faces.map(([to, icon, text]) => (
            <a key={to} href={to} target="_blank" rel="noreferrer">
              <Icon name={icon} size={19} />
              <span>{text}</span>
              <Icon name="out" size={15} />
            </a>
          ))}
        </div>
      </nav>
      <Bar />
      <main id="page" className="page" tabIndex={-1}>
        <Switch>
          {pages.map(([to, , , Page]) => (
            <Route key={to} path={to === '/' ? '/' : `${to}/:id?`}>
              {(params) => <Page id={(params as { id?: string }).id} />}
            </Route>
          ))}
          <Route>
            <div className="empty">
              <Icon name="search" size={32} width={1.2} />
              <h1>There is no such page</h1>
              <Link href="/" className="link">
                Back to the store
              </Link>
            </div>
          </Route>
        </Switch>
      </main>
      <nav className="below" aria-label="Pages">
        {[pages[0]!, pages[1]!, pages[2]!, pages[4]!].map(([to, icon, text]) => (
          <Link key={to} href={to} aria-current={here?.[0] === to ? 'page' : undefined}>
            <Icon name={icon} size={22} />
            {text}
          </Link>
        ))}
        <Menu
          className="more"
          end
          button={
            <>
              <Icon name="lines" size={22} />
              More
            </>
          }
        >
          {[...pages.slice(3, 4), ...pages.slice(5)].map(([to, icon, text]) => (
            <Link key={to} href={to} role="menuitem">
              <Icon name={icon} size={18} />
              {text}
            </Link>
          ))}
          <hr />
          {faces.map(([to, icon, text]) => (
            <a key={to} href={to} role="menuitem">
              <Icon name={icon} size={18} />
              {text}
            </a>
          ))}
        </Menu>
      </nav>
    </div>
  );
}
