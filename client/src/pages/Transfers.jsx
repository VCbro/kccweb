import { useState, useRef, useEffect, useMemo } from 'react';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import { api, qs, uploadFile, fileUrl } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useAuth } from '../lib/auth.jsx';
import { useT, useI18n } from '../lib/i18n.jsx';
import { qty, dateTime } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Badge, Empty, Modal, Field, useAction, useToast } from '../components/ui.jsx';
import LinesEditor, { cleanLines } from '../components/LinesEditor.jsx';
import LocationSelect from '../components/LocationSelect.jsx';
import SignaturePad from '../components/SignaturePad.jsx';

function NewTransfer({ prefill, onClose, onSaved }) {
  const t = useT();
  const toast = useToast();
  const { data: mine } = useFetch('/locations');
  const { data: dests } = useFetch('/locations/destinations');
  const { data: items } = useFetch('/items');
  const [from, setFrom] = useState(prefill?.from || '');
  const [to, setTo] = useState('');
  const [lines, setLines] = useState(prefill?.lines?.length ? prefill.lines : [{ item_id: '', qty: '' }]);
  const [f, setF] = useState({ vehicle_no: '', note: '' });
  const src = useFetch(from ? '/locations/' + from : null);
  const sig = useRef();
  const [run, busy] = useAction();
  const avail = useMemo(() => (src.data ? Object.fromEntries(src.data.stock.map((s) => [s.item_id, s.qty])) : {}), [src.data]);

  useEffect(() => {
    // default destination when returning from a site: first godown
    if (prefill?.lines && dests && !to) setTo(dests.find((d) => d.type === 'godown')?.id || '');
  }, [dests, prefill, to]);

  const submit = async (e) => {
    e.preventDefault();
    const blob = await sig.current.toBlob();
    if (!blob) return toast(t('senderSign') + ' *', 'err');
    const ok = await run(async () => {
      const file = await uploadFile(new File([blob], 'sign.png', { type: 'image/png' }), from);
      return api.post('/transfers', { from_location_id: from, to_location_id: to, ...f, signature_file_id: file.id, lines: cleanLines(lines) });
    });
    if (ok) { onSaved(ok.id); onClose(); }
  };

  if (!mine || !dests || !items) return <Modal title={t('sendMaterial')} onClose={onClose}><Loading /></Modal>;
  return (
    <Modal title={'🚚 ' + t('sendMaterial')} onClose={onClose} wide>
      <form className="form" onSubmit={submit}>
        <div className="grid-2">
          <Field label={t('from')}><LocationSelect locations={mine} value={from} onChange={(v) => { setFrom(v); if (!prefill?.lines) setLines([{ item_id: '', qty: '' }]); }} /></Field>
          <Field label={t('to')}><LocationSelect locations={dests} value={to} onChange={setTo} filter={(l) => l.id !== from && l.status === 'active'} /></Field>
        </div>
        {from ? (src.loading ? <Loading /> : <LinesEditor items={items} lines={lines} onChange={setLines} available={avail} />) : <p className="muted">{t('selectLocation')}</p>}
        <div className="grid-2">
          <Field label={t('vehicleNo')}><input value={f.vehicle_no} onChange={(e) => setF({ ...f, vehicle_no: e.target.value.toUpperCase() })} placeholder="MH12 AB 1234" /></Field>
          <Field label={t('note')}><input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        </div>
        <SignaturePad ref={sig} label={t('senderSign')} />
        <button className="btn btn-primary btn-block" disabled={busy || !from || !to}>{busy ? '…' : t('sendMaterial')}</button>
      </form>
    </Modal>
  );
}

