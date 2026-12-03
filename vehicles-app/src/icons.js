// Original flat SVG icons for construction-site vehicles & machines (64x64).
const Y = '#F6B400';   // machine yellow
const YD = '#D99A00';  // yellow shade
const K = '#263238';   // dark
const G = '#90A4AE';   // grey
const L = '#ECEFF1';   // light
const B = '#81D4FA';   // glass
const R = '#E53935';   // red
const BL = '#1E88E5';  // blue

const wheel = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${K}"/><circle cx="${cx}" cy="${cy}" r="${(r * 0.42).toFixed(1)}" fill="${G}"/>`;
const track = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="${K}"/>`
  + Array.from({ length: Math.floor(w / 8) }, (_, i) => `<circle cx="${x + h / 2 + i * ((w - h) / Math.max(1, Math.floor(w / 8) - 1))}" cy="${y + h / 2}" r="${h * 0.26}" fill="${G}"/>`).join('');
const glass = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="${B}"/>`;
const ground = '<rect x="2" y="58" width="60" height="2" rx="1" fill="#CFD8DC"/>';

const ICONS = {
  excavator: ['Excavator / Hitachi / Poclain', `${ground}${track(6, 46, 36, 11)}
    <rect x="8" y="34" width="30" height="12" rx="2" fill="${Y}"/><rect x="8" y="40" width="30" height="3" fill="${YD}"/>
    <rect x="10" y="22" width="13" height="13" rx="2" fill="${Y}"/>${glass(12, 24, 9, 8)}
    <path d="M32 36 L44 14" stroke="${Y}" stroke-width="6" stroke-linecap="round"/>
    <path d="M44 14 L55 30" stroke="${YD}" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M51 29 L61 30 L58 42 L50 39 Z" fill="${K}"/>`],
  backhoe: ['Backhoe loader / JCB', `${ground}
    <rect x="12" y="32" width="40" height="13" rx="3" fill="${Y}"/><rect x="12" y="40" width="40" height="3" fill="${YD}"/>
    <rect x="22" y="14" width="16" height="19" rx="2" fill="${Y}"/>${glass(24, 16, 12, 11)}
    <path d="M14 34 L8 18 L3 30" stroke="${YD}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M1 28 L7 30 L5 37 L0 35 Z" fill="${K}"/>
    <path d="M50 36 L56 40" stroke="${YD}" stroke-width="4" stroke-linecap="round"/>
    <path d="M54 35 L63 36 L62 47 L53 46 Z" fill="${K}"/>
    ${wheel(22, 49, 9)}${wheel(46, 51, 7)}`],
  selfloader: ['Self-loading mixer / Fiori', `${ground}
    <rect x="8" y="42" width="48" height="5" rx="2" fill="${K}"/>
    <g transform="rotate(-16 40 33)"><rect x="25" y="24" width="30" height="18" rx="9" fill="${L}" stroke="${G}" stroke-width="2"/>
    <path d="M31 25 L37 41 M39 25 L45 41 M47 25 L53 41" stroke="${R}" stroke-width="2.5"/></g>
    <rect x="9" y="25" width="15" height="17" rx="2" fill="${Y}"/>${glass(11, 27, 11, 8)}
    <path d="M10 38 L3 38 L1 48 L9 48 Z" fill="${K}"/><path d="M9 40 L4 40" stroke="${YD}" stroke-width="3"/>
    ${wheel(18, 51, 7)}${wheel(46, 51, 7)}`],
  mixer: ['Transit mixer truck', `${ground}
    <rect x="4" y="42" width="56" height="5" rx="2" fill="${K}"/>
    <g transform="rotate(-12 26 32)"><rect x="6" y="22" width="36" height="20" rx="10" fill="${L}" stroke="${G}" stroke-width="2"/>
    <path d="M13 23 L19 41 M22 23 L28 41 M31 23 L37 41" stroke="${R}" stroke-width="2.5"/></g>
    <rect x="44" y="26" width="16" height="17" rx="2" fill="${BL}"/>${glass(50, 28, 8, 8)}
    ${wheel(12, 51, 6)}${wheel(26, 51, 6)}${wheel(51, 51, 6)}`],
  minimixer: ['Concrete mixer machine', `${ground}
    <path d="M18 54 L28 40 L38 54" stroke="${K}" stroke-width="3" fill="none"/>
    <g transform="rotate(-25 30 28)"><path d="M16 18 L44 18 L40 40 L20 40 Z" fill="${Y}" stroke="${YD}" stroke-width="2"/>
    <ellipse cx="30" cy="18" rx="14" ry="4" fill="${K}"/></g>
    <rect x="40" y="38" width="14" height="10" rx="2" fill="${R}"/><path d="M44 41 h6 M44 44 h6" stroke="#fff" stroke-width="1.5"/>
    ${wheel(48, 53, 5)}`],
  tractor: ['Tractor', `${ground}
    <rect x="26" y="32" width="28" height="12" rx="3" fill="${R}"/><rect x="50" y="34" width="5" height="8" rx="1" fill="${K}"/>
    <rect x="12" y="12" width="20" height="3" rx="1.5" fill="${K}"/><path d="M14 15 L14 34 M30 15 L30 34" stroke="${K}" stroke-width="2.5"/>
    <rect x="13" y="28" width="18" height="8" rx="2" fill="${R}"/>
    <path d="M42 22 L42 32" stroke="${K}" stroke-width="3" stroke-linecap="round"/>
    ${wheel(20, 46, 12)}${wheel(48, 51, 7)}`],
  trailer: ['Trolley / Trailer', `${ground}
    <rect x="4" y="22" width="46" height="20" rx="2" fill="${BL}"/>
    <path d="M4 29 H50 M4 35 H50" stroke="#1565C0" stroke-width="2"/>
    <rect x="4" y="22" width="46" height="3" fill="#1565C0"/>
    <path d="M50 40 L62 44" stroke="${K}" stroke-width="3" stroke-linecap="round"/>
    ${wheel(20, 48, 8)}${wheel(36, 48, 8)}`],
  tanker: ['Water / Diesel tanker', `${ground}
    <rect x="4" y="42" width="56" height="5" rx="2" fill="${K}"/>
    <rect x="5" y="22" width="38" height="20" rx="10" fill="${L}" stroke="${G}" stroke-width="2"/>
    <path d="M24 26 C20 31 20 35 24 36 C28 35 28 31 24 26 Z" fill="${BL}"/>
    <rect x="45" y="26" width="15" height="17" rx="2" fill="${Y}"/>${glass(50, 28, 8, 8)}
    ${wheel(12, 51, 6)}${wheel(26, 51, 6)}${wheel(51, 51, 6)}`],
  dumper: ['Dumper / Tipper / Hyva', `${ground}
    <rect x="4" y="42" width="56" height="5" rx="2" fill="${K}"/>
    <path d="M20 20 L61 15 L61 42 L22 42 Z" fill="${Y}"/><path d="M20 20 L61 15 L61 20 L21 25 Z" fill="${YD}"/>
    <rect x="4" y="25" width="15" height="18" rx="2" fill="${BL}"/>${glass(6, 27, 9, 8)}
    ${wheel(12, 51, 6)}${wheel(38, 51, 6)}${wheel(51, 51, 6)}`],
  truck: ['Truck', `${ground}
    <rect x="4" y="42" width="56" height="5" rx="2" fill="${K}"/>
    <rect x="4" y="18" width="38" height="24" rx="2" fill="${L}" stroke="${G}" stroke-width="2"/>
    <rect x="44" y="26" width="16" height="17" rx="2" fill="${R}"/>${glass(50, 28, 8, 8)}
    ${wheel(12, 51, 6)}${wheel(26, 51, 6)}${wheel(51, 51, 6)}`],
  crane: ['Crane / Hydra', `${ground}
    <rect x="4" y="38" width="50" height="8" rx="2" fill="${Y}"/>
    <rect x="44" y="28" width="12" height="11" rx="2" fill="${Y}"/>${glass(48, 30, 6, 6)}
    <path d="M14 38 L50 8" stroke="${YD}" stroke-width="6" stroke-linecap="round"/>
    <path d="M18 38 L24 26" stroke="${K}" stroke-width="3"/>
    <path d="M50 8 L50 22" stroke="${K}" stroke-width="1.5"/><path d="M47 22 h6 v3 a3 3 0 1 1 -6 0" fill="none" stroke="${K}" stroke-width="2"/>
    ${wheel(14, 50, 6)}${wheel(28, 50, 6)}${wheel(46, 50, 6)}`],
  roller: ['Road roller', `${ground}
    <rect x="22" y="28" width="30" height="16" rx="3" fill="${Y}"/><rect x="22" y="38" width="30" height="3" fill="${YD}"/>
    <rect x="28" y="12" width="20" height="3" rx="1.5" fill="${K}"/><path d="M30 15 V28 M46 15 V28" stroke="${K}" stroke-width="2.5"/>
    <rect x="8" y="34" width="24" height="22" rx="11" fill="${G}"/><rect x="12" y="38" width="16" height="14" rx="7" fill="${L}"/>
    ${wheel(50, 48, 9)}`],
  dozer: ['Bulldozer / Dozer', `${ground}${track(8, 45, 40, 12)}
    <rect x="12" y="30" width="32" height="15" rx="2" fill="${Y}"/><rect x="12" y="40" width="32" height="3" fill="${YD}"/>
    <rect x="16" y="16" width="15" height="15" rx="2" fill="${Y}"/>${glass(18, 18, 11, 9)}
    <path d="M44 38 L52 38" stroke="${K}" stroke-width="3"/>
    <path d="M51 24 C57 30 57 48 52 57 L60 57 L61 24 Z" fill="${G}" stroke="${K}" stroke-width="1.5"/>`],
  loader: ['Wheel loader', `${ground}
    <rect x="10" y="30" width="38" height="14" rx="3" fill="${Y}"/><rect x="10" y="39" width="38" height="3" fill="${YD}"/>
    <rect x="12" y="13" width="16" height="18" rx="2" fill="${Y}"/>${glass(14, 15, 12, 10)}
    <path d="M44 33 L54 40" stroke="${YD}" stroke-width="5" stroke-linecap="round"/>
    <path d="M52 32 L63 33 L62 47 L51 46 Z" fill="${K}"/>
    ${wheel(18, 48, 9)}${wheel(42, 48, 9)}`],
  grader: ['Motor grader', `${ground}
    <rect x="4" y="30" width="56" height="6" rx="2" fill="${Y}"/>
    <rect x="6" y="20" width="18" height="16" rx="2" fill="${Y}"/>${glass(8, 22, 8, 8)}
    <rect x="34" y="14" width="14" height="17" rx="2" fill="${Y}"/>${glass(36, 16, 10, 9)}
    <path d="M22 50 L36 44" stroke="${K}" stroke-width="3"/><path d="M24 54 L38 46" stroke="${G}" stroke-width="3"/>
    ${wheel(10, 48, 7)}${wheel(48, 48, 7)}${wheel(58, 48, 5)}`],
  forklift: ['Forklift', `${ground}
    <rect x="10" y="30" width="32" height="16" rx="3" fill="${Y}"/>
    <path d="M14 30 V14 H34 V30" stroke="${K}" stroke-width="2.5" fill="none"/>
    <rect x="44" y="8" width="4" height="46" fill="${K}"/><path d="M46 52 H62" stroke="${K}" stroke-width="3" stroke-linecap="round"/>
    <rect x="50" y="38" width="12" height="12" fill="#BC8A5F" stroke="#8D6E63"/>
    ${wheel(18, 50, 7)}${wheel(38, 50, 6)}`],
  pump: ['Concrete pump / Boom', `${ground}
    <rect x="4" y="42" width="56" height="5" rx="2" fill="${K}"/>
    <rect x="6" y="32" width="36" height="10" rx="2" fill="${L}" stroke="${G}" stroke-width="2"/>
    <path d="M12 32 L40 24 L16 16 L46 8" stroke="${R}" stroke-width="4" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
    <rect x="44" y="26" width="16" height="17" rx="2" fill="${L}" stroke="${G}" stroke-width="1.5"/>${glass(50, 28, 8, 8)}
    ${wheel(12, 51, 6)}${wheel(26, 51, 6)}${wheel(51, 51, 6)}`],
  pickup: ['Pickup / Bolero / Chhota haathi', `${ground}
    <path d="M4 34 H30 V24 Q31 20 35 20 H46 Q50 20 52 25 L56 32 H60 V44 H4 Z" fill="${L}" stroke="${G}" stroke-width="2"/>
    <path d="M35 23 H45 Q48 23 49 26 L51 31 H35 Z" fill="${B}"/>
    <path d="M4 34 H30" stroke="${G}" stroke-width="2"/>
    ${wheel(16, 47, 7)}${wheel(48, 47, 7)}`],
  car: ['Car / Jeep', `${ground}
    <path d="M4 32 L12 20 Q14 17 18 17 H44 Q48 17 50 21 L56 32 H60 V44 H4 Z" fill="${BL}"/>
    <path d="M14 30 L18 21 H30 V30 Z M33 21 H44 Q46 21 47 23 L50 30 H33 Z" fill="${B}"/>
    ${wheel(16, 46, 7)}${wheel(48, 46, 7)}`],
  bike: ['Bike / Scooty', `${ground}
    <circle cx="14" cy="44" r="10" fill="none" stroke="${K}" stroke-width="4"/><circle cx="50" cy="44" r="10" fill="none" stroke="${K}" stroke-width="4"/>
    <path d="M14 44 L26 32 H40 L50 44 M40 32 L36 20 H30" stroke="${G}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M22 28 Q28 22 38 26 L36 32 H24 Z" fill="${R}"/><rect x="14" y="26" width="10" height="4" rx="2" fill="${K}"/>`],
  generator: ['Generator / DG set', `${ground}
    <rect x="4" y="52" width="56" height="4" rx="1" fill="${K}"/>
    <rect x="6" y="20" width="52" height="32" rx="3" fill="${Y}"/><rect x="6" y="20" width="52" height="5" rx="2" fill="${YD}"/>
    <path d="M12 30 H30 M12 35 H30 M12 40 H30 M12 45 H30" stroke="${YD}" stroke-width="2.5"/>
    <rect x="38" y="30" width="14" height="14" rx="2" fill="${K}"/><circle cx="45" cy="37" r="3" fill="#69F0AE"/>
    <path d="M50 20 V12" stroke="${K}" stroke-width="3"/>`],
  compactor: ['Plate compactor / Vibrator', `${ground}
    <rect x="12" y="46" width="34" height="8" rx="1" fill="${K}"/>
    <rect x="16" y="32" width="26" height="14" rx="3" fill="${Y}"/><circle cx="29" cy="39" r="4" fill="${K}"/>
    <path d="M38 32 L54 12" stroke="${G}" stroke-width="3" stroke-linecap="round"/><path d="M50 10 L58 15" stroke="${K}" stroke-width="4" stroke-linecap="round"/>`],
  borewell: ['Drilling / Borewell rig', `${ground}
    <rect x="4" y="40" width="44" height="6" rx="2" fill="${K}"/>
    <path d="M28 40 L36 6 L40 6 L36 40" fill="${R}"/><path d="M38 6 V54" stroke="${G}" stroke-width="2"/>
    <rect x="44" y="28" width="15" height="16" rx="2" fill="${R}"/>${glass(49, 30, 8, 7)}
    ${wheel(12, 49, 6)}${wheel(24, 49, 6)}${wheel(51, 49, 6)}`],
};

