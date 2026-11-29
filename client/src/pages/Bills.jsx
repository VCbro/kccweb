import { useState } from 'react';
import { qs, fileUrl } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useT } from '../lib/i18n.jsx';
import { money, date } from '../lib/format.js';
import { Loading, PageHead, Empty, Badge } from '../components/ui.jsx';
import LocationSelect from '../components/LocationSelect.jsx';

/** Every bill photo in one place: material bills + expense bills. */
export default function Bills() {
  const t = useT();
  const [loc, setLoc] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const f = { location_id: loc, from, to };
  const receipts = useFetch('/receipts' + qs(f));
  const cash = useFetch('/cash' + qs({ ...f, kind: 'expense' }));
  const { data: locations } = useFetch('/locations');

  const bills = [
    ...(receipts.data || []).flatMap((r) => r.file_ids.map((fid) => ({ fid, key: 'r' + fid, date: r.receipt_date, title: r.supplier, sub: `${t('billNo')} ${r.bill_no || '—'}`, amount: r.amount, site: r.location_name, status: r.status, kind: '🧾' }))),
    ...(cash.data || []).filter((e) => e.file_id).map((e) => ({ fid: e.file_id, key: 'c' + e.id, date: e.entry_date, title: e.description || e.category, sub: e.person_name, amount: e.amount, site: e.location_name, status: e.status, kind: '💸' })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  return (
    <>
      <PageHead title={t('bills')}>
        {locations && <LocationSelect locations={locations} value={loc} onChange={setLoc} required={false} allowAll />}
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={t('fromDate')} />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label={t('toDate')} />
      </PageHead>
      {(receipts.loading || cash.loading) && !receipts.data ? <Loading /> : (
        <div className="bill-grid">
          {bills.map((b) => (
            <a key={b.key} href={fileUrl(b.fid)} target="_blank" rel="noreferrer" className="bill-card">
              <img src={fileUrl(b.fid)} alt={b.title} loading="lazy" />
              <div className="bill-meta">
                <b>{b.kind} {b.title}</b>
                <span className="tiny muted">{b.site} · {date(b.date)}</span>
                <span className="tiny">{b.sub}{b.amount != null && ' · ' + money(b.amount)}</span>
                <Badge status={b.status} />
              </div>
            </a>
          ))}
          {!bills.length && <Empty />}
        </div>
      )}
    </>
  );
}
