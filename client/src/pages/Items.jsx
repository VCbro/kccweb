import { useState } from 'react';
import { api } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useAuth } from '../lib/auth.jsx';
import { useT } from '../lib/i18n.jsx';
import { qty } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Empty, Modal, Field, useAction } from '../components/ui.jsx';

export const DEFAULT_CATEGORIES = ['Lokhand / Steel', 'Shuttering', 'Cement', 'Sand & Aggregate', 'Tools & Machines', 'Electrical', 'Drums & Containers', 'Camp (Gadde, Bedding)', 'Plumbing', 'Safety', 'Other'];

function ItemForm({ initial, categories, onClose, onSaved }) {
  const t = useT();
  const [f, setF] = useState(initial || { name: '', name_hi: '', category: '', unit: 'nos', returnable: true });
  const [run, busy] = useAction();
  const submit = async (e) => {
    e.preventDefault();
    const ok = await run(() => (initial?.id ? api.put('/items/' + initial.id, f) : api.post('/items', f)));
    if (ok) { onSaved(); onClose(); }
  };
  return (
    <Modal title={initial?.id ? t('edit') : t('newItem')} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Field label={t('name')}><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required placeholder="e.g. Shuttering Plate 3x2" /></Field>
        <Field label={t('nameHi')}><input value={f.name_hi || ''} onChange={(e) => setF({ ...f, name_hi: e.target.value })} placeholder="शटरिंग प्लेट" /></Field>
        <Field label={t('category')}>
          <input list="cats" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} required />
          <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label={t('unit')}>
          <input list="units" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} required />
          <datalist id="units">{['nos', 'kg', 'ton', 'bag', 'cft', 'brass', 'meter', 'ft', 'litre', 'set', 'box', 'roll'].map((u) => <option key={u} value={u} />)}</datalist>
        </Field>
        <label className="check"><input type="checkbox" checked={f.returnable} onChange={(e) => setF({ ...f, returnable: e.target.checked })} /> {t('returnable')}</label>
        {initial?.id && <label className="check"><input type="checkbox" checked={f.active !== false} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('active')}</label>}
        <button className="btn btn-primary" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  );
}

export default function Items() {
  const t = useT();
  const { can } = useAuth();
  const { data, error, loading, reload } = useFetch('/items');
  const [form, setForm] = useState(null);
  const [q, setQ] = useState('');
  const [run] = useAction();
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const categories = [...new Set([...DEFAULT_CATEGORIES, ...data.map((i) => i.category)])];
  const rows = data.filter((i) => !q || (i.name + ' ' + (i.name_hi || '') + ' ' + i.category).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <PageHead title={t('items')}>
        <input className="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn btn-primary" onClick={() => setForm({})}>{t('newItem')}</button>
      </PageHead>
      <div className="card">
        <table className="table">
          <thead><tr><th>{t('item')}</th><th>{t('category')}</th><th>{t('unit')}</th><th>{t('type')}</th><th className="num">{t('total')}</th><th /></tr></thead>
          <tbody>
            {rows.map((i) => (
              <tr key={i.id} className={i.active ? '' : 'muted'}>
                <td><b>{i.name}</b>{i.name_hi && <div className="tiny muted">{i.name_hi}</div>}</td>
                <td>{i.category}</td><td>{i.unit}</td>
                <td className="tiny">{i.returnable ? '↩️ ' + t('returnable') : t('consumable')}</td>
                <td className="num">{qty(i.total_qty)}</td>
                <td className="nowrap">
                  <button className="link-btn" onClick={() => setForm(i)}>{t('edit')}</button>
                  {can.super && <button className="link-btn danger" onClick={async () => { if (window.confirm(t('sure')) && await run(() => api.del('/items/' + i.id))) reload(); }}>{t('delete')}</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty />}
      </div>
      {form && <ItemForm initial={form.id ? form : null} categories={categories} onClose={() => setForm(null)} onSaved={reload} />}
    </>
  );
}
