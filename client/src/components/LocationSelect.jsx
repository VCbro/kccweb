import { useT } from '../lib/i18n.jsx';

export default function LocationSelect({ locations, value, onChange, filter, required = true, allowAll }) {
  const t = useT();
  const list = (locations || []).filter((l) => l.status !== 'closed' && (!filter || filter(l)));
  const godowns = list.filter((l) => l.type === 'godown');
  const sites = list.filter((l) => l.type === 'site');
  return (
    <select value={value || ''} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')} required={required}>
      <option value="">{allowAll ? t('all') : t('selectLocation')}</option>
      {godowns.length > 0 && <optgroup label={t('godowns')}>{godowns.map((l) => <option key={l.id} value={l.id}>🏬 {l.name}</option>)}</optgroup>}
      {sites.length > 0 && <optgroup label={t('sites')}>{sites.map((l) => <option key={l.id} value={l.id}>🏗️ {l.name}{l.status === 'closing' ? ' (closing)' : ''}</option>)}</optgroup>}
    </select>
  );
}
