import { useState } from 'react';
import { qs } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useT, useI18n } from '../lib/i18n.jsx';
import { useAuth } from '../lib/auth.jsx';
import { qty, money } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Empty, Field } from '../components/ui.jsx';
import LocationSelect from '../components/LocationSelect.jsx';

const KINDS = [
  ['stock', '📦 Stock', '📦 स्टॉक', true],
  ['cash', '💰 Cash / Expense', '💰 पैसा / खर्चा'],
  ['receipts', '🧾 Invoices / bills', '🧾 इनवॉइस / बिल'],
  ['transfers', '🚚 Challan / transfers', '🚚 चालान', true],
  ['movements', '📜 Stock ledger', '📜 स्टॉक इतिहास', true],
];
const MONEY = new Set(['received', 'spent', 'amount', 'rate']);
const QTY = new Set(['qty', 'received_qty', 'change', 'balance']);

export default function Reports() {
  const t = useT();
  const { lang } = useI18n();
  const { can } = useAuth();
  const [kind, setKind] = useState(can.stock ? 'stock' : 'cash');
  const [f, setF] = useState({ location_id: '', from: '', to: '' });
  const query = qs(kind === 'stock' ? { location_id: f.location_id } : f);
  const { data, error, loading } = useFetch(`/reports/${kind}${query}`);
  const { data: locations } = useFetch('/locations');
  const fmt = (k, v) => (v == null ? '' : MONEY.has(k) ? money(v) : QTY.has(k) ? qty(v) : String(v));
  const locName = locations?.find((l) => l.id === f.location_id)?.name;

  return (
    <>
      <PageHead title={t('reports')}>
        <a className="btn btn-primary" href={`/api/reports/${kind}.xlsx${query}`}>⬇️ {t('download')}</a>
        <button className="btn" onClick={() => window.print()}>🖨️ {t('print')}</button>
      </PageHead>
      {can.super && (
        <div className="card card-backup no-print">
          <div>
            <h3>💾 {t('backup')}</h3>
            <p className="tiny muted">{t('backupHint')}</p>
          </div>
          <a className="btn btn-primary" href="/api/reports/backup.xlsx">⬇️ {t('download')}</a>
        </div>
      )}
      <div className="card no-print">
        <div className="chips">
          {KINDS.filter((k) => can.stock || !k[3]).map(([k, en, hi]) => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{lang === 'hi' ? hi : en}</button>)}
        </div>
        <div className="filters">
          <Field label={t('location')}>{locations && <LocationSelect locations={locations} value={f.location_id} onChange={(v) => setF({ ...f, location_id: v })} required={false} allowAll />}</Field>
          {kind !== 'stock' && <>
            <Field label={t('fromDate')}><input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
            <Field label={t('toDate')}><input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
          </>}
        </div>
      </div>
      {loading && !data ? <Loading /> : error ? <ErrorBox error={error} /> : (
        <div className="card print-area table-scroll">
          <div className="print-title">
            BuildStock — {data.title}{locName && ` — ${locName}`}{f.from && ` — ${f.from} → ${f.to || ''}`}
            <span className="tiny muted"> ({new Date().toLocaleString('en-IN')})</span>
          </div>
          <table className="table report">
            <thead><tr>{data.columns.map((c) => <th key={c.key} className={MONEY.has(c.key) || QTY.has(c.key) ? 'num' : ''}>{c.label}</th>)}</tr></thead>
            <tbody>
              {data.rows.map((r, i) => (
                <tr key={i}>{data.columns.map((c) => <td key={c.key} className={MONEY.has(c.key) || QTY.has(c.key) ? 'num' : ''}>{fmt(c.key, r[c.key])}</td>)}</tr>
              ))}
            </tbody>
            {data.totals.length > 0 && (
              <tfoot><tr>{data.columns.map((c, i) => (
                <td key={c.key} className="num"><b>{i === 0 ? t('total') : data.totals.includes(c.key) ? money(data.rows.reduce((s, r) => s + (Number(r[c.key]) || 0), 0)) : ''}</b></td>
              ))}</tr></tfoot>
            )}
          </table>
          {!data.rows.length && <Empty />}
        </div>
      )}
    </>
  );
}
