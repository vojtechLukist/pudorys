// Co je nového: nejnovější verze nahoře. Při každém nasazení sem přibude záznam (česky, srozumitelně).
export interface Release { v: string; date: string; items: string[] }

export const CHANGELOG: Release[] = [
  { v: '0.5.1', date: '2026-12-16', items: [
    'Uprostřed místností zůstal jen název a plocha. Plochy po pásmech výšky (podkroví) jsou teď v panelu vybrané místnosti.',
  ] },
  { v: '0.5.0', date: '2026-12-16', items: [
    'Nový nástroj „Poznámka“ (text do výkresu): nadpis, popisek, popisek s odkazem (šipka) a pracovní poznámka (žlutý lísteček, ve výchozím stavu se netiskne).',
    'Text se píše na systémové klávesnici iPadu, i víceřádkový. Velikost písma je libovolná (v cm) s předvolbami S / M / L, jde tučně a otáčet po 90° i 15°.',
    'Poznámka pustěná na zeď, otvor nebo pojmenovanou místnost se ukotví a jede s ní. Dlouhý stisk otevře menu (upravit, duplikovat, typ, smazat).',
    'Vrstvy Poznámky a Pracovní poznámky v horní liště. V PDF jsou tištěné poznámky, nadpis je i v razítku; pracovní poznámky jdou zapnout v exportu.',
  ] },
  { v: '0.4.0', date: '2026-12-16', items: [
    'Nový nástroj „Okno, vikýř, překážka“: střešní okno a vikýř se vloží na šikminu pod prstem, sloupek, vaznice, kleština a komín kamkoli.',
    'Vikýř vyřízne šikminu a uvnitř platí jeho strop; výšky, vrstevnice a plochy to zohledňují.',
    'Střešní okno se kreslí jako průmět do půdorysu, spodní a horní hrana se dopočítá. Průvodce rozměry se ptá na jeho polohu, šířku, délku a výšku spodní hrany.',
    'Smazání šikminy smaže i její okna a vikýře (Zpět je vrátí).',
  ] },
  { v: '0.3.0', date: '2026-12-16', items: [
    'Podkroví v půdorysu: čárkované vrstevnice výšek 1,20 / 1,50 / 2,20 m, nízká zóna pod první hranicí je podbarvená a šrafovaná, hřeben je čerchovaně se svou výškou.',
    'U místnosti je vedle celkové plochy i plocha po pásmech výšky.',
    'V panelu šikminy jde vrstevnice vypnout a změnit jejich hranice.',
  ] },
  { v: '0.2.0', date: '2026-12-16', items: [
    'Podkroví: nový nástroj Šikmina. Klepněte na zeď, kde začíná šikmina; rovina dostane odhad (nadezdívka 100 cm, sklon 40°) a stoupá do místnosti.',
    'Sklon se dopočítá ze tří způsobů měření: výška stropu + vzdálenost, délka šikminy, nebo dvě výšky. Když čísla nesedí, ukáže se nesoulad v mm (i v Kontrole).',
    'Průvodce rozměry se ptá i na výšku nadezdívky a sklon každé šikminy.',
    'Podkroví do špičky: přepínač „bez rovného stropu“ v panelu šikminy.',
    'Vrstevnice výšek, plochy podle výšky a řez přijdou v dalších verzích.',
  ] },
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
