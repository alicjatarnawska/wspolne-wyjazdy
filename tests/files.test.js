const request = require('supertest');

const api = request('http://localhost:5000');

// najmniejsze poprawne poczatki plikow (backend sprawdza pierwsze bajty)
const PDF = Buffer.from('%PDF-1.4\n% plik testowy\n');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

async function login(email) {
  const res = await api
    .post('/api/auth/login')
    .send({ email, password: 'haslo123' });
  return { token: res.body.token, id: res.body.user.id };
}

function auth(req, token) {
  return req.set('Authorization', `Bearer ${token}`);
}

// wyjazd Oli z Kasia jako uczestniczka
async function createTripWithKasia() {
  const res = await auth(api.post('/api/trips'), ola.token).send({
    name: 'Test pliki',
    destination: 'Gizycko',
    start_date: '2027-05-14',
    end_date: '2027-05-16',
  });
  const id = res.body.trip.id;
  await auth(api.post(`/api/trips/${id}/members`), ola.token).send({ email: 'kasia@example.com' });
  return id;
}

function upload(token, tripId, { content, filename, type, category, planItemId }) {
  const req = auth(api.post(`/api/trips/${tripId}/files`), token);
  if (category) req.field('category', category);
  if (planItemId) req.field('plan_item_id', String(planItemId));
  return req.attach('files', content, { filename, contentType: type });
}

const pdf = { content: PDF, filename: 'bilety.pdf', type: 'application/pdf' };
const png = { content: PNG, filename: 'jezioro.png', type: 'image/png' };

let ola;
let kasia;
let alicja;
let tripId;

beforeAll(async () => {
  ola = await login('ola@example.com');
  kasia = await login('kasia@example.com');
  alicja = await login('alicja@example.com');
});

beforeEach(async () => {
  tripId = await createTripWithKasia();
});

// usuniecie wyjazdu przez API kasuje tez pliki z dysku serwera
afterEach(async () => {
  await auth(api.delete(`/api/trips/${tripId}`), ola.token);
});

describe('Dodawanie plikow (WF-10, WF-11)', () => {
  test('TC-125 dodanie dokumentu PDF', async () => {
    const res = await upload(kasia.token, tripId, { ...pdf, category: 'DOCUMENT' });

    expect(res.status).toBe(201);
    expect(res.body.files[0].file_type).toBe('PDF');
    expect(res.body.files[0].category).toBe('DOCUMENT');
    expect(res.body.files[0].file_name).toBe('bilety.pdf');
  });

  test('TC-126 dodanie zdjecia PNG do galerii', async () => {
    const res = await upload(kasia.token, tripId, { ...png, category: 'PHOTO' });

    expect(res.status).toBe(201);
    expect(res.body.files[0].category).toBe('PHOTO');
  });

  test('TC-127 dodanie zdjecia JPG do galerii', async () => {
    const res = await upload(kasia.token, tripId, {
      content: JPG, filename: 'plaza.jpg', type: 'image/jpeg', category: 'PHOTO',
    });

    expect(res.status).toBe(201);
    expect(res.body.files[0].file_type).toBe('JPG');
  });

  test('TC-128 niedozwolony format pliku', async () => {
    const res = await upload(kasia.token, tripId, {
      content: Buffer.from('zwykly tekst'), filename: 'notatki.txt', type: 'text/plain',
    });
    expect(res.status).toBe(400);
  });

  test('TC-129 plik udajacy PDF', async () => {
    const res = await upload(kasia.token, tripId, {
      content: Buffer.from('to nie jest pdf'), filename: 'faktura.pdf', type: 'application/pdf',
    });
    expect(res.status).toBe(400);
  });

  test('TC-130 plik wiekszy niz 10 MB', async () => {
    const big = Buffer.alloc(10 * 1024 * 1024 + 1, 0x20);
    PDF.copy(big);

    const res = await upload(kasia.token, tripId, { content: big, filename: 'duzy.pdf', type: 'application/pdf' });
    expect(res.status).toBe(400);
  });

  test('TC-131 dokument PDF dodawany do galerii', async () => {
    const res = await upload(kasia.token, tripId, { ...pdf, category: 'PHOTO' });
    expect(res.status).toBe(400);
  });

  test('TC-132 brak pliku', async () => {
    const res = await auth(api.post(`/api/trips/${tripId}/files`), kasia.token)
      .field('category', 'DOCUMENT');
    expect(res.status).toBe(400);
  });

  test('TC-133 osoba spoza wyjazdu nie moze dodac pliku', async () => {
    const res = await upload(alicja.token, tripId, pdf);
    expect(res.status).toBe(403);
  });

  test('TC-134 kod HTML w nazwie pliku', async () => {
    // bez ukosnika, bo z nazwy po / zostaje tylko koncowka
    const res = await upload(kasia.token, tripId, { ...pdf, filename: '<img src=x onerror=alert(1)>.pdf' });
    expect(res.status).toBe(400);
  });

  test('TC-135 plik przypisany do aktywnosci w harmonogramie', async () => {
    const plan = await auth(api.post(`/api/trips/${tripId}/plan`), ola.token)
      .send({ date: '2027-05-15', title: 'Kajaki' });
    const planItemId = plan.body.item.id;

    const res = await upload(kasia.token, tripId, { ...pdf, planItemId });
    expect(res.status).toBe(201);
    expect(res.body.files[0].plan_item_id).toBe(planItemId);

    const list = await auth(api.get(`/api/trips/${tripId}/files?plan_item_id=${planItemId}`), kasia.token);
    expect(list.body.files.length).toBe(1);
  });
});

