const pool = require('../config/db');

//sprawdzenie uprawnień administratora
const adminMiddleware = async (req, res, next) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({ error: 'Użytkownik nie jest zalogowany.' });
    }

    const result = await pool.query(
      'SELECT is_admin FROM users WHERE id = $1',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Użytkownik nie istnieje.' });
    }

    if (result.rows[0].is_admin !== true) {
      return res.status(403).json({ error: 'Brak uprawnień administratora.' });
    }

    return next();
  } catch (err) {
    console.error(err);
    return res.status(500).json({
      error: 'Błąd serwera podczas weryfikacji uprawnień.'
    });
  }
};

module.exports = adminMiddleware;