# Půdorys app – specifikace v1 (kreslení 1 patra na iPadu)

Dec 11, 2026 · @Vojta

## Cíl a rozsah v1

V1 je aplikace na iPad, ve které přímo v domě změříš a nakreslíš jedno patro: zdi, okna, dveře a místnosti, přesně na milimetry a rychleji než na papír. Výstupem je čistý půdorys s kótami (PDF) a datový soubor, ze kterého později vznikne 3D model a výkresy pro profese.

**Ve v1 je:**

- Zdi s tloušťkou, automatické napojení rohů (L, T, X) a typy zdí
- Okna, dveře, průchody a otvory vložené do zdí
- Místnosti rozpoznané z uzavřených zdí, s plochou a obvodem
- Zadávání délek číslem při kreslení, přichytávání, kóty
- Dva průchody: nejdřív naklikat skicu, pak jen doplnit rozměry (průvodce + kontrola úhlopříčkou)
- Ukládání offline, export PDF/SVG a JSON

**Ve v1 není (přijde později):** více pater, 3D pohled, vrstvy pro elektro/ZTI/klima, nábytek, zásuvky, Bluetooth dálkoměr, import PDF/DWG půdorysu, databáze ABB. Datový model s nimi ale počítá už teď, aby se nemuselo nic přepisovat.

## Workflow: měření a kreslení v domě

Měří se na dva průchody: nejdřív projdeš dům a od oka naklikáš zdi, okna a dveře (skica), potom jdeš znovu a jen doplňuješ rozměry, které si aplikace sama řekne. Výkres se po každém čísle sám dorovná, tvar a návaznosti ze skici zůstanou.

**Průchod 1 – Skica (bez metru)**

1. **Nový projekt** – název, výchozí výška stropu (např. 2 600 mm), výchozí tloušťka obvodové zdi a příčky.
2. **Naklikání zdí** – ťukáš rohy místnost po místnosti; úhly se přichytí na 90°, délky jsou jen od oka. Sousední místnosti sdílí zeď, takže se kreslí jen jednou.
3. **Naklikání otvorů** – vybereš okno / dveře / průchod a ťukneš na zeď zhruba tam, kde je. Směr otevírání dveří jedním klepnutím.
4. **Pojmenování místností** – klepnutí do místnosti a typ (kuchyň, koupelna…). Volitelně fotka ke stěně nebo místnosti.

Všechno z průchodu 1 je označené jako **neověřené** (oranžově), skica je ale hned plně použitelná.

**Průchod 2 – Doplnění rozměrů (s metrem / laserem)**

5. **Průvodce rozměry** – aplikace zvýrazní další nezměřenou věc (zeď, tloušťku zdi, polohu okna, úhlopříčku) a otevře klávesnici. Napíšeš číslo, Enter, skočí na další. Pořadí jde místnost po místnosti, ať nemusíš běhat po domě.
6. **Přeskočit / vrátit se** – co teď nejde změřit, přeskočíš; zůstane oranžové v seznamu „chybí“. Kdykoli můžeš ťuknout na libovolnou kótu mimo pořadí.
7. **Živé dorovnání** – po každém čísle se geometrie přepočítá: změřené zůstává zamčené, nezměřené se přizpůsobí. Ukazatel postupu: např. „34 / 52 rozměrů“.
8. **Kontrola uzávěru** – když nesedí součet (obvod nesedí o 18 mm, úhlopříčka neodpovídá), aplikace to ukáže u konkrétní místnosti a nabídne rozpustit chybu nebo přeměřit.
9. **Export** – PDF 1:50 / 1:100 s kótami a soubor projektu. Jde exportovat i nedokončené (neověřené kóty jsou v PDF označené).

Kdo chce, může samozřejmě i zadávat rozměry rovnou při kreslení – oba způsoby se dají míchat.

## Zdi – kreslicí engine

Zeď je úsečka (osa) mezi dvěma uzly, s tloušťkou a zarovnáním; tvar zdi se z toho dopočítá. Uzly jsou sdílené, takže posunutím rohu se pohnou všechny zdi, které na něj navazují.

