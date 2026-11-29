import { useRef, useEffect, useState, forwardRef, useImperativeHandle } from 'react';
import { useT } from '../lib/i18n.jsx';

/** Finger/mouse signature. ref.current.toBlob() -> PNG Blob, or null if empty. */
const SignaturePad = forwardRef(function SignaturePad({ label }, ref) {
  const t = useT();
  const canvas = useRef(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = canvas.current;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext('2d');
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1b2a4a';
  }, []);

  const pos = (e) => {
    const r = canvas.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const down = (e) => {
    e.preventDefault();
    canvas.current.setPointerCapture(e.pointerId);
    drawing.current = true;
    const ctx = canvas.current.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(...pos(e));
  };
  const move = (e) => {
    if (!drawing.current) return;
    const ctx = canvas.current.getContext('2d');
    ctx.lineTo(...pos(e));
    ctx.stroke();
    if (empty) setEmpty(false);
  };
  const up = () => { drawing.current = false; };
  const clear = () => {
    const c = canvas.current;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    setEmpty(true);
  };

  useImperativeHandle(ref, () => ({
    isEmpty: () => empty,
    toBlob: () => new Promise((res) => {
      if (empty) return res(null);
      // White background so it prints well
      const c = canvas.current;
      const out = document.createElement('canvas');
      out.width = c.width; out.height = c.height;
      const ctx = out.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, out.width, out.height);
      ctx.drawImage(c, 0, 0);
      out.toBlob((b) => res(b), 'image/png');
    }),
  }), [empty]);

  return (
    <div className="sig">
      <div className="sig-head">
        <span className="field-label">{label || t('signature')} *</span>
        <button type="button" className="link-btn" onClick={clear}>{t('clear')}</button>
      </div>
      <canvas ref={canvas} className="sig-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
      {empty && <span className="sig-hint">{t('signHere')}</span>}
    </div>
  );
});
export default SignaturePad;
