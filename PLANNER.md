# Planner – specifikace (druhá záložka aplikace)

Planner je druhá záložka vedle **Půdorysu**. Do nakreslených místností v něm skládáš nábytek a vybavení ve skutečných rozměrech, třeba postel 200×200, dřez, WC nebo lednici. Každá věc se zobrazí jako půdorysná značka toho, co to je, ne jako prázdný obdélník. Uvidíš tak, jestli se to tam vejde, kolik zbude místa na průchod a kam co dát.

Navazuje na `SPEC.md`. Stejný projekt, stejný soubor, stejný design.

---

## 1. Vztah k záložce Půdorys

- Nahoře přepínač záložek: **Půdorys | Planner**. Projekt i zoom a posun plátna zůstávají při přepnutí stejné.
- V Planneru jsou zdi, okna a dveře **jen ke čtení**. Zobrazují se ztlumeně, ale dál se na ně přichytává.
- Když se v Půdorysu změní zeď, nábytek přilepený ke zdi se posune s ní. Co se pak nevejde nebo koliduje, Planner červeně zvýrazní.
- Ukládá se do `floors[].layers.furniture`. Pole je v datovém modelu připravené už od v1.

## 2. Workflow

1. Otevřeš Planner a klepneš do místnosti. Knihovna nabídne vybavení podle typu místnosti, v kuchyni tedy nejdřív kuchyňské věci.
2. Vybereš položku, například „Postel 200×200“. Rozměr jde hned změnit na klávesnici.
3. Položku přetáhneš do místnosti. U zdi se sama otočí zády ke zdi a přichytí se. Ukáže se kóta k nejbližším zdem a rohům a dá se přepsat číslem, stejně jako u oken.
4. Kolem položky se zobrazí **volná zóna**, tedy místo potřebné k používání (před postelí, před WC, mezi linkou a protější stěnou). Když se zóny překrývají nebo zasahují do dveří, Planner to ukáže oranžově. Jen upozorní, nic nezakáže.
5. Kuchyň: nástroj **Kuchyňská linka** vytáhne podél zdi linku z modulů po 600 mm. Jednotlivé moduly pak klepnutím zaměníš za dřez, myčku, varnou desku nebo lednici.

## 3. Katalog (výchozí rozměry, vše upravitelné)

Rozměry jsou v mm: šířka × hloubka. Volná zóna znamená doporučené místo před položkou a dá se změnit nebo vypnout.

| Kategorie | Položka | Rozměr (mm) | Volná zóna |
|---|---|---|---|
| Ložnice | Postel 90 / 140 / 160 / 180 / 200 | šířka × 2000 | 600 po stranách a v nohách |
| Ložnice | Postel vlastní | libovolný | 600 |
| Ložnice | Noční stolek | 450 × 400 | – |
| Ložnice | Šatní skříň | šířka × 600 | 800 před ní (dveře) |
| Ložnice | Komoda | 1000 × 450 | 600 |
| Obývák | Sedačka 3místná | 2200 × 950 | 600 |
| Obývák | Rohová sedačka | 2600 × 1800 (+ strana L/P) | 600 |
| Obývák | Konferenční stolek | 1100 × 600 | – |
| Obývák | TV stolek | 1800 × 400 | – |
| Jídelna | Stůl | 1600 × 900 | 750 kolem (židle) |
| Jídelna | Kulatý stůl | ø 1100 | 750 |
| Kuchyň | Spodní skříňka | 600 × 600 | 1200 před linkou |
| Kuchyň | Dřez (skříňka) | 600 / 800 × 600 | 1200 |
| Kuchyň | Myčka | 600 × 600 | 1200 |
| Kuchyň | Varná deska + trouba | 600 × 600 | 1200 |
| Kuchyň | Lednice | 600 × 650 | 1200 |
| Kuchyň | Ostrůvek | 1800 × 900 | 1000 kolem |
| Koupelna | WC závěsné | 360 × 540 | 600 před, 200 po stranách |
| Koupelna | Umyvadlo | 600 × 450 | 600 |
| Koupelna | Sprchový kout | 900 × 900 | 600 |
| Koupelna | Vana | 1700 × 750 | 600 |
| Koupelna | Pračka / sušička | 600 × 600 | 800 |
| Ostatní | Obdélník / kruh (obecný) | libovolný | volitelná |
| Ostatní | Psací stůl | 1400 × 700 | 800 (židle) |

