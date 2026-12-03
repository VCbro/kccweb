import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';

const NAV = [
  { to: '/', key: 'dashboard', icon: '📊', end: true },
  { to: '/locations', key: 'locations', icon: '🏗️' },
  { to: '/stock', key: 'stockReport', icon: '📦', stock: true },
  { to: '/workers', key: 'workers', short: 'workersShort', icon: '👷' },
  { to: '/transfers', key: 'transfers', short: 'transfersShort', icon: '🚚', stock: true },
  { to: '/receipts', key: 'receipts', short: 'receiptsShort', icon: '🧾' },
  { to: '/cash', key: 'cash', short: 'cashShort', icon: '💰' },
  { to: '/items', key: 'items', icon: '🧱', admin: true, stock: true },
  { to: '/reports', key: 'reports', icon: '📑' },
  { to: '/users', key: 'users', icon: '👥', super: true },
  { to: '/audit', key: 'audit', icon: '🛡️', super: true },
  { to: '/settings', key: 'settings', icon: '⚙️', super: true },
  { to: '/profile', key: 'profile', icon: '👤' },
];
const BOTTOM = ['/', '/workers', '/receipts', '/cash'];

export default function Layout() {
  const { user, can, logout } = useAuth();
  const { t, lang, setLang } = useI18n();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname]);

  const nav = NAV.filter((n) => (!n.admin || can.admin) && (!n.super || can.super) && (!n.stock || can.stock));

  return (
    <div className="shell">
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="brand">
          <span className="brand-mark" aria-hidden>▲</span>
          <span>{t('appName')}</span>
        </div>
        <nav>
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="nav-link">
              <span className="nav-ico" aria-hidden>{n.icon}</span>{t(n.key)}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-foot">
          <div className="who">
            <strong>{user.name}</strong>
            <span className="muted">{t(user.role)}</span>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={() => logout()}>{t('logout')}</button>
        </div>
      </aside>
      {open && <div className="scrim" onClick={() => setOpen(false)} />}

      <div className="main">
        <header className="topbar">
          <button className="icon-btn menu-btn" onClick={() => setOpen(true)} aria-label="Menu">☰</button>
          <span className="topbar-title">{t('appName')}</span>
          <div className="topbar-right">
            <div className="lang-toggle" role="group" aria-label="Language">
              <button className={lang === 'hi' ? 'on' : ''} onClick={() => setLang('hi')}>हिं</button>
              <button className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>EN</button>
            </div>
          </div>
        </header>
        <main className="content">
          <Outlet />
        </main>
      </div>

      <nav className="bottom-nav">
        {BOTTOM.map((p) => {
          const n = NAV.find((x) => x.to === p);
          return (
            <NavLink key={p} to={p} end={n.end} className="bn-link">
              <span aria-hidden>{n.icon}</span>
              <small>{t(n.short || n.key)}</small>
            </NavLink>
          );
        })}
        <button className="bn-link" onClick={() => setOpen(true)}><span aria-hidden>☰</span><small>{t('more')}</small></button>
      </nav>
    </div>
  );
}