**Kreslení**

- Tah Pencilem / prstem = zeď od bodu k bodu, kreslení navazuje (polyline), dvojklepnutí ukončí, klepnutí na počáteční bod uzavře.
- Během tahu se nad koncem zdi ukazuje délka a úhel; na klávesnici zadáš `4235` a zeď má přesně 4 235 mm ve směru tahu.
- Zarovnání: kreslená čára je osa, vnitřní líc nebo vnější líc (přepínač). Pro měření zevnitř je výchozí vnitřní líc.
- Rozdělení zdi klepnutím (nový uzel), sloučení dvou zdí v jedné přímce.

**Napojení**

- Automatické spoje L, T a X: polygony zdí se oříznou tak, aby rohy byly čisté bez překryvů.
- Zeď připojená doprostřed jiné zdi ji automaticky rozdělí (T-spoj).
- Nosná zeď má přednost před příčkou (příčka končí na líci nosné zdi).

**Typy zdí (přednastavené, upravitelné)**

| Typ | Tloušťka (mm) | Zobrazení |
| --- | --- | --- |
| Obvodová | 300–500 | tmavá výplň |
| Vnitřní nosná | 200–300 | tmavá výplň |
| Příčka | 80–150 | světlá šrafa |
| SDK | 75–125 | světlá, čárkovaná |

**Úpravy**

- Tažení uzlu, tažení celé zdi rovnoběžně (sousedi se prodlouží/zkrátí).
- Vazby: pevná délka, kolmost, rovnoběžnost, zamknutý uzel. Jednoduchý řešič vazeb drží zadané rozměry při úpravách.
- Neomezené Zpět/Znovu (dva prsty klepnutí = zpět, tři = znovu).

## Okna, dveře a další otvory

Otvor patří vždy ke zdi: je uložen jako vzdálenost od začátku zdi a šířka, takže se zdí jezdí a při změně tloušťky zdi se sám přizpůsobí. Kreslí se jako v klasickém výkresu (rám, křídlo, oblouk otevírání).

| Prvek | Parametry | Poznámka |
| --- | --- | --- |
| Okno | šířka, výška, parapet, počet křídel, typ (otevíravé, sklopné, fixní) | značka parapetu ve výkresu |
| Balkonové dveře | šířka, výška, práh | jako okno s parapetem 0 |
| Dveře | šířka (600–900, vlastní), výška, strana pantů, směr otevírání | oblouk otevírání, překlápění klepnutím |
| Posuvné dveře | šířka, do pouzdra / po stěně | pouzdro vyznačené ve zdi |
| Průchod / otvor | šířka, výška | bez křídla |
| Niky, komín, šachta | obdélník nebo polygon | plné nebo šrafované |

**Ovládání**

- Vložení: vybereš prvek v liště, klepneš na zeď; otvor se přichytí k nejbližšímu rohu a ukáže kóty k oběma rohům.
- Kóty k rohům jsou editovatelné: klepneš na číslo a zadáš změřenou vzdálenost od rohu (z vnitřní strany místnosti).
- Posun tažením po zdi, přetažení na jinou zeď, překlopení pantů a směru dvěma tlačítky.
- Kontrola: otvor nesmí přesáhnout zeď ani se překrývat s jiným (červené zvýraznění).

## Kóty, přichytávání a přesnost

Všechny rozměry se ukládají v celých milimetrech a každé číslo, které uvidíš, jde přepsat. Přesnost výkresu = přesnost měření, ne přesnost prstu.

**Přichytávání (snap)**

- Na uzly, středy zdí, líce zdí a prodloužení existujících zdí (vodicí čáry)
- Úhly 90° a 45° (tolerance cca 3°), jinak volný úhel
- Mřížka 10 / 50 / 100 mm podle zoomu, jde vypnout
- Při přichycení krátká haptika (pokud jde) a zvýraznění bodu

**Kóty**

- Automatické: vnitřní rozměry každé místnosti, délky zdí, poloha otvorů k rohům
- Ruční: kóta mezi dvěma libovolnými body, řetězová kóta podél fasády
- Klepnutí na kótu = zadání nové hodnoty; uživatel zvolí, který konec se má pohnout
- Kóty zadané z měření jsou „zamčené“ (jiná barva), dopočítané jsou šedé

