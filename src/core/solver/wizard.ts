import { centroid } from '../geometry/vec';
import { namedRooms } from '../geometry/rooms';
import { OPENING_NAMES, type Floor } from '../model/types';

export type WizardType = 'wall' | 'diag' | 'thickness' | 'offset' | 'width' | 'roofEave' | 'roofPitch' | 'roOffset' | 'roWidth' | 'roLength' | 'roSill';

export interface WizardItem {
  /** stabilní klíč (pro „přeskočeno“) */
  key: string;
  type: WizardType;
  /** místnost / skupina, do které položka patří */
  group: string;
  label: string;
  /** už změřeno (status measured)? */
  done: boolean;
  wallId?: string;
  a?: string;
  b?: string;
  openingId?: string;
  roofId?: string;
  /** střešní okno */
  partId?: string;
}

/**
 * Seznam všeho, co se dá změřit, v pořadí „místnost po místnosti“ (ať nemusíš běhat po domě):
 * délky zdí → úhlopříčky čtyřúhelníku (2. je kontrolní) → otvory (od rohu A, šířka) → tloušťky zdí.
 * Zdi mimo místnosti jdou na konec. `done` rozlišuje změřené od odhadů.
 */
export function buildWizardItems(floor: Floor): WizardItem[] {
  const items: WizardItem[] = [];
  const used = new Set<string>();
  const rooms = namedRooms(floor).sort((p, q) => {
    const a = centroid(p.polygon), b = centroid(q.polygon);
    return a.y - b.y || a.x - b.x;
  });
  const wallDone = (id: string) => {
    const d = floor.dimensions.find((x) => x.kind === 'wallLength' && x.refs[0] === id);
    return d?.status === 'measured';
  };
  const addWall = (wallId: string, group: string) => {
    if (used.has(wallId)) return;
    used.add(wallId);
    items.push({ key: 'wall:' + wallId, type: 'wall', group, label: `Zeď ${wallId} – délka`, done: !!wallDone(wallId), wallId });
  };
  const addExtras = (wallIds: string[], group: string) => {
    for (const wid of wallIds) {
      const w = floor.walls.find((x) => x.id === wid);
      if (!w) continue;
      for (const o of floor.openings.filter((x) => x.wall === wid)) {
        const name = OPENING_NAMES[o.kind];
        items.push({ key: 'offset:' + o.id, type: 'offset', group, label: `${name} ${o.id} – vzdálenost od rohu A`, done: o.offset.status === 'measured', openingId: o.id });
        items.push({ key: 'width:' + o.id, type: 'width', group, label: `${name} ${o.id} – šířka`, done: o.width.status === 'measured', openingId: o.id });
      }
    }
    for (const wid of wallIds) {
      const w = floor.walls.find((x) => x.id === wid);
      if (w) items.push({ key: 'thickness:' + wid, type: 'thickness', group, label: `Zeď ${wid} – tloušťka`, done: w.thickness.status !== 'estimated', wallId: wid });
    }
  };

  rooms.forEach((r, i) => {
    const group = r.record?.name || `Místnost ${i + 1}`;
    const before = used.size;
    for (const w of r.walls) addWall(w, group);
    if (r.nodes.length === 4) {
      const n = r.nodes;
      const diagDone = (p: string, q: string) => floor.dimensions.some((d) => d.kind === 'diagonal' && d.status === 'measured' && d.refs.includes(p) && d.refs.includes(q));
      const pairs: [string, string, string][] = [[n[0]!, n[2]!, 'Úhlopříčka'], [n[1]!, n[3]!, 'Úhlopříčka (kontrolní)']];
      for (const [p, q, name] of pairs) {
        const key = `diag:${[p, q].sort().join('|')}`;
        if (items.some((x) => x.key === key)) continue;
        items.push({ key, type: 'diag', group, label: `${name} ${p}–${q}`, done: diagDone(p, q), a: p, b: q });
      }
    }
    void before;
    addExtras(r.walls, group);
  });
  const loose = floor.walls.map((w) => w.id).filter((id) => !used.has(id));
  for (const w of loose) addWall(w, 'Ostatní zdi');
  if (loose.length) addExtras(loose, 'Ostatní zdi');
  // podkroví: výška nadezdívky (zadá se číslem) a sklon (jedna ze tří variant v panelu)
  for (const rp of floor.roofPlanes ?? []) {
    items.push({ key: 'roofEave:' + rp.id, type: 'roofEave', group: 'Podkroví', label: `Šikmina ${rp.id} – výška nadezdívky`, done: rp.eaveHeight.status === 'measured', roofId: rp.id });
    items.push({ key: 'roofPitch:' + rp.id, type: 'roofPitch', group: 'Podkroví', label: `Šikmina ${rp.id} – sklon (výška stropu, vzdálenost…)`, done: rp.pitchDeg.status !== 'estimated', roofId: rp.id });
  }
  // střešní okna: poloha podél paty, šířka, délka po šikmině a výška spodní hrany
  for (const ro of floor.roofOpenings ?? []) {
    const n = 'Střešní okno ' + ro.id;
    items.push(
      { key: 'roOffset:' + ro.id, type: 'roOffset', group: 'Podkroví', label: n + ' – vzdálenost od začátku paty', done: ro.offset.status === 'measured', partId: ro.id },
      { key: 'roWidth:' + ro.id, type: 'roWidth', group: 'Podkroví', label: n + ' – šířka', done: ro.width.status === 'measured', partId: ro.id },
      { key: 'roLength:' + ro.id, type: 'roLength', group: 'Podkroví', label: n + ' – délka po šikmině', done: ro.lengthOnSlope.status === 'measured', partId: ro.id },
      { key: 'roSill:' + ro.id, type: 'roSill', group: 'Podkroví', label: n + ' – výška spodní hrany od podlahy', done: ro.sillHeight.status === 'measured', partId: ro.id },
    );
  }
  // tloušťky/otvory zdí, které jsou ve více místnostech, se nesmí zdvojit
  const seen = new Set<string>();
  return items.filter((it) => (seen.has(it.key) ? false : (seen.add(it.key), true)));
}

export interface WizardProgress { done: number; total: number }
export const wizardProgress = (items: WizardItem[]): WizardProgress => ({ done: items.filter((i) => i.done).length, total: items.length });
