import '@fontsource-variable/vend-sans/wght.css';
import './base.css';
import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Route, Switch } from 'wouter';
import { begin } from './live';
import { Icon } from './ui/Icon';
import { Loading } from './ui/parts';
import { Toasts } from './ui/overlay';

const parts = {
  shop: () => import('./street/Shop'),
  pick: () => import('./street/Pick'),
  ride: () => import('./street/Ride'),
  office: () => import('./office/Office'),
};
const [Shop, Pick, Ride, Office] = [lazy(parts.shop), lazy(parts.pick), lazy(parts.ride), lazy(parts.office)];
// The page comes while the store is being opened, and not only afterwards.
const first = location.pathname.split('/')[1] as keyof typeof parts;
void (parts[first] ?? parts.office)();

function App() {
  const [state, setState] = useState<'opening' | 'open' | string>('opening');
  const [again, setAgain] = useState(0);
  useEffect(() => {
    begin().then(
      () => setState('open'),
      (trouble: Error) => setState(trouble.message),
    );
  }, [again]);
  if (state === 'opening') return <Loading />;
  if (state !== 'open')
    return (
      <div className="empty" style={{ height: '100%', alignContent: 'center' }}>
        <Icon name="warning" size={32} width={1.2} />
        <b>The store cannot be opened</b>
        <p>{state}</p>
        <button
          type="button"
          className="btn main"
          style={{ marginTop: 10 }}
          onClick={() => (setState('opening'), setAgain(again + 1))}
        >
          Try again
        </button>
      </div>
    );
  return (
    <Suspense fallback={<Loading />}>
      <Switch>
        <Route path="/shop/*?">
          <Shop />
        </Route>
        <Route path="/pick">
          <Pick />
        </Route>
        <Route path="/ride">
          <Ride />
        </Route>
        <Route>
          <Office />
        </Route>
      </Switch>
      <Toasts />
    </Suspense>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