**Měření nepravoúhlých místností**

- Zadáš 4 strany + 1 úhlopříčku → čtyřúhelník je jednoznačný; druhá úhlopříčka slouží jako kontrola
- Odchylka od 90° se ukáže u rohu (např. 89,6°)
- Nesoulad (strany + úhlopříčky nesedí) se zobrazí v mm a dá se přijmout nebo rozpustit

**Místnosti**

- Automaticky z uzavřených smyček zdí: plocha (m², 2 desetinná místa), obvod, světlá výška
- Název a typ místnosti (obývák, koupelna, …) jako popisek uprostřed

## UI/UX na iPadu

Plocha výkresu zabírá skoro celou obrazovku; Pencil kreslí, prsty posouvají a zoomují. Ovládání musí jít jednou rukou, když v druhé držíš metr.

**Rozložení obrazovky**

- Levá svislá lišta nástrojů: Výběr, Zeď, Místnost, Okno, Dveře, Otvor, Kóta, Text
- Pravý vysouvací panel vlastností vybraného prvku (délka, tloušťka, typ, parapet…)
- Spodní velká číselná klávesnice pro rozměry (vlastní, ne systémová), s tlačítky ±, „dálší stěna“ a „OK“
- Horní lišta: projekt, Zpět/Znovu, vrstvy (zatím jen zap/vyp kót a popisků), export

**Gesta**

| Vstup | Akce |
| --- | --- |
| Pencil tah | kreslení podle nástroje |
| Prst tah | posun plátna |
| Dva prsty | zoom a posun (rotace vypnutá) |
| Klepnutí prstem | výběr prvku |
| Dlouhý stisk | kontextové menu (rozdělit, smazat, vlastnosti) |
| Dva prsty klepnutí | Zpět |
| Dvojklepnutí Pencilu (2. gen / Pro) | přepnutí Výběr ↔ Zeď |

Bez Pencilu funguje režim „kreslení prstem“ (přepínač), kde jeden prst kreslí a posouvá se dvěma.

**Detaily, které dělají rozdíl**

- Lupa nad prstem/hrotem při jemném umístění uzlu
- Živé náhledy: během tahu je vidět zeď i se spoji a kótami
- Plynulé vykreslování 120 Hz na ProMotion iPadech i při 200+ zdech
- Světlý i tmavý režim, vysoký kontrast pro práci na slunci
- Vše se ukládá průběžně, nic se neztratí při zavření aplikace

## Datový model

Geometrie je graf: uzly a zdi mezi nimi, otvory visí na zdech, místnosti se dopočítávají. Každý rozměr nese stav (odhad / změřeno), na tom stojí dvouprůchodové měření. Jednotky: celé mm, souřadnice v rovině patra.

```json
{
  "version": 1,
  "project": { "id": "…", "name": "Dům Jablonec", "created": "2026-12-11" },
  "floors": [{
    "id": "f1", "name": "Přízemí", "elevation": 0, "ceilingHeight": 2600,
    "nodes": [{ "id": "n1", "x": 0, "y": 0, "locked": false }],
    "walls": [{
      "id": "w1", "a": "n1", "b": "n2",
      "thickness": { "value": 300, "status": "estimated" },
      "justify": "inner", "type": "exterior", "height": null
    }],
    "dimensions": [{
      "id": "d1", "kind": "wallLength", "refs": ["w1"], "face": "inner",
      "value": 4235, "status": "measured", "measuredAt": "2026-12-12T10:14"
    }],
    "openings": [{
      "id": "o1", "wall": "w1", "kind": "window",
      "offset": { "value": 850, "from": "a", "status": "estimated" },
      "width": { "value": 1200, "status": "estimated" },
      "height": 1500, "sill": 900, "hinge": null, "swing": null
    }],
    "rooms": [{ "id": "r1", "name": "Obývák", "type": "living", "seed": { "x": 2000, "y": 1500 } }],
    "photos": []
  }],
  "layers": { "electrical": [], "plumbing": [], "hvac": [], "furniture": [] }
}
```

