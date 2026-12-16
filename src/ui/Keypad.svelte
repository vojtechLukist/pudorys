<script lang="ts">
  import Icon from './Icon.svelte';
  let { typed, active, onkey, prompt = 'Zadejte délku zdi v cm…', idle = 'Klepněte Pencilem a začněte zeď', nextLabel = 'Další zeď', unit = 'cm', oncancel, onprev }:
    { typed: string; active: boolean; onkey: (k: string) => void; prompt?: string; idle?: string; nextLabel?: string; unit?: string; oncancel?: () => void; onprev?: () => void } = $props();
  /**
   * Klávesy reagují už při stisku. Když stisk klávesnici zavře (OK, zavřít), prohlížeč na dotykovém displeji po zvednutí
   * prstu pošle „klik“ na to, co je teď pod prstem (třeba tlačítko Smazat v panelu pod klávesnicí). Ten klik zahodíme.
   */
  function swallowClick(e: PointerEvent) {
    const x = e.clientX, y = e.clientY;
    const h = (ev: MouseEvent) => { window.removeEventListener('click', h, true); if (Math.hypot(ev.clientX - x, ev.clientY - y) < 48) { ev.stopPropagation(); ev.preventDefault(); } };
    window.addEventListener('click', h, true);
    setTimeout(() => window.removeEventListener('click', h, true), 800);
  }
  const press = (k: string) => (e: PointerEvent) => { e.preventDefault(); swallowClick(e); onkey(k); };
</script>

<section class="keypad panel" class:off={!active} aria-label="Zadání rozměru">
  <div class="kp-display">
    <div class="what"><small>{active ? 'Zadání rozměru' : 'Připraveno'}</small><b>{active ? prompt : idle}</b></div>
    <div class="kp-value">
      {#if active && typed}{typed}<span class="caret"></span>{:else if active}<span class="caret"></span>{:else}<span style="color:var(--text-disabled)">—</span>{/if}<span class="u">{unit}</span>
    </div>
    {#if onprev}<button class="btn icon ghost" aria-label="Předchozí" onpointerdown={(e) => { e.preventDefault(); swallowClick(e); onprev?.(); }}><Icon name="chevronLeft" /></button>{/if}
    {#if oncancel}<button class="btn icon ghost" aria-label="Zavřít" onpointerdown={(e) => { e.preventDefault(); swallowClick(e); oncancel?.(); }}><Icon name="x" /></button>{/if}
  </div>
  <div class="kp-grid">
    {#each ['7', '8', '9'] as k}<button class="key" onpointerdown={press(k)}>{k}</button>{/each}
    <button class="key fn" aria-label="Smazat znak" onpointerdown={press('⌫')}><Icon name="backspace" size={24} /></button>
    {#each ['4', '5', '6'] as k}<button class="key" onpointerdown={press(k)}>{k}</button>{/each}
    <button class="key ok" style="grid-column:4;grid-row:2 / span 3" onpointerdown={press('OK')}>OK</button>
    {#each ['1', '2', '3'] as k}<button class="key" onpointerdown={press(k)}>{k}</button>{/each}
    <button class="key" onpointerdown={press(',')}>,</button><button class="key" onpointerdown={press('0')}>0</button>
    <button class="key fn" onpointerdown={press('NEXT')}>{nextLabel}</button>
  </div>
</section>
