import { useState } from 'react';
import { api } from '../lib/api.js';
import { useFetch } from '../lib/useFetch.js';
import { useAuth } from '../lib/auth.jsx';
import { useT } from '../lib/i18n.jsx';
import { dateTime } from '../lib/format.js';
import { Loading, ErrorBox, PageHead, Empty, Modal, Field, useAction } from '../components/ui.jsx';

function UserForm({ initial, sites, users, onClose, onSaved, onTemp }) {
  const t = useT();
  const [f, setF] = useState(initial ? { ...initial, siteIds: initial.sites.map((s) => s.id) } : { name: '', username: '', phone: '', role: 'site_incharge', siteIds: [], active: true });
  const [run, busy] = useAction();
  const toggle = (id) => setF({ ...f, siteIds: f.siteIds.includes(id) ? f.siteIds.filter((x) => x !== id) : [...f.siteIds, id] });
  // one supervisor per site: show who already has each site
  const owner = (siteId) => users.find((u) => u.id !== initial?.id && u.sites.some((s) => s.id === siteId));
  const submit = async (e) => {
    e.preventDefault();
    const body = { name: f.name, username: f.username, phone: f.phone || null, role: f.role, siteIds: f.siteIds, active: f.active };
    const r = await run(() => (initial ? api.put('/users/' + initial.id, body) : api.post('/users', body)));
    if (r) { onSaved(); onClose(); if (r.tempPassword) onTemp({ username: f.username, password: r.tempPassword }); }
  };
  return (
    <Modal title={initial ? t('edit') : t('newUser')} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Field label={t('name')}><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label={t('username')} hint="a-z 0-9 . _ -"><input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase() })} required pattern="[a-zA-Z0-9._\-]{3,40}" autoCapitalize="none" /></Field>
        <Field label={t('phone')}><input type="tel" value={f.phone || ''} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label={t('role')}>
          <select value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
            <option value="site_incharge">{t('site_incharge')}</option>
            <option value="admin">{t('admin')}</option>
            <option value="super_admin">{t('super_admin')}</option>
          </select>
        </Field>
        {f.role === 'site_incharge' && (
          <Field label={t('assignSites')}>
            <div className="chips">
              {sites.map((s) => {
                const other = owner(s.id);
                return (
                  <button type="button" key={s.id} className={f.siteIds.includes(s.id) ? 'on' : ''} onClick={() => toggle(s.id)} disabled={Boolean(other)}
                    title={other ? `${other.name} ${t('siteTaken')}` : ''}>
                    🏗️ {s.name}{other && <small> · {other.name}</small>}
                  </button>
                );
              })}
            </div>
          </Field>
        )}
        {initial && <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> {t('active')}</label>}
        <button className="btn btn-primary" disabled={busy}>{t('save')}</button>
      </form>
    </Modal>
  );
}

export default function Users() {
  const t = useT();
  const { user: me } = useAuth();
  const { data, error, loading, reload } = useFetch('/users');
  const { data: locs } = useFetch('/locations');
  const [form, setForm] = useState(null);
  const [temp, setTemp] = useState(null);
  const [run] = useAction();
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} />;
  const sites = (locs || []).filter((l) => l.type === 'site' && l.status !== 'closed');

  const reset = async (u) => {
    if (!window.confirm(`${t('resetPassword')}: ${u.name}?`)) return;
    const r = await run(() => api.post(`/users/${u.id}/reset-password`), false);
    if (r) setTemp({ username: u.username, password: r.tempPassword });
  };

  return (
    <>
      <PageHead title={t('users')} sub={`${data.length}`}>
        <button className="btn btn-primary" onClick={() => setForm({})}>{t('newUser')}</button>
      </PageHead>
      <div className="list">
        {data.map((u) => (
          <div key={u.id} className={`list-row static ${u.active ? '' : 'muted'}`}>
            <div className="lr-main">
              <b>{u.name} <span className="muted">@{u.username}</span></b>
              <span className="tiny">{t(u.role)}{u.sites.length > 0 && ' · 🏗️ ' + u.sites.map((s) => s.name).join(', ')}{u.phone && ' · 📞 ' + u.phone}</span>
              <span className="tiny muted">{t('lastLogin')}: {dateTime(u.last_login_at)}
                {u.locked && <b className="neg"> · 🔒 {t('locked')}</b>}{!u.active && <b className="neg"> · {t('disabled')}</b>}
                {u.must_change_password && ' · ⏳ temp password'}</span>
            </div>
            <div className="lr-side row gap-sm wrap">
              <button className="btn btn-sm" onClick={() => setForm(u)}>{t('edit')}</button>
              {u.id !== me.id && <button className="btn btn-sm btn-ghost" onClick={() => reset(u)}>{t('resetPassword')}</button>}
              {u.locked && <button className="btn btn-sm btn-ghost" onClick={async () => (await run(() => api.post(`/users/${u.id}/unlock`))) && reload()}>{t('unlock')}</button>}
              {u.id !== me.id && <button className="btn btn-sm btn-ghost" onClick={() => run(() => api.post(`/users/${u.id}/logout-all`))}>{t('logoutAll')}</button>}
            </div>
          </div>
        ))}
        {!data.length && <Empty />}
      </div>
      {form && <UserForm initial={form.id ? form : null} sites={sites} users={data} onClose={() => setForm(null)} onSaved={reload} onTemp={setTemp} />}
      {temp && (
        <Modal title="🔑" onClose={() => setTemp(null)}>
          <p>{t('tempPassword')}</p>
          <div className="temp-pw">
            <div><span className="muted">{t('username')}</span><code>{temp.username}</code></div>
            <div><span className="muted">{t('password')}</span><code>{temp.password}</code></div>
          </div>
          <button className="btn" onClick={() => navigator.clipboard?.writeText(`${temp.username} / ${temp.password}`)}>📋 Copy</button>
        </Modal>
      )}
    </>
  );
}
