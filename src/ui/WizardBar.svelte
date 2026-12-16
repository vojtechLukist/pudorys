<script lang="ts">
  import Icon from './Icon.svelte';
  import type { AppState } from './store.svelte';
  let { app }: { app: AppState } = $props();
  let list = $state(false);
  const p = $derived(app.wizardProgress);
  const cur = $derived(app.wizardCurrent);
  const missing = $derived(app.wizardMissing);
  const pct = $derived(p.total ? Math.round((100 * p.done) / p.total) : 0);
</script>

{#if app.wizard.on}
  <section class="wizard panel" aria-label="Průvodce rozměry">
    <div class="wz-top"><b>{p.done} / {p.total} rozměrů</b><span>{pct} %</span></div>
    <div class="bar-track"><div class="bar-fill" style="width:{pct}%"></div></div>
    <div class="wz-now">
      {#if cur}<span class="chip neutral">{cur.group}</span>{/if}
      <div class="t"><small>Právě měříte</small><b>{cur ? cur.label : '—'}</b></div>
      <button class="btn icon ghost" aria-label="Ukončit průvodce" onclick={() => app.exitWizard()}><Icon name="x" /></button>
    </div>
    {#if list}
      <div class="wz-list">
        {#each missing as m}
          <button onclick={() => { app.wizardGo(m.index); list = false; }}><span>{m.item.group} · {m.item.label}</span>{#if m.skipped}<em>přeskočeno</em>{/if}</button>
        {:else}<div class="hint" style="padding:8px">Vše je změřeno.</div>{/each}
      </div>
    {/if}
    {#if cur?.type === 'roofPitch'}
      <div class="hint">Vyberte způsob měření v panelu a dopočítejte sklon.</div>
    {/if}
    <div class="wz-actions">
      {#if cur?.type === 'roofPitch'}<button class="btn" onclick={() => app.wizardPrev()}>Zpět</button><button class="btn" onclick={() => app.wizardSkip()}>Přeskočit</button>{/if}
      <button class="btn" onclick={() => (list = !list)}>Chybí ({missing.length})</button>
    </div>
  </section>
{/if}
