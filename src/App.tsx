import { AppProvider, useApp } from './store';
import { Nav } from './components';
import { Home } from './screens/Home';
import { Category } from './screens/Category';
import { Record } from './screens/Record';
import { Player } from './screens/Player';
import { Settings } from './screens/Settings';

function Router() {
  const { route } = useApp();
  switch (route.name) {
    case 'home':
      return <Home />;
    case 'category':
      return <Category key={route.id} id={route.id} />;
    case 'record':
      return <Record key={route.id} id={route.id} />;
    case 'player':
      return <Player />;
    case 'settings':
      return <Settings />;
  }
}

function Shell() {
  const { route } = useApp();
  return (
    <div className="app">
      <Router />
      {route.name !== 'record' && <Nav />}
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <Shell />
    </AppProvider>
  );
}