function TransferView({ id, onClose, onChanged }) {
  const t = useT();
  const { lang } = useI18n();
  const toast = useToast();
  const { user, can } = useAuth();
  const { data: tr, error, reload } = useFetch('/transfers/' + id);
  const [recv, setRecv] = useState({});
  const [note, setNote] = useState('');
  const sig = useRef();
  const [run, busy] = useAction();

  if (error) return <Modal title="#" onClose={onClose}><ErrorBox error={error} /></Modal>;
  if (!tr) return <Modal title={'#' + id} onClose={onClose}><Loading /></Modal>;

  const transit = tr.status === 'in_transit';
  // mirrors server rule: godown -> admins; site -> its own incharge or admins
  const canReceive = transit && (can.super || (tr.to_type === 'godown' ? can.admin
    : user.role === 'site_incharge' ? (user.siteIds || []).includes(tr.to_location_id) : can.admin));
  const canCancel = transit && (can.admin || tr.sent_by === user.id);

  const receive = async () => {
    const blob = await sig.current.toBlob();
    if (!blob) return toast(t('receiverSign') + ' *', 'err');
    const ok = await run(async () => {
      const f = await uploadFile(new File([blob], 'sign.png', { type: 'image/png' }), tr.to_location_id);
      return api.post(`/transfers/${tr.id}/receive`, {
        signature_file_id: f.id, receive_note: note || undefined,
        lines: tr.lines.map((l) => ({ id: l.id, received_qty: recv[l.id] === undefined || recv[l.id] === '' ? l.qty : Number(recv[l.id]) })),
      });
    });
    if (ok) { reload(); onChanged(); }
  };
  const revert = async (kind) => {
    const reason = window.prompt(t('reason'));
    if (!reason) return;
    if (await run(() => api.post(`/transfers/${tr.id}/${kind}`, { reason }))) { reload(); onChanged(); }
  };

  return (
    <Modal title={`${lang === 'hi' ? 'चालान' : 'Challan'} #${tr.id}`} onClose={onClose} wide
      footer={<button className="btn btn-ghost" onClick={() => window.print()}>🖨️ {t('print')}</button>}>
      <div className="print-area">
        <div className="print-only print-title">BuildStock — {lang === 'hi' ? 'चालान' : 'Delivery Challan'} #{tr.id}</div>
        <div className="row between wrap">
          <div><span className="muted">{t('from')}</span><h3>{tr.from_type === 'godown' ? '🏬' : '🏗️'} {tr.from_name}</h3></div>
          <div className="arrow">→</div>
          <div><span className="muted">{t('to')}</span><h3>{tr.to_type === 'godown' ? '🏬' : '🏗️'} {tr.to_name}</h3></div>
          <Badge status={tr.status} />
        </div>
        <p className="tiny muted">{t('sentBy')}: {tr.sent_by_name} · {dateTime(tr.sent_at)}{tr.vehicle_no && ` · 🚛 ${tr.vehicle_no}`}{tr.note && ` · ${tr.note}`}</p>
        <table className="table">
          <thead><tr><th>{t('item')}</th><th className="num">{t('sentQty')}</th><th className="num">{t('receivedQty')}</th></tr></thead>
          <tbody>
            {tr.lines.map((l) => (
              <tr key={l.id}>
                <td>{l.name}{l.from_tracked === false && <span className="tiny muted"> ✏️</span>}</td>
                <td className="num">{qty(l.qty)} {l.unit}</td>
                <td className="num">
                  {canReceive ? (
                    <input type="number" min="0" max={l.qty} step="any" className="qty-input" placeholder={String(l.qty)} value={recv[l.id] ?? ''} onChange={(e) => setRecv({ ...recv, [l.id]: e.target.value })} />
                  ) : l.received_qty != null ? (
                    <span className={l.received_qty < l.qty ? 'neg' : ''}>{qty(l.received_qty)} {l.unit}</span>
                  ) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {tr.receive_note && <p className={/SHORTAGE/.test(tr.receive_note) ? 'error-box' : 'muted'}>{tr.receive_note}</p>}
        <div className="sigs">
          <figure>{tr.sender_signature_file ? <img src={fileUrl(tr.sender_signature_file)} alt="sender signature" /> : <div className="sig-blank" />}<figcaption>{t('senderSign')}: {tr.sent_by_name}</figcaption></figure>
          <figure>{tr.receiver_signature_file ? <img src={fileUrl(tr.receiver_signature_file)} alt="receiver signature" /> : <div className="sig-blank" />}<figcaption>{t('receiverSign')}: {tr.received_by_name || '—'} {tr.received_at && '· ' + dateTime(tr.received_at)}</figcaption></figure>
        </div>
      </div>

      {canReceive && (
        <div className="receive-box no-print">
          <p className="tiny muted">{lang === 'hi' ? 'जितना माल मिला उतना लिखें। खाली छोड़ा तो पूरा माना जाएगा।' : 'Enter what actually arrived. Leave blank = full quantity.'}</p>
          <Field label={t('note')}><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <SignaturePad ref={sig} label={t('receiverSign')} />
          <div className="row gap wrap">
            <button className="btn btn-primary" onClick={receive} disabled={busy}>✅ {t('receiveConfirm')}</button>
            <button className="btn btn-danger" onClick={() => revert('reject')} disabled={busy}>{t('reject')}</button>
          </div>
        </div>
      )}
      {canCancel && !canReceive && <button className="btn btn-ghost no-print" onClick={() => revert('cancel')} disabled={busy}>{t('cancel')} challan</button>}
    </Modal>
  );
}

export default function Transfers() {
  const t = useT();
  const nav = useNavigate();
  const loc = useLocation();
  const [sp, setSp] = useSearchParams();
  const status = sp.get('status') || '';
  const { data, error, loading, reload } = useFetch('/transfers' + qs({ status }));
  const [creating, setCreating] = useState(sp.get('new') === '1');
  const [openId, setOpenId] = useState(sp.get('open') ? Number(sp.get('open')) : null);
  const prefill = loc.state;

  const closeNew = () => { setCreating(false); sp.delete('new'); setSp(sp, { replace: true }); nav('.', { replace: true, state: null }); };

  return (
    <>
      <PageHead title={t('transfers')}>
        <select value={status} onChange={(e) => { e.target.value ? sp.set('status', e.target.value) : sp.delete('status'); setSp(sp); }}>
          <option value="">{t('all')}</option>
          {['in_transit', 'received', 'rejected', 'cancelled'].map((s) => <option key={s} value={s}>{t(s)}</option>)}
        </select>
        <button className="btn btn-primary" onClick={() => setCreating(true)}>{t('newTransfer')}</button>
      </PageHead>
      {loading && !data ? <Loading /> : error ? <ErrorBox error={error} /> : (
        <div className="list">
          {data.map((tr) => (
            <button key={tr.id} className={`list-row ${tr.status === 'in_transit' ? 'hl' : ''}`} onClick={() => setOpenId(tr.id)}>
              <div className="lr-main">
                <b>#{tr.id} · {tr.from_name} → {tr.to_name}</b>
                <span className="tiny muted">{tr.lines.map((l) => `${l.name} ${qty(l.qty)} ${l.unit}`).join(', ')}</span>
              </div>
              <div className="lr-side">
                <Badge status={tr.status} />
                <span className="tiny muted">{dateTime(tr.sent_at)}</span>
              </div>
            </button>
          ))}
          {!data.length && <Empty />}
        </div>
      )}
      {creating && <NewTransfer prefill={prefill} onClose={closeNew} onSaved={(id) => { reload(); setOpenId(id); }} />}
      {openId && <TransferView id={openId} onClose={() => { setOpenId(null); sp.delete('open'); setSp(sp, { replace: true }); }} onChanged={reload} />}
    </>
  );
}
