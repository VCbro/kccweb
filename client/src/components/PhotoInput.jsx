import { useState } from 'react';
import { uploadFile, fileUrl } from '../lib/api.js';
import { useT } from '../lib/i18n.jsx';
import { useToast } from './ui.jsx';

/** Uploads immediately on pick; value = array of file ids. Camera opens directly on phones. */
export default function PhotoInput({ value, onChange, locationId, max = 6, single }) {
  const t = useT();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const ids = value || [];

  const pick = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    setBusy(true);
    try {
      const out = [...ids];
      for (const f of files.slice(0, max - ids.length)) {
        const r = await uploadFile(f, locationId);
        out.push(r.id);
      }
      onChange(single ? out.slice(-1) : out);
    } catch (err) {
      toast(err.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="photos">
      {ids.map((id) => (
        <div key={id} className="photo-thumb">
          <a href={fileUrl(id)} target="_blank" rel="noreferrer"><img src={fileUrl(id)} alt="bill" onError={(e) => { e.currentTarget.replaceWith(Object.assign(document.createElement('span'), { textContent: 'PDF' })); }} /></a>
          <button type="button" className="photo-x" onClick={() => onChange(ids.filter((x) => x !== id))} aria-label="remove">✕</button>
        </div>
      ))}
      {ids.length < max && (
        <label className={`photo-add ${busy ? 'busy' : ''}`}>
          <input type="file" accept="image/*,application/pdf" capture="environment" multiple={!single} onChange={pick} disabled={busy} hidden />
          {busy ? <span className="spinner" /> : t('takePhoto')}
        </label>
      )}
    </div>
  );
}

export function Thumbs({ ids }) {
  if (!ids?.length) return null;
  return (
    <div className="photos">
      {ids.map((id) => (
        <a key={id} className="photo-thumb" href={fileUrl(id)} target="_blank" rel="noreferrer"><img src={fileUrl(id)} alt="bill" loading="lazy" /></a>
      ))}
    </div>
  );
}
