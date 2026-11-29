import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useFetch } from '../lib/useFetch.js';
import { useT, useI18n } from '../lib/i18n.jsx';
import { qty } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Empty } from '../components/ui.jsx';

/** Matrix: item rows × location columns, so you can see where every item is. */
export default function Stock() {
  const t = useT();
  const { lang } = useI18n();
  const { data, error, loading } = useFetch('/stock');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [type, setType] = useState('');

  const m = useMemo(() => {
    if (!data) return null;
    const locs = new Map();
    const items = new Map();
    for (const r of data) {
      if (type && r.location_type !== type) continue;
      locs.set(r.location_id, { id: r.location_id, name: r.location_name, type: r.location_type });
      if (!items.has(r.item_id)) items.set(r.item_id, { id: r.item_id, name: lang === 'hi' && r.name_hi ? r.name_hi : r.name, category: r.category, unit: r.unit, by: {}, total: 0 });
      const it = items.get(r.item_id);
      it.by[r.location_id] = r.qty;
      it.total += r.qty;
    }
    const cols = [...locs.values()].sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'godown' ? -1 : 1));
    return { cols, rows: [...items.values()], cats: [...new Set([...items.values()].map((i) => i.category))] };
  }, [data, type, lang]);

  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const rows = m.rows.filter((r) => (!cat || r.category === cat) && (!q || r.name.toLowerCase().includes(q.toLowerCase())));

  return (
    <>
      <PageHead title={t('stock')}>
        <input className="search" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={cat} onChange={(e) => setCat(e.target.value)}><option value="">{t('category')}: {t('all')}</option>{m.cats.map((c) => <option key={c}>{c}</option>)}</select>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">{t('godowns')} + {t('sites')}</option><option value="godown">{t('godowns')}</option><option value="site">{t('sites')}</option>
        </select>
      </PageHead>
      <div className="card table-scroll">
        <table className="table matrix">
          <thead>
            <tr>
              <th className="sticky">{t('item')}</th>
              {m.cols.map((c) => <th key={c.id} className="num"><Link to={`/locations/${c.id}`}>{c.type === 'godown' ? '🏬' : '🏗️'} {c.name}</Link></th>)}
              <th className="num">{t('total')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="sticky"><b>{r.name}</b><div className="tiny muted">{r.category} · {r.unit}</div></td>
                {m.cols.map((c) => <td key={c.id} className="num">{r.by[c.id] ? qty(r.by[c.id]) : <span className="muted">·</span>}</td>)}
                <td className="num"><b>{qty(r.total)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <Empty />}
      </div>
    </>
  );
}
