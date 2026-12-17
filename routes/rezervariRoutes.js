const express = require('express');
const router = express.Router();
const rezervariController = require('../controllers/rezervariController');
const { verifyToken, requireAdmin } = require('../middleware/authMiddleware');

router.get('/', rezervariController.getAllRezervari);
router.get('/stats', verifyToken, requireAdmin, rezervariController.getRezervariStats);
router.get('/export', verifyToken, requireAdmin, rezervariController.exportRezervari);
router.post('/', verifyToken, rezervariController.createRezervare);
router.put('/:id/status', verifyToken, rezervariController.updateRezervareStatus);
router.delete('/:id', verifyToken, rezervariController.deleteRezervare);

module.exports = router;