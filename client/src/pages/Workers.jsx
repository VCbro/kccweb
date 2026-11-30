import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useAuth } from '../lib/auth.jsx';
import { useT, useI18n } from '../lib/i18n.jsx';
import { money, date, today } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Empty, Modal, Field, useAction, Badge } from '../components/ui.jsx';
import LocationSelect from '../components/LocationSelect.jsx';

const STATUSES = ['P', 'H', 'A', 'L', 'O'];
const SHORT_HI = { P: 'हा', H: '½', A: 'ग', L: 'र', O: 'छु' };
const SHORT_EN = { P: 'P', H: '½', A: 'A', L: 'L', O: 'O' };
const monthOf = (d) => d.slice(0, 7);
const daysIn = (m) => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)), 0).getDate();
const monthName = (m, lang) => new Date(m + '-01T00:00:00').toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', { month: 'long', year: 'numeric' });

function count(marks, workerId) {
  const c = { P: 0, H: 0, A: 0, L: 0, O: 0 };
  for (const m of marks) if (m.worker_id === workerId) c[m.status]++;
  return { ...c, days: c.P + c.H / 2 };
}

/* ---------- daily hazri ---------- */
function Daily({ locationId, workers, onLedger }) {
  const t = useT();
  const { lang } = useI18n();
  const [day, setDay] = useState(today());
  const reg = useFetch(`/workers/attendance${qs({ location_id: locationId, month: monthOf(day) })}`);
  const [marks, setMarks] = useState({});
  const [dirty, setDirty] = useState(false);
  const [run, busy] = useAction();
  const active = workers.filter((w) => w.active);

  useEffect(() => {
    if (!reg.data) return;
    setMarks(Object.fromEntries(reg.data.marks.filter((m) => m.day === day).map((m) => [m.worker_id, m.status])));
    setDirty(false);
  }, [reg.data, day]);

  const set = (id, s) => { setMarks({ ...marks, [id]: marks[id] === s ? undefined : s }); setDirty(true); };
  const allPresent = () => { setMarks(Object.fromEntries(active.map((w) => [w.id, marks[w.id] || 'P']))); setDirty(true); };
  const save = async () => {
    const entries = active.map((w) => ({ worker_id: w.id, status: marks[w.id] || null }));
    if (await run(() => api.post('/workers/attendance', { location_id: locationId, day, entries }))) { setDirty(false); reg.reload(); }
  };
  const marked = active.filter((w) => marks[w.id]).length;
  const tally = STATUSES.map((s) => [s, active.filter((w) => marks[w.id] === s).length]).filter(([, n]) => n);

  if (!active.length) return <Empty>{lang === 'hi' ? 'पहले "वर्कर लिस्ट" में वर्कर जोड़ें' : 'Add workers in "Worker list" first'}</Empty>;
  return (
    <div className="card">
      <div className="row gap wrap between">
        <input type="date" value={day} max={today()} onChange={(e) => e.target.value && setDay(e.target.value)} style={{ width: 'auto' }} />
        <button className="btn btn-sm" onClick={allPresent}>✅ {t('markAll')}</button>
      </div>
      <p className="tiny muted">{marked}/{active.length} · {tally.map(([s, n]) => `${t(s)} ${n}`).join(' · ')}</p>
      {reg.loading && !reg.data ? <Loading /> : (
        <div className="att-list">
          {active.map((w) => (
            <div key={w.id} className="att-row">
              <button className="link-btn att-name" onClick={() => onLedger(w.id)}>{w.name}<span className="tiny muted"> {w.trade}</span></button>
              <div className="att-btns">
                {STATUSES.map((s) => (
                  <button key={s} type="button" className={`att-b att-${s} ${marks[w.id] === s ? 'on' : ''}`} onClick={() => set(w.id, s)} title={t(s)}>
                    {(lang === 'hi' ? SHORT_HI : SHORT_EN)[s]}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="tiny muted legend">{STATUSES.map((s) => `${(lang === 'hi' ? SHORT_HI : SHORT_EN)[s]} = ${t(s)}`).join(' · ')}</p>
      <button className="btn btn-primary btn-block" onClick={save} disabled={busy || !dirty}>💾 {t('saveAttendance')} — {date(day)}</button>
    </div>
  );
}

/* ---------- month register ---------- */
function Register({ locationId, onLedger }) {
  const t = useT();
  const { lang } = useI18n();
  const [month, setMonth] = useState(monthOf(today()));
  const { data, loading, error } = useFetch(`/workers/attendance${qs({ location_id: locationId, month })}`);
  const n = daysIn(month);
  const grid = useMemo(() => {
    const g = {};
    for (const m of data?.marks || []) g[m.worker_id + ':' + Number(m.day.slice(8))] = m.status;
    return g;
  }, [data]);
  const short = lang === 'hi' ? SHORT_HI : SHORT_EN;
  return (
    <div className="card table-scroll">
      <div className="row gap wrap">
        <input type="month" value={month} max={monthOf(today())} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ width: 'auto' }} />
        <b>{monthName(month, lang)}</b>
      </div>
      {loading && !data ? <Loading /> : error ? <ErrorBox error={error} /> : (
        <table className="table register">
          <thead>
            <tr>
              <th className="sticky">{t('worker')}</th>
              {Array.from({ length: n }, (_, i) => <th key={i} className="d">{i + 1}</th>)}
              {STATUSES.map((s) => <th key={s} className={`num att-${s}-t`} title={t(s)}>{short[s]}</th>)}
              <th className="num">{t('paidDays')}</th>
            </tr>
          </thead>
          <tbody>
            {data.workers.map((w) => {
              const c = count(data.marks, w.id);
              return (
                <tr key={w.id}>
                  <td className="sticky"><button className="link-btn" onClick={() => onLedger(w.id)}>{w.name}</button></td>
                  {Array.from({ length: n }, (_, i) => {
                    const s = grid[w.id + ':' + (i + 1)];
                    return <td key={i} className={`d ${s ? 'att-' + s + '-c' : ''}`}>{s ? short[s] : ''}</td>;
                  })}
                  {STATUSES.map((s) => <td key={s} className="num">{c[s] || ''}</td>)}
                  <td className="num"><b>{c.days}</b></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {data && !data.workers.length && <Empty />}
    </div>
  );
}

/* ---------- workers list + add/edit ---------- */
function WorkerForm({ initial, locationId, onClose, onSaved }) {
  const t = useT();
  const { can } = useAuth();
  const [f, setF] = useState(initial || { name: '', phone: '', trade: '', daily_rate: '', active: true });
  const [run, busy] = useAction();
  const submit = async (e) => {
    e.preventDefault();
    const body = { name: f.name, phone: f.phone || null, trade: f.trade || null, active: f.active,
      ...(can.admin ? { daily_rate: f.daily_rate === '' || f.daily_rate == null ? null : Number(f.daily_rate) } : {}) };
    const ok = await run(() => (initial ? api.put('/workers/' + initial.id, body) : api.post('/workers', { ...body, location_id: locationId })));
    if (ok) { onSaved(); onClose(); }
  };
  return (
    <Modal title={initial ? t('edit') : t('newWorker')} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Field label={t('name')}><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={80} autoFocus /></Field>
        <Field label={t('trade')}>
          <input list="trades" value={f.trade || ''} onChange={(e) => setF({ ...f, trade: e.target.value })} maxLength={40} />
          <datalist id="trades">{['Mistri', 'Mazdoor', 'Helper', 'Carpenter', 'Bar bender', 'Painter', 'Plumber', 'Electrician', 'Watchman', 'Operator'].map((x) => <option key={x} value={x} />)}</datalist>
        </Field>
        <Field label={t('phone')}><input type="tel" value={f.phone || ''} onChange={(e) => setF({ ...f, phone: e.target.value })} maxLength={20} /></Field>
        {can.admin && <Field label={t('dailyRate')} hint={t('dailyRateHint')}><input type="number" min="0" step="any" value={f.daily_rate ?? ''} onChange={(e) => setF({ ...f, daily_rate: e.target.value })} /></Field>}
        {initial && <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('active')}</label>}
        <button className="btn btn-primary" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  );
}

function WorkerList({ workers, locationId, reload, onLedger }) {
  const t = useT();
  const { can } = useAuth();
  const [form, setForm] = useState(null);
  return (
    <>
      <div className="row gap"><button className="btn btn-primary" onClick={() => setForm({})}>{t('newWorker')}</button></div>
      <div className="list" style={{ marginTop: 12 }}>
        {workers.map((w) => (
          <div key={w.id} className={`list-row static ${w.active ? '' : 'muted'}`}>
            <div className="lr-main">
              <b>{w.name} {!w.active && <Badge status="closed" />}</b>
              <span className="tiny muted">{[w.trade, w.phone, can.admin && w.daily_rate != null && `${money(w.daily_rate)}/day`].filter(Boolean).join(' · ')}</span>
            </div>
            <div className="lr-side">
              <span className="tiny">{t('totalUpad')}: <b>{money(w.total_upad)}</b></span>
              <span className="row gap-sm">
                <button className="btn btn-sm" onClick={() => onLedger(w.id)}>📒 {t('ledgerOf')}</button>
                <button className="btn btn-sm btn-ghost" onClick={() => setForm(w)}>{t('edit')}</button>
              </span>
            </div>
          </div>
        ))}
        {!workers.length && <Empty />}
      </div>
      {form && <WorkerForm initial={form.id ? form : null} locationId={locationId} onClose={() => setForm(null)} onSaved={reload} />}
    </>
  );
}

/* ---------- worker ledger ---------- */
export function WorkerLedger({ id, onClose }) {
  const t = useT();
  const { lang } = useI18n();
  const { can } = useAuth();
  const { data, error } = useFetch('/workers/' + id + '/ledger');
  if (error) return <Modal title={t('ledgerOf')} onClose={onClose}><ErrorBox error={error} /></Modal>;
  if (!data) return <Modal title={t('ledgerOf')} onClose={onClose}><Loading /></Modal>;
  const { worker: w, months, upad, totals } = data;
  return (
    <Modal title={`📒 ${w.name}`} onClose={onClose} wide footer={<button className="btn btn-ghost" onClick={() => window.print()}>🖨️ {t('print')}</button>}>
      <div className="print-area">
        <div className="print-title">BuildStock — {t('ledgerOf')}: {w.name} ({w.location_name})</div>
        <p className="muted">{[w.trade, w.phone, w.location_name].filter(Boolean).join(' · ')}{can.admin && w.daily_rate != null && ` · ${money(w.daily_rate)}/day`}</p>
        <div className="stats">
          <div className="stat"><span className="stat-value">{totals.days}</span><span className="stat-label">{t('paidDays')}</span></div>
          <div className="stat stat-bad"><span className="stat-value">{money(totals.upad)}</span><span className="stat-label">{t('totalUpad')}</span></div>
          {can.admin && totals.earned != null && <>
            <div className="stat"><span className="stat-value">{money(totals.earned)}</span><span className="stat-label">{t('earned')}</span></div>
            <div className={`stat ${totals.balance < 0 ? 'stat-bad' : 'stat-ok'}`}><span className="stat-value">{money(totals.balance)}</span><span className="stat-label">{t('payable')}</span></div>
          </>}
        </div>
        <h3>🗓️ {t('workersShort')}</h3>
        <table className="table">
          <thead><tr><th>{t('month')}</th>{STATUSES.map((s) => <th key={s} className="num">{t(s)}</th>)}<th className="num">{t('paidDays')}</th>{can.admin && <th className="num">{t('earned')}</th>}</tr></thead>
          <tbody>
            {months.map((m) => (
              <tr key={m.month}>
                <td>{monthName(m.month, lang)}</td>
                <td className="num">{m.present}</td><td className="num">{m.half}</td><td className="num">{m.absent}</td><td className="num">{m.leave}</td><td className="num">{m.off}</td>
                <td className="num"><b>{m.present + m.half / 2}</b></td>
                {can.admin && <td className="num">{m.earned != null ? money(m.earned) : ''}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        {!months.length && <Empty />}
        <h3>💸 {t('upad')}</h3>
        <table className="table">
          <thead><tr><th>{t('date')}</th><th>{t('description')}</th><th>{t('person')}</th><th className="num">{t('amount')}</th></tr></thead>
          <tbody>
            {upad.map((u) => (
              <tr key={u.id}><td>{date(u.entry_date)}</td><td>{u.description} {u.status === 'pending' && <Badge status="pending" />}</td><td className="tiny">{u.given_by}</td><td className="num">{money(u.amount)}</td></tr>
            ))}
          </tbody>
        </table>
        {!upad.length && <Empty />}
      </div>
    </Modal>
  );
}

export default function Workers() {
  const t = useT();
  const [sp, setSp] = useSearchParams();
  const { data: locations } = useFetch('/locations');
  const sites = (locations || []).filter((l) => l.type === 'site' && l.status !== 'closed');
  const locationId = Number(sp.get('location')) || (sites.length === 1 ? sites[0].id : '');
  const [tab, setTab] = useState('daily');
  const workers = useFetch(locationId ? `/workers?location_id=${locationId}` : null);
  const [ledger, setLedger] = useState(null);

  return (
    <>
      <PageHead title={'👷 ' + t('workers')}>
        {sites.length > 1 && <LocationSelect locations={sites} value={locationId} onChange={(v) => { v ? sp.set('location', v) : sp.delete('location'); setSp(sp); }} />}
      </PageHead>
      {!locations ? <Loading /> : !locationId ? <Empty>{t('selectLocation')}</Empty> : (
        <>
          <div className="tabs">
            {[['daily', t('todayAttendance')], ['register', t('monthRegister')], ['list', t('workerList')]].map(([k, label]) => (
              <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
            ))}
          </div>
          {workers.loading && !workers.data ? <Loading /> : workers.error ? <ErrorBox error={workers.error} /> : (
            <>
              {tab === 'daily' && <Daily key={locationId} locationId={locationId} workers={workers.data} onLedger={setLedger} />}
              {tab === 'register' && <Register key={locationId} locationId={locationId} onLedger={setLedger} />}
              {tab === 'list' && <WorkerList workers={workers.data} locationId={locationId} reload={workers.reload} onLedger={setLedger} />}
            </>
          )}
        </>
      )}
      {ledger && <WorkerLedger id={ledger} onClose={() => setLedger(null)} />}
    </>
  );
}
