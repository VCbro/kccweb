import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, qs } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useAuth } from '../lib/auth.jsx';
import { useT } from '../lib/i18n.jsx';
import { money, qty, date, dateTime, today } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Badge, Empty, Modal, Field, useAction } from '../components/ui.jsx';
import LinesEditor, { cleanLines } from '../components/LinesEditor.jsx';
import LocationSelect from '../components/LocationSelect.jsx';
import PhotoInput, { Thumbs } from '../components/PhotoInput.jsx';

function ReceiptForm({ initial, defaultLocation, onClose, onSaved }) {
  const t = useT();
  const { can } = useAuth();
  const { data: locations } = useFetch('/locations');
  const { data: items } = useFetch('/items');
  const [f, setF] = useState(() => initial ? {
    ...initial, amount: initial.amount ?? '', lines: initial.lines.map((l) => ({ item_id: l.item_id, qty: l.qty, rate: l.rate ?? '' })),
  } : { location_id: defaultLocation || '', receipt_date: today(), bill_no: '', supplier: '', vehicle_no: '', amount: '', note: '', lines: [{ item_id: '', qty: '' }], file_ids: [] });
  const [run, busy] = useAction();
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  // Single site incharge: pick the site automatically
  useEffect(() => {
    if (locations?.length === 1) setF((x) => (x.location_id ? x : { ...x, location_id: locations[0].id }));
  }, [locations]);

  const lineTotal = f.lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.rate) || 0), 0);
  const submit = async (e) => {
    e.preventDefault();
    const body = {
      location_id: Number(f.location_id), receipt_date: f.receipt_date, bill_no: f.bill_no || null, supplier: f.supplier,
      vehicle_no: f.vehicle_no || null, amount: f.amount === '' ? (lineTotal || null) : Number(f.amount), note: f.note || null,
      lines: cleanLines(f.lines, true), file_ids: f.file_ids,
    };
    const ok = await run(() => (initial ? api.put('/receipts/' + initial.id, body) : api.post('/receipts', body)));
    if (ok) { onSaved(); onClose(); }
  };
  if (!locations || !items) return <Modal title={t('newReceipt')} onClose={onClose}><Loading /></Modal>;
  return (
    <Modal title={'🧾 ' + (initial ? t('edit') : t('receipts'))} onClose={onClose} wide>
      <form className="form" onSubmit={submit}>
        <div className="grid-2">
          <Field label={t('location')}><LocationSelect locations={locations} value={f.location_id} onChange={(v) => setF({ ...f, location_id: v })} /></Field>
          <Field label={t('date')}><input type="date" value={f.receipt_date} max={today()} onChange={set('receipt_date')} required /></Field>
          <Field label={t('supplier')}><input value={f.supplier} onChange={set('supplier')} required maxLength={120} /></Field>
          <Field label={t('billNo')}><input value={f.bill_no || ''} onChange={set('bill_no')} maxLength={60} /></Field>
          <Field label={t('vehicleNo')}><input value={f.vehicle_no || ''} onChange={(e) => setF({ ...f, vehicle_no: e.target.value.toUpperCase() })} /></Field>
          <Field label={t('billAmount')} hint={lineTotal ? `${t('total')}: ${money(lineTotal)}` : ''}><input type="number" min="0" step="any" inputMode="decimal" value={f.amount} onChange={set('amount')} /></Field>
        </div>
        <span className="field-label">{t('items')}</span>
        <LinesEditor items={items} lines={f.lines} onChange={(lines) => setF({ ...f, lines })} withRate />
        <Field label={t('photos')}><PhotoInput value={f.file_ids} onChange={(file_ids) => setF({ ...f, file_ids })} locationId={f.location_id} /></Field>
        <Field label={t('note')}><textarea rows={2} value={f.note || ''} onChange={set('note')} /></Field>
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
    <Modal title={`🧾 ${r.supplier}`} onClose={onClose} wide footer={
      <div className="row gap wrap">
        {can.admin && r.status === 'pending' && <button className="btn btn-primary" disabled={busy} onClick={() => act(() => api.post(`/receipts/${r.id}/approve`))}>✅ {t('approve')}</button>}
        {can.admin && r.status === 'pending' && <button className="btn btn-danger" disabled={busy} onClick={() => { const reason = window.prompt(t('reason')); if (reason) act(() => api.post(`/receipts/${r.id}/reject`, { reason })); }}>{t('reject')}</button>}
        {canEdit && <button className="btn" onClick={onEdit}>{t('edit')}</button>}
        {canDelete && <button className="btn btn-ghost danger" disabled={busy} onClick={() => window.confirm(t('sure')) && act(() => api.del('/receipts/' + r.id))}>{t('delete')}</button>}
      </div>}>
      <div className="kv kv-wide">
        <span>{t('status')}</span><span><Badge status={r.status} /> {r.reject_reason && <span className="neg">{r.reject_reason}</span>}</span>
        <span>{t('location')}</span><b>{r.location_name}</b>
        <span>{t('date')}</span><b>{date(r.receipt_date)}</b>
        <span>{t('billNo')}</span><b>{r.bill_no || '—'}</b>
        <span>{t('vehicleNo')}</span><b>{r.vehicle_no || '—'}</b>
        <span>{t('billAmount')}</span><b>{r.amount != null ? money(r.amount) : '—'}</b>
        <span>{t('entryBy')}</span><span>{r.created_by_name} · {dateTime(r.created_at)}</span>
        {r.approved_by_name && <><span>{t('approved')}</span><span>{r.approved_by_name} · {dateTime(r.approved_at)}</span></>}
      </div>
      <table className="table">
        <thead><tr><th>{t('item')}</th><th className="num">{t('qty')}</th><th className="num">{t('rate')}</th></tr></thead>
        <tbody>{r.lines.map((l, i) => <tr key={i}><td>{l.name}</td><td className="num">{qty(l.qty)} {l.unit}</td><td className="num">{l.rate != null ? money(l.rate) : '—'}</td></tr>)}</tbody>
      </table>
      {r.note && <p className="muted">{r.note}</p>}
      <Thumbs ids={r.file_ids} />
    </Modal>
  );
}

