const request = require('supertest');

const api = request('http://localhost:5000');

async function login(email) {
  const res = await api
    .post('/api/auth/login')
    .send({ email, password: 'haslo123' });
  return res.body.token;
}

function auth(req, token) {
  return req.set('Authorization', `Bearer ${token}`);
}

function saveHome(token, content) {
  return auth(api.put('/api/admin/content/home'), token).send({ content });
}

let tokenAdmina;
let tokenOli;
let originalContent;

beforeAll(async () => {
  tokenAdmina = await login('admin@example.com');
  tokenOli = await login('ola@example.com');

  // zapamietanie tresci strony glownej, zeby po testach ja przywrocic
  const res = await auth(api.get('/api/admin/content/home'), tokenOli);
  originalContent = res.body.content;
});

afterAll(async () => {
  if (originalContent) await saveHome(tokenAdmina, originalContent);
});

describe('Statystyki (WF-16)', () => {
  test('TC-142 administrator widzi statystyki', async () => {
    const res = await auth(api.get('/api/admin/stats'), tokenAdmina);

    expect(res.status).toBe(200);
    expect(res.body.users_count).toBeGreaterThanOrEqual(4);
    expect(typeof res.body.trips_count).toBe('number');
    expect(typeof res.body.expenses_total_amount).toBe('number');
    expect(typeof res.body.files_count).toBe('number');
  });

  test('TC-143 zwykly uzytkownik nie widzi statystyk', async () => {
    const res = await auth(api.get('/api/admin/stats'), tokenOli);
    expect(res.status).toBe(403);
  });

  test('TC-144 niezalogowany nie widzi statystyk', async () => {
    const res = await api.get('/api/admin/stats');
    expect(res.status).toBe(401);
  });
});

describe('Edycja strony glownej (WF-17)', () => {
  test('TC-145 administrator zmienia tresc strony glownej', async () => {
    const res = await saveHome(tokenAdmina, {
      heroTitle: 'Test naglowek',
      heroText: 'Test opis strony glownej',
    });
    expect(res.status).toBe(200);

    // zwykly uzytkownik widzi nowa tresc
    const home = await auth(api.get('/api/admin/content/home'), tokenOli);
    expect(home.body.content.heroTitle).toBe('Test naglowek');
  });

  test('TC-146 zwykly uzytkownik nie moze zmienic strony glownej', async () => {
    const res = await saveHome(tokenOli, { heroTitle: 'Zmiana Oli' });
    expect(res.status).toBe(403);
  });

  test('TC-147 kod HTML w tresci strony glownej', async () => {
    const res = await saveHome(tokenAdmina, { heroText: '<script>alert(1)</script>' });
    expect(res.status).toBe(400);
  });

  test('TC-148 za dlugi naglowek', async () => {
    const res = await saveHome(tokenAdmina, { heroTitle: 'a'.repeat(201) });
    expect(res.status).toBe(400);
  });

  test('TC-149 pusty naglowek', async () => {
    const res = await saveHome(tokenAdmina, { heroTitle: '   ' });
    expect(res.status).toBe(400);
  });
});
