import { useState, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { api, qs } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useAuth } from '../lib/auth.jsx';
import { useT, useI18n } from '../lib/i18n.jsx';
import { money, qty, date, dateTime, today } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Badge, Empty, Modal, Field, useAction } from '../components/ui.jsx';
import LinesEditor, { cleanLines } from '../components/LinesEditor.jsx';
import { LocationForm } from './Locations.jsx';

function AddStockModal({ loc, items, onClose, onSaved }) {
  const t = useT();
  const [lines, setLines] = useState([{ item_id: '', qty: '' }]);
  const [note, setNote] = useState('');
  const [run, busy] = useAction();
  const submit = async (e) => {
    e.preventDefault();
    const ok = await run(() => api.post('/stock/add', { location_id: loc.id, note: note || undefined, lines: cleanLines(lines) }));
    if (ok) { onSaved(); onClose(); }
  };
  return (
    <Modal title={`${t('addStock')} — ${loc.name}`} onClose={onClose} wide>
      <form className="form" onSubmit={submit}>
        <p className="tiny muted">{t('opening')}. {t('receipts')} → {t('newReceipt')}</p>
        <LinesEditor items={items} lines={lines} onChange={setLines} allowTyped={false} />
        <Field label={t('note')}><input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
        <button className="btn btn-primary" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  );
}

function AdjustModal({ loc, row, onClose, onSaved }) {
  const t = useT();
  const [n, setN] = useState(row.qty);
  const [note, setNote] = useState('');
  const [run, busy] = useAction();
  const submit = async (e) => {
    e.preventDefault();
    const ok = await run(() => api.post('/stock/adjust', { location_id: loc.id, item_id: row.item_id, new_qty: Number(n), note }));
    if (ok) { onSaved(); onClose(); }
  };
  return (
    <Modal title={`${t('adjustStock')} — ${row.name}`} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p>{t('available')}: <b>{qty(row.qty)} {row.unit}</b></p>
        <Field label={t('newQty')}><input type="number" min="0" step="any" value={n} onChange={(e) => setN(e.target.value)} required /></Field>
        <Field label={t('reason')}><input value={note} onChange={(e) => setNote(e.target.value)} required minLength={3} /></Field>
        <button className="btn btn-primary" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  );
}

function UsageModal({ loc, items, onClose, onSaved }) {
  const t = useT();
  const avail = useMemo(() => Object.fromEntries(loc.stock.map((s) => [s.item_id, s.qty])), [loc]);
  const [lines, setLines] = useState([{ item_id: '', qty: '' }]);
  const [f, setF] = useState({ usage_date: today(), note: '' });
  const [run, busy] = useAction();
  const submit = async (e) => {
    e.preventDefault();
    const ok = await run(() => api.post('/stock/usages', { location_id: loc.id, ...f, note: f.note || undefined, lines: cleanLines(lines) }));
    if (ok) { onSaved(); onClose(); }
  };
  return (
    <Modal title={`${t('addUsage')} — ${loc.name}`} onClose={onClose} wide>
      <form className="form" onSubmit={submit}>
        <Field label={t('date')}><input type="date" value={f.usage_date} max={today()} onChange={(e) => setF({ ...f, usage_date: e.target.value })} required /></Field>
        <LinesEditor items={items} lines={lines} onChange={setLines} available={avail} allowTyped={false} />
        <Field label={t('note')}><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="e.g. 2nd floor slab" /></Field>
        <button className="btn btn-primary" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  );
}