/** Name -> icon guess, so existing types get nice icons without changing saved data. */
export const MATCH = [
  [/hitachi|poclain|poklen|excavat|tata ?hitachi|komatsu|pc ?\d/i, 'excavator'],
  [/jcb|backhoe|3dx/i, 'backhoe'],
  [/fiori|self ?load|ajax/i, 'selfloader'],
  [/transit|rmc/i, 'mixer'],
  [/mixer|miller|machine/i, 'minimixer'],
  [/tractor|trector|mahindra|swaraj|sonalika/i, 'tractor'],
  [/trailer|trailor|trolley|troli/i, 'trailer'],
  [/tanker|tencker|tanki|water/i, 'tanker'],
  [/dumper|tipper|hyva|dampar/i, 'dumper'],
  [/crane|hydra|farana/i, 'crane'],
  [/roller/i, 'roller'],
  [/dozer/i, 'dozer'],
  [/grader/i, 'grader'],
  [/loader/i, 'loader'],
  [/fork/i, 'forklift'],
  [/pump|boom/i, 'pump'],
  [/pickup|pik ?up|bolero|haathi|hathi|tempo/i, 'pickup'],
  [/car|jeep|scorpio|innova|gadi|suv/i, 'car'],
  [/bike|scoot|activa|splendor|motor ?cycle/i, 'bike'],
  [/generat|dg|genset/i, 'generator'],
  [/compact|vibrat|plate/i, 'compactor'],
  [/bore|drill|rig/i, 'borewell'],
  [/truck|eicher|lorry|ttruck/i, 'truck'],
];

export function svgOf(key, size = 32) {
  const it = ICONS[key];
  return it ? `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">${it[1].replace(/\s*\n\s*/g, '')}</svg>` : '';
}
export function guessIcon(name) {
  const m = MATCH.find(([re]) => re.test(name || ''));
  return m ? m[1] : 'truck';
}
export const ICON_LIST = Object.entries(ICONS).map(([k, v]) => ({ key: k, label: v[0], svg: svgOf(k, 64) }));
