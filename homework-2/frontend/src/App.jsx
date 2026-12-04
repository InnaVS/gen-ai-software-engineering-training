import { useEffect, useState } from 'react';
import { Link, Navigate, NavLink, Route, Routes } from 'react-router-dom';
import Icon from './components/Icon';
import { EmptyState } from './components/States';
import { api } from './lib/api';
import TicketList from './pages/TicketList';
import TicketDetail from './pages/TicketDetail';
import TicketForm from './pages/TicketForm';
import ImportPage from './pages/ImportPage';

/** Polls /health so users see at a glance when the backend is down. */
function ApiStatus() {
  const [online, setOnline] = useState(null);
  useEffect(() => {
    let cancelled = false;
    const check = () => api.health()
      .then(() => !cancelled && setOnline(true))
      .catch(() => !cancelled && setOnline(false));
    check();
    const timer = setInterval(check, 15000);
    return () => { cancelled = true; clearInterval(timer); };
  }, []);

  const state = online === null ? 'checking' : online ? 'online' : 'offline';
  const text = { checking: 'Connecting…', online: 'API online', offline: 'API offline' }[state];
  return (
    <span className={`api-status api-${state}`} role="status" title={online === false ? 'Start the backend: cd backend && npm start' : undefined}>
      <span className="api-dot" aria-hidden="true" />
      <span className="api-text">{text}</span>
    </span>
  );
}

export default function App() {
  return (
    <>
      <a className="skip-link" href="#main">Skip to content</a>
      <header className="app-header">
        <div className="container header-inner">
          <Link to="/tickets" className="brand" aria-label="Support Desk home">
            <span className="brand-mark"><Icon name="headset" size={18} /></span>
            <span className="brand-name">Support Desk</span>
          </Link>
          <nav className="main-nav" aria-label="Main">
            <NavLink to="/tickets"><Icon name="list" size={16} /><span>Tickets</span></NavLink>
            <NavLink to="/import"><Icon name="upload" size={16} /><span>Import</span></NavLink>
          </nav>
          <div className="header-actions">
            <ApiStatus />
            <Link to="/tickets/new" className="btn btn-primary">
              <Icon name="plus" size={16} /><span className="hide-sm">New ticket</span>
            </Link>
          </div>
        </div>
      </header>

      <main id="main" className="container main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Navigate to="/tickets" replace />} />
          <Route path="/tickets" element={<TicketList />} />
          <Route path="/tickets/new" element={<TicketForm />} />
          <Route path="/tickets/:id" element={<TicketDetail />} />
          <Route path="/tickets/:id/edit" element={<TicketForm />} />
          <Route path="/import" element={<ImportPage />} />
          <Route
            path="*"
            element={(
              <EmptyState icon="alert" title="Page not found" actions={<Link className="btn btn-secondary" to="/tickets">Back to tickets</Link>}>
                The page you are looking for does not exist.
              </EmptyState>
            )}
          />
        </Routes>
      </main>
    </>
  );
}
