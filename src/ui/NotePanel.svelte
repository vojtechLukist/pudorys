<script lang="ts">
  import { ANNOTATION_NAMES, NOTE_SIZES, type AnnotationKind } from '../core/model';
  import type { AppState } from './store.svelte';
  import Icon from './Icon.svelte';

  let { app }: { app: AppState } = $props();
  const n = $derived(app.selectedNote);
  const kinds = Object.entries(ANNOTATION_NAMES) as [AnnotationKind, string][];
  const kind = $derived(n?.kind ?? app.note.kind);
  const cm = $derived(n ? String(+(n.size / 10).toFixed(1)).replace('.', ',') : '');
  let el: HTMLTextAreaElement | undefined = $state();
  let confirmDel = $state(false);
  let delTimer: ReturnType<typeof setTimeout> | undefined;
  function askDelete() {
    if (!confirmDel) { confirmDel = true; clearTimeout(delTimer); delTimer = setTimeout(() => (confirmDel = false), 3000); return; }
    confirmDel = false; app.deleteNote();
  }
  $effect(() => { void n?.id; confirmDel = false; });
  $effect(() => { app.noteInput = el ?? null; return () => { app.noteInput = null; }; });
  // text v poli drží uživatel; po výběru jiné poznámky nebo po Zpět se přepíše z modelu
  $effect(() => { if (el && n && !app.noteDraft && el.value !== n.text) el.value = n.text; });
  const step = (dir: number) => { if (n) app.setNote({ size: n.size + dir * Math.max(10, Math.round((n.size * 0.1) / 10) * 10) }); };
  const anchorName = { wall: 'zdi', opening: 'otvoru', room: 'místnosti' } as const;
</script>

<aside class="props panel" aria-label="Poznámka">
  <header><h3>{n ? ANNOTATION_NAMES[n.kind] : 'Poznámka'}</h3></header>
  <div class="sect"><div class="label">{n ? 'Typ' : 'Co vložit'}</div>
    <div class="seg wrap">{#each kinds as [v, name]}<button class:on={kind === v} onclick={() => app.changeNoteType(v)}>{name}</button>{/each}</div></div>

  <div class="sect" class:off={!n}><div class="label">Text</div>
    <label class="field area"><textarea bind:this={el} rows="3" aria-label="Text poznámky" enterkeyhint="enter" autocapitalize="sentences"
      oninput={(e) => { if (n) app.noteDraft = { id: n.id, text: (e.target as HTMLTextAreaElement).value }; }}
      onblur={() => app.commitNoteDraft()}></textarea></label></div>

  {#if n}
    <div class="sect"><div class="label">Velikost písma</div>
      <div class="sizebox">
        <button class="btn icon" aria-label="Menší" onclick={() => step(-1)}><Icon name="minus" /></button>
        <label class="field"><input inputmode="decimal" aria-label="Výška písma v cm" value={cm}
          onchange={(e) => { const v = parseFloat((e.target as HTMLInputElement).value.replace(',', '.')); if (v > 0) app.setNote({ size: v * 10 }); else (e.target as HTMLInputElement).value = cm; }} onkeydown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /><span class="unit">cm</span></label>
        <button class="btn icon" aria-label="Větší" onclick={() => step(1)}><Icon name="plus" /></button>
      </div>
      <div class="seg">{#each Object.entries(NOTE_SIZES) as [k, v]}<button class:on={n.size === v} onclick={() => app.setNote({ size: v })}>{k}</button>{/each}</div>
      <div class="hint">Výška písma ve skutečném měřítku. V PDF 1:50 je 20 cm = 4 mm.</div>
    </div>
    <div class="row"><span>Tučně</span><button class="switch" class:on={n.bold} role="switch" aria-label="Tučně" aria-checked={n.bold} onclick={() => app.setNote({ bold: !n.bold })}></button></div>
    {#if n.kind !== 'workNote'}<div class="row"><span>Tisknout do PDF</span><button class="switch" class:on={n.print} role="switch" aria-label="Tisknout do PDF" aria-checked={n.print} onclick={() => app.setNote({ print: !n.print })}></button></div>{:else}<div class="hint">Pracovní poznámky se do PDF tisknou jen při zapnutí v exportu.</div>{/if}
    <div class="sect"><div class="label">Otočení · {n.rotation}°</div>
      <div class="seg"><button aria-label="Doleva o 90°" onclick={() => app.rotateNote(-90)}>↺ 90°</button><button aria-label="Doprava o 90°" onclick={() => app.rotateNote(90)}>↻ 90°</button></div>
      <div class="seg"><button onclick={() => app.rotateNote(-15)}>−15°</button><button onclick={() => app.setNote({ rotation: 0 })}>0°</button><button onclick={() => app.rotateNote(15)}>+15°</button></div>
    </div>
    {#if n.anchor}
      <div class="row"><span>Ukotveno ke {anchorName[n.anchor.type]}</span><button class="btn sm" onclick={() => app.detachNote()}>Odpojit</button></div>
    {:else}
      <div class="hint">Pusťte poznámku na zeď, otvor nebo pojmenovanou místnost a pojede s ní.</div>
    {/if}
    <button class="btn" onclick={() => app.duplicateNote()}><Icon name="layers" size={20} />Duplikovat</button>
    <button class="btn danger" onclick={askDelete}><Icon name="trash" size={20} />{confirmDel ? 'Opravdu smazat?' : 'Smazat'}</button>
  {:else}
    <p class="hint">Klepněte do výkresu a vloží se „{ANNOTATION_NAMES[app.note.kind].toLowerCase()}“. Poté napište text na klávesnici.</p>
  {/if}
</aside>

<style>
  .off { position: absolute; width: 1px; height: 1px; overflow: hidden; opacity: 0; pointer-events: none; }
  .sizebox { display: flex; gap: var(--sp-2); align-items: center; }
  .sizebox .field { flex: 1; min-width: 0; }
  .sizebox .btn { flex: none; }
</style>
