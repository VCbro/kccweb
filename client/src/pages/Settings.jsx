import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { useT } from '../lib/i18n.jsx';
import { PageHead, useAction } from '../components/ui.jsx';

/** Main Admin only: switch whole sections on/off for everyone. Data is never deleted. */
const SECTIONS = [{ key: 'stock', icon: '📦', title: 'stockSection', hint: 'stockSectionHint' }];

export default function Settings() {
  const t = useT();
  const { settings, refresh } = useAuth();
  const [run, busy] = useAction();
  const toggle = async (key) => {
    if (await run(() => api.put('/settings', { [key]: !settings[key] }))) await refresh();
  };
  return (
    <>
      <PageHead title={'⚙️ ' + t('settings')} />
      <div className="card">
        <h3>{t('sectionsTitle')}</h3>
        {SECTIONS.map((s) => (
          <div key={s.key} className="setting-row">
            <div>
              <b>{s.icon} {t(s.title)}</b>
              <p className="tiny muted">{t(s.hint)}</p>
            </div>
            <button className={`switch ${settings[s.key] ? 'on' : ''}`} disabled={busy} onClick={() => toggle(s.key)} aria-pressed={Boolean(settings[s.key])}>
              <span className="knob" />{settings[s.key] ? t('on') : t('off')}
            </button>
          </div>
        ))}
      </div>
    </>
  );
}