export default function Receipts() {
  const t = useT();
  const [sp, setSp] = useSearchParams();
  const filt = { status: sp.get('status') || '', location_id: sp.get('location') || '' };
  const { data, error, loading, reload } = useFetch('/receipts' + qs(filt));
  const { data: locations } = useFetch('/locations');
  const [form, setForm] = useState(sp.get('new') === '1' ? {} : null);
  const [view, setView] = useState(null);
  const setFilter = (k, v) => { v ? sp.set(k, v) : sp.delete(k); setSp(sp); };

  return (
    <>
      <PageHead title={t('receipts')}>
        {locations && locations.length > 1 && <LocationSelect locations={locations} value={filt.location_id} onChange={(v) => setFilter('location', v)} required={false} allowAll />}
        <select value={filt.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">{t('all')}</option>{['pending', 'approved', 'rejected'].map((s) => <option key={s} value={s}>{t(s)}</option>)}
        </select>
        <button className="btn btn-primary" onClick={() => setForm({})}>{t('newReceipt')}</button>
      </PageHead>
      {loading && !data ? <Loading /> : error ? <ErrorBox error={error} /> : (
        <div className="list">
          {data.map((r) => (
            <button key={r.id} className={`list-row ${r.status === 'pending' ? 'hl' : ''}`} onClick={() => setView(r)}>
              <div className="lr-main">
                <b>{r.supplier} {r.bill_no && <span className="muted">· #{r.bill_no}</span>}</b>
                <span className="tiny muted">{r.location_name} · {r.lines.map((l) => `${l.name} ${qty(l.qty)} ${l.unit}`).join(', ')}</span>
              </div>
              <div className="lr-side">
                <Badge status={r.status} />
                <span className="tiny">{r.amount != null && money(r.amount)} {r.file_ids.length > 0 && `📎${r.file_ids.length}`}</span>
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
