import { useMemo } from 'react';
import { useT, useI18n } from '../lib/i18n.jsx';
import { qty as fq } from '../lib/format.js';

/**
 * Edit a list of {item_id, qty, rate?}. `available` (map item_id -> qty) limits choices to what is in stock.
 */
export default function LinesEditor({ items, lines, onChange, available, withRate }) {
  const t = useT();
  const { lang } = useI18n();
  const choices = useMemo(() => {
    const list = items.filter((i) => i.active !== false && (!available || available[i.id] > 0));
    const groups = {};
    for (const i of list) (groups[i.category] ||= []).push(i);
    return groups;
  }, [items, available]);
  const byId = useMemo(() => Object.fromEntries(items.map((i) => [i.id, i])), [items]);

  const set = (idx, patch) => onChange(lines.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  const used = new Set(lines.map((l) => Number(l.item_id)));

  return (
    <div className="lines">
      {lines.map((l, idx) => {
        const it = byId[l.item_id];
        const max = available && l.item_id ? available[l.item_id] : undefined;
        const over = max !== undefined && Number(l.qty) > max;
        return (
          <div className="line" key={idx}>
            <select value={l.item_id || ''} onChange={(e) => set(idx, { item_id: Number(e.target.value) })} required aria-label={t('item')}>
              <option value="">{t('selectItem')}</option>
              {Object.entries(choices).map(([cat, list]) => (
                <optgroup key={cat} label={cat}>
                  {list.map((i) => (
                    <option key={i.id} value={i.id} disabled={used.has(i.id) && Number(l.item_id) !== i.id}>
                      {lang === 'hi' && i.name_hi ? i.name_hi : i.name}{available ? ` (${fq(available[i.id])} ${i.unit})` : ''}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
            <div className="line-qty">
              <input type="number" inputMode="decimal" min="0" step="any" placeholder={t('qty')} value={l.qty ?? ''}
                onChange={(e) => set(idx, { qty: e.target.value })} required className={over ? 'invalid' : ''} aria-label={t('qty')} />
              <span className="unit">{it?.unit || ''}</span>
            </div>
            {withRate && (
              <input type="number" inputMode="decimal" min="0" step="any" placeholder={t('rate') + ' ₹'} value={l.rate ?? ''}
                onChange={(e) => set(idx, { rate: e.target.value })} className="line-rate" aria-label={t('rate')} />
            )}
            <button type="button" className="icon-btn" onClick={() => onChange(lines.filter((_, i) => i !== idx))} aria-label="remove" disabled={lines.length === 1}>✕</button>
            {over && <span className="line-err">{t('available')}: {fq(max)}</span>}
          </div>
        );
      })}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange([...lines, { item_id: '', qty: '' }])}>{t('addLine')}</button>
    </div>
  );
}

export const cleanLines = (lines, withRate) =>
  lines.filter((l) => l.item_id && Number(l.qty) > 0).map((l) => ({
    item_id: Number(l.item_id), qty: Number(l.qty), ...(withRate && l.rate !== '' && l.rate != null ? { rate: Number(l.rate) } : {}),
  }));