export default function LocationDetail() {
  const { id } = useParams();
  const t = useT();
  const { lang } = useI18n();
  const nav = useNavigate();
  const { can, user } = useAuth();
  const { data: loc, error, loading, reload } = useFetch('/locations/' + id);
  const { data: items } = useFetch('/items');
  const [tab, setTab] = useState(useAuth().can.stock ? 'stock' : 'closing');
  const [modal, setModal] = useState(null);
  const ledger = useFetch(tab === 'ledger' ? '/stock/movements' + qs({ location_id: id, limit: 300 }) : null);
  const usages = useFetch(tab === 'usage' ? '/stock/usages' + qs({ location_id: id }) : null);
  const [run] = useAction();
  const [catFilter, setCatFilter] = useState('');

  if (loading && !loc) return <Loading />;
  if (error) return <ErrorBox error={error} />;

  const isSite = loc.type === 'site';
  const open = loc.status !== 'closed';
  const done = () => { reload(); ledger.reload?.(); usages.reload?.(); };
  const setStatus = async (status) => {
    if (!window.confirm(t('sure'))) return;
    if (await run(() => api.post(`/locations/${loc.id}/status`, { status }))) reload();
  };
  const returnAll = () => nav('/transfers?new=1', {
    state: { from: loc.id, lines: loc.stock.map((s) => ({ item_id: s.item_id, qty: s.qty })) },
  });
  const cats = [...new Set(loc.stock.map((s) => s.category))];
  const stock = loc.stock.filter((s) => !catFilter || s.category === catFilter);
  const returnable = loc.stock.filter((s) => s.returnable);

  return (
    <>
      <PageHead title={`${isSite ? '🏗️' : '🏬'} ${loc.name}`} sub={[t(loc.type), loc.address, loc.start_date && date(loc.start_date)].filter(Boolean).join(' · ')}>
        <Badge status={loc.status} />
        {open && <Link className="btn btn-primary" to={`/receipts?new=1&location=${loc.id}`}>{t('newReceipt')}</Link>}
        {open && can.stock && <Link className="btn" to="/transfers?new=1" state={{ from: loc.id }}>{t('newTransfer')}</Link>}
        {open && isSite && can.stock && <button className="btn" onClick={() => setModal('usage')}>{t('addUsage')}</button>}
        {isSite && <Link className="btn" to={`/workers?location=${loc.id}`}>👷 {t('workersShort')}</Link>}
        {open && can.admin && can.stock && <button className="btn" onClick={() => setModal('add')}>{t('addStock')}</button>}
        {can.admin && <button className="btn btn-ghost" onClick={() => setModal('edit')}>{t('edit')}</button>}
      </PageHead>

      {isSite && (
        <div className="stats">
          {loc.cash.map((c) => (
            <div key={c.person_id} className="stat">
              <span className="stat-value">{money(c.received - c.spent)}</span>
              <span className="stat-label">👷 {c.name} — {t('totalReceived')} {money(c.received)} · {t('totalSpent')} {money(c.spent)}</span>
            </div>
          ))}
          <div className="stat"><span className="stat-value">{loc.incharges.map((u) => u.name).join(', ') || '—'}</span><span className="stat-label">{t('incharges')}</span></div>
        </div>
      )}

      <div className="tabs">
        {[...(can.stock ? ['stock', 'ledger'] : []), ...(isSite && can.stock ? ['usage'] : []), ...(isSite ? ['closing'] : [])].map((k) => (
          <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
            {{ stock: t('stockAtSite'), ledger: t('ledger'), usage: t('usage'), closing: can.stock ? t('returnList') : t('siteStatus') }[k]}
          </button>
        ))}
      </div>

      {tab === 'stock' && (
        <div className="card">
          {cats.length > 1 && (
            <div className="chips">
              <button className={!catFilter ? 'on' : ''} onClick={() => setCatFilter('')}>{t('all')}</button>
              {cats.map((c) => <button key={c} className={catFilter === c ? 'on' : ''} onClick={() => setCatFilter(c)}>{c}</button>)}
            </div>
          )}
          <table className="table">
            <thead><tr><th>{t('item')}</th><th>{t('category')}</th><th className="num">{t('qty')}</th>{can.super && <th />}</tr></thead>
            <tbody>
              {stock.map((s) => (
                <tr key={s.item_id}>
                  <td><b>{lang === 'hi' && s.name_hi ? s.name_hi : s.name}</b></td>
                  <td className="muted">{s.category}</td>
                  <td className="num"><b>{qty(s.qty)}</b> {s.unit}</td>
                  {can.super && <td><button className="link-btn" onClick={() => setModal({ adjust: s })}>{t('edit')}</button></td>}
                </tr>
              ))}
            </tbody>
          </table>
          {!stock.length && <Empty />}
        </div>
      )}

      {tab === 'ledger' && (
        <div className="card">
          {ledger.loading ? <Loading /> : (
            <table className="table">
              <thead><tr><th>{t('date')}</th><th>{t('item')}</th><th className="num">+/-</th><th className="num">{t('balance').split(' ')[0]}</th><th>{t('type')}</th><th>{t('note')}</th></tr></thead>
              <tbody>
                {ledger.data?.map((m) => (
                  <tr key={m.id}>
                    <td className="tiny">{dateTime(m.created_at)}</td>
                    <td>{m.item_name}</td>
                    <td className={`num ${m.change > 0 ? 'pos' : 'neg'}`}>{m.change > 0 ? '+' : ''}{qty(m.change)}</td>
                    <td className="num">{qty(m.balance)} {m.unit}</td>
                    <td>{t(m.reason)}</td>
                    <td className="tiny muted">{m.note} · {m.user_name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {ledger.data && !ledger.data.length && <Empty />}
        </div>
      )}

      {tab === 'usage' && (
        <div className="card">
          {usages.loading ? <Loading /> : (
            <table className="table">
              <thead><tr><th>{t('date')}</th><th>{t('item')}</th><th className="num">{t('qty')}</th><th>{t('note')}</th><th>{t('entryBy')}</th>{can.super && <th />}</tr></thead>
              <tbody>
                {usages.data?.map((u) => (
                  <tr key={u.id}>
                    <td>{date(u.usage_date)}</td><td>{u.item_name}</td><td className="num">{qty(u.qty)} {u.unit}</td>
                    <td className="muted">{u.note}</td><td>{u.created_by_name}</td>
                    {can.super && <td><button className="link-btn danger" onClick={async () => { if (window.confirm(t('sure')) && await run(() => api.del('/stock/usages/' + u.id))) done(); }}>{t('delete')}</button></td>}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {usages.data && !usages.data.length && <Empty />}
        </div>
      )}

      {tab === 'closing' && (
        <div className="card">
          {can.stock && <><p className="muted">{lang === 'hi'
            ? 'साइट बंद होने पर यह सारा माल गोडाउन वापस आना चाहिए। "वापस आने वाला" माल (शटरिंग, औज़ार, पंखे, गद्दे…) नीचे है।'
            : 'When the site finishes, this stock must come back to a godown. Returnable material (shuttering, tools, fans, mattresses…) is listed below.'}</p>
          <table className="table">
            <thead><tr><th>{t('item')}</th><th className="num">{t('qty')}</th><th>{t('type')}</th></tr></thead>
            <tbody>
              {loc.stock.map((s) => (
                <tr key={s.item_id} className={s.returnable ? '' : 'muted'}>
                  <td>{s.name}</td><td className="num"><b>{qty(s.qty)}</b> {s.unit}</td><td>{s.returnable ? '↩️ ' + t('returnable') : t('consumable')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!loc.stock.length && <Empty>✅ {lang === 'hi' ? 'साइट पर कोई स्टॉक नहीं बचा' : 'No stock left at site'}</Empty>}</>}
          <div className="row gap wrap">
            {can.stock && loc.stock.length > 0 && open && <button className="btn btn-primary" onClick={returnAll}>🚚 {t('returnAll')} ({returnable.length}/{loc.stock.length})</button>}
            {can.admin && loc.status === 'active' && <button className="btn" onClick={() => setStatus('closing')}>{t('markClosing')}</button>}
            {can.super && loc.status !== 'closed' && <button className="btn btn-danger" onClick={() => setStatus('closed')} disabled={can.stock && loc.stock.length > 0}>{t('closeSite')}</button>}
            {can.super && loc.status !== 'active' && <button className="btn btn-ghost" onClick={() => setStatus('active')}>{t('reopen')}</button>}
          </div>
          {user.role === 'site_incharge' && <p className="tiny muted">{t('closeSite')}: {t('super_admin')}</p>}
        </div>
      )}

      {modal === 'add' && items && <AddStockModal loc={loc} items={items} onClose={() => setModal(null)} onSaved={done} />}
      {modal === 'usage' && items && <UsageModal loc={loc} items={items} onClose={() => setModal(null)} onSaved={done} />}
      {modal === 'edit' && <LocationForm initial={loc} onClose={() => setModal(null)} onSaved={reload} />}
      {modal?.adjust && <AdjustModal loc={loc} row={modal.adjust} onClose={() => setModal(null)} onSaved={done} />}
    </>
  );
}
