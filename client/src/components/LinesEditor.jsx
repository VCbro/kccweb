import { useMemo } from 'react';
import { useT, useI18n } from '../lib/i18n.jsx';
import { qty as fq } from '../lib/format.js';

const NEW = '__new';
const UNITS = ['nos', 'kg', 'bag', 'ton', 'brass', 'cft', 'meter', 'ft', 'litre', 'set', 'box', 'roll'];

/**
 * Edit a list of lines. Each line is either picked from the list ({item_id}) or typed by hand ({typed, name, unit}).
 * `available` (item_id -> qty) limits the list to what is in stock; typed lines are not limited.
 */
export default function LinesEditor({ items, lines, onChange, available, withRate, allowTyped = true }) {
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
  const used = new Set(lines.filter((l) => !l.typed).map((l) => Number(l.item_id)));

  return (
    <div className="lines">
      {lines.map((l, idx) => {
        const it = byId[l.item_id];
        const max = available && l.item_id && !l.typed ? available[l.item_id] : undefined;
        const over = max !== undefined && Number(l.qty) > max;
        return (
          <div className="line" key={idx}>
            {l.typed ? (
              <div className="typed">
                <input value={l.name || ''} onChange={(e) => set(idx, { name: e.target.value })} placeholder={t('typeItemName')} required autoFocus aria-label={t('item')} />
                <select value={l.unit || 'nos'} onChange={(e) => set(idx, { unit: e.target.value })} aria-label={t('unit')}>
                  {UNITS.map((u) => <option key={u}>{u}</option>)}
                </select>
                <button type="button" className="link-btn" onClick={() => set(idx, { typed: false, name: '', item_id: '' })} title={t('selectItem')}>☰</button>
              </div>
            ) : (
              <select value={l.item_id || ''} required aria-label={t('item')}
                onChange={(e) => (e.target.value === NEW ? set(idx, { typed: true, item_id: '', unit: 'nos' }) : set(idx, { item_id: Number(e.target.value) }))}>
                <option value="">{t('selectItem')}</option>
                {allowTyped && <option value={NEW}>✏️ {t('typeNewItem')}</option>}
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
            )}
            <div className="line-qty">
              <input type="number" inputMode="decimal" min="0" step="any" placeholder={t('qty')} value={l.qty ?? ''}
                onChange={(e) => set(idx, { qty: e.target.value })} required className={over ? 'invalid' : ''} aria-label={t('qty')} />
              <span className="unit">{l.typed ? l.unit : it?.unit || ''}</span>
            </div>
            {withRate && (
              <input type="number" inputMode="decimal" min="0" step="any" placeholder={t('rate') + ' ₹'} value={l.rate ?? ''}
                onChange={(e) => set(idx, { rate: e.target.value })} className="line-rate" aria-label={t('rate')} />
            )}
            <button type="button" className="icon-btn" onClick={() => onChange(lines.filter((_, i) => i !== idx))} aria-label="remove">✕</button>
            {over && <span className="line-err">{t('available')}: {fq(max)}</span>}
            {l.typed && available && <span className="line-hint">{t('typedNotFromStock')}</span>}
          </div>
        );
      })}
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange([...lines, { item_id: '', qty: '' }])}>{t('addLine')}</button>
    </div>
  );
}

export const emptyLine = () => ({ item_id: '', qty: '' });

export const cleanLines = (lines, withRate) =>
  lines
    .filter((l) => Number(l.qty) > 0 && (l.typed ? l.name?.trim() : l.item_id))
    .map((l) => ({
      ...(l.typed ? { name: l.name.trim(), unit: l.unit || 'nos' } : { item_id: Number(l.item_id) }),
      qty: Number(l.qty),
      ...(withRate && l.rate !== '' && l.rate != null ? { rate: Number(l.rate) } : {}),
    }));
