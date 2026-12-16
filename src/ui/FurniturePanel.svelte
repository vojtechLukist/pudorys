<script lang="ts">
  import { CATEGORY_NAMES } from '../core/furniture/catalog';
  import type { AppState } from './store.svelte';
  import { fmtCm } from '../core/units';
  import Icon from './Icon.svelte';

  let { app }: { app: AppState } = $props();
  const f = $derived(app.selectedFurniture);
  let name = $state('');
  $effect(() => { name = f?.name ?? ''; });
  let confirmDel = $state(false);
  let delTimer: ReturnType<typeof setTimeout> | undefined;
  function askDelete() {
    if (!confirmDel) { confirmDel = true; clearTimeout(delTimer); delTimer = setTimeout(() => (confirmDel = false), 3000); return; }
    confirmDel = false; app.deleteFurniture();
  }
  $effect(() => { void f?.id; confirmDel = false; });
  const circle = $derived(f?.shape === 'circle');
  const dims = $derived<['w' | 'd' | 'h', string, number][]>(f ? (circle ? [['w', 'Průměr', f.w], ['h', 'Výška', f.h]] : [['w', 'Šířka', f.w], ['d', 'Hloubka', f.d], ['h', 'Výška', f.h]]) : []);
</script>

{#if f}
  <aside class="props panel" aria-label="Vlastnosti položky">
    <header>
      <h3>{f.name}</h3>
      <span class="chip neutral">{CATEGORY_NAMES[f.category]}</span>
    </header>
    <div class="sect"><div class="label">Název</div>
      <label class="field plain"><input bind:value={name} onkeydown={(e) => e.key === 'Enter' && name.trim() && app.setFurniture({ name: name.trim() })} onblur={() => name.trim() && name !== f.name && app.setFurniture({ name: name.trim() })} /></label>
    </div>
    <div class="sect"><div class="label">Rozměr</div>
      <div class="seg dimseg">
        {#each dims as [k, n, v]}
          <button class:on={app.fEdit?.field === k} onclick={() => app.openFurnDim(k)}><small>{n}</small><b>{fmtCm(v)}</b></button>
        {/each}
      </div>
      <div class="hint">cm · klepněte a napište číslo</div>
    </div>
    <div class="sect"><div class="label">Otočení · {f.rotation}°</div>
      <div class="seg">
        <button aria-label="Doleva o 90°" onclick={() => app.rotateFurniture(-90)}>↺ 90°</button>
        <button aria-label="Doprava o 90°" onclick={() => app.rotateFurniture(90)}>↻ 90°</button>
        <button class:on={app.fEdit?.field === 'rot'} onclick={() => app.openFurnDim('rot')}>Úhel…</button>
      </div>
      <div class="seg">
        <button onclick={() => app.rotateFurniture(-15)}>−15°</button>
        <button onclick={() => app.rotateFurniture(15)}>+15°</button>
      </div>
    </div>
    {#if f.catalogId === 'sofa-corner'}
      <div class="sect"><div class="label">Strana ramene</div>
        <div class="seg"><button class:on={f.side === 'L'} onclick={() => app.setFurniture({ side: 'L' })}>Levá</button><button class:on={f.side !== 'L'} onclick={() => app.setFurniture({ side: 'R' })}>Pravá</button></div></div>
    {/if}
    <div class="row"><span>Přilepeno ke zdi</span><button class="switch" class:on={!!f.wall} role="switch" aria-label="Přilepit ke zdi" aria-checked={!!f.wall} onclick={() => app.toggleAttach()}></button></div>
    <div class="hint">Klepnutím na kótu u položky zadáte přesný odstup od zdi.</div>
    <div class="row"><span>Zamknout</span><button class="switch" class:on={f.locked} role="switch" aria-label="Zamknout" aria-checked={f.locked} onclick={() => app.setFurniture({ locked: !f.locked })}></button></div>
    <button class="btn" onclick={() => app.duplicateFurniture()}><Icon name="layers" size={20} />Duplikovat</button>
    <button class="btn" onclick={() => app.saveTemplate()}><Icon name="file" size={20} />Uložit jako šablonu</button>
    <button class="btn danger" onclick={askDelete}><Icon name="trash" size={20} />{confirmDel ? 'Opravdu smazat?' : 'Smazat'}</button>
  </aside>
{/if}
