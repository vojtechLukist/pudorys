import { createProject, normalizeFloor, type Floor, type Project } from '../core/model';

export function exportJson(floor: Floor, name = 'Půdorys'): string {
  const p: Project = createProject(name || 'Půdorys');
  p.floors = [structuredClone(floor)];
  return JSON.stringify(p, null, 1);
}

export function parseProject(text: string): Floor {
  const p = JSON.parse(text) as Project;
  if (p.version !== 1 || !Array.isArray(p.floors) || !p.floors[0]) throw new Error('Neplatný soubor projektu');
  return normalizeFloor(p.floors[0]);
}

interface DownloadsCap { save(o: { filename: string; data: Blob | string }): Promise<unknown> }

/** Uloží soubor: v artifactu přes capability `downloads`, jinak běžným stažením. */
export async function saveFile(filename: string, data: string | Blob): Promise<'saved' | 'copied' | 'failed'> {
  const blob = typeof data === 'string' ? new Blob([data], { type: 'application/json' }) : data;
  const text = typeof data === 'string' ? data : '';
  try {
    const claude = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
    const cap = claude ? ((await claude.use('downloads')) as DownloadsCap | null) : null;
    if (cap) { await cap.save({ filename, data: blob }); return 'saved'; }
  } catch { /* zamítnuto → záloha */ }
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename; a.click();
    return 'saved';
  } catch { /* ignoruj */ }
  if (!text) return 'failed';
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}
