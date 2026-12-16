<script lang="ts">
  import Icon from './Icon.svelte';
  let { typed, active, onkey, prompt = 'Zadejte délku zdi v cm…', idle = 'Klepněte Pencilem a začněte zeď', nextLabel = 'Další zeď', unit = 'cm', oncancel, onprev }:
    { typed: string; active: boolean; onkey: (k: string) => void; prompt?: string; idle?: string; nextLabel?: string; unit?: string; oncancel?: () => void; onprev?: () => void } = $props();
  /**
   * Klávesy reagují na klepnutí (`click`), ne na stisk. Kdyby klávesnici zavíral už stisk (OK, zavřít), prohlížeč na iPadu
   * po zvednutí prstu / Pencilu pošle klik na to, co je teď pod ním, třeba na tlačítko Smazat v panelu pod klávesnicí.
   * Stisk jen zabrání přesunu zaměření (aby klávesa nebrala fokus plátnu nebo políčku).
   */
  const hold = (e: PointerEvent) => e.preventDefault();
  const press = (k: string) => () => onkey(k);
</script>

<section class="keypad panel" class:off={!active} aria-label="Zadání rozměru">
  <div class="kp-display">
    <div class="what"><small>{active ? 'Zadání rozměru' : 'Připraveno'}</small><b>{active ? prompt : idle}</b></div>
    <div class="kp-value">
      {#if active && typed}{typed}<span class="caret"></span>{:else if active}<span class="caret"></span>{:else}<span style="color:var(--text-disabled)">—</span>{/if}<span class="u">{unit}</span>
    </div>
    {#if onprev}<button class="btn icon ghost" aria-label="Předchozí" onpointerdown={hold} onclick={() => onprev?.()}><Icon name="chevronLeft" /></button>{/if}
    {#if oncancel}<button class="btn icon ghost" aria-label="Zavřít" onpointerdown={hold} onclick={() => oncancel?.()}><Icon name="x" /></button>{/if}
  </div>
  <div class="kp-grid">
    {#each ['7', '8', '9'] as k}<button class="key" onpointerdown={hold} onclick={press(k)}>{k}</button>{/each}
    <button class="key fn" aria-label="Smazat znak" onpointerdown={hold} onclick={press('⌫')}><Icon name="backspace" size={24} /></button>
    {#each ['4', '5', '6'] as k}<button class="key" onpointerdown={hold} onclick={press(k)}>{k}</button>{/each}
    <button class="key ok" style="grid-column:4;grid-row:2 / span 3" onpointerdown={hold} onclick={press('OK')}>OK</button>
    {#each ['1', '2', '3'] as k}<button class="key" onpointerdown={hold} onclick={press(k)}>{k}</button>{/each}
    <button class="key" onpointerdown={hold} onclick={press(',')}>,</button><button class="key" onpointerdown={hold} onclick={press('0')}>0</button>
    <button class="key fn" onpointerdown={hold} onclick={press('NEXT')}>{nextLabel}</button>
  </div>
</section>
