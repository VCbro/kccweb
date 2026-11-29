import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useAuth } from '../lib/auth.jsx';
import { useT } from '../lib/i18n.jsx';
import { money, qty } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Badge, Empty, Modal, Field, useAction } from '../components/ui.jsx';

export function LocationForm({ initial, onClose, onSaved }) {
  const t = useT();
  const [f, setF] = useState(initial || { type: 'site', name: '', address: '', start_date: '' });
  const [run, busy] = useAction();
  const submit = async (e) => {
    e.preventDefault();
    const body = { ...f, start_date: f.start_date || null };
    const ok = await run(() => (initial?.id ? api.put('/locations/' + initial.id, body) : api.post('/locations', body)));
    if (ok) { onSaved(); onClose(); }
  };
  return (
    <Modal title={initial?.id ? t('edit') : t('newSite')} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        {!initial?.id && (
          <Field label={t('type')}>
            <div className="seg">
              {['site', 'godown'].map((x) => (
                <button type="button" key={x} className={f.type === x ? 'on' : ''} onClick={() => setF({ ...f, type: x })}>{x === 'site' ? '🏗️ ' : '🏬 '}{t(x)}</button>
              ))}
            </div>
          </Field>
        )}
        <Field label={t('name')}><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required maxLength={100} /></Field>
        <Field label={t('address')}><textarea rows={2} value={f.address || ''} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label={t('date')}><input type="date" value={f.start_date || ''} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></Field>
        <button className="btn btn-primary" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  );
}

export default function Locations() {
  const t = useT();
  const { can } = useAuth();
  const { data, error, loading, reload } = useFetch('/locations');
  const [form, setForm] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const list = data.filter((l) => showClosed || l.status !== 'closed');
  const groups = [['godown', t('godowns')], ['site', t('sites')]];
  return (
    <>
      <PageHead title={can.admin ? t('locations') : t('mySites')}>
        <label className="check"><input type="checkbox" checked={showClosed} onChange={(e) => setShowClosed(e.target.checked)} /> {t('closed')}</label>
        {can.admin && <button className="btn btn-primary" onClick={() => setForm(true)}>{t('newSite')}</button>}
      </PageHead>
      {groups.map(([type, label]) => {
        const rows = list.filter((l) => l.type === type);
        if (!rows.length && type === 'godown' && !can.admin) return null;
        return (
          <section key={type}>
            <h2 className="section-title">{label} <span className="muted">({rows.length})</span></h2>
            <div className="cards">
              {rows.map((l) => (
                <Link to={`/locations/${l.id}`} key={l.id} className="card loc-card">
                  <div className="card-head">
                    <h3>{type === 'godown' ? '🏬' : '🏗️'} {l.name}</h3>
                    <Badge status={l.status} />
                  </div>
                  {l.address && <p className="muted tiny">{l.address}</p>}
                  <div className="kv">
                    <span>{t('totalItems')}</span><b>{l.item_count}</b>
                    <span>{t('qty')}</span><b>{qty(l.total_qty)}</b>
                    {type === 'site' && <><span>{t('inHand')}</span><b>{money(l.cash_balance)}</b></>}
                    {l.incoming > 0 && <><span>{t('incoming')}</span><b className="warn">{l.incoming}</b></>}
                  </div>
                  {type === 'site' && <p className="tiny">👷 {l.incharges.map((u) => u.name).join(', ') || '—'}</p>}
                </Link>
              ))}
              {!rows.length && <Empty />}
            </div>
          </section>
        );
      })}
      {form && <LocationForm onClose={() => setForm(false)} onSaved={reload} />}
    </>
  );
}
