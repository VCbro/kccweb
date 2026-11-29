import { lazy, Suspense, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useFetch } from '../lib/useFetch.js';
import { useAuth } from '../lib/auth.jsx';
import { useT } from '../lib/i18n.jsx';
import { money, qty, dateTime } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Stat, Empty } from '../components/ui.jsx';

const StockScene = lazy(() => import('../three/StockScene.jsx'));

export default function Dashboard() {
  const t = useT();
  const nav = useNavigate();
  const { user, can } = useAuth();
  const { data, error, loading } = useFetch('/dashboard');
  const [show3d, setShow3d] = useState(() => window.matchMedia('(min-width: 760px)').matches);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const { counts, cash, locations, incoming, recent } = data;
  const sites = locations.filter((l) => l.type === 'site');
  const godowns = locations.filter((l) => l.type === 'godown');

  return (
    <>
      <PageHead title={`${t('hello')}, ${user.name.split(' ')[0]} 🙏`} sub={t(user.role)}>
        <Link className="btn btn-primary" to="/receipts?new=1">{t('newReceipt')}</Link>
        <Link className="btn" to="/cash?new=expense">{t('addExpense')}</Link>
        {can.admin && <Link className="btn" to="/transfers?new=1">{t('newTransfer')}</Link>}
      </PageHead>

      <div className="stats">
        {can.admin && <Stat label={t('godowns')} value={godowns.length} onClick={() => nav('/locations')} />}
        <Stat label={t('sites')} value={sites.length} onClick={() => nav('/locations')} />
        <Stat label={t('inTransit')} value={counts.in_transit} tone={counts.in_transit ? 'warn' : ''} onClick={() => nav('/transfers?status=in_transit')} />
        <Stat label={t('pendingApprovals')} value={counts.pending_receipts + counts.pending_cash} tone={counts.pending_receipts + counts.pending_cash ? 'warn' : ''}
          onClick={() => nav(counts.pending_receipts ? '/receipts?status=pending' : '/cash?status=pending')} />
        <Stat label={t('totalReceived')} value={money(cash.received)} onClick={() => nav('/cash')} />
        <Stat label={t('totalSpent')} value={money(cash.spent)} onClick={() => nav('/cash')} />
        <Stat label={t('balance')} value={money(cash.received - cash.spent)} tone="ok" onClick={() => nav('/cash')} />
        <Stat label={t('spentToday')} value={money(cash.spent_today)} />
      </div>

      {incoming.length > 0 && (
        <div className="card card-warn">
          <h3>🚚 {t('incoming')}</h3>
          <ul className="plain">
            {incoming.map((x) => (
              <li key={x.id}>
                <Link to={`/transfers?open=${x.id}`}>#{x.id}</Link> {x.from_name} → <b>{x.to_name}</b> · {x.lines} {t('items').split(' ')[0].toLowerCase()} · {dateTime(x.sent_at)}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <h3>🧊 {t('view3d')}</h3>
          <button className="btn btn-sm" onClick={() => setShow3d(!show3d)}>{show3d ? t('close') : t('show')}</button>
        </div>
        {show3d && (locations.length ? (
          <>
            <p className="tiny muted">{t('view3dHint')}</p>
            <Suspense fallback={<Loading />}><StockScene locations={locations} onOpen={(id) => nav('/locations/' + id)} /></Suspense>
          </>
        ) : <Empty />)}
      </div>

      <div className="grid-2">
        <div className="card">
          <h3>{t('locations')}</h3>
          <div className="loc-list">
            {locations.map((l) => (
              <Link key={l.id} to={`/locations/${l.id}`} className="loc-row">
                <span>{l.type === 'godown' ? '🏬' : '🏗️'} <b>{l.name}</b></span>
                <span className="muted">{l.item_count} · {qty(l.total_qty)}</span>
              </Link>
            ))}
            {!locations.length && <Empty />}
          </div>
        </div>
        <div className="card">
          <h3>{t('recentActivity')}</h3>
          <ul className="activity">
            {recent.map((m, i) => (
              <li key={i}>
                <span className={m.change > 0 ? 'pos' : 'neg'}>{m.change > 0 ? '+' : ''}{qty(m.change)} {m.unit}</span>
                <span>{m.item_name} <span className="muted">@ {m.location_name}</span></span>
                <span className="tiny muted">{t(m.reason)} · {m.user_name} · {dateTime(m.created_at)}</span>
              </li>
            ))}
            {!recent.length && <Empty />}
          </ul>
        </div>
      </div>
    </>
  );
}
