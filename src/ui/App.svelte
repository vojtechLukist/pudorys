<script lang="ts">
  import Canvas from './Canvas.svelte';
  import Keypad from './Keypad.svelte';
  import WallPanel from './WallPanel.svelte';
  import RoomPanel from './RoomPanel.svelte';
  import OpeningPanel from './OpeningPanel.svelte';
  import RoofPanel from './RoofPanel.svelte';
  import AtticPanel from './AtticPanel.svelte';
  import WizardBar from './WizardBar.svelte';
  import ClosurePanel from './ClosurePanel.svelte';
  import ExportPanel from './ExportPanel.svelte';
  import PlannerLibrary from './PlannerLibrary.svelte';
  import FurniturePanel from './FurniturePanel.svelte';
  import NotePanel from './NotePanel.svelte';
  import Icon from './Icon.svelte';
  import { AppState } from './store.svelte';
  import { zoomAt } from '../render/viewport';
  import { OBSTACLE_NAMES, ANNOTATION_NAMES, type WallType, type Justify, type AnnotationKind } from '../core/model';
  import type { AtticKind } from './store.svelte';
  import { exportJson, parseProject, saveFile } from './files';
  import { updater, APP_VERSION } from './update.svelte';
  import { CHANGELOG } from './changelog';

  const app = new AppState();
  if (import.meta.env.DEV) (window as unknown as { __app: AppState }).__app = app;
  let toast = $state<{ text: string; kind: 'ok' | 'warn' | 'err' } | null>(null);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  const say = (text: string, kind: 'ok' | 'warn' | 'err' = 'ok') => { toast = { text, kind }; clearTimeout(toastTimer); toastTimer = setTimeout(() => (toast = null), 3200); };

  let fileInput: HTMLInputElement;
  let projectMenu = $state(false);
  // „Co je nového“: po aktualizaci se ukáže jednou, jinak z menu projektu.
  const latest = CHANGELOG[0]?.v ?? '';
  let showNews = $state((() => { try { const seen = localStorage.getItem('pudorys.seenVersion'); localStorage.setItem('pudorys.seenVersion', latest); return seen !== null && seen !== latest; } catch { return false; } })());
  let confirmClear = $state(false);
  let emptyHidden = $state(false);
  function clearAsk() {
    if (!confirmClear) { confirmClear = true; setTimeout(() => (confirmClear = false), 3000); return; }
    confirmClear = false; projectMenu = false; app.clear(); emptyHidden = false; say('Nový projekt');
  }
  async function save() {
    projectMenu = false;
    const r = await saveFile('pudorys.pudorys', exportJson(app.floor, app.projectName));
    if (r === 'saved') say('Uloženo'); else if (r === 'copied') say('Zkopírováno do schránky'); else say('Uložení se nepodařilo', 'err');
  }
  async function checkUpdate() {
    say('Hledám novou verzi…');
    const ready = await updater.check();
    if (!ready) say('Máte nejnovější verzi');
  }
  async function open(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0]; if (!f) return;
    try { app.replaceFloor(parseProject(await f.text())); say('Otevřeno'); } catch { say('Soubor nejde otevřít', 'err'); }
    (e.target as HTMLInputElement).value = '';
  }

  $effect(() => {
    document.documentElement.dataset.theme = app.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', app.theme === 'dark' ? '#171B1F' : '#F6F6F3');
  });

  // Při zadávání rozměru posune plátno tak, aby upravovaná zeď nezůstala pod panely.
  let panAnim = 0;
  function targetNodeIds(): string[] {
    const d = app.dimEdit; if (!d) return [];
    if (d.diag) return [d.diag.a, d.diag.b];
    const wid = d.wallId ?? d.thick ?? (d.opening ? app.floor.openings.find((o) => o.id === d.opening!.id)?.wall : undefined);
    const w = app.floor.walls.find((x) => x.id === wid);
    return w ? [w.a, w.b] : [];
  }
  function revealTarget() {
    const ids = targetNodeIds(); const dock = document.querySelector('.dock')?.getBoundingClientRect();
    if (!ids.length || !dock) return;
    const pts = ids.map((id) => app.floor.nodes.find((n) => n.id === id)).filter((n) => !!n).map((n) => ({ x: n!.x * app.view.scale + app.view.ox, y: n!.y * app.view.scale + app.view.oy }));
    if (!pts.length) return;
    const pad = 70, W = window.innerWidth, H = window.innerHeight;
    const sideDock = dock.left > W * 0.35;
    const free = { l: 120, t: 92, r: sideDock ? dock.left - 16 : W - 16, b: sideDock ? H - 16 : dock.top - 12 };
    const bb = { l: Math.min(...pts.map((p) => p.x)) - pad, r: Math.max(...pts.map((p) => p.x)) + pad, t: Math.min(...pts.map((p) => p.y)) - pad, b: Math.max(...pts.map((p) => p.y)) + pad };
    const fit = (lo: number, hi: number, flo: number, fhi: number) => (hi - lo > fhi - flo ? (flo + fhi) / 2 - (lo + hi) / 2 : lo < flo ? flo - lo : hi > fhi ? fhi - hi : 0);
    const dx = fit(bb.l, bb.r, free.l, free.r), dy = fit(bb.t, bb.b, free.t, free.b);
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
    const v0 = { ...app.view }, t0 = performance.now(), dur = 200;
    cancelAnimationFrame(panAnim);
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      app.view = { ...app.view, ox: v0.ox + dx * e, oy: v0.oy + dy * e };
      if (k < 1) panAnim = requestAnimationFrame(step);
    };
    panAnim = requestAnimationFrame(step);
  }
  const dimKeyNow = $derived(app.dimEdit ? [app.dimEdit.wallId, app.dimEdit.opening?.id, app.dimEdit.diag?.a, app.dimEdit.diag?.b, app.dimEdit.thick].join('|') : '');
  $effect(() => {
    if (!dimKeyNow) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(revealTarget));
    return () => cancelAnimationFrame(id);
  });

  const types: [WallType, string][] = [['exterior', 'Obvodová'], ['loadBearing', 'Nosná'], ['partition', 'Příčka'], ['drywall', 'SDK']];
  const justs: [Justify, string][] = [['inner', 'Vnitřní líc'], ['center', 'Osa'], ['outer', 'Vnější líc']];
  const tools = [['select', 'Výběr', 'select'], ['wall', 'Zeď', 'wall'], ['window', 'Okno', 'window'], ['door', 'Dveře', 'door'], ['passage', 'Otvor', 'opening'], ['roof', 'Šikmina', 'roof'], ['attic', 'Okno, vikýř, překážka', 'attic'], ['note', 'Poznámka', 'text']] as const;
  const atticKinds: [AtticKind, string][] = [['roofWindow', 'Střešní okno'], ['dormer', 'Vikýř'], ...(Object.entries(OBSTACLE_NAMES) as [AtticKind, string][])];

  function key(k: string) {
    if (app.mode === 'planner') { app.fKey(k); return; }
    if (app.dimEdit) { app.dimKey(k); return; }
    if (k === '⌫') app.wall.backspace();
    else if (k === 'OK') app.wall.enter();
    else if (k === 'NEXT') app.wall.finish();
    else app.wall.type(k);
    app.touch();
  }
  const zoom = (f: number) => (app.view = zoomAt(app.view, { x: window.innerWidth / 2, y: window.innerHeight / 2 }, f));

  const plan = $derived(app.mode === 'plan');
  const showEmpty = $derived(plan && app.rev >= 0 && app.floor.walls.length === 0 && app.tool === 'wall' && !app.wall.active && !app.dimEdit && !emptyHidden && !projectMenu);
  const showProps = $derived(plan && app.tool === 'select' && !app.dimEdit && !app.showClosure && !app.showExport);
  const issues = $derived(app.closureIssues.length);
  const hasWallMenu = $derived(app.rev >= 0 && app.selection?.kind === 'wall');
  const hasNoteMenu = $derived(app.rev >= 0 && app.tool === 'note' && !!app.note.selectedId);
  const hasOpMenu = $derived(app.rev >= 0 && app.selection?.kind === 'opening');
  const noteTypes = Object.entries(ANNOTATION_NAMES) as [AnnotationKind, string][];
  const menuPos = $derived(app.menu ? { x: Math.min(app.menu.x, window.innerWidth - 260), y: Math.min(app.menu.y, window.innerHeight - 220) } : null);
  void app.rev;