- `status`: `estimated` (ze skici), `measured` (zadáno z měření), `derived` (dopočítáno). Průvodce v průchodu 2 prochází vše, co je `estimated`.
- Rozměry jsou samostatné vazby (`dimensions`), ne vlastnost zdi: díky tomu jde měřit vnitřní líc, úhlopříčku nebo vzdálenost okna od rohu a řešič z nich složí geometrii.
- Místnosti se neukládají jako polygon, ale jako „semínko“ uvnitř; polygon, plocha a obvod se vždy dopočítají ze zdí.
- `floors` je pole a `layers` jsou připravené prázdné: víc pater, profese a zásuvky později nepřepíšou formát.
- Historie změn (undo) jako seznam příkazů, ne kopie celého projektu.

## Technologie a architektura

Doporučení: webová aplikace (PWA) v TypeScriptu, instalovaná na iPad přes „Přidat na plochu“. Nepotřebuje Mac ani App Store, Claude Code ji postáví a otestuje na PC, běží offline a stejný kód pojede na Androidu i v prohlížeči na PC.

| Vrstva | Volba | Proč |
| --- | --- | --- |
| Jazyk a build | TypeScript + Vite | rychlý vývoj, typy hlídí geometrii |
| UI (panely, lišty) | React nebo Svelte | panely a formuláře; plátno je mimo něj |
| Kreslení | vlastní Canvas 2D renderer (později případně WebGL) | plná kontrola nad výkonem a vzhledem výkresu |
| Vstup | Pointer Events (`pointerType` pen / touch) | rozlišení Pencil vs. prst, tlak, palm rejection |
| Geometrie | vlastní modul: spoje zdí, offsety, polygony místností (+ knihovna na boolean operace polygonů, např. Clipper2) | jádro aplikace, čistě testovatelné |
| Řešič rozměrů | vlastní iterativní řešič (nejmenší čtverce) nad uzly | dorovnání skici podle změřených čísel |
| Ukládání | IndexedDB, autosave; export/import JSON přes sdílení do Souborů / iCloudu | bez serveru |
| Testy | Vitest (geometrie, řešič), Playwright (UI) | geometrie se musí dát ověřit bez iPadu |
| Hosting | GitHub Pages / Cloudflare Pages | zdarma, HTTPS (nutné pro PWA) |

**Struktura kódu**

- `core/model` – typy a datový model, příkazy (undo/redo)
- `core/geometry` – spoje zdí, polygony, detekce místností, kolize otvorů
- `core/solver` – dorovnání podle rozměrů, kontrola uzávěru
- `render` – vykreslení výkresu (obrazovka i export do SVG/PDF ze stejného kódu)
- `tools` – nástroje (Zeď, Okno, Kóta…) jako stavové automaty nad vstupem
- `ui` – lišty, panely, klávesnice, průvodce rozměry

**Bluetooth dálkoměr (později):** Safari na iPadu Web Bluetooth nepodporuje (ověřit aktuální stav). Až na to dojde, zabalí se stejná aplikace do Capacitoru a iOS build se udělá v cloudu (GitHub Actions s macOS runnerem nebo Codemagic) – pořád bez vlastního Macu. Průvodce rozměry je navržen tak, aby číslo mohlo přijít z klávesnice i z laseru.

## Export a ukládání

Projekt se ukládá automaticky po každé změně do iPadu; ven jde jako PDF pro lidi a JSON pro další zpracování.

| Formát | Obsah | Použití |
| --- | --- | --- |
| PDF | půdorys v měřítku 1:50 / 1:100 na A4 / A3, kóty, názvy a plochy místností, legenda, razítko (projekt, datum) | tisk, poslat klientovi / řemeslníkům |
| SVG | totéž co PDF, vektorově | úpravy jinde, web |
| PNG | náhled | rychlé poslání do chatu |
| JSON (.pudorys) | celý projekt vč. stavu rozměrů | záloha, přenos mezi zařízeními, budoucí 3D a profese |
| DXF | zdi a otvory ve vrstvách | později, pro CAD |

