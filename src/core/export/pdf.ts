export interface PdfPage {
  /** JPEG (DCT) bajty celé stránky */
  jpeg: Uint8Array;
  /** rozměr obrázku v px */
  pxW: number; pxH: number;
  /** rozměr listu v mm */
  mmW: number; mmH: number;
}

const enc = new TextEncoder();
const PT_PER_MM = 72 / 25.4;
const num = (n: number) => (Math.round(n * 100) / 100).toString();

/** Minimální PDF: každá stránka = jeden JPEG přes celý list. Bez závislostí. */
export function makePdf(pages: PdfPage[], title = 'Půdorys'): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let len = 0;
  const push = (b: Uint8Array) => { chunks.push(b); len += b.length; };
  const text = (s: string) => push(enc.encode(s));
  const obj = (id: number, body: () => void) => { offsets[id] = len; text(`${id} 0 obj\n`); body(); text('\nendobj\n'); };

  text('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 10]));
  // 1 katalog, 2 strom stránek, 3 info, potom trojice (stránka, obsah, obrázek)
  const kids = pages.map((_, i) => `${4 + i * 3} 0 R`).join(' ');
  obj(1, () => text('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => text(`<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`));
  obj(3, () => text(`<< /Title <${[...('\uFEFF' + title)].map((c) => c.charCodeAt(0).toString(16).padStart(4, '0')).join('')}> /Producer (Půdorys) >>`.replace('Půdorys', 'Pudorys')));
  pages.forEach((p, i) => {
    const pid = 4 + i * 3, cid = pid + 1, iid = pid + 2;
    const W = p.mmW * PT_PER_MM, H = p.mmH * PT_PER_MM;
    obj(pid, () => text(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(W)} ${num(H)}] /Resources << /XObject << /Im0 ${iid} 0 R >> >> /Contents ${cid} 0 R >>`));
    const content = `q ${num(W)} 0 0 ${num(H)} 0 0 cm /Im0 Do Q`;
    obj(cid, () => text(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
    obj(iid, () => {
      text(`<< /Type /XObject /Subtype /Image /Width ${p.pxW} /Height ${p.pxH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg);
      text('\nendstream');
    });
  });
  const count = 4 + pages.length * 3;
  const xref = len;
  text(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let i = 1; i < count; i++) text(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  text(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  const out = new Uint8Array(len);
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
