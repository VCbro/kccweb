import { useAuth } from '../lib/auth.jsx';
import { useT } from '../lib/i18n.jsx';
import { PageHead } from '../components/ui.jsx';
import { PasswordForm } from './ChangePassword.jsx';
import { useEffect, useState } from 'react';

export default function Profile() {
  const { user, sites, logout } = useAuth();
  const t = useT();
  const [prompt, setPrompt] = useState(null);
  useEffect(() => {
    const h = (e) => { e.preventDefault(); setPrompt(e); };
    window.addEventListener('beforeinstallprompt', h);
    return () => window.removeEventListener('beforeinstallprompt', h);
  }, []);
  return (
    <>
      <PageHead title={t('profile')} />
      <div className="grid-2">
        <div className="card">
          <h3>{user.name}</h3>
          <p className="muted">@{user.username} · {t(user.role)}</p>
          {user.phone && <p>📞 {user.phone}</p>}
          {sites?.length > 0 && <p>{t('mySites')}: {sites.map((s) => s.name).join(', ')}</p>}
          <div className="row gap">
            <button className="btn" onClick={() => logout()}>{t('logout')}</button>
            <button className="btn btn-ghost" onClick={() => logout(true)}>{t('logoutAll')}</button>
            {prompt && <button className="btn btn-primary" onClick={() => prompt.prompt()}>📲 {t('installApp')}</button>}
          </div>
        </div>
        <div className="card">
          <h3>{t('changePassword')}</h3>
          <PasswordForm />
        </div>
      </div>
    </>
  );
}
