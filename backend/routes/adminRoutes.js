const express = require('express');
const router = express.Router();
const authMiddleware = require('../middleware/authMiddleware');
const adminMiddleware = require('../middleware/adminMiddleware');
const adminController = require('../controllers/adminController');

// wszystkie trasy w tym pliku wymagają zalogowania (tokenu JWT)
router.use(authMiddleware);

// odczyt treści strony głównej (dostępny dla każdego zalogowanego użytkownika)
router.get('/content/home', adminController.getHomeContent);

// trasy wyłącznie dla administratora (rola ADMIN)
router.get('/stats', adminMiddleware, adminController.getSystemStats);
router.put('/content/home', adminMiddleware, adminController.updateHomeContent);

module.exports = router;