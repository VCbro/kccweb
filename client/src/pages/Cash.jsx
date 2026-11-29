import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, qs, fileUrl } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useAuth } from '../lib/auth.jsx';
import { useT, useI18n } from '../lib/i18n.jsx';
import { money, date, today } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Badge, Empty, Modal, Field, useAction } from '../components/ui.jsx';
import LocationSelect from '../components/LocationSelect.jsx';
import PhotoInput from '../components/PhotoInput.jsx';

const CAT_HI = { labour: 'मज़दूरी', food: 'खाना / चाय', transport: 'गाड़ी भाड़ा', diesel: 'डीज़ल / पेट्रोल', material: 'छोटा माल', repair: 'रिपेयर', rent: 'किराया', electricity: 'बिजली', water: 'पानी', misc: 'अन्य' };
const CAT_EN = { labour: 'Labour', food: 'Food / Tea', transport: 'Transport', diesel: 'Diesel / Petrol', material: 'Small material', repair: 'Repair', rent: 'Rent', electricity: 'Electricity', water: 'Water', misc: 'Other' };

function EntryForm({ initial, kind, onClose, onSaved }) {
  const t = useT();
  const { lang } = useI18n();
  const { can, user } = useAuth();
  const { data: locations } = useFetch('/locations');
  const { data: users } = useFetch(can.admin ? '/users' : null);
  const [f, setF] = useState(initial || { kind, location_id: '', person_id: '', amount: '', entry_date: today(), category: kind === 'expense' ? 'labour' : '', description: '', bill_no: '', mode: 'cash', file_ids: [] });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const sites = useMemo(() => (locations || []).filter((l) => l.type === 'site'), [locations]);
  useEffect(() => { if (sites.length === 1) setF((x) => (x.location_id ? x : { ...x, location_id: sites[0].id })); }, [sites]);
  const incharges = (users || []).filter((u) => u.role === 'site_incharge' && (!f.location_id || u.sites.some((s) => s.id === Number(f.location_id))));
  const cats = lang === 'hi' ? CAT_HI : CAT_EN;

  const submit = async (e) => {
    e.preventDefault();
    const body = {
      location_id: Number(f.location_id), kind: f.kind, amount: Number(f.amount), entry_date: f.entry_date,
      person_id: can.admin && f.person_id ? Number(f.person_id) : undefined,
      category: f.kind === 'expense' ? f.category : null, description: f.description || null, bill_no: f.bill_no || null,
      mode: f.mode || null, file_id: f.file_ids?.[0] || null,
    };
    const ok = await run(() => (initial?.id ? api.put('/cash/' + initial.id, body) : api.post('/cash', body)));
    if (ok) { onSaved(); onClose(); }
  };

  return (
    <Modal title={f.kind === 'expense' ? '💸 ' + t('expense') : '💰 ' + t('moneyReceived')} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="seg">
          <button type="button" className={f.kind === 'received' ? 'on pos-bg' : ''} onClick={() => setF({ ...f, kind: 'received' })}>⬇️ {t('moneyReceived')}</button>
          <button type="button" className={f.kind === 'expense' ? 'on neg-bg' : ''} onClick={() => setF({ ...f, kind: 'expense', category: f.category || 'labour' })}>⬆️ {t('expense')}</button>
        </div>
        <Field label={t('site')}><LocationSelect locations={sites} value={f.location_id} onChange={(v) => setF({ ...f, location_id: v, person_id: '' })} /></Field>
        {can.admin && (
          <Field label={t('person')} hint={f.kind === 'received' ? (lang === 'hi' ? 'किसे पैसा दिया' : 'Who got the money') : ''}>
            <select value={f.person_id || ''} onChange={set('person_id')} required>
              <option value="">—</option>
              {incharges.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              <option value={user.id}>{user.name} ({t(user.role)})</option>
            </select>
          </Field>
        )}
        <div className="grid-2">
          <Field label={t('amount') + ' ₹'}><input type="number" inputMode="decimal" min="1" step="any" value={f.amount} onChange={set('amount')} required className="big-input" /></Field>
          <Field label={t('date')}><input type="date" value={f.entry_date} max={today()} onChange={set('entry_date')} required /></Field>
        </div>
        {f.kind === 'expense' && (
          <Field label={t('category')}>
            <div className="chips">
              {Object.entries(cats).map(([k, v]) => <button type="button" key={k} className={f.category === k ? 'on' : ''} onClick={() => setF({ ...f, category: k })}>{v}</button>)}
            </div>
          </Field>
        )}
        <Field label={t('description')}><input value={f.description || ''} onChange={set('description')} maxLength={500} placeholder={f.kind === 'expense' ? (lang === 'hi' ? 'जैसे: 6 मज़दूर, 1 दिन' : 'e.g. 6 labourers, 1 day') : ''} /></Field>
        <div className="grid-2">
          <Field label={t('mode')}>
            <select value={f.mode || ''} onChange={set('mode')}>{['cash', 'upi', 'bank', 'cheque'].map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}</select>
          </Field>
          <Field label={t('billNo')}><input value={f.bill_no || ''} onChange={set('bill_no')} /></Field>
        </div>
        <Field label={t('photos')}><PhotoInput value={f.file_ids} onChange={(file_ids) => setF({ ...f, file_ids })} locationId={f.location_id} single max={1} /></Field>
        <p className="tiny muted">{can.admin ? t('autoApproved') : t('needsApproval')}</p>
        <button className="btn btn-primary btn-block" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  );
}

export default function Cash() {
  const t = useT();
  const { lang } = useI18n();
  const { can, user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const filt = { location_id: sp.get('location') || '', status: sp.get('status') || '', kind: sp.get('kind') || '', from: sp.get('from') || '', to: sp.get('to') || '', person_id: sp.get('person') || '' };
  const list = useFetch('/cash' + qs(filt));
  const summary = useFetch('/cash/summary' + qs({ location_id: filt.location_id, from: filt.from, to: filt.to, person_id: filt.person_id }));
  const { data: locations } = useFetch('/locations');
  const [form, setForm] = useState(sp.get('new') ? { kind: sp.get('new') === 'received' ? 'received' : 'expense' } : null);
  const [run, busy] = useAction();
  const setFilter = (k, v) => { v ? sp.set(k, v) : sp.delete(k); setSp(sp); };
  const reload = () => { list.reload(); summary.reload(); };
  const cats = lang === 'hi' ? CAT_HI : CAT_EN;
  const pending = (list.data || []).filter((e) => e.status === 'pending');
  const totals = (summary.data || []).reduce((a, s) => ({ r: a.r + s.received, s: a.s + s.spent }), { r: 0, s: 0 });

  const act = async (fn) => { if (await run(fn)) reload(); };
  const canEdit = (e) => can.super || (e.status !== 'approved' && (can.admin || e.created_by === user.id));
  const canDelete = (e) => can.super || (e.status !== 'approved' && e.created_by === user.id);

  return (
    <>
      <PageHead title={t('cash')}>
        <button className="btn btn-primary" onClick={() => setForm({ kind: 'expense' })}>{t('addExpense')}</button>
        <button className="btn" onClick={() => setForm({ kind: 'received' })}>{t('addReceived')}</button>
      </PageHead>

      <div className="filters">
        {locations && locations.length > 1 && <LocationSelect locations={locations.filter((l) => l.type === 'site')} value={filt.location_id} onChange={(v) => setFilter('location', v)} required={false} allowAll />}
        <select value={filt.kind} onChange={(e) => setFilter('kind', e.target.value)}>
          <option value="">{t('all')}</option><option value="received">{t('moneyReceived')}</option><option value="expense">{t('expense')}</option>
        </select>
        <select value={filt.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">{t('status')}: {t('all')}</option>{['pending', 'approved', 'rejected'].map((s) => <option key={s} value={s}>{t(s)}</option>)}
        </select>
        <input type="date" value={filt.from} onChange={(e) => setFilter('from', e.target.value)} aria-label={t('fromDate')} />
        <input type="date" value={filt.to} onChange={(e) => setFilter('to', e.target.value)} aria-label={t('toDate')} />
      </div>

      <div className="stats">
        <div className="stat stat-ok"><span className="stat-value">{money(totals.r)}</span><span className="stat-label">{t('totalReceived')}</span></div>
        <div className="stat stat-bad"><span className="stat-value">{money(totals.s)}</span><span className="stat-label">{t('totalSpent')}</span></div>
        <div className="stat"><span className="stat-value">{money(totals.r - totals.s)}</span><span className="stat-label">{t('balance')}</span></div>
      </div>

      {summary.data?.length > 0 && (
        <div className="card table-scroll">
          <h3>👷 {t('person')} / {t('site')}</h3>
          <table className="table">
            <thead><tr><th>{t('site')}</th><th>{t('person')}</th><th className="num">{t('totalReceived')}</th><th className="num">{t('totalSpent')}</th><th className="num">{t('balance')}</th></tr></thead>
            <tbody>
              {summary.data.map((s) => (
                <tr key={s.location_id + '-' + s.person_id} className="clickable" onClick={() => { sp.set('location', s.location_id); sp.set('person', s.person_id); setSp(sp); }}>
                  <td>{s.location_name}</td>
                  <td>{s.person_name} {s.pending > 0 && <span className="badge badge-pending">{s.pending}</span>}</td>
                  <td className="num pos">{money(s.received)}</td>
                  <td className="num neg">{money(s.spent)}</td>
                  <td className="num"><b>{money(s.balance)}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
          {filt.person_id && <button className="link-btn" onClick={() => { sp.delete('person'); setSp(sp); }}>✕ {t('person')}</button>}
        </div>
      )}

      {can.admin && pending.length > 0 && (
        <div className="card card-warn row between wrap">
          <span>⏳ {pending.length} {t('pendingApprovals')}</span>
          <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => window.confirm(t('sure')) && act(() => api.post('/cash/approve-bulk', { ids: pending.map((e) => e.id) }))}>✅ {t('approve')} ({pending.length})</button>
        </div>
      )}

      {list.loading && !list.data ? <Loading /> : list.error ? <ErrorBox error={list.error} /> : (
        <div className="list">
          {list.data.map((e) => (
            <div key={e.id} className={`list-row static ${e.status === 'pending' ? 'hl' : ''}`}>
              <div className={`amt ${e.kind === 'received' ? 'pos' : 'neg'}`}>{e.kind === 'received' ? '+' : '−'}{money(e.amount)}</div>
              <div className="lr-main">
                <b>{e.kind === 'received' ? t('moneyReceived') : cats[e.category] || e.category || t('expense')}</b>
                <span className="tiny muted">{[e.description, e.location_name, e.person_name, e.mode?.toUpperCase(), e.bill_no && '#' + e.bill_no].filter(Boolean).join(' · ')}</span>
                {e.reject_reason && <span className="tiny neg">{e.reject_reason}</span>}
              </div>
              <div className="lr-side">
                <Badge status={e.status} />
                <span className="tiny muted">{date(e.entry_date)}</span>
                <span className="row gap-sm">
                  {e.file_id && <a className="link-btn" href={fileUrl(e.file_id)} target="_blank" rel="noreferrer">📎</a>}
                  {can.admin && e.status === 'pending' && <>
                    <button className="link-btn" disabled={busy} onClick={() => act(() => api.post(`/cash/${e.id}/approve`))}>✅</button>
                    <button className="link-btn danger" disabled={busy} onClick={() => { const reason = window.prompt(t('reason')); if (reason) act(() => api.post(`/cash/${e.id}/reject`, { reason })); }}>✕</button>
                  </>}
                  {canEdit(e) && <button className="link-btn" onClick={() => setForm({ ...e, file_ids: e.file_id ? [e.file_id] : [] })}>✏️</button>}
                  {canDelete(e) && <button className="link-btn danger" onClick={() => window.confirm(t('sure')) && act(() => api.del('/cash/' + e.id))}>🗑️</button>}
                </span>
              </div>
            </div>
          ))}
          {!list.data.length && <Empty />}
        </div>
      )}
      {form && <EntryForm initial={form.id ? form : null} kind={form.kind} onClose={() => { setForm(null); sp.delete('new'); setSp(sp, { replace: true }); }} onSaved={reload} />}
    </>
  );
}
