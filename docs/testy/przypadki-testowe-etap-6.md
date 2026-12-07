# Przypadki testowe - etap 6

Opis tego, co testujemy i jakiego wyniku sie spodziewamy.
Po przetestowaniu wpisuje wynik: OK albo BLAD (+ krotki opis bledu).
Numeracja jest kontynuacja pliku przypadki-testowe-etap-5.md (TC-111 - TC-124).
Testy automatyczne API: tests/files.test.js, tests/admin.test.js.


## Dodawanie plikow (WF-10, WF-11)

Data testow: 07.12.2026

### TC-125 Dodanie dokumentu PDF
- Warunki: Kasia jest uczestnikiem wyjazdu Oli
- Kroki: dodaje plik bilety.pdf w sekcji dokumentow
- Oczekiwany wynik: plik zostaje dodany jako dokument (kod 201)
- Wynik: OK

### TC-126 Dodanie zdjecia PNG do galerii
- Warunki: jak w TC-125
- Kroki: dodaje zdjecie PNG w galerii
- Oczekiwany wynik: zdjecie zostaje dodane do galerii (kod 201)
- Wynik: OK

### TC-127 Dodanie zdjecia JPG do galerii
- Warunki: jak w TC-125
- Kroki: dodaje zdjecie JPG w galerii
- Oczekiwany wynik: zdjecie zostaje dodane do galerii (kod 201)
- Wynik: OK

### TC-128 Niedozwolony format pliku
- Warunki: uczestnik wyjazdu
- Kroki: dodaje plik notatki.txt
- Oczekiwany wynik: plik nie zostaje dodany, komunikat o dozwolonych formatach (kod 400)
- Wynik: OK

### TC-129 Plik udajacy PDF
- Warunki: uczestnik wyjazdu
- Kroki: dodaje plik faktura.pdf, ktory w srodku nie jest PDF-em
- Oczekiwany wynik: plik nie zostaje dodany, komunikat o niezgodnej zawartosci (kod 400)
- Wynik: OK

### TC-130 Plik wiekszy niz 10 MB
- Warunki: uczestnik wyjazdu
- Kroki: dodaje plik PDF o rozmiarze 10 MB + 1 bajt
- Oczekiwany wynik: plik nie zostaje dodany, komunikat o limicie 10 MB (kod 400)
- Wynik: OK

### TC-131 Dokument PDF dodawany do galerii
- Warunki: uczestnik wyjazdu
- Kroki: dodaje plik PDF w galerii zdjec
- Oczekiwany wynik: plik nie zostaje dodany, komunikat ze galeria przyjmuje tylko JPG i PNG (kod 400)
- Wynik: OK

### TC-132 Brak pliku
- Warunki: uczestnik wyjazdu
- Kroki: wysyla formularz bez pliku
- Oczekiwany wynik: komunikat o wyborze pliku (kod 400)
- Wynik: OK

### TC-133 Osoba spoza wyjazdu nie moze dodac pliku
- Warunki: Alicja nie jest w wyjezdzie Oli
- Kroki: Alicja probuje dodac plik
- Oczekiwany wynik: plik nie zostaje dodany, brak dostepu (kod 403)
- Wynik: OK

### TC-134 Kod HTML w nazwie pliku
- Warunki: uczestnik wyjazdu
- Kroki: dodaje plik o nazwie <img src=x onerror=alert(1)>.pdf
- Oczekiwany wynik: plik nie zostaje dodany (kod 400)
- Wynik: OK

### TC-135 Plik przypisany do aktywnosci w harmonogramie
- Warunki: w harmonogramie jest aktywnosc "Kajaki"
- Kroki: dodaje plik PDF przypisany do tej aktywnosci
- Oczekiwany wynik: plik zostaje dodany (kod 201) i jest widoczny przy aktywnosci
- Wynik: OK


## Lista, pobieranie i usuwanie plikow (WF-11, WF-13)

Data testow: 07.12.2026

### TC-136 Dokumenty i zdjecia na osobnych listach
- Warunki: w wyjezdzie jest jeden PDF i jedno zdjecie
- Kroki: Ola otwiera pliki wyjazdu
- Oczekiwany wynik: PDF jest na liscie dokumentow, zdjecie w galerii (kod 200)
- Wynik: OK

### TC-137 Pobranie pliku
- Warunki: w wyjezdzie jest plik PDF
- Kroki: Ola pobiera plik
- Oczekiwany wynik: plik zostaje pobrany jako PDF (kod 200)
- Wynik: OK

