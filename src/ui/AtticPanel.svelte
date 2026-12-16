<script lang="ts">
  import { OBSTACLE_NAMES, type ObstacleKind } from '../core/model';
  import { roofWindowGeom } from '../core/geometry/roof';
  import type { AppState } from './store.svelte';
  import { fmtCm, parseCm } from '../core/units';
  import Icon from './Icon.svelte';

  let { app }: { app: AppState } = $props();
  const a = $derived(app.selectedAttic);
  const kinds = Object.keys(OBSTACLE_NAMES) as ObstacleKind[];
  let buf = $state<Record<string, string>>({});
  let lastId = '';
  $effect(() => { const id = a ? a.kind + a.item.id : ''; if (id !== lastId) { lastId = id; buf = {}; } });

  function apply(key: string, min: number, max: number, fn: (mm: number) => void) {
    const v = parseCm(buf[key] ?? '');
    if (buf[key] && v >= min && v <= max) { fn(v); buf[key] = ''; }
  }
  function applyDeg(fn: (deg: number) => void) {
    const v = Number((buf.rot ?? '').replace(',', '.'));
    if (buf.rot && Number.isFinite(v)) { fn(((Math.round(v) % 360) + 360) % 360); buf.rot = ''; }
  }
  const st = (s: string) => (s === 'estimated' ? 'odhad' : 'změřeno');
  const geom = $derived(a?.kind === 'roofOpening' ? roofWindowGeom(app.floor, a.item) : null);
</script>

{#snippet num(key: string, label: string, cur: number, min: number, max: number, fn: (mm: number) => void, est = false)}
  <label class="field"><span class="pre">{label}</span><input class="num" class:est inputmode="decimal" placeholder={fmtCm(cur)} bind:value={buf[key]} onkeydown={(e) => e.key === 'Enter' && apply(key, min, max, fn)} /><span class="unit">cm</span>{#if buf[key]}<button class="go" onclick={() => apply(key, min, max, fn)}>OK</button>{/if}</label>
{/snippet}

{#if a?.kind === 'roofOpening'}
  {@const r = a.item}
  <aside class="props panel" class:short={app.wizard.on} aria-label="Vlastnosti střešního okna">
    <header><h3>Střešní okno {r.id}</h3><span class="chip {r.width.status === 'estimated' ? 'warn' : 'ok'}">{st(r.width.status)}</span></header>
    {#if geom}
      <div class="sect tight">
        <div class="stat"><span>Spodní hrana</span><b>{fmtCm(geom.sill)} cm</b></div>
        <div class="stat"><span>Horní hrana</span><b>{fmtCm(geom.top)} cm</b></div>
      </div>
    {/if}
    <div class="sect"><div class="label">Poloha a rozměry</div>
      {@render num('off', 'Od začátku paty', r.offset.value, 0, 20000, (v) => app.setRoofOpening({ offset: v }), r.offset.status === 'estimated')}
      {@render num('w', 'Šířka', r.width.value, 20, 3000, (v) => app.setRoofOpening({ width: v }), r.width.status === 'estimated')}
      {@render num('l', 'Délka po šikmině', r.lengthOnSlope.value, 20, 4000, (v) => app.setRoofOpening({ lengthOnSlope: v }), r.lengthOnSlope.status === 'estimated')}
      {@render num('s', 'Spodní hrana od podlahy', r.sillHeight.value, 0, 6000, (v) => app.setRoofOpening({ sillHeight: v }), r.sillHeight.status === 'estimated')}
      <div class="hint">Poloha se počítá od začátku paty šikminy {r.plane} podél ní.</div>
    </div>
    <button class="btn danger" onclick={() => app.deleteAttic()}><Icon name="trash" size={20} />Smazat okno</button>
  </aside>
{:else if a?.kind === 'dormer'}
  {@const d = a.item}
  <aside class="props panel" aria-label="Vlastnosti vikýře">
    <header><h3>Vikýř {d.id}</h3><span class="chip {d.width.status === 'estimated' ? 'warn' : 'ok'}">{st(d.width.status)}</span></header>
    <div class="sect"><div class="label">Rozměry (na šikmině {d.plane})</div>
      {@render num('w', 'Šířka čela', d.width.value, 20, 8000, (v) => app.setDormer({ width: v }), d.width.status === 'estimated')}
      {@render num('dep', 'Hloubka do místnosti', d.depth, 20, 8000, (v) => app.setDormer({ depth: v }))}
      {@render num('off', 'Od začátku paty', d.offset.value, 0, 20000, (v) => app.setDormer({ offset: v }), d.offset.status === 'estimated')}
      {@render num('set', 'Odsazení od paty', d.setback, 0, 8000, (v) => app.setDormer({ setback: v }))}
      {@render num('ceil', 'Výška stropu vikýře', d.ceilingHeight, 1000, 6000, (v) => app.setDormer({ ceilingHeight: v }))}
      <div class="hint">V obdélníku vikýře se šikmina vyřízne a platí jeho strop.</div>
    </div>
    <button class="btn danger" onclick={() => app.deleteAttic()}><Icon name="trash" size={20} />Smazat vikýř</button>
  </aside>
{:else if a?.kind === 'obstacle'}
  {@const o = a.item}
  {@const beam = o.kind === 'purlin' || o.kind === 'tie'}
  <aside class="props panel" aria-label="Vlastnosti překážky">
    <header><h3>{OBSTACLE_NAMES[o.kind]} {o.id}</h3></header>
    <div class="sect"><div class="label">Druh</div>
      <div class="seg wrap">{#each kinds as k}<button class:on={o.kind === k} onclick={() => app.setObstacleKind(k)}>{OBSTACLE_NAMES[k]}</button>{/each}</div>
    </div>
    <div class="sect"><div class="label">Rozměry a poloha</div>
      {@render num('w', 'Šířka', o.w, 20, 20000, (v) => app.setObstacle({ w: v }))}
      {@render num('d', 'Hloubka', o.d, 20, 20000, (v) => app.setObstacle({ d: v }))}
      {@render num('x', 'Střed X', o.x, -100000, 100000, (v) => app.setObstacle({ x: v }))}
      {@render num('y', 'Střed Y', o.y, -100000, 100000, (v) => app.setObstacle({ y: v }))}
      <label class="field"><span class="pre">Otočení</span><input class="num" inputmode="decimal" placeholder={String(o.rotation)} bind:value={buf.rot} onkeydown={(e) => e.key === 'Enter' && applyDeg((v) => app.setObstacle({ rotation: v }))} /><span class="unit">°</span>{#if buf.rot}<button class="go" onclick={() => applyDeg((v) => app.setObstacle({ rotation: v }))}>OK</button>{/if}</label>
    </div>
    <div class="sect"><div class="label">{beam ? 'Spodní hrana od podlahy' : 'Výška horní hrany'}</div>
      {@render num('h', beam ? 'Spodní hrana' : 'Výška', o.h ?? 0, 0, 6000, (v) => app.setObstacle({ h: v }))}
      {#if !beam}
        <button class="btn sm" class:active={o.h === null} onclick={() => app.setObstacle({ h: null })}>{o.h === null ? '✓ ' : ''}Až do stropu</button>
      {:else}
        <div class="hint">Pod vaznicí / kleštinou se dá projít a postavit nízký nábytek.</div>
      {/if}
    </div>
    <button class="btn danger" onclick={() => app.deleteAttic()}><Icon name="trash" size={20} />Smazat překážku</button>
  </aside>
{/if}