describe('Lista, pobieranie i usuwanie plikow (WF-11, WF-13)', () => {
  test('TC-136 dokumenty i zdjecia sa na osobnych listach', async () => {
    await upload(kasia.token, tripId, pdf);
    await upload(kasia.token, tripId, png);

    const res = await auth(api.get(`/api/trips/${tripId}/files`), ola.token);

    expect(res.status).toBe(200);
    expect(res.body.documents.length).toBe(1);
    expect(res.body.photos.length).toBe(1);
  });

  test('TC-137 pobranie pliku', async () => {
    const added = await upload(kasia.token, tripId, pdf);
    const fileId = added.body.files[0].id;

    const res = await auth(api.get(`/api/trips/${tripId}/files/${fileId}/download`), ola.token);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/pdf');
  });

  test('TC-138 osoba spoza wyjazdu nie moze pobrac pliku', async () => {
    const added = await upload(kasia.token, tripId, pdf);
    const fileId = added.body.files[0].id;

    const res = await auth(api.get(`/api/trips/${tripId}/files/${fileId}/download`), alicja.token);
    expect(res.status).toBe(403);
  });

  test('TC-139 uczestnik nie moze usunac cudzego pliku', async () => {
    const added = await upload(ola.token, tripId, pdf);
    const fileId = added.body.files[0].id;

    const res = await auth(api.delete(`/api/trips/${tripId}/files/${fileId}`), kasia.token);
    expect(res.status).toBe(403);
  });

  test('TC-140 autor usuwa swoj plik', async () => {
    const added = await upload(kasia.token, tripId, pdf);
    const fileId = added.body.files[0].id;

    const res = await auth(api.delete(`/api/trips/${tripId}/files/${fileId}`), kasia.token);
    expect(res.status).toBe(200);

    const list = await auth(api.get(`/api/trips/${tripId}/files`), kasia.token);
    expect(list.body.files.find(f => f.id === fileId)).toBeUndefined();
  });

  test('TC-141 organizator usuwa plik uczestnika', async () => {
    const added = await upload(kasia.token, tripId, png);
    const fileId = added.body.files[0].id;

    const res = await auth(api.delete(`/api/trips/${tripId}/files/${fileId}`), ola.token);
    expect(res.status).toBe(200);
  });
});
