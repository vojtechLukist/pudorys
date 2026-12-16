// Co je nového: nejnovější verze nahoře. Při každém nasazení sem přibude záznam (česky, srozumitelně).
export interface Release { v: string; date: string; items: string[] }

export const CHANGELOG: Release[] = [
  { v: '0.1.1', date: '2026-12-16', items: [
    'Planner: nábytek se po zadání rozměru už nesmaže (klávesnice se zavírala dřív, než dokončil klik, a ten padl na tlačítko Smazat pod ní).',
    'Smazání položky se potvrzuje druhým klepnutím.',
    'Klepnutí do zdi otevře její panel, ne klávesnici.',
  ] },
  { v: '0.1.0', date: '2026-12-16', items: [
    'Tlačítko „Aktualizovat“: když je venku nová verze, objeví se dole lišta.',
    'V menu projektu je „Zkontrolovat aktualizace“ a číslo verze.',
    'Okno „Co je nového“ (to, co právě čtete).',
  ] },
];