- Tabulka místností (název, plocha, obvod, výška) jako druhá strana PDF.
- Neověřené kóty se v PDF tisknou kurzívou se značkou „\~“.
- Záloha: každý export JSON nese verzi formátu, aby šly staré projekty otevřít i po změnách aplikace.

## Milníky

V1 je hotová, až změříš a nakreslíš vlastní dům.

1. **M0 · Kostra** – hotovo, když: PWA se otevře z plochy iPadu i bez internetu, plátno jde zoomovat a posouvat.
2. **M1 · Zdi** – hotovo, když: nakreslíš byt 3+1 s tloušťkami zdí, rohy L/T/X jsou čisté, funguje Zpět/Znovu.
3. **M2 · Místnosti, kóty, přichytávání** – hotovo, když: místnosti mají plochu, každá kóta jde přepsat číslem a výkres se podle ní upraví.
4. **M3 · Okna, dveře, otvory** – hotovo, když: otvory jezdí po zdi, mají kóty k rohům a dveře jdou překlopit.
5. **M4 · Dva průchody: skica → rozměry** – hotovo, když: průvodce projde všechny odhady, skica se dorovná a nesoulad se ukáže v mm.
6. **M5 · Export** – hotovo, když: PDF 1:50 / 1:100 s kótami a tabulkou místností, JSON jde znovu otevřít.
7. **M6 · Test v terénu** – hotovo, když: vlastní dům je změřený a nakreslený, opraveno vše, co při měření zdržovalo.

**Potom (mimo v1):** víc pater · 3D model · vrstvy pro elektro, ZTI, klima · Bluetooth laser · import PDF/DWG · ABB databáze.

Každý milník končí nasazenou verzí, kterou vyzkoušíš na iPadu; další se začíná až po splnění jeho podmínky.

## Zadání pro Claude Code

Tenhle text vlož do Claude Code jako první zprávu v prázdné složce projektu; celý tento dokument přilož jako `SPEC.md`.

```text
Stavíme PWA aplikaci na kreslení půdorysu jednoho patra na iPadu (Apple Pencil + prsty).
Specifikace je v SPEC.md – drž se jí, hlavně datového modelu a dvouprůchodového workflow
(1. naklikat skicu, 2. doplnit rozměry s průvodcem).

Stack: TypeScript, Vite, Svelte (UI), vlastní Canvas 2D renderer, IndexedDB, Vitest, Playwright.
Nemám Mac – vše musí jít vyvíjet a testovat na Windows PC a nasadit na GitHub Pages.

Postup:
1. Postav kostru projektu podle sekce „Struktura kódu“, PWA manifest a service worker (offline).
2. Začni modulem core/geometry + core/model s testy: zdi s tloušťkou, spoje L/T/X,
   detekce místností z uzavřených smyček. Bez UI, jen testy.
3. Pak plátno: zoom/posun, nástroj Zeď, přichytávání, číselná klávesnice.
4. Po každém milníku: spusť testy, nasaď na GitHub Pages a napiš mi, co mám na iPadu vyzkoušet.

Pravidla: jednotky vždy celé mm, žádná geometrie v UI komponentách,
každá změna modelu jako příkaz (undo/redo), čeština v UI.
```

## Otevřené otázky

- [ ] Jaký iPad a Pencil (1. gen / 2. gen / USB-C / Pro)? Určuje gesta a výkon.
- [ ] Měříš laserem nebo metrem? Pokud laser, jaký model (kvůli pozdějšímu Bluetooth)?
- [ ] Měří se vždy zevnitř, nebo i vnější obvod domu? (ovlivňuje výchozí zarovnání zdí)
- [ ] Fotky k místnostem a stěnám už ve v1, nebo až později?
- [ ] Světlá výška po místnostech (podhledy, šikminy), nebo jedna výška na patro?
- [ ] Svelte, nebo React? (Claude Code zvládne oboje; Svelte je jednodušší a rychlejší.)
- [ ] Název aplikace a přípona souboru projektu.
