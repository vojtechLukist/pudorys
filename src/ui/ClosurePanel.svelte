<script lang="ts">
  import Icon from './Icon.svelte';
  import type { AppState } from './store.svelte';
  let { app }: { app: AppState } = $props();
  const issues = $derived(app.closureIssues);
</script>

{#if app.showClosure}
  <aside class="props wide panel" aria-label="Kontrola uzávěru">
    <header><h3>Kontrola uzávěru</h3>
      <span class="chip {issues.length ? 'err' : 'ok'}">{issues.length ? issues.length + ' nesoulad' + (issues.length > 1 ? 'y' : '') : 'v pořádku'}</span>
      <button class="btn icon ghost head-x" aria-label="Zavřít" onclick={() => (app.showClosure = false)}><Icon name="x" /></button>
    </header>
    {#if issues.length === 0}
      <div class="notice ok"><Icon name="check" size={20} /><span>Naměřené rozměry si navzájem odpovídají.</span></div>
      <p class="hint">Kontrola hlídá obvod místností, úhlopříčky a pravé úhly v rozích. Čím víc rozměrů změříte, tím víc umí odhalit.</p>
    {:else}
      {#each issues as i}
        <div class="issue" class:angle={i.kind === 'angle'}>
          <div>{i.message}</div>
          <div class="acts">
            {#if i.fix}<button class="btn primary" onclick={() => app.resolveIssue(i)}>Rozpustit chybu</button>{/if}
            {#if i.kind !== 'angle'}<button class="btn" onclick={() => app.remeasureIssue(i)}>Přeměřit</button>{/if}
          </div>
        </div>
      {/each}
      <p class="hint">„Rozpustit“ rozdělí chybu mezi kóty tak, aby výkres seděl. Původní naměřené číslo se uchová v souboru.</p>
    {/if}
  </aside>
{/if}
