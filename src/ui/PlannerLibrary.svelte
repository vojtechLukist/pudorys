<script lang="ts">
  import { CATALOG, CATEGORY_NAMES, categoriesForRoom, itemsIn } from '../core/furniture/catalog';
  import type { Armed } from '../tools/furnitureTool';
  import type { AppState } from './store.svelte';
  import { fmtCm } from '../core/units';
  import Icon from './Icon.svelte';

  let { app }: { app: AppState } = $props();
  const ctx = $derived((void app.rev, app.pl.roomCtx));
  const cats = $derived(categoriesForRoom(ctx?.type));
  let cat = $state<string>('bedroom');
  // po klepnutí do jiné místnosti nabídne knihovna jako první její kategorii
  $effect(() => { cat = categoriesForRoom(ctx?.type)[0]!; });
  const list: Armed[] = $derived(cat === 'mine' ? app.templates : itemsIn(cat as never, CATALOG));
  const armedId = $derived((void app.rev, app.pl.armed?.id));
  const size = (i: Armed) => (i.shape === 'circle' ? 'ø ' + fmtCm(i.w) : fmtCm(i.w) + ' × ' + fmtCm(i.d)) + ' cm';
  function pick(i: Armed) { app.pl.arm(armedId === i.id ? null : i); app.pl.selectedId = null; app.touch(); }
</script>

<aside class="lib panel" aria-label="Knihovna vybavení">
  <header>
    <h3>Knihovna</h3>
    {#if ctx}<span class="chip neutral">{ctx.name || 'Místnost'}</span>{/if}
  </header>
  <div class="seg wrap">
    {#each cats as c}<button class:on={cat === c} onclick={() => (cat = c)}>{CATEGORY_NAMES[c]}</button>{/each}
    {#if app.templates.length}<button class:on={cat === 'mine'} onclick={() => (cat = 'mine')}>Moje</button>{/if}
  </div>
  <div class="lib-list" role="list">
    {#each list as i (i.id)}
      <div class="lib-row" role="listitem">
        <button class="lib-item" class:on={armedId === i.id} aria-pressed={armedId === i.id} onclick={() => pick(i)}>
          <b>{i.name}</b><span>{size(i)}</span>
        </button>
        {#if cat === 'mine'}<button class="btn icon ghost" aria-label="Smazat šablonu" onclick={() => app.deleteTemplate(i.id)}><Icon name="trash" size={20} /></button>{/if}
      </div>
    {/each}
  </div>
  <p class="hint">{armedId ? 'Klepněte do plánu, kam položka přijde.' : 'Vyberte položku a klepněte do plánu.'}</p>
</aside>
