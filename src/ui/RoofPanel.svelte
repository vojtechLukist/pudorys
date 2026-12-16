<script lang="ts">
  import { DEFAULT_HEIGHT_CONTOURS, type RoofMeasure } from '../core/model';
  import type { AppState } from './store.svelte';
  import { fmtCm, parseCm } from '../core/units';
  import Icon from './Icon.svelte';

  let { app }: { app: AppState } = $props();
  const p = $derived(app.selectedRoof);
  type Method = RoofMeasure['method'];
  const methods: [Method, string][] = [['ceilingRun', 'Strop + vzdálenost'], ['slopeLength', 'Délka šikminy'], ['twoHeights', 'Dvě výšky']];
  /** pole jednotlivých způsobů měření (klíč v `values`, popisek) */
  const fields: Record<Method, [string, string][]> = {
    ceilingRun: [['ceiling', 'Výška rovného stropu'], ['run', 'Vodorovně od paty ke stropu']],
    slopeLength: [['slopeLength', 'Délka šikminy po povrchu'], ['ceiling', 'Výška rovného stropu']],
    twoHeights: [['h1', 'Výška 1 (svisle ke šikmině)'], ['d1', 'Vzdálenost 1 od paty'], ['h2', 'Výška 2 (svisle ke šikmině)'], ['d2', 'Vzdálenost 2 od paty']],
  };
  const hints: Record<Method, string> = {
    ceilingRun: 'Změřte výšku rovného stropu a vodorovnou vzdálenost od paty (zlomu) k místu, kde šikmina přechází ve strop.',
    slopeLength: 'Změřte délku šikminy po povrchu od zlomu ke stropu a výšku rovného stropu.',
    twoHeights: 'Změřte svisle nahoru ke šikmině ve dvou místech na kolmici od zdi a u každého vzdálenost od paty.',
  };
  let method = $state<Method>('ceilingRun');
  let vals = $state<Record<string, string>>({});
  let eave = $state('');
  let bad = $state(false);
  let lastId = '';
  // při přepnutí na jinou šikminu načíst uložené měření
  $effect(() => {
    if (!p || p.id === lastId) return;
    lastId = p.id; bad = false; eave = '';
    method = p.measure?.method ?? 'ceilingRun';
    vals = p.measure ? Object.fromEntries(Object.entries(p.measure.values).map(([k, v]) => [k, fmtCm(v)])) : {};
  });
  function pick(m: Method) { method = m; vals = p?.measure?.method === m ? Object.fromEntries(Object.entries(p.measure.values).map(([k, v]) => [k, fmtCm(v)])) : {}; bad = false; }
  const ready = $derived(fields[method].every(([k]) => parseCm(vals[k] ?? '') > 0));
  function applyMeasure() {
    const values = Object.fromEntries(fields[method].map(([k]) => [k, parseCm(vals[k] ?? '')]));
    bad = !app.setRoofMeasure({ method, values } as RoofMeasure);
  }
  function applyEave() { const v = parseCm(eave); if (v >= 0 && v <= 6000 && eave) { app.setRoofEave(v); eave = ''; } }
  let contours = $state('');
  const ks = $derived(app.floor.heightContours ?? DEFAULT_HEIGHT_CONTOURS);
  function applyContours() {
    const v = contours.split(/[\s;]+/).filter(Boolean).map(parseCm).filter((x) => x > 0);
    if (v.length) { app.setContours(v); contours = ''; }
  }
  const eaves = [60, 80, 100, 120, 140].map((c) => c * 10);
  const ceilings = [230, 240, 250, 260].map((c) => c * 10);
  const st = (s: string) => (s === 'estimated' ? 'odhad' : s === 'measured' ? 'změřeno' : 'dopočteno');
  const cls = (s: string) => (s === 'estimated' ? 'warn' : 'ok');
</script>

