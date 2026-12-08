# Konfigurator podłogi modułowej

Narzędzie w przeglądarce do projektowania podłogi z płytek modułowych 40 × 40 cm. Ustawiasz wymiary pomieszczenia, malujesz układ kolorów i od razu widzisz, ile płytek każdego koloru potrzebujesz i ile to będzie kosztować razem z wysyłką.

## Funkcje

- **Wymiary pomieszczenia** w metrach, w dwóch trybach: pełne płytki (wymiar zaokrąglony w górę do 40 cm) albo dokładny wymiar z docinkami przy krawędziach.
- **9 kolorów** płytek i **8 gotowych wzorów**: jednolita, szachownica, pasy, obwódka, tor/garaż, przekątne, dwie strefy i krzyż. Każdy wzór ma wybierany kolor bazowy i akcent.
- **Narzędzia:** pędzel, wypełnianie, linia, prostokąt, pipeta, wyłączanie pól (np. pod przeszkodą) i przesuwanie widoku.
- **Edycja:** cofnij/ponów (50 kroków), odbicie w poziomie i w pionie, zamalowanie całości, powiększanie i siatka.
- **Kosztorys na żywo:** liczba płytek każdego koloru, zapas montażowy (0/5/10/15%), paczki, wysyłka i suma.
- **Eksport:** plan jako PNG, kosztorys do druku/PDF i model 3D podłogi w formacie GLB (np. do Blendera).
- **Zapis:** projekt zapisuje się automatycznie w przeglądarce. Można go też pobrać do pliku JSON i potem z niego otworzyć.

## Uruchomienie

Strona używa modułów JavaScript, więc trzeba ją otworzyć przez serwer HTTP. Po dwukliku w `index.html` nie zadziała.

```bash
cd podloga
python -m http.server 8000
```

Potem otwórz w przeglądarce `http://localhost:8000`.

Na hostingu wystarczy wgrać cały folder. Strona nie potrzebuje backendu ani bazy danych.

## Skróty klawiszowe

| Klawisz | Działanie |
|---|---|
| `B` | Pędzel |
| `F` | Wypełnij |
| `L` | Linia |
| `R` | Prostokąt |
| `I` | Pipeta |
| `E` | Wyłącz płytkę |
| `P` | Przesuń widok |
| `Shift` + przeciągnięcie | Przesuń widok (z każdym narzędziem) |
| `Ctrl` + kółko myszy | Powiększenie |
| `Ctrl+Z` / `Ctrl+Y` | Cofnij / ponów |
| Strzałki + `Spacja` | Wybór płytki i użycie narzędzia z klawiatury |

## Zasady liczenia

- Płytka ma 40 × 40 cm (0,16 m²).
- Każde aktywne pole to jedna pełna płytka do kupienia, również gdy przy krawędzi trzeba ją dociąć. Odciętych kawałków nie liczymy ponownie.
- Wyłączone pola nie są wliczane do zakupu.
- Zapas jest zaokrąglany w górę dla całego projektu i rozdzielany proporcjonalnie między kolory.
- Wysyłka kosztuje 15 zł za każdą rozpoczętą paczkę do 37 płytek, niezależnie od koloru.
- Cena, kolory, indeksy i koszt wysyłki są w pliku `assets/config.js`.

Kolory na ekranie są poglądowe. Konfigurator nie sprawdza stanów magazynowych i nie składa zamówień.

## Struktura

```
podloga/
├── index.html
└── assets/
    ├── app.js             # interfejs, rysowanie planu, eksport PNG/PDF
    ├── model.js           # logika projektu: wzory, narzędzia, kosztorys
    ├── config.js          # cena, wysyłka, kolory
    ├── floor-export.js    # eksport GLB
    ├── viewer-core.js     # budowa geometrii podłogi dla GLB
    ├── style.css
    ├── favicon.svg
    ├── auto-gamma-logo.png
```

## Prawa autorskie i licencja

**© 2026 FrytaSon. Wszelkie prawa zastrzeżone.**

To repozytorium jest publiczne tylko do wglądu. Kod **nie jest** udostępniony na żadnej licencji open source.

Bez pisemnej zgody autora **nie wolno**:

- kopiować, rozpowszechniać ani publikować tego kodu w całości lub w części,
- modyfikować go ani tworzyć na jego podstawie własnych wersji,
- wykorzystywać go w jakimkolwiek celu komercyjnym ani zarobkowym, w tym na stronach firmowych, w sklepach i w usługach dla klientów.

W sprawie zgody na wykorzystanie napisz przez GitHub: [github.com/FrytaSon](https://github.com/FrytaSon).
