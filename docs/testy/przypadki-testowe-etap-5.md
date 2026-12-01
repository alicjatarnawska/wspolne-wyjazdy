# Przypadki testowe - etap 5

Opis tego, co testujemy i jakiego wyniku sie spodziewamy.
Po przetestowaniu wpisuje wynik: OK albo BLAD (+ krotki opis bledu).
Numeracja jest kontynuacja pliku przypadki-testowe-etap-4.md (TC-72 - TC-110).
Testy automatyczne API: tests/expenses.test.js.


## Dodawanie wydatku (WF-09)

Data testow: 30.11

### TC-111 Wydatek podzielony rowno na wszystkich
- Warunki: Ola i Kasia sa w wyjezdzie
- Kroki: Ola dodaje wydatek "Paliwo" 100 zl bez wybierania osob
- Oczekiwany wynik: wydatek zostaje dodany (kod 201), kazda osoba ma udzial 50 zl
- Wynik: OK

### TC-112 Kwota niepodzielna rowno
- Warunki: w wyjezdzie sa 3 osoby
- Kroki: Ola dodaje wydatek 100 zl
- Oczekiwany wynik: wydatek zostaje dodany (kod 201), udzialy 33.34 / 33.33 / 33.33 - suma rowna 100 zl
- Wynik: OK

### TC-113 Wlasny podzial kwoty
- Warunki: Ola i Kasia sa w wyjezdzie
- Kroki: Ola dodaje wydatek 100 zl z podzialem 70 / 30
- Oczekiwany wynik: wydatek zostaje dodany (kod 201), Kasia ma udzial 30 zl
- Wynik: OK

### TC-114 Suma udzialow rozna od kwoty
- Warunki: jak w TC-113
- Kroki: Ola dodaje wydatek 100 zl z podzialem 70 / 20
- Oczekiwany wynik: wydatek nie zostaje dodany, komunikat o zlej sumie (kod 400)
- Wynik: OK

### TC-115 Kwota 0
- Warunki: uczestnik wyjazdu
- Kroki: dodaje wydatek z kwota 0
- Oczekiwany wynik: wydatek nie zostaje dodany, komunikat o kwocie (kod 400)
- Wynik: OK

### TC-116 Kwota z trzema miejscami po przecinku
- Warunki: uczestnik wyjazdu
- Kroki: dodaje wydatek z kwota 10.555
- Oczekiwany wynik: wydatek nie zostaje dodany, komunikat o kwocie (kod 400)
- Wynik: OK

### TC-117 Brak nazwy wydatku
- Warunki: uczestnik wyjazdu
- Kroki: dodaje wydatek bez nazwy
- Oczekiwany wynik: wydatek nie zostaje dodany, komunikat o wymaganej nazwie (kod 400)
- Wynik: OK

### TC-118 Podzial na osobe spoza wyjazdu
- Warunki: Alicja nie jest w wyjezdzie Oli
- Kroki: Ola dodaje wydatek dzielony na siebie i Alicje
- Oczekiwany wynik: wydatek nie zostaje dodany (kod 400)
- Wynik: OK

### TC-119 Osoba spoza wyjazdu nie moze dodac wydatku
- Warunki: Alicja nie jest w wyjezdzie Oli
- Kroki: Alicja probuje dodac wydatek
- Oczekiwany wynik: wydatek nie zostaje dodany, brak dostepu (kod 403)
- Wynik: OK

### TC-120 Kod HTML w nazwie wydatku
- Warunki: uczestnik wyjazdu
- Kroki: dodaje wydatek z nazwa <script>alert(1)</script>
- Oczekiwany wynik: wydatek nie zostaje dodany (kod 400)
- Wynik: OK


## Rozliczanie i usuwanie wydatku (WF-14, WF-15)

Data testow: 30.11

### TC-121 Udzial placacego jest od razu oplacony
- Warunki: Ola zaplacila 100 zl za siebie i Kasie
- Kroki: Ola otwiera liste wydatkow
- Oczekiwany wynik: udzial Oli jest oplacony, udzial Kasi nie
- Wynik: OK

### TC-122 Uczestnik oznacza swoj udzial jako splacony
- Warunki: jak w TC-121
- Kroki: Kasia oznacza swoj udzial jako splacony
- Oczekiwany wynik: udzial Kasi jest oplacony (kod 200)
- Wynik: OK

### TC-123 Uczestnik nie moze usunac cudzego wydatku
- Warunki: wydatek dodala Ola
- Kroki: Kasia probuje usunac wydatek
- Oczekiwany wynik: wydatek zostaje, brak uprawnien (kod 403)
- Wynik: OK

### TC-124 Osoba placaca usuwa wydatek
- Warunki: wydatek dodala Ola
- Kroki: Ola usuwa wydatek
- Oczekiwany wynik: wydatek znika z listy (kod 200)
- Wynik: OK


## Znalezione bledy

Brak.


## Uwagi dla backendu

- Opuszczenie wyjazdu i usuniecie konta nie sprawdzaja niesplaconych wydatkow - do ustalenia.
- Pliki i galeria nie maja jeszcze testow automatycznych.
- Adresy:
  - GET, POST /api/trips/:tripId/expenses
  - PATCH, DELETE /api/trips/:tripId/expenses/:expenseId
  - PATCH /api/trips/:tripId/expenses/:expenseId/shares/:userId - oznaczenie splaty