### TC-138 Osoba spoza wyjazdu nie moze pobrac pliku
- Warunki: Alicja nie jest w wyjezdzie Oli
- Kroki: Alicja probuje pobrac plik
- Oczekiwany wynik: brak dostepu (kod 403)
- Wynik: OK

### TC-139 Uczestnik nie moze usunac cudzego pliku
- Warunki: plik dodala Ola
- Kroki: Kasia probuje usunac plik
- Oczekiwany wynik: plik zostaje, brak uprawnien (kod 403)
- Wynik: OK

### TC-140 Autor usuwa swoj plik
- Warunki: plik dodala Kasia
- Kroki: Kasia usuwa plik
- Oczekiwany wynik: plik znika z listy (kod 200)
- Wynik: OK

### TC-141 Organizator usuwa plik uczestnika
- Warunki: plik dodala Kasia
- Kroki: Ola (organizator) usuwa plik
- Oczekiwany wynik: plik zostaje usuniety (kod 200)
- Wynik: OK


## Panel administratora - statystyki (WF-16)

Data testow: 07.12.2026

### TC-142 Administrator widzi statystyki
- Warunki: konto admin@example.com
- Kroki: admin otwiera panel administratora
- Oczekiwany wynik: widoczne liczby uzytkownikow, wyjazdow, wydatkow i plikow (kod 200)
- Wynik: OK

### TC-143 Zwykly uzytkownik nie widzi statystyk
- Warunki: konto Oli (bez roli administratora)
- Kroki: Ola probuje otworzyc statystyki
- Oczekiwany wynik: brak uprawnien (kod 403)
- Wynik: OK

### TC-144 Niezalogowany nie widzi statystyk
- Warunki: brak logowania
- Kroki: proba otwarcia statystyk
- Oczekiwany wynik: komunikat o braku logowania (kod 401)
- Wynik: OK


## Panel administratora - strona glowna (WF-17)

Data testow: 07.12.2026

### TC-145 Administrator zmienia tresc strony glownej
- Warunki: konto admin@example.com
- Kroki: admin zmienia naglowek i opis strony glownej
- Oczekiwany wynik: tresc zostaje zapisana (kod 200), inni uzytkownicy widza nowa tresc
- Wynik: OK

### TC-146 Zwykly uzytkownik nie moze zmienic strony glownej
- Warunki: konto Oli
- Kroki: Ola probuje zapisac tresc strony glownej
- Oczekiwany wynik: tresc sie nie zmienia, brak uprawnien (kod 403)
- Wynik: OK

### TC-147 Kod HTML w tresci strony glownej
- Warunki: konto admin@example.com
- Kroki: admin wpisuje w opisie <script>alert(1)</script>
- Oczekiwany wynik: tresc nie zostaje zapisana (kod 400)
- Wynik: OK

### TC-148 Za dlugi naglowek
- Warunki: konto admin@example.com
- Kroki: admin wpisuje naglowek dlugosci 201 znakow
- Oczekiwany wynik: tresc nie zostaje zapisana, komunikat o limicie 200 znakow (kod 400)
- Wynik: OK

### TC-149 Pusty naglowek
- Warunki: konto admin@example.com
- Kroki: admin zostawia naglowek pusty (same spacje)
- Oczekiwany wynik: tresc nie zostaje zapisana, komunikat ze naglowek nie moze byc pusty (kod 400)
- Wynik: OK


## Znalezione bledy

Brak.


## Uwagi dla backendu

- Pliki: dozwolone PDF, JPG, PNG, maksymalnie 10 MB, do 10 plikow naraz. Backend sprawdza tez
  poczatek zawartosci pliku, wiec zmiana rozszerzenia nie wystarczy (TC-129).
- Plik moze usunac jego autor albo organizator wyjazdu (TC-139 - TC-141).
- Zapis strony glownej zastepuje cala tresc - pola, ktorych nie wyslano, znikaja.
  Frontend wysyla zawsze cala tresc, wiec w aplikacji to nie przeszkadza.
- Testy strony glownej na koncu przywracaja poprzednia tresc.
- Testy plikow usuwaja swoje wyjazdy przez API, wiec pliki nie zostaja na dysku serwera.
- Adresy:
  - GET, POST /api/trips/:tripId/files (pole formularza: files, opcjonalnie category, plan_item_id)
  - GET /api/trips/:tripId/files/:fileId/download
  - PATCH, DELETE /api/trips/:tripId/files/:fileId
  - GET /api/admin/stats
  - GET, PUT /api/admin/content/home
