# Podkroví – specifikace

Rozšíření záložky Půdorys o podkroví, tedy patro se šikminami. Šikminy se nekreslí jako čáry. Zadávají se **střešní roviny** a aplikace z nich v každém bodě patra spočítá světlou výšku. Z toho se pak samo odvodí všechno ostatní: čáry výšek v půdorysu, plochy, výšky příček, řezy i kontrola nábytku v Planneru.

Navazuje na `SPEC.md` (datový model, dvoufázové měření) a `PLANNER.md` (výška položek `h`).

---

## 1. Princip

- Patro má **rovný strop** (`ceilingHeight`, např. kleštiny ve 2 500 mm) a libovolný počet **střešních rovin**.
- **Světlá výška v bodě = minimum z rovného stropu a všech rovin, které nad bodem leží.**
- Všechno ostatní se z této funkce **dopočítává a neukládá**: čáry výšek, plochy podle výšky, horní hrany zdí, řezy. Data jsou tak vždy konzistentní.
- Funguje i pro patro bez šikmin, kde roviny prostě chybí. Podkroví je jen patro, které má roviny.

## 2. Prvky

| Prvek | Co se zadává | Poznámka |
|---|---|---|
| Střešní rovina | čára paty (zlom u nadezdívky), výška paty, sklon ve °, směr stoupání (kolmo od paty dovnitř), volitelná hranice | rovina končí, kde ji „přebije“ jiná rovina nebo rovný strop |
| Nadezdívka | výška od podlahy ke zlomu | = výška paty roviny, typicky se váže na obvodovou zeď |
| Rovný strop | výška | může být i jen v části patra (volitelný polygon) |
| Štítová zeď | běžná zeď | horní hrana se dopočítá podle rovin (lomená) |
| Příčka v podkroví | běžná zeď | výška = světlá výška pod ní, horní hrana sleduje šikminu |
| Střešní okno | rovina, poloha po patě, šířka, délka po šikmině, výška spodní hrany od podlahy | kreslí se v půdorysu jako průmět do roviny |
| Vikýř | obdélník v půdorysu napojený na rovinu, výška vlastního stropu, šířka čela | vyřízne v rovině otvor, uvnitř platí jeho strop |
| Komín | polygon | prochází střechou, překážka |
| Sloupek, vaznice, kleština | poloha + rozměr průřezu + výška | volitelné překážky, hlavně pro kontrolu nábytku |

## 3. Měření v terénu

Sklon se v praxi nedá změřit přímo, a tak se dopočítá. Aplikace nabídne tři způsoby a uživatel zvolí ten, který jde v místnosti změřit:

1. **Výška paty + výška rovného stropu + vodorovná vzdálenost** od zdi k místu, kde šikmina přechází v rovný strop.
2. **Výška paty + délka šikminy** měřená po povrchu od zlomu k rovnému stropu (nebo k hřebeni) + výška stropu.
3. **Dvě výšky ke šikmině** změřené svisle nahoru ve dvou bodech na kolmici od zdi, se zadanou vzdáleností obou bodů od zdi.

Ze zadaných hodnot se spočítá sklon. Když je zadáno víc, než je potřeba, aplikace ukáže nesoulad v mm, stejně jako u úhlopříček.

**Dva průchody:**

- **Skica**: v místnosti klepneš na zeď, kde začíná šikmina, a zvolíš „Šikmina“. Rovina dostane výchozí hodnoty (nadezdívka 1 000 mm, sklon 40°) a označí se jako odhad.
- **Doplnění rozměrů**: průvodce vyzve k zadání výšky nadezdívky a jedné z variant výše. Pro střešní okna se ptá na šířku, délku a výšku spodní hrany.

## 4. Zobrazení v půdorysu

- **Čáry výšek**: čárkované vrstevnice se štítkem, výchozí **h = 1,20 / 1,50 / 2,20 m**. Hodnoty jsou nastavitelné v projektu, hranice pro výměry je potřeba ověřit podle aktuální normy.
- **Nízké zóny** (pod první hranicí) se jemně podbarví nebo pošrafují.
- **Čára paty** (zlom) se kreslí tenkou plnou čarou, **hřeben** čerchovaně.
- **Střešní okno**: obdélník průmětu s křížem nebo symbolem střešního okna a popisem rozměru.
- **Vikýř**: obrys s vlastním popisem výšky.
- U místnosti se zobrazuje plocha **celková** a plocha **s výškou nad hranicí** (případně pro každé pásmo zvlášť).

## 5. Řez

- Nástroj **Řez**: nakreslíš čáru přes místnost a otevře se 2D pohled na řez.
  - podlaha, nadezdívka, šikmina, rovný strop, příčky, okna
  - kóty: výška paty, výška stropu, sklon, vodorovné vzdálenosti
