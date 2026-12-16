/** Model je v celých mm; uživatel vidí a píše centimetry (půdorys nepotřebuje přesnější). */
export const fmtCm = (mm: number): string => {
  const v = Math.round(mm) / 10;
  return Number.isInteger(v) ? String(v) : v.toFixed(1).replace('.', ',');
};
/** Napsaný text v cm (povolena jedna desetinná čárka) → celé mm; NaN, když je prázdný. */
export const parseCm = (typed: string): number => {
  const t = typed.replace(',', '.').trim();
  if (t === '' || t === '.') return NaN;
  return Math.round(parseFloat(t) * 10);
};
/** Přidání znaku do zadávaného čísla: číslice, nebo jedna čárka s nejvýš jednou desetinnou číslicí. */
export function typeCm(typed: string, ch: string): string {
  if (ch === ',') return typed.includes(',') || typed === '' ? (typed === '' ? '0,' : typed) : typed + ',';
  if (!/^\d$/.test(ch)) return typed;
  const i = typed.indexOf(',');
  if (i >= 0) return typed.length - i > 1 ? typed : typed + ch;
  return typed.length < 5 ? typed + ch : typed;
}