Položky se dají uložit jako vlastní šablona, třeba „Moje postel 200×200“.

## 4. Ovládání

- **Přetažení**: prstem nebo Pencilem. Přichytává se k lícům zdí, rohům, jiným položkám (zarovnání hran) a mřížce.
- **Otočení**: tlačítko ↻ o 90°, dvěma prsty volně s přichycením po 15°.
- **Přilepit ke zdi**: zapnuto automaticky, když položka dojede k líci. Položka se otočí zády ke zdi a pak jezdí po zdi jako okno.
- **Kóty**: od položky k nejbližším zdem. Klepnutím na číslo zadáš přesnou vzdálenost.
- **Panel vlastností**: název, šířka, hloubka, výška, rotace, volná zóna, strana (L/P u rohové sedačky), zámek.
- Duplikovat, zamknout, smazat, Zpět/Znovu, to vše stejně jako v Půdorysu.
- **Kolize**: překryv dvou položek nebo položka přes zeď či dveře se zobrazí červeně, zóna v cestě oranžově.

## 5. Vzhled značek

- Půdorysné značky jako v architektonickém výkresu: tenké čáry a světlá výplň ve stylu záložky Půdorys.
  - Postel: polštáře a přehnutá přikrývka
  - Dřez: obdélník nebo ovál vaničky a baterie
  - Varná deska: 4 kruhy
  - WC: ovál mísy a nádržka
  - Vana a sprcha: vnitřní obrys a odtok
  - Skříň: úhlopříčka nebo čárkovaná dvířka
  - Sedačka: opěradlo a sedáky
- Volitelný popisek se jménem a rozměrem (vrstva zap/vyp).
- Volné zóny: velmi jemná šrafa nebo čárkovaný obrys, které nekonkurují nábytku.
- Kategorie lze barevně odlišit decentním odstínem: kuchyň, koupelna, nábytek.

## 6. Datový model

```json
"layers": {
  "furniture": [{
    "id": "fu1",
    "catalogId": "bed-200",
    "name": "Postel 200×200",
    "category": "bedroom",
    "w": 2000, "d": 2000, "h": 450,
    "x": 3200, "y": 1500,
    "rotation": 90,
    "room": "r2",
    "wall": { "id": "w4", "offset": 600 },
    "clearance": { "front": 600, "left": 600, "right": 600, "back": 0 },
    "locked": false,
    "connections": []
  }]
}
```

- `x`, `y` je střed položky v mm, `rotation` ve stupních.
- `wall` je vyplněné, když je položka přilepená ke zdi. Poloha se pak počítá ze zdi a `offset`, takže se při změně zdi posune s ní.
- `connections` je připravené pro pozdější profese. Dřez, myčka a pračka znamenají vodu a odpad, varná deska a trouba silový přívod. Z rozmístění se pak dají vygenerovat body pro ZTI a elektro (zásuvky, vývody).
- Katalog je samostatný JSON soubor, aby šel rozšiřovat bez zásahu do kódu.

## 7. Výstupy

- PDF „Plán vybavení“: půdorys s nábytkem, volitelně s kótami položek a zónami.
- Seznam položek (tabulka / CSV): místnost, položka, rozměr.

## 8. Milníky

1. **P1 · Záložky a vrstva**: přepínač Půdorys | Planner, zdi jen ke čtení, ukládání `furniture`.
2. **P2 · Katalog a vkládání**: knihovna podle místnosti, obecný obdélník a kruh, přetažení, otočení, panel vlastností.
3. **P3 · Přichytávání a kóty**: přilepení ke zdi, kóty ke zdem s přepisem číslem, zarovnání na jiné položky.
4. **P4 · Značky a zóny**: půdorysné symboly všech položek, volné zóny, kolize.
5. **P5 · Kuchyňská linka**: generování modulů podél zdi a záměna modulů.
6. **P6 · Export**: PDF plán vybavení a seznam položek.

## 9. Otevřené otázky

- [ ] Horní skříňky v kuchyni kreslit čárkovaně (jsou nad linkou), nebo až později?
- [ ] Je potřeba 3D náhled místnosti s nábytkem už teď, nebo až s 3D modelem domu?
- [ ] Má Planner umět víc variant rozmístění jedné místnosti (A / B) pro porovnání?