- Řez je jen náhled, generuje se z dat a nic se v něm nekreslí ručně. Výborně slouží jako kontrola správného měření.
- Řez jde exportovat do PDF spolu s půdorysem.

## 6. Napojení na Planner

- Každá položka má výšku `h`. Planner kontroluje, že nad celým půdorysem položky je světlá výška ≥ `h`.
- Když není, položka se zvýrazní stejně jako u kolize a zobrazí se, o kolik mm chybí („skříň 2200: chybí 340 mm u zdi“).
- Položky s nízkou výškou (postel, komoda) se pod šikminu dají normálně dát.

## 7. Datový model

Rozšíření `floors[]` z `SPEC.md`:

```json
{
  "id": "f2",
  "name": "Podkroví",
  "elevation": 2900,
  "ceilingHeight": 2500,
  "ceilingArea": null,
  "roofPlanes": [{
    "id": "rp1",
    "eave": { "a": { "x": 0, "y": 0 }, "b": { "x": 9000, "y": 0 } },
    "eaveHeight": { "value": 1000, "status": "measured" },
    "pitchDeg": { "value": 40.0, "status": "derived" },
    "direction": 1,
    "boundary": null,
    "measure": { "method": "slopeLength", "values": { "slopeLength": 2050, "ceiling": 2500 } }
  }],
  "roofOpenings": [{
    "id": "ro1", "plane": "rp1", "kind": "roofWindow",
    "offset": { "value": 2400, "status": "estimated" },
    "width": 780, "lengthOnSlope": 1180, "sillHeight": 900
  }],
  "dormers": [],
  "obstacles": [{ "id": "ob1", "kind": "post", "x": 4500, "y": 2200, "w": 140, "d": 140, "h": null }],
  "heightContours": [1200, 1500, 2200]
}
```

- `eave` je čára paty roviny v souřadnicích patra. `direction` (+1/−1) určuje, na kterou stranu od paty rovina stoupá.
- `boundary` je volitelný polygon, který rovinu omezí (např. u valby nebo vikýře). `null` znamená, že platí celá polorovina.
- `measure` uchovává, jak se sklon zjistil. Původní naměřené hodnoty se nesmí ztratit, ani když se sklon dopočítá.
- Statusy `estimated / measured / derived` platí stejně jako v `SPEC.md` a průvodce rozměry je prochází stejně.
- Výškové funkce, vrstevnice, plochy po pásmech, horní hrany zdí a řezy jsou **vždy dopočítávané** v `core/geometry` a nikdy se neukládají.

## 8. Geometrie (pro implementaci)

- `heightAt(floor, x, y)` = min(`ceilingHeight`, výšky všech rovin nad bodem). Výška roviny = `eaveHeight + tan(pitch) × kolmá vzdálenost od paty` (ve směru `direction`, jen uvnitř `boundary`).
- Vrstevnice h = k: pro každou rovinu je to přímka rovnoběžná s patou ve vzdálenosti `(k − eaveHeight) / tan(pitch)`. Tu je potřeba oříznout místnostmi a místy, kde rovina neplatí.
- Plochy pásem: polygon místnosti oříznutý polorovinami vrstevnic (stejná knihovna jako pro spoje zdí).
- Horní hrana zdi: `heightAt` podél osy zdi, jako lomená čára z průsečíků s hranicemi rovin.
- Testy: sedlová střecha, jednostranná šikmina, valba (2 roviny v rohu), vikýř, střešní okno, místnost s rovným stropem jen v části.

## 9. Milníky

1. **K1 · Model a výpočet**: `roofPlanes` v modelu, `heightAt`, vrstevnice, plochy pásem. Jen testy, bez UI.
2. **K2 · Zadání šikminy**: nástroj Šikmina, panel vlastností, tři způsoby měření, nesoulad v mm, napojení na průvodce rozměry.
3. **K3 · Zobrazení**: vrstevnice, nízké zóny, pata, hřeben, plochy po pásmech u místností.
4. **K4 · Střešní okna, vikýře, překážky**.
5. **K5 · Řez**: nástroj a export řezu do PDF.
6. **K6 · Planner**: kontrola výšky položek pod šikminou.

## 10. Otevřené otázky

- [ ] Výchozí hranice pásem: nechat 1,20 / 1,50 / 2,20 m, nebo jiné podle normy, kterou používáš?
- [ ] Je potřeba zakreslovat i nepochozí půdu nad kleštinami (strop nad rovným stropem), nebo končíme rovným stropem?
- [ ] Měříš sklon i sklonoměrem v laseru (úhel přímo)? Pak přidat čtvrtý způsob: výška paty + úhel.
