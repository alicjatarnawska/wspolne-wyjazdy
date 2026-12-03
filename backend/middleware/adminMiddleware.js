const pool = require('../config/db');

const adminMiddleware = async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT role FROM users WHERE id = $1',
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Użytkownik nie istnieje.' });
    }

    if (result.rows[0].role !== 'ADMIN') {
      return res.status(403).json({ error: 'Brak uprawnień administratora.' });
    }

    return next();
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Błąd serwera podczas weryfikacji uprawnień.' });
  }
};

module.exports = adminMiddleware;