{#if p}
  <aside class="props panel" class:short={app.wizard.on} aria-label="Vlastnosti šikminy">
    <header><h3>Šikmina {p.id}</h3><span class="chip {cls(p.pitchDeg.status)}">{st(p.pitchDeg.status)}</span></header>
    <div class="sect tight">
      <div class="stat"><span>Sklon</span><b class:est={p.pitchDeg.status === 'estimated'}>{String(p.pitchDeg.value).replace('.', ',')}°</b></div>
      <div class="stat"><span>Výška paty</span><b class:est={p.eaveHeight.status === 'estimated'}>{fmtCm(p.eaveHeight.value)} cm</b></div>
    </div>
    {#if p.mismatch}
      <div class="notice err"><Icon name="alert" size={20} /><span>Měření a uložený sklon se liší o {p.mismatch} mm.</span></div>
    {/if}

    <div class="sect"><div class="label">Výška paty (nadezdívka) · cm</div>
      <div class="seg wrap">{#each eaves as t}<button class:on={p.eaveHeight.value === t && p.eaveHeight.status === 'measured'} onclick={() => app.setRoofEave(t)}>{fmtCm(t)}</button>{/each}</div>
      <label class="field"><span class="pre">Jiná</span><input class="num" inputmode="decimal" placeholder="—" bind:value={eave} onkeydown={(e) => e.key === 'Enter' && applyEave()} /><span class="unit">cm</span>{#if eave}<button class="go" onclick={applyEave}>OK</button>{/if}</label>
    </div>

    <div class="sect"><div class="label">Sklon: co jste změřili</div>
      <div class="seg wrap">{#each methods as [m, n]}<button class:on={method === m} onclick={() => pick(m)}>{n}</button>{/each}</div>
      <div class="hint">{hints[method]}</div>
      {#each fields[method] as [k, n]}
        <label class="field"><span class="pre">{n}</span><input class="num" inputmode="decimal" placeholder="—" bind:value={vals[k]} onkeydown={(e) => e.key === 'Enter' && ready && applyMeasure()} /><span class="unit">cm</span></label>
      {/each}
      <button class="btn primary" disabled={!ready} onclick={applyMeasure}><Icon name="check" size={20} />Dopočítat sklon</button>
      {#if bad}<div class="notice err"><Icon name="alert" size={20} /><span>Z těchto hodnot sklon nevychází. Zkontrolujte, že strop je výš než pata.</span></div>{/if}
    </div>

    <div class="sect"><div class="label">Rovný strop (kleštiny)</div>
      <div class="row"><span>Podkroví do špičky (bez rovného stropu)</span><button class="switch" class:on={!!app.floor.noFlatCeiling} role="switch" aria-label="Bez rovného stropu" aria-checked={!!app.floor.noFlatCeiling} onclick={() => app.setCeiling({ noFlatCeiling: !app.floor.noFlatCeiling })}></button></div>
      {#if !app.floor.noFlatCeiling}
        <div class="seg wrap">{#each ceilings as t}<button class:on={app.floor.ceilingHeight === t} onclick={() => app.setCeiling({ ceilingHeight: t })}>{fmtCm(t)}</button>{/each}</div>
      {/if}
    </div>

    <div class="sect"><div class="label">Výšky v půdorysu</div>
      <div class="row"><span>Vrstevnice, zóny a plochy</span><button class="switch" class:on={app.roofView} role="switch" aria-label="Zobrazit vrstevnice" aria-checked={app.roofView} onclick={() => (app.roofView = !app.roofView)}></button></div>
      <div class="hint">Hranice: {ks.map((k) => fmtCm(k)).join(' · ')} cm</div>
      <label class="field"><span class="pre">Jiné</span><input class="num" placeholder="120 150 220" bind:value={contours} onkeydown={(e) => e.key === 'Enter' && applyContours()} /><span class="unit">cm</span>{#if contours}<button class="go" onclick={applyContours}>OK</button>{/if}</label>
      {#if app.floor.heightContours}<button class="btn sm" onclick={() => app.setContours(null)}>Výchozí hranice</button>{/if}
    </div>

    <div style="display:flex;gap:8px">
      <button class="btn" style="flex:1" onclick={() => app.flipRoof()}><Icon name="flip" size={20} />Přehodit stranu</button>
      <button class="btn danger icon" aria-label="Smazat šikminu" onclick={() => app.deleteRoof()}><Icon name="trash" size={20} /></button>
    </div>
  </aside>
{/if}