</script>

<main class="app">
  <Canvas {app} />

  <header class="topbar">
    <div class="bar panel">
      <button class="project btn ghost" aria-label="Projekt" aria-expanded={projectMenu} onclick={() => (projectMenu = !projectMenu)}>
        <b>{app.projectName || 'Půdorys'}</b><span>1. NP · {app.rev >= 0 && app.history.canUndo ? 'změněno' : 'uloženo v zařízení'}</span>
      </button>
    </div>
    <div class="bar panel">
      <button class="btn icon ghost" aria-label="Zpět" onclick={() => app.undo()} disabled={!(app.rev >= 0 && app.history.canUndo)}><Icon name="undo" /></button>
      <button class="btn icon ghost" aria-label="Znovu" onclick={() => app.redo()} disabled={!(app.rev >= 0 && app.history.canRedo)}><Icon name="redo" /></button>
    </div>
    <div class="bar panel tabs" role="tablist" aria-label="Záložky">
      <div class="seg">
        <button role="tab" aria-selected={plan} class:on={plan} onclick={() => app.setMode('plan')}>Půdorys</button>
        <button role="tab" aria-selected={!plan} class:on={!plan} onclick={() => app.setMode('planner')}>Planner</button>
      </div>
    </div>
    <div class="spacer"></div>
    {#if plan}
    <div class="bar panel">
      <button class="btn icon ghost" class:active={app.showNotes} aria-label="Poznámky" aria-pressed={app.showNotes} onclick={() => (app.showNotes = !app.showNotes)}><Icon name="text" /></button>
      <button class="btn icon ghost" class:active={app.showWork} aria-label="Pracovní poznámky" aria-pressed={app.showWork} onclick={() => (app.showWork = !app.showWork)}><Icon name="file" /></button>
      <button class="btn icon ghost" class:active={app.showDims} aria-label="Kóty" aria-pressed={app.showDims} onclick={() => (app.showDims = !app.showDims)}><Icon name="layers" /></button>
      <button class="btn ghost" class:active={app.wizard.on} aria-pressed={app.wizard.on} onclick={() => (app.wizard.on ? app.exitWizard() : app.startWizard())}>
        <Icon name="ruler" />{#if app.wizard.on || app.wizardProgress.done > 0}<span class="num">{app.wizardProgress.done}/{app.wizardProgress.total}</span>{:else}Rozměry{/if}
      </button>
      <button class="btn ghost" class:active={app.showClosure} class:warn-state={issues > 0} aria-label="Kontrola" onclick={() => { app.showExport = false; app.showClosure = !app.showClosure; }}>
        <Icon name={issues ? 'alert' : 'check'} />{#if issues}<span class="num">{issues}</span>{/if}
      </button>
      <div class="sep"></div>
      <button class="btn primary" style="min-height:44px" onclick={() => { app.showClosure = false; app.showExport = true; }}><Icon name="export" size={20} />Export</button>
    </div>
    {/if}
  </header>

  {#if projectMenu}
    <div class="menu-layer" role="presentation" onpointerdown={() => (projectMenu = false)}></div>
    <div class="pm menu panel" role="menu" tabindex="-1" style="z-index:16">
      <label class="field plain"><input value={app.projectName} aria-label="Název projektu" oninput={(e) => app.setProjectName((e.target as HTMLInputElement).value)} /></label>
      <button onclick={save}><span class="ic"><Icon name="file" size={22} /></span>Uložit do souboru</button>
      <button onclick={() => { projectMenu = false; fileInput.click(); }}><span class="ic"><Icon name="file" size={22} /></span>Otevřít soubor</button>
      <button onclick={() => app.setTheme(app.theme === 'dark' ? 'light' : 'dark')}><span class="ic"><Icon name={app.theme === 'dark' ? 'sun' : 'moon'} size={22} /></span>{app.theme === 'dark' ? 'Světlý režim' : 'Tmavý režim'}</button>
      <button onclick={checkUpdate} disabled={updater.checking}><span class="ic"><Icon name="info" size={22} /></span>Zkontrolovat aktualizace</button>
      <button onclick={() => { projectMenu = false; showNews = true; }}><span class="ic"><Icon name="text" size={22} /></span>Co je nového</button>
      <div class="ver">Verze {APP_VERSION}</div>
      <hr />
      <button class="danger" onclick={clearAsk}><span class="ic"><Icon name="trash" size={22} /></span>{confirmClear ? 'Opravdu smazat vše?' : 'Nový projekt'}</button>
    </div>
  {/if}
  <input type="file" accept=".pudorys,.json,application/json" bind:this={fileInput} onchange={open} hidden />

  {#if plan}
  <nav class="rail panel" aria-label="Nástroje">
    {#each tools as [id, name, ic], i}
      {#if i === 2}<div class="div"></div>{/if}
      <button class="tool" class:active={app.tool === id} aria-label={name} aria-pressed={app.tool === id} onclick={() => app.setTool(id)}>
        <Icon name={ic} size={26} /><span class="tip">{name}</span>
      </button>
    {/each}
  </nav>
  {/if}

  <div class="zoom panel">
    <button class="btn icon ghost" aria-label="Přiblížit" onclick={() => zoom(1.25)}><Icon name="plus" /></button>
    <button class="btn icon ghost" aria-label="Oddálit" onclick={() => zoom(0.8)}><Icon name="minus" /></button>
  </div>

  {#if plan && app.tool === 'wall' && !app.dimEdit && !app.showClosure && !app.showExport}
    <aside class="props wall panel" aria-label="Nastavení zdi">
      <header><h3>Nová zeď</h3></header>
      <div class="sect"><div class="label">Typ zdi</div>
        <div class="seg tight">{#each types as [v, n]}<button class:on={app.wallType === v} onclick={() => (app.wallType = v)}>{n}</button>{/each}</div></div>
      <div class="sect"><div class="label">Kreslená čára je</div>
        <div class="seg">{#each justs as [v, n]}<button class:on={app.justify === v} onclick={() => (app.justify = v)}>{n}</button>{/each}</div>
        <button class="btn sm" disabled={app.justify === 'center'} onclick={() => (app.justify = app.justify === 'inner' ? 'outer' : 'inner')}><Icon name="flip" size={20} />Přehodit stranu</button>
      </div>
      <div class="row"><span>Přichytávat k mřížce</span><button class="switch" class:on={app.snapGrid} role="switch" aria-label="Přichytávat k mřížce" aria-checked={app.snapGrid} onclick={() => (app.snapGrid = !app.snapGrid)}></button></div>
      <div class="row"><span>Kreslit prstem</span><button class="switch" class:on={app.fingerDraw} role="switch" aria-label="Kreslit prstem" aria-checked={app.fingerDraw} onclick={() => (app.fingerDraw = !app.fingerDraw)}></button></div>
    </aside>
  {/if}
  {#if plan && app.tool === 'attic' && !app.dimEdit && !app.showClosure && !app.showExport}
    <aside class="props wall panel" aria-label="Prvky podkroví">
      <header><h3>Vložit do podkroví</h3></header>
      <div class="sect"><div class="label">Co vložit</div>
        <div class="seg wrap">{#each atticKinds as [v, n]}<button class:on={app.atticKind === v} onclick={() => { app.atticKind = v; app.atticNote = ''; }}>{n}</button>{/each}</div></div>
      <p class="hint">Okno a vikýř se vkládají na šikminu pod prstem, překážka kamkoli. Rozměry doplníte potom.</p>
      {#if app.atticNote}<div class="notice err"><Icon name="alert" size={20} /><span>{app.atticNote}</span></div>{/if}
    </aside>
  {/if}
  {#if plan && app.tool === 'note' && !app.dimEdit && !app.showClosure && !app.showExport}<NotePanel {app} />{/if}
  {#if showProps}<WallPanel {app} /><RoomPanel {app} /><OpeningPanel {app} /><RoofPanel {app} /><AtticPanel {app} />{/if}
  {#if plan}<ClosurePanel {app} /><ExportPanel {app} />{:else}<PlannerLibrary {app} /><FurniturePanel {app} />{/if}

  {#if showEmpty}
    <section class="empty panel" style="pointer-events:none">
      <div class="badge"><Icon name="pencil" size={32} /></div>
      <h2>Nový projekt</h2>
      <p>Klepněte Pencilem a začněte kreslit první zeď. Rozměry doplníte potom.</p>
      <div class="acts" style="pointer-events:auto">
        <button class="btn primary" onclick={() => (emptyHidden = true)}><Icon name="wall" size={20} />Začít kreslit</button>
        <button class="btn" onclick={() => fileInput.click()}><Icon name="file" size={20} />Otevřít soubor</button>
      </div>
      <div class="gestures"><span class="chip">Pencil: kreslí</span><span class="chip">Prst: posun</span><span class="chip">2 prsty: zoom</span></div>
    </section>
  {/if}

  <div class="dock">
    {#if plan && app.tool === 'wall' && app.rev >= 0 && app.wall.active}
      <button class="btn primary" onpointerdown={(e) => { e.preventDefault(); app.wall.finish(); app.touch(); }}><Icon name="check" size={20} />Ukončit zeď</button>
    {/if}
    {#if plan && app.tool === 'roof' && !app.dimEdit}
      <div class="toast" role="status"><Icon name="roof" size={22} /><span>Klepněte na zeď, kde začíná šikmina</span><button class="btn" onclick={() => app.setTool('select')}>Zrušit</button></div>
    {/if}
    {#if app.wizardDone}
      <div class="toast ok"><Icon name="check" size={22} /><span>Průvodce prošel všechny rozměry</span><button class="btn" onclick={() => (app.wizardDone = false)}>OK</button></div>
    {/if}
    {#if plan}<WizardBar {app} />{/if}
    {#if !plan}
      {#if app.fEdit}
        <Keypad typed={app.fEdit.typed} active={true} onkey={key} prompt={app.fPrompt} unit={app.fEdit.field === 'rot' ? '°' : 'cm'}
          nextLabel={app.fEdit.field === 'rot' ? 'Hotovo' : app.fEdit.field === 'gap' ? 'Další kóta' : 'Další rozměr'} oncancel={() => app.fKey('ESC')} />
      {:else if app.rev >= 0 && app.pl.armed}
        <div class="toast" role="status"><Icon name="plus" size={22} /><span>Klepněte do plánu: {app.pl.armed.name}</span><button class="btn" onclick={() => { app.pl.arm(null); app.touch(); }}>Zrušit</button></div>
      {/if}
    {:else if app.dimEdit}
      {#if app.dimEdit.wallId}
        <div class="mv panel" style="padding:var(--sp-2) var(--sp-3)">
          <span class="label">Posune se</span>
          <div class="seg">
            {#each [['a', 'Začátek'], ['both', 'Oba konce'], ['b', 'Konec']] as [m, n]}
              <button class:on={app.dimEdit.move === m} onclick={() => app.setDimMove(m as 'a' | 'b' | 'both')}>{n}</button>
            {/each}
          </div>
        </div>
      {/if}
      <Keypad typed={app.dimEdit.typed} active={true} onkey={key} prompt={app.dimPrompt}
        nextLabel={app.wizard.on ? 'Přeskočit' : app.dimEdit.opening ? 'Další kóta' : 'Další zeď'}
        onprev={app.wizard.on ? () => app.wizardPrev() : undefined} oncancel={() => app.cancelDim()} />
    {:else if app.tool === 'wall'}
      <Keypad typed={app.wall.typed} active={app.rev >= 0 && app.wall.active} onkey={key}
        idle={app.justify === 'inner' ? 'Čára = vnitřní líc, zeď roste ven z místnosti' : app.justify === 'outer' ? 'Čára = vnější líc, zeď roste dovnitř' : 'Čára = osa zdi'} />
    {/if}
  </div>

  {#if showNews}
    <div class="scrim" role="presentation" style="z-index:30" onpointerdown={(e) => { if (e.target === e.currentTarget) showNews = false; }}>
      <div class="dialog" role="dialog" tabindex="-1" aria-label="Co je nového">
        <header><h2>Co je nového</h2><button class="btn icon ghost" aria-label="Zavřít" onclick={() => (showNews = false)}><Icon name="x" /></button></header>
        {#each CHANGELOG as r}
          <div class="sect"><div class="label">Verze {r.v} · {r.date}</div><ul class="news">{#each r.items as it}<li>{it}</li>{/each}</ul></div>
        {/each}
        <footer><button class="btn primary" onclick={() => (showNews = false)}>Rozumím</button></footer>
      </div>
    </div>
  {/if}

  {#if updater.ready}
    <div class="toast-pos upd"><div class="toast ok" role="status"><Icon name="check" size={22} /><span>Je tu nová verze aplikace</span><button class="btn primary" onclick={() => updater.reload()}>Aktualizovat</button></div></div>
  {/if}

  {#if toast}
    <div class="toast-pos"><div class="toast {toast.kind}" role="status"><Icon name={toast.kind === 'ok' ? 'check' : 'alert'} size={22} /><span>{toast.text}</span></div></div>
  {/if}

  {#if plan && app.menu && menuPos && (hasWallMenu || hasOpMenu || hasNoteMenu)}
    <div class="menu-layer" role="presentation" onpointerdown={() => (app.menu = null)}>
      <div class="menu panel" role="menu" tabindex="-1" style="left:{menuPos.x}px;top:{menuPos.y}px" onpointerdown={(e) => e.stopPropagation()}>
        {#if hasNoteMenu}
          <button onclick={() => { app.menu = null; app.focusNoteText(); }}><span class="ic"><Icon name="pencil" size={22} /></span>Upravit text</button>
          <button onclick={() => { app.duplicateNote(); app.menu = null; }}><span class="ic"><Icon name="layers" size={22} /></span>Duplikovat</button>
          {#each noteTypes as [k, name]}<button onclick={() => { app.changeNoteType(k); app.menu = null; }}><span class="ic"><Icon name={app.note.selected?.kind === k ? 'check' : 'text'} size={22} /></span>{name}</button>{/each}
          <hr />
          <button class="danger" onclick={() => { app.deleteNote(); app.menu = null; }}><span class="ic"><Icon name="trash" size={22} /></span>Smazat poznámku</button>
        {:else if hasWallMenu}
          <button onclick={() => { app.splitSelected(); app.menu = null; }}><span class="ic"><Icon name="split" size={22} /></span>Rozdělit uprostřed</button>
          <hr />
          <button class="danger" onclick={() => { app.deleteSelected(); app.menu = null; }}><span class="ic"><Icon name="trash" size={22} /></span>Smazat zeď</button>
        {:else}
          <button class="danger" onclick={() => { app.deleteOpening(); app.menu = null; }}><span class="ic"><Icon name="trash" size={22} /></span>Smazat otvor</button>
        {/if}
      </div>
    </div>
  {/if}
</main>
