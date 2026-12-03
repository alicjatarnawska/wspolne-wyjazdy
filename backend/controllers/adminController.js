const pool = require('../config/db');
const { validateTextField } = require('../utils/validators');

// POBRANIE STATYSTYK SYSTEMU
// GET /api/admin/stats
exports.getSystemStats = async (req, res) => {
  try {
    const [usersRes, tripsRes, expensesRes, filesRes] = await Promise.all([
      pool.query('SELECT COUNT(*) AS count FROM users'),
      pool.query('SELECT COUNT(*) AS count FROM trips'),
      pool.query(
        'SELECT COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total_amount FROM expenses'
      ),
      pool.query(
        'SELECT COUNT(*) AS count, COALESCE(SUM(size_bytes), 0) AS total_size_bytes FROM files'
      ),
    ]);

    res.status(200).json({
      users_count: Number(usersRes.rows[0].count),
      trips_count: Number(tripsRes.rows[0].count),
      expenses_count: Number(expensesRes.rows[0].count),
      expenses_total_amount: Number(expensesRes.rows[0].total_amount),
      files_count: Number(filesRes.rows[0].count),
      files_total_size_bytes: Number(filesRes.rows[0].total_size_bytes),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Błąd serwera podczas pobierania statystyk systemu.' });
  }
};

// ODCZYT TREŚCI STRONY GŁÓWNEJ
// GET /api/content/home
exports.getHomeContent = async (req, res) => {
  try {
    const result = await pool.query(
      'SELECT id, text, updated_at FROM site_content ORDER BY id ASC LIMIT 1'
    );

    if (result.rows.length === 0) {
      return res.status(200).json({ id: null, content: null, updated_at: null });
    }

    const row = result.rows[0];
    let parsedContent = null;

    try {
      parsedContent = JSON.parse(row.text);
    } catch {
      // gdyby w bazie był zwykły tekst zamiast JSON-a
      parsedContent = { heroText: row.text };
    }

    res.status(200).json({
      id: row.id,
      content: parsedContent,
      updated_at: row.updated_at,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Błąd serwera podczas pobierania treści strony głównej.' });
  }
};

// EDYCJA TREŚCI STRONY GŁÓWNEJ (tylko administrator)
// PUT /api/admin/content/home
exports.updateHomeContent = async (req, res) => {
  const { content } = req.body;

  if (!content || typeof content !== 'object' || Array.isArray(content)) {
    return res.status(400).json({ error: 'Nieprawidłowy format danych strony głównej.' });
  }

  const sanitized = {};

  // walidacja pojedynczych pól tekstowych (jeśli zostały przekazane)
  const singleFields = [
    { key: 'heroTitle', label: 'Nagłówek główny', max: 200 },
    { key: 'heroText', label: 'Opis główny', max: 1000 },
    { key: 'tipLabel', label: 'Etykieta wskazówki', max: 100 },
    { key: 'tipText', label: 'Treść wskazówki', max: 1000 },
  ];

  for (const field of singleFields) {
    if (content[field.key] !== undefined) {
      const check = validateTextField(content[field.key], {
        requiredMsg: `${field.label} nie może być pusty.`,
        maxLength: field.max,
        maxLengthMsg: `${field.label} może mieć maksymalnie ${field.max} znaków.`,
        xssMsg: `${field.label} nie może zawierać kodu HTML ani skryptów.`,
      });
      if (check.error) {
        return res.status(400).json({ error: check.error });
      }
      sanitized[field.key] = check.value;
    }
  }

  // walidacja listy funkcji (kafelków)
  const ALLOWED_ICONS = new Set(['calendar', 'check', 'users', 'wallet', 'file', 'image']);
  if (content.features !== undefined) {
    if (!Array.isArray(content.features) || content.features.length > 12) {
      return res.status(400).json({ error: 'Nieprawidłowa lista funkcji (maksymalnie 12 elementów).' });
    }

    sanitized.features = [];
    for (const item of content.features) {
      const tagCheck = validateTextField(item?.tag, {
        requiredMsg: 'Etykieta kafelka jest wymagana.',
        maxLength: 50,
        maxLengthMsg: 'Etykieta kafelka może mieć maksymalnie 50 znaków.',
        xssMsg: 'Etykieta kafelka nie może zawierać kodu HTML.',
      });
      if (tagCheck.error) return res.status(400).json({ error: tagCheck.error });

      const titleCheck = validateTextField(item?.title, {
        requiredMsg: 'Tytuł kafelka jest wymagany.',
        maxLength: 100,
        maxLengthMsg: 'Tytuł kafelka może mieć maksymalnie 100 znaków.',
        xssMsg: 'Tytuł kafelka nie może zawierać kodu HTML.',
      });
      if (titleCheck.error) return res.status(400).json({ error: titleCheck.error });

      const textCheck = validateTextField(item?.text, {
        requiredMsg: 'Opis kafelka jest wymagany.',
        maxLength: 500,
        maxLengthMsg: 'Opis kafelka może mieć maksymalnie 500 znaków.',
        xssMsg: 'Opis kafelka nie może zawierać kodu HTML.',
      });
      if (textCheck.error) return res.status(400).json({ error: textCheck.error });

      sanitized.features.push({
        icon: ALLOWED_ICONS.has(item?.icon) ? item.icon : 'calendar',
        tag: tagCheck.value,
        title: titleCheck.value,
        text: textCheck.value,
      });
    }
  }

  // walidacja kroków
  if (content.steps !== undefined) {
    if (!Array.isArray(content.steps) || content.steps.length > 6) {
      return res.status(400).json({ error: 'Nieprawidłowa lista kroków (maksymalnie 6 elementów).' });
    }

    sanitized.steps = [];
    for (let i = 0; i < content.steps.length; i++) {
      const step = content.steps[i];
      const titleCheck = validateTextField(step?.title, {
        requiredMsg: 'Tytuł kroku jest wymagany.',
        maxLength: 100,
        maxLengthMsg: 'Tytuł kroku może mieć maksymalnie 100 znaków.',
        xssMsg: 'Tytuł kroku nie może zawierać kodu HTML.',
      });
      if (titleCheck.error) return res.status(400).json({ error: titleCheck.error });

      const textCheck = validateTextField(step?.text, {
        requiredMsg: 'Opis kroku jest wymagany.',
        maxLength: 300,
        maxLengthMsg: 'Opis kroku może mieć maksymalnie 300 znaków.',
        xssMsg: 'Opis kroku nie może zawierać kodu HTML.',
      });
      if (textCheck.error) return res.status(400).json({ error: textCheck.error });

      sanitized.steps.push({
        number: String(i + 1).padStart(2, '0'),
        title: titleCheck.value,
        text: textCheck.value,
      });
    }
  }

  try {
    const serialized = JSON.stringify(sanitized);
    const existingResult = await pool.query(
      'SELECT id FROM site_content ORDER BY id ASC LIMIT 1'
    );

    let savedRow;
    if (existingResult.rows.length > 0) {
      const updateResult = await pool.query(
        `UPDATE site_content
         SET text = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING id, updated_at`,
        [serialized, existingResult.rows[0].id]
      );
      savedRow = updateResult.rows[0];
    } else {
      const insertResult = await pool.query(
        `INSERT INTO site_content (text)
         VALUES ($1)
         RETURNING id, updated_at`,
        [serialized]
      );
      savedRow = insertResult.rows[0];
    }

    res.status(200).json({
      message: 'Treść strony głównej została zaktualizowana.',
      id: savedRow.id,
      content: sanitized,
      updated_at: savedRow.updated_at,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Błąd serwera podczas zapisywania treści strony głównej.' });
  }
};