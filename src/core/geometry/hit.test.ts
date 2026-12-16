import { describe, expect, it } from 'vitest';
import { createFloor } from '../model';
import { hitTest } from './hit';

function room() {
  const f = createFloor();
  f.nodes = [{ id: 'n1', x: 0, y: 0, locked: false }, { id: 'n2', x: 4000, y: 0, locked: false }, { id: 'n3', x: 4000, y: 3000, locked: false }, { id: 'n4', x: 0, y: 3000, locked: false }];
  f.walls = [['w1', 'n1', 'n2'], ['w2', 'n2', 'n3'], ['w3', 'n3', 'n4'], ['w4', 'n4', 'n1']].map(([id, a, b]) => ({ id: id!, a: a!, b: b!, thickness: { value: 300, status: 'measured' as const }, justify: 'inner' as const, type: 'exterior' as const, height: null }));
  return f;
}

describe('klepnutí na zeď a na kótu', () => {
  const tol = 140; // 14 px při 10 mm/px
  it('těsně u popisku délky zeď pořád vybere zeď, ne kótu', () => {
    // popisek obvodové zdi leží ~620 mm nad čárou; klepnutí do těla zdi 330 mm od něj dřív otevřelo klávesnici
    expect(hitTest(room(), { x: 2000, y: -290 }, tol)).toEqual({ kind: 'wall', id: 'w1' });
    expect(hitTest(room(), { x: 2000, y: -150 }, tol)).toEqual({ kind: 'wall', id: 'w1' });
  });
  it('přímé klepnutí na popisek stále otevře kótu', () => {
    expect(hitTest(room(), { x: 2000, y: -620 }, tol)).toMatchObject({ kind: 'dim', id: 'w1' });
  });
});
