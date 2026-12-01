const request = require('supertest');

const api = request('http://localhost:5000');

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
    name: 'Test wydatki',
    destination: 'Gizycko',
    start_date: '2027-05-14',
    end_date: '2027-05-16',
  });
  const id = res.body.trip.id;
  await auth(api.post(`/api/trips/${id}/members`), ola.token).send({ email: 'kasia@example.com' });
  return id;
}

function addExpense(token, tripId, body) {
  return auth(api.post(`/api/trips/${tripId}/expenses`), token).send(body);
}

function shareOf(expense, userId) {
  return expense.shares.find(s => s.user_id === userId);
}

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

describe('Dodawanie wydatku (WF-09)', () => {
  test('TC-111 wydatek podzielony rowno na wszystkich', async () => {
    const res = await addExpense(ola.token, tripId, { name: 'Paliwo', amount: 100 });

    expect(res.status).toBe(201);
    expect(res.body.expense.shares.length).toBe(2);
    expect(shareOf(res.body.expense, kasia.id).share_amount).toBe(50);
  });

  test('TC-112 kwota niepodzielna rowno - suma udzialow sie zgadza', async () => {
    await auth(api.post(`/api/trips/${tripId}/members`), ola.token).send({ email: 'alicja@example.com' });

    const res = await addExpense(ola.token, tripId, { name: 'Obiad', amount: 100 });

    expect(res.status).toBe(201);
    const sum = res.body.expense.shares.reduce((s, x) => s + Math.round(x.share_amount * 100), 0);
    expect(sum).toBe(10000);
  });

  test('TC-113 wlasny podzial kwoty', async () => {
    const res = await addExpense(ola.token, tripId, {
      name: 'Nocleg',
      amount: 100,
      shares: [
        { user_id: ola.id, share_amount: 70 },
        { user_id: kasia.id, share_amount: 30 },
      ],
    });

    expect(res.status).toBe(201);
    expect(shareOf(res.body.expense, kasia.id).share_amount).toBe(30);
  });

  test('TC-114 suma udzialow rozna od kwoty', async () => {
    const res = await addExpense(ola.token, tripId, {
      name: 'Nocleg',
      amount: 100,
      shares: [
        { user_id: ola.id, share_amount: 70 },
        { user_id: kasia.id, share_amount: 20 },
      ],
    });
    expect(res.status).toBe(400);
  });

  test('TC-115 kwota 0', async () => {
    const res = await addExpense(ola.token, tripId, { name: 'Paliwo', amount: 0 });
    expect(res.status).toBe(400);
  });

  test('TC-116 kwota z trzema miejscami po przecinku', async () => {
    const res = await addExpense(ola.token, tripId, { name: 'Paliwo', amount: 10.555 });
    expect(res.status).toBe(400);
  });

  test('TC-117 brak nazwy wydatku', async () => {
    const res = await addExpense(ola.token, tripId, { name: '', amount: 100 });
    expect(res.status).toBe(400);
  });

  test('TC-118 podzial na osobe spoza wyjazdu', async () => {
    const res = await addExpense(ola.token, tripId, {
      name: 'Paliwo',
      amount: 100,
      participant_ids: [ola.id, alicja.id],
    });
    expect(res.status).toBe(400);
  });

  test('TC-119 osoba spoza wyjazdu nie moze dodac wydatku', async () => {
    const res = await addExpense(alicja.token, tripId, { name: 'Paliwo', amount: 100 });
    expect(res.status).toBe(403);
  });

  test('TC-120 kod HTML w nazwie wydatku', async () => {
    const res = await addExpense(ola.token, tripId, { name: '<script>alert(1)</script>', amount: 100 });
    expect(res.status).toBe(400);
  });
});

describe('Rozliczanie i usuwanie wydatku (WF-14, WF-15)', () => {
  let expenseId;

  // Ola placi 100 zl, dzielone na Ole i Kasie
  beforeEach(async () => {
    const res = await addExpense(ola.token, tripId, { name: 'Paliwo', amount: 100 });
    expenseId = res.body.expense.id;
  });

  test('TC-121 udzial placacego jest od razu oplacony', async () => {
    const res = await auth(api.get(`/api/trips/${tripId}/expenses`), ola.token);
    const expense = res.body.expenses.find(e => e.id === expenseId);

    expect(shareOf(expense, ola.id).is_paid).toBe(true);
    expect(shareOf(expense, kasia.id).is_paid).toBe(false);
  });

  test('TC-122 uczestnik oznacza swoj udzial jako splacony', async () => {
    const res = await auth(api.patch(`/api/trips/${tripId}/expenses/${expenseId}/shares/${kasia.id}`), kasia.token)
      .send({ is_paid: true });

    expect(res.status).toBe(200);
    expect(shareOf(res.body.expense, kasia.id).is_paid).toBe(true);
  });

  test('TC-123 uczestnik nie moze usunac cudzego wydatku', async () => {
    const res = await auth(api.delete(`/api/trips/${tripId}/expenses/${expenseId}`), kasia.token);
    expect(res.status).toBe(403);
  });

  test('TC-124 osoba placaca usuwa wydatek', async () => {
    const res = await auth(api.delete(`/api/trips/${tripId}/expenses/${expenseId}`), ola.token);
    expect(res.status).toBe(200);

    const list = await auth(api.get(`/api/trips/${tripId}/expenses`), ola.token);
    expect(list.body.expenses.find(e => e.id === expenseId)).toBeUndefined();
  });
});