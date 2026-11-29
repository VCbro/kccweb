import { useState } from 'react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useT } from '../lib/i18n.jsx';
import { Field, useAction } from '../components/ui.jsx';

export function PasswordForm({ onDone }) {
  const t = useT();
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const [err, setErr] = useState('');
  const [run, busy] = useAction();
  const submit = async (e) => {
    e.preventDefault();
    if (f.next !== f.confirm) return setErr(t('confirmPassword') + ' ≠');
    setErr('');
    const ok = await run(() => api.post('/auth/change-password', { current: f.current, next: f.next }));
    if (ok) { setF({ current: '', next: '', confirm: '' }); onDone?.(); }
  };
  return (
    <form onSubmit={submit} className="form">
      <Field label={t('currentPassword')}><input type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} required /></Field>
      <Field label={t('newPassword')} hint={t('pwRule')}><input type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} required minLength={8} /></Field>
      <Field label={t('confirmPassword')}><input type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} required /></Field>
      {err && <div className="error-box">{err}</div>}
      <button className="btn btn-primary" disabled={busy}>{t('changePassword')}</button>
    </form>
  );
}

export default function ChangePassword() {
  const { refresh, logout, user } = useAuth();
  const t = useT();
  return (
    <div className="center-screen">
      <div className="card narrow">
        <h1>{t('hello')}, {user.name}</h1>
        <p className="muted">{t('mustChange')}</p>
        <PasswordForm onDone={refresh} />
        <button className="link-btn" onClick={() => logout()}>{t('logout')}</button>
      </div>
    </div>
  );
}
