import { useState, lazy, Suspense } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { useI18n } from '../lib/i18n.jsx';

const LoginScene = lazy(() => import('../three/LoginScene.jsx'));

export default function Login() {
  const { login } = useAuth();
  const { t, lang, setLang } = useI18n();
  const [u, setU] = useState('');
  const [p, setP] = useState('');
  const [show, setShow] = useState(false);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try { await login(u.trim(), p); } catch (x) { setErr(x.message); setP(''); } finally { setBusy(false); }
  };

  return (
    <div className="login">
      <div className="login-scene" aria-hidden>
        <Suspense fallback={null}><LoginScene /></Suspense>
      </div>
      <form className="login-card" onSubmit={submit}>
        <div className="lang-toggle login-lang">
          <button type="button" className={lang === 'hi' ? 'on' : ''} onClick={() => setLang('hi')}>हिं</button>
          <button type="button" className={lang === 'en' ? 'on' : ''} onClick={() => setLang('en')}>EN</button>
        </div>
        <div className="brand brand-lg"><span className="brand-mark">▲</span> {t('appName')}</div>
        <p className="muted">{t('tagline')}</p>
        <label className="field">
          <span className="field-label">{t('username')}</span>
          <input value={u} onChange={(e) => setU(e.target.value)} autoComplete="username" autoCapitalize="none" required autoFocus />
        </label>
        <label className="field">
          <span className="field-label">{t('password')}</span>
          <div className="pw">
            <input type={show ? 'text' : 'password'} value={p} onChange={(e) => setP(e.target.value)} autoComplete="current-password" required />
            <button type="button" className="link-btn" onClick={() => setShow(!show)}>{show ? '🙈' : '👁️'}</button>
          </div>
        </label>
        {err && <div className="error-box">{err}</div>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? '…' : t('login')}</button>
        <p className="tiny muted">🔒 {lang === 'hi' ? '5 गलत कोशिश पर अकाउंट 15 मिनट लॉक हो जाता है।' : 'Account locks for 15 minutes after 5 wrong attempts.'}</p>
      </form>
    </div>
  );
}
