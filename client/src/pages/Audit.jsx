import { useState } from 'react';
import { qs } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useT } from '../lib/i18n.jsx';
import { dateTime } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Empty } from '../components/ui.jsx';

export default function Audit() {
  const t = useT();
  const [action, setAction] = useState('');
  const [offset, setOffset] = useState(0);
  const { data, error, loading } = useFetch('/dashboard/audit' + qs({ action, offset, limit: 100 }));
  const [open, setOpen] = useState(null);
  return (
    <>
      <PageHead title={'🛡️ ' + t('audit')}>
        <input className="search" placeholder="login, cash, transfer, deleted…" value={action} onChange={(e) => { setAction(e.target.value); setOffset(0); }} />
      </PageHead>
      {loading && !data ? <Loading /> : error ? <ErrorBox error={error} /> : (
        <div className="card table-scroll">
          <table className="table">
            <thead><tr><th>{t('date')}</th><th>{t('person')}</th><th>Action</th><th>Ref</th><th>IP</th></tr></thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.id} className={`clickable ${/failed|locked|deleted|adjusted/.test(a.action) ? 'warn-row' : ''}`} onClick={() => setOpen(open === a.id ? null : a.id)}>
                  <td className="tiny nowrap">{dateTime(a.created_at)}</td>
                  <td>{a.user_name || '—'}</td>
                  <td><code>{a.action}</code>{open === a.id && a.details && <pre className="details">{JSON.stringify(a.details, null, 2)}</pre>}</td>
                  <td className="tiny">{a.entity} {a.entity_id}</td>
                  <td className="tiny muted">{a.ip}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {!data.length && <Empty />}
          <div className="row gap">
            <button className="btn btn-sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 100))}>←</button>
            <button className="btn btn-sm" disabled={data.length < 100} onClick={() => setOffset(offset + 100)}>→</button>
          </div>
        </div>
      )}
    </>
  );
}
