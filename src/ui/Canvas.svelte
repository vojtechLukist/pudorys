<script lang="ts">
  import { WALL_PRESETS } from '../core/model';
  import { pointInFurniture } from '../core/furniture/geometry';
  import { onMount } from 'svelte';
  import { drawFloor } from '../render/draw';
  import { pan, pinch, toWorld, zoomAt, type Viewport } from '../render/viewport';
  import type { AppState } from './store.svelte';
  import { themeFrom, type PlanTheme } from '../render/theme';

  let { app }: { app: AppState } = $props();
  let canvas: HTMLCanvasElement;
  let box: HTMLDivElement;
  let w = $state(0), h = $state(0), dpr = 1;
  let raf = 0;
  let themeKey = '', themeVal: PlanTheme | undefined;
  function theme(): PlanTheme { if (!themeVal || themeKey !== app.theme) { themeVal = themeFrom(document.documentElement); themeKey = app.theme; } return themeVal; }

  function redraw() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const ctx = canvas?.getContext('2d');
      if (!ctx || !w) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFloor(ctx, w, h, app.floor, app.view, { theme: theme(), showDims: app.showDims && app.mode === 'plan', roofView: app.roofView, muted: app.mode === 'planner', furniture: app.mode === 'planner', furnitureSel: app.pl.selectedId, furnitureDrag: app.pl.dragPos, furnitureRot: app.pl.rotPreview, furnitureGhost: app.pl.armed && app.pl.hoverPose ? { catalogId: app.pl.armed.base ?? app.pl.armed.id, w: app.pl.armed.w, d: app.pl.armed.d, shape: app.pl.armed.shape, x: app.pl.hoverPose.x, y: app.pl.hoverPose.y, rotation: app.pl.hoverPose.rotation } : null, furnitureGuides: app.mode === 'planner' ? app.pl.guides : [], furnitureDims: app.mode === 'planner' ? app.pl.dims().map((d) => (app.fEdit?.field === 'gap' && app.fEdit.side === d.side ? { ...d, label: (app.fEdit.typed || '') + ' ▌' } : d)) : [], grid: app.snapGrid, preview: app.wall.preview(), selection: app.mode === 'plan' && app.tool === 'select' ? app.selection : null, dimEdit: app.dimEdit ? { wallId: app.dimEdit.wallId, opening: app.dimEdit.opening, diag: app.dimEdit.diag, thick: app.dimEdit.thick, typed: app.dimEdit.typed } : null, issues: app.closureIssues, notes: app.mode === 'plan' ? { show: app.showNotes, work: app.showWork, selectedId: app.tool === 'note' ? app.note.selectedId : null, drag: app.note.dragPos, draft: app.noteDraft } : undefined, drawStyle: { thickness: WALL_PRESETS[app.wallType].thickness, justify: app.justify }, openingPreview: app.isOpeningTool ? app.opening.preview : null });
    });
  }
  $effect(() => { void app.rev; void app.view.scale; void app.view.ox; void app.view.oy; void app.snapGrid; void app.dimEdit?.typed; void app.dimEdit?.wallId; void app.dimEdit?.diag; void app.dimEdit?.thick; void app.theme; void app.showDims; void app.showNotes; void app.showWork; void app.noteDraft?.text; void app.roofView; void app.mode; if (themeKey !== app.theme) themeVal = undefined; redraw(); });

  onMount(() => {
    const ro = new ResizeObserver(() => {
      dpr = window.devicePixelRatio || 1;
      w = box.clientWidth; h = box.clientHeight;
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      redraw();
    });
    ro.observe(box);
    return () => ro.disconnect();
  });

  // --- vstup ---
  const touches = new Map<number, { x: number; y: number }>();
  let drawingId: number | null = null;
  let selDrag: number | null = null;
  let gesture: { moved: boolean; dist: number; start: number; maxFingers: number } | null = null;
  /** Planner, dotyk: položka zasažená prstem při stisku a bod stisku (tažení položky místo posunu plátna) */
  let plHit: string | null = null;
  let plStart = { x: 0, y: 0 };
  const fingerDeg = (p: { x: number; y: number }, q: { x: number; y: number }) => (Math.atan2(q.y - p.y, q.x - p.x) * 180) / Math.PI;
  /** Planner: dva prsty na vybrané (odemčené) položce ji otáčejí s přichycením po 15°; jinde je to zoom. */
  function startRotate() {
    const sel = app.pl.selected; if (!sel || sel.locked) return;
    const [a, b] = [...touches.values()]; if (!a || !b) return;
    const tol = 14 / app.view.scale;
    if (pointInFurniture(sel, toWorld(app.view, a), tol) || pointInFurniture(sel, toWorld(app.view, b), tol)) app.pl.beginRotate(sel.id, fingerDeg(a, b));
  }
  let lastTap = 0;
  let lastTapPos = { x: -999, y: -999 };
  /** Dvojklepnutí = druhé klepnutí do 300 ms na tomtéž místě (≤ 16 px). */
  function isDouble(e: PointerEvent): boolean {
    const l = local(e); const t = performance.now();
    const dbl = t - lastTap < 300 && Math.hypot(l.x - lastTapPos.x, l.y - lastTapPos.y) <= 16;
    lastTap = t; lastTapPos = l;
    return dbl;
  }

  let lp: ReturnType<typeof setTimeout> | undefined;
  let lpAt = { x: 0, y: 0 };
  const clearLong = () => { clearTimeout(lp); lp = undefined; };
  function armLong(e: PointerEvent) {
    clearLong();
    if (app.mode !== 'plan' || (app.tool !== 'select' && app.tool !== 'note')) return;
    lpAt = { x: e.clientX, y: e.clientY };
    const touch = e.pointerType === 'touch', at = local(e);
    lp = setTimeout(() => {
      lp = undefined;
      if (touch) {
        if (!gesture || gesture.moved || touches.size !== 1) return;
        if (app.tool === 'note') { const h = app.note.hitAt(toWorld(app.view, at)); if (h) app.selectNote(h.id); }
        else { app.select.pick(toWorld(app.view, at)); app.syncDim(); app.touch(); }
      }
      if (app.tool === 'note') { if (app.note.selectedId) app.menu = { x: lpAt.x + 8, y: lpAt.y + 8 }; return; }
      const k = app.selection?.kind;
      if (k === 'wall' || k === 'opening') app.menu = { x: lpAt.x + 8, y: lpAt.y + 8 };
    }, 520);
  }
  const local = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const world = (e: PointerEvent) => toWorld(app.view, local(e));
  /** nástroje Šikmina a Prvky podkroví: klepnutí vkládá */
  const placing = () => app.tool === 'roof' || app.tool === 'attic';
  const place = (p: { x: number; y: number }) => { if (app.tool === 'roof') app.roofTap(p); else app.atticTap(p); };
  /** Poznámky: po vložení / dvojklepnutí se zaměří textové pole (musí se stát přímo v obsluze klepnutí, jinak iPad klávesnici neotevře). */
  /** při psaní textu klepnutí do prázdna jen ukončí úpravu (nevloží novou poznámku) */
  let noteEditing = false;
  function afterNote(r: 'inserted' | 'selected' | 'moved' | 'none', e: PointerEvent) {
    const dbl = isDouble(e);
    if (r === 'none' && noteEditing) { app.selectNote(null); noteEditing = false; }
    if (r === 'inserted' || (r === 'selected' && dbl)) app.focusNoteText();
    app.touch();
  }
  /** dotyk: poznámka pod prstem při stisku (tažení poznámky místo posunu plátna) */
  let noteHit: { id: string; part: 'body' | 'tip' } | null = null;
  let noteStart = { x: 0, y: 0 };
  const drawsWith = (e: PointerEvent) => app.mode === 'plan' && app.tool === 'wall' && (e.pointerType !== 'touch' || app.fingerDraw);

  function onDown(e: PointerEvent) {
    canvas.setPointerCapture(e.pointerId);
    // boční tlačítko pera (button 2) / guma (button 5): ukončí řetěz zdí
    if (e.pointerType === 'pen' && (e.button === 2 || e.button === 5) && app.mode === 'plan' && app.tool === 'wall') { app.wall.finish(); app.touch(); return; }
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, local(e));
      if (!gesture) gesture = { moved: false, dist: 0, start: performance.now(), maxFingers: 0 };
      gesture.maxFingers = Math.max(gesture.maxFingers, touches.size);
      if (touches.size === 1) armLong(e); else clearLong();
      if (app.mode === 'planner') { plHit = touches.size === 1 ? app.pl.hitAt(world(e))?.id ?? null : null; plStart = world(e); if (touches.size > 1) app.pl.up(); if (touches.size === 2) startRotate(); }
      if (app.mode === 'plan' && app.tool === 'note') { if (touches.size === 1) { noteEditing = !!app.noteDraft; app.commitNoteDraft(); noteHit = app.note.hitAt(world(e)); noteStart = local(e); } else noteHit = null; }
      if (drawsWith(e) && touches.size === 1) { drawingId = e.pointerId; app.wall.down(world(e)); app.touch(); }
      else if (drawingId !== null) { drawingId = null; }
      return;
    }
    // Planner: zdi jsou jen ke čtení; myš a pero vybírají / tahají nábytek, jinak posouvají plátno
    if (app.mode === 'planner' && e.button === 0 && e.pointerType !== 'touch') {
      if (app.pl.down(world(e))) { app.syncFDim(); selDrag = e.pointerId; app.touch(); return; }
      app.touch();
    }
    if ((e.button !== 0 && e.pointerType === 'mouse') || app.mode === 'planner') { gesture = null; touches.set(-1, local(e)); return; }
    if (app.tool === 'wall') { drawingId = e.pointerId; app.wall.down(world(e)); app.touch(); }
    else if (app.tool === 'note') { noteEditing = !!app.noteDraft; app.commitNoteDraft(); selDrag = e.pointerId; app.note.down(world(e)); app.touch(); }
    else if (placing()) { selDrag = e.pointerId; }
    else if (app.isOpeningTool) { app.opening.move(world(e)); app.touch(); selDrag = e.pointerId; }
    else { selDrag = e.pointerId; app.select.down(world(e)); app.syncDim(); app.touch(); armLong(e); }
  }

  function onMove(e: PointerEvent) {
    if (lp && Math.hypot(e.clientX - lpAt.x, e.clientY - lpAt.y) > 10) clearLong();
    if (e.pointerType === 'touch') {
      const prev = touches.get(e.pointerId); if (!prev) return;
      const cur = local(e);
      if (drawingId === e.pointerId) { touches.set(e.pointerId, cur); app.wall.move(world(e)); app.touch(); return; }
      if (app.mode === 'planner' && plHit && touches.size === 1 && (app.pl.dragging || Math.hypot(cur.x - prev.x, cur.y - prev.y) + (gesture?.dist ?? 0) > 8)) {
        touches.set(e.pointerId, cur);
        if (!app.pl.dragging) app.pl.beginDrag(plHit, plStart);
        if (gesture) gesture.moved = true;
        app.pl.move(world(e)); app.touch(); return;
      }
      if (app.mode === 'plan' && app.tool === 'note' && noteHit && touches.size === 1 && (app.note.dragging || Math.hypot(cur.x - noteStart.x, cur.y - noteStart.y) > 8)) {
        touches.set(e.pointerId, cur);
        if (!app.note.dragging) app.note.beginDrag(noteHit.id, noteHit.part, toWorld(app.view, noteStart));
        if (gesture) gesture.moved = true;
        app.note.move(world(e)); app.touch(); return;
      }
      if (touches.size === 2) {
        const ids = [...touches.keys()]; const a0 = touches.get(ids[0]!)!, b0 = touches.get(ids[1]!)!;
        touches.set(e.pointerId, cur);
        const a1 = touches.get(ids[0]!)!, b1 = touches.get(ids[1]!)!;
        if (app.mode === 'planner' && app.pl.rotating) { app.pl.rotateTo(fingerDeg(a1, b1)); if (gesture) gesture.moved = true; app.touch(); }
        else app.view = pinch(app.view, a0, b0, a1, b1);
      } else if (touches.size === 1) {
        app.view = pan(app.view, cur.x - prev.x, cur.y - prev.y);
        touches.set(e.pointerId, cur);
      } else touches.set(e.pointerId, cur);
      if (gesture) { gesture.dist += Math.hypot(cur.x - prev.x, cur.y - prev.y); if (gesture.dist > 8) gesture.moved = true; }
      return;
    }
    if (touches.has(-1)) { // pravé/prostřední tlačítko myši = posun
      const prev = touches.get(-1)!, cur = local(e);
      app.view = pan(app.view, cur.x - prev.x, cur.y - prev.y); touches.set(-1, cur); return;
    }
    if (app.mode === 'planner') { if (selDrag === e.pointerId) app.pl.move(world(e)); else app.pl.hover(world(e)); app.touch(); }
    else if (app.tool === 'wall') { app.wall.move(world(e)); app.touch(); }
    else if (app.tool === 'note') { if (selDrag === e.pointerId) { app.note.move(world(e)); app.touch(); } }
    else if (app.isOpeningTool) { app.opening.move(world(e)); app.touch(); }
    else if (selDrag === e.pointerId) { app.select.move(world(e)); app.touch(); }
  }

  function onUp(e: PointerEvent) {
    clearLong();
    if (e.pointerType === 'touch') {
      const wasDrawing = drawingId === e.pointerId;
      touches.delete(e.pointerId);
      if (app.mode === 'plan' && app.tool === 'note' && app.note.dragging) { app.note.up(world(e)); app.touch(); noteHit = null; if (touches.size === 0) gesture = null; return; }
      if (app.mode === 'planner' && app.pl.rotating) { app.pl.endRotate(); app.touch(); plHit = null; if (gesture) gesture.moved = true; }
      if (app.mode === 'planner' && app.pl.dragging) { app.pl.up(); app.touch(); plHit = null; if (touches.size === 0) gesture = null; return; }
      if (wasDrawing) {
        drawingId = null;
        if (isDouble(e)) app.wall.finish(); else app.wall.up(world(e));
        app.touch();
      }
      if (touches.size === 0 && gesture) {
        const quick = performance.now() - gesture.start < 350;
        if (!gesture.moved && quick && !wasDrawing) {
          if (gesture.maxFingers === 2) app.undo();
          else if (gesture.maxFingers === 3) app.redo();
          else if (app.mode !== 'plan') { if (gesture.maxFingers === 1) { app.pl.down(world(e)); app.syncFDim(); app.pl.up(); app.touch(); } }
          else if (gesture.maxFingers === 1 && app.tool === 'note') { afterNote(app.note.tap(world(e), !noteEditing), e); }
          else if (gesture.maxFingers === 1 && placing()) { place(world(e)); }
          else if (gesture.maxFingers === 1 && app.isOpeningTool) { app.opening.up(world(e)); app.touch(); }
          else if (gesture.maxFingers === 1 && app.tool === 'select') { app.select.pick(world(e)); app.syncDim(); app.touch(); }
        }
        gesture = null;
      }
      return;
    }
    if (touches.has(-1)) { touches.delete(-1); return; }
    if (drawingId === e.pointerId) {
      drawingId = null;
      if (isDouble(e)) app.wall.finish(); else app.wall.up(world(e));
      app.touch();
    } else if (selDrag === e.pointerId) {
      selDrag = null;
      if (app.mode === 'planner') { app.pl.up(); app.touch(); return; }
      if (app.tool === 'note') afterNote(app.note.up(world(e), !noteEditing), e);
      else if (placing()) place(world(e)); else if (app.isOpeningTool) app.opening.up(world(e)); else app.select.up(world(e));
      app.touch();
    } else touches.delete(e.pointerId);
  }

  function onWheel(e: WheelEvent) {
    e.preventDefault();
    const r = canvas.getBoundingClientRect();
    const at = { x: e.clientX - r.left, y: e.clientY - r.top };
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= 50 || e.deltaMode) app.view = zoomAt(app.view, at, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    else app.view = pan(app.view, -e.deltaX, -e.deltaY);
  }

  function onKey(e: KeyboardEvent) {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'TEXTAREA' || tag === 'INPUT') return; // píše se do pole, ne do výkresu
    if (app.mode === 'plan' && app.tool === 'note' && !e.ctrlKey) {
      if ((e.key === 'Delete' || e.key === 'Backspace') && app.note.selectedId) { app.deleteNote(); e.preventDefault(); return; }
      if (e.key === 'Escape') { app.selectNote(null); return; }
    }
    if (e.ctrlKey && e.key.toLowerCase() === 'z') { e.shiftKey ? app.redo() : app.undo(); e.preventDefault(); return; }
    if (e.ctrlKey && e.key.toLowerCase() === 'y') { app.redo(); e.preventDefault(); return; }
    if (app.mode === 'planner') {
      if (app.fEdit) {
        if (/^\d$/.test(e.key)) app.fKey(e.key);
        else if (e.key === ',' || e.key === '.') app.fKey(',');
        else if (e.key === 'Backspace') app.fKey('⌫');
        else if (e.key === 'Enter') app.fKey('OK');
        else if (e.key === 'Escape') app.fKey('ESC');
        else return;
        e.preventDefault(); return;
      }
      if (e.key === 'Escape') { app.pl.cancel(); app.pl.selectedId = null; app.touch(); }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && app.pl.selectedId) { app.deleteFurniture(); }
      else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && app.pl.selectedId) app.rotateFurniture(e.shiftKey ? -90 : 90);
      return;
    }
    if (app.mode === 'plan' && app.dimEdit) {
      if (/^\d$/.test(e.key)) app.dimKey(e.key);
      else if (e.key === ',' || e.key === '.') app.dimKey(',');
      else if (e.key === 'Backspace') app.dimKey('⌫');
      else if (e.key === 'Enter') app.dimKey('OK');
      else if (e.key === 'Escape') app.dimKey('ESC');
      else return;
      e.preventDefault(); return;
    }
    if (app.mode !== 'plan' || app.tool !== 'wall') return;
    if (/^\d$/.test(e.key)) app.wall.type(e.key);
    else if (e.key === ',' || e.key === '.') app.wall.type(',');
    else if (e.key === 'Backspace') app.wall.backspace();
    else if (e.key === 'Enter') app.wall.enter();
    else if (e.key === 'Escape') app.wall.finish();
    else return;
    app.touch(); e.preventDefault();
  }
</script>

<svelte:window onkeydown={onKey} />
<div class="box" bind:this={box}>
  <canvas bind:this={canvas}
    style="width:{w}px;height:{h}px"
    onpointerdown={onDown} onpointermove={onMove} onpointerup={onUp} onpointercancel={onUp}
    onwheel={onWheel} oncontextmenu={(e) => e.preventDefault()}></canvas>
</div>

<style>
  .box { position: absolute; inset: 0; }
  canvas { display: block; touch-action: none; }
</style>
