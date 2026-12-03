import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useAuth } from '../lib/auth.jsx';
import { useT } from '../lib/i18n.jsx';
import { money, qty, date, dateTime, today } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Badge, Empty, Modal, Field, useAction } from '../components/ui.jsx';
import LinesEditor, { cleanLines, emptyLine } from '../components/LinesEditor.jsx';
import LocationSelect from '../components/LocationSelect.jsx';

/** Invoice first (no., date, company, amount). Stock lines only for new material that stays with us. */
function ReceiptForm({ initial, defaultLocation, onClose, onSaved }) {
  const t = useT();
  const { can } = useAuth();
  const { data: locations } = useFetch('/locations');
  const { data: items } = useFetch('/items');
  const [f, setF] = useState(() => initial ? {
    ...initial, amount: initial.amount ?? '', lines: initial.lines.map((l) => ({ item_id: l.item_id, qty: l.qty, rate: l.rate ?? '' })),
  } : { location_id: defaultLocation || '', receipt_date: today(), bill_no: '', supplier: '', vehicle_no: '', amount: '', note: '', lines: [] });
  const [withStock, setWithStock] = useState(Boolean(initial?.lines?.length));
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (locations?.length === 1) setF((x) => (x.location_id ? x : { ...x, location_id: locations[0].id }));
  }, [locations]);

  const toggleStock = (on) => {
    setWithStock(on);
    setF((x) => ({ ...x, lines: on ? (x.lines.length ? x.lines : [{ ...emptyLine(), typed: true, unit: 'nos' }]) : [] }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const body = {
      location_id: Number(f.location_id), receipt_date: f.receipt_date, bill_no: f.bill_no.trim(), supplier: f.supplier,
      vehicle_no: f.vehicle_no || null, amount: Number(f.amount), note: f.note || null,
      lines: withStock ? cleanLines(f.lines, true) : [],
    };
    const ok = await run(() => (initial ? api.put('/receipts/' + initial.id, body) : api.post('/receipts', body)));
    if (ok) { onSaved(); onClose(); }
  };
  if (!locations || !items) return <Modal title={t('newReceipt')} onClose={onClose}><Loading /></Modal>;
  return (
    <Modal title={'🧾 ' + (initial ? t('edit') : t('receipts'))} onClose={onClose} wide>
      <form className="form" onSubmit={submit}>
        <div className="grid-2">
          <Field label={t('billNo') + ' *'}><input value={f.bill_no || ''} onChange={set('bill_no')} required maxLength={60} autoFocus /></Field>
          <Field label={t('invoiceDate') + ' *'}><input type="date" value={f.receipt_date} max={today()} onChange={set('receipt_date')} required /></Field>
          <Field label={t('billAmount') + ' *'}><input type="number" min="1" step="any" inputMode="decimal" value={f.amount} onChange={set('amount')} required className="big-input" /></Field>
          <Field label={t('supplier') + ' *'}><input value={f.supplier} onChange={set('supplier')} required maxLength={120} /></Field>
          <Field label={t('location')}><LocationSelect locations={locations} value={f.location_id} onChange={(v) => setF({ ...f, location_id: v })} /></Field>
          <Field label={t('vehicleNo')}><input value={f.vehicle_no || ''} onChange={(e) => setF({ ...f, vehicle_no: e.target.value.toUpperCase() })} /></Field>
        </div>
        <Field label={t('note')}><input value={f.note || ''} onChange={set('note')} maxLength={500} placeholder="e.g. Cement 200 bag, Steel 12mm 1.5 ton" /></Field>

        {can.stock && <div className={`stock-box ${withStock ? 'on' : ''}`}>
          <label className="check"><input type="checkbox" checked={withStock} onChange={(e) => toggleStock(e.target.checked)} /> <b>📦 {t('newStockBought')}</b></label>
          <p className="tiny muted">{t('newStockHint')}</p>
          {withStock && <LinesEditor items={items} lines={f.lines} onChange={(lines) => setF({ ...f, lines })} withRate />}
        </div>}

        <p className="tiny muted">{can.admin ? t('autoApproved') : t('needsApproval')}</p>
        <button className="btn btn-primary btn-block" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  );
}

function ReceiptView({ r, onClose, onChanged, onEdit }) {
  const t = useT();
  const { can, user } = useAuth();
  const [run, busy] = useAction();
  const act = async (fn) => { if (await run(fn)) { onChanged(); onClose(); } };
  const canEdit = can.super || (r.status !== 'approved' && (can.admin || r.created_by === user.id));
  const canDelete = can.super || (r.status !== 'approved' && r.created_by === user.id);
  return (
    <Modal title={`🧾 ${r.bill_no || ''} · ${r.supplier}`} onClose={onClose} wide footer={
      <div className="row gap wrap">
        {can.admin && r.status === 'pending' && <button className="btn btn-primary" disabled={busy} onClick={() => act(() => api.post(`/receipts/${r.id}/approve`))}>✅ {t('approve')}</button>}
        {can.admin && r.status === 'pending' && <button className="btn btn-danger" disabled={busy} onClick={() => { const reason = window.prompt(t('reason')); if (reason) act(() => api.post(`/receipts/${r.id}/reject`, { reason })); }}>{t('reject')}</button>}
        {canEdit && <button className="btn" onClick={onEdit}>{t('edit')}</button>}
        {canDelete && <button className="btn btn-ghost danger" disabled={busy} onClick={() => window.confirm(t('sure')) && act(() => api.del('/receipts/' + r.id))}>{t('delete')}</button>}
      </div>}>
      <div className="kv kv-wide">
        <span>{t('status')}</span><span><Badge status={r.status} /> {r.reject_reason && <span className="neg">{r.reject_reason}</span>}</span>
        <span>{t('billNo')}</span><b>{r.bill_no || '—'}</b>
        <span>{t('invoiceDate')}</span><b>{date(r.receipt_date)}</b>
        <span>{t('billAmount')}</span><b>{r.amount != null ? money(r.amount) : '—'}</b>
        <span>{t('supplier')}</span><b>{r.supplier}</b>
        <span>{t('location')}</span><b>{r.location_name}</b>
        <span>{t('vehicleNo')}</span><span>{r.vehicle_no || '—'}</span>
        <span>{t('entryBy')}</span><span>{r.created_by_name} · {dateTime(r.created_at)}</span>
        {r.approved_by_name && <><span>{t('approved')}</span><span>{r.approved_by_name} · {dateTime(r.approved_at)}</span></>}
      </div>
      {r.note && <p className="muted">{r.note}</p>}
      {r.lines.length > 0 && (
        <>
          <h3>📦 {t('newStockBought')}</h3>
          <table className="table">
            <thead><tr><th>{t('item')}</th><th className="num">{t('qty')}</th><th className="num">{t('rate')}</th></tr></thead>
            <tbody>{r.lines.map((l, i) => <tr key={i}><td>{l.name}</td><td className="num">{qty(l.qty)} {l.unit}</td><td className="num">{l.rate != null ? money(l.rate) : '—'}</td></tr>)}</tbody>
          </table>
        </>
      )}
    </Modal>
  );
}

export default function Receipts() {
  const t = useT();
  const [sp, setSp] = useSearchParams();
  const filt = { status: sp.get('status') || '', location_id: sp.get('location') || '', q: sp.get('q') || '', from: sp.get('from') || '', to: sp.get('to') || '' };
  const { data, error, loading, reload } = useFetch('/receipts' + qs(filt));
  const { data: locations } = useFetch('/locations');
  const [form, setForm] = useState(sp.get('new') === '1' ? {} : null);
  const [view, setView] = useState(null);
  const [q, setQ] = useState(filt.q);
  const setFilter = (k, v) => { v ? sp.set(k, v) : sp.delete(k); setSp(sp, { replace: true }); };
  useEffect(() => { const id = setTimeout(() => setFilter('q', q.trim()), 350); return () => clearTimeout(id); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = (data || []).filter((r) => r.status !== 'rejected').reduce((s, r) => s + (r.amount || 0), 0);

  return (
    <>
      <PageHead title={t('receipts')}>
        <button className="btn btn-primary" onClick={() => setForm({})}>{t('newReceipt')}</button>
      </PageHead>
      <div className="filters">
        <input className="search" placeholder={'🔍 ' + t('searchInvoice')} value={q} onChange={(e) => setQ(e.target.value)} />
        {locations && locations.length > 1 && <LocationSelect locations={locations} value={filt.location_id} onChange={(v) => setFilter('location', v)} required={false} allowAll />}
        <select value={filt.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">{t('status')}: {t('all')}</option>{['pending', 'approved', 'rejected'].map((s) => <option key={s} value={s}>{t(s)}</option>)}
        </select>
        <input type="date" value={filt.from} onChange={(e) => setFilter('from', e.target.value)} aria-label={t('fromDate')} />
        <input type="date" value={filt.to} onChange={(e) => setFilter('to', e.target.value)} aria-label={t('toDate')} />
      </div>
      {data && <p className="muted">{data.length} · {t('total')}: <b>{money(total)}</b></p>}
      {loading && !data ? <Loading /> : error ? <ErrorBox error={error} /> : (
        <div className="list">
          {data.map((r) => (
            <button key={r.id} className={`list-row ${r.status === 'pending' ? 'hl' : ''}`} onClick={() => setView(r)}>
              <div className="lr-main">
                <b>{r.bill_no || '—'} · {r.supplier}</b>
                <span className="tiny muted">{r.location_name}{r.note ? ' · ' + r.note : ''}</span>
                {r.lines.length > 0 && <span className="tiny pos">📦 {r.lines.map((l) => `${l.name} ${qty(l.qty)} ${l.unit}`).join(', ')}</span>}
              </div>
              <div className="lr-side">
                <b>{r.amount != null && money(r.amount)}</b>
                <Badge status={r.status} />
                <span className="tiny muted">{date(r.receipt_date)}</span>
              </div>
            </button>
          ))}
          {!data.length && <Empty />}
        </div>
      )}
      {form && <ReceiptForm initial={form.id ? form : null} defaultLocation={Number(sp.get('location')) || ''} onClose={() => { setForm(null); sp.delete('new'); setSp(sp, { replace: true }); }} onSaved={reload} />}
      {view && <ReceiptView r={view} onClose={() => setView(null)} onChanged={reload} onEdit={() => { setForm(view); setView(null); }} />}
    </>
  );
}
