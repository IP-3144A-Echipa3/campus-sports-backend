const express = require('express');
const router = express.Router();
const rezervariController = require('../controllers/rezervariController');
const { verifyToken } = require('../middleware/authMiddleware');

router.get('/', rezervariController.getAllRezervari);
router.post('/', verifyToken, rezervariController.createRezervare);
router.put('/:id/status', verifyToken, rezervariController.updateRezervareStatus);
router.delete('/:id', verifyToken, rezervariController.deleteRezervare);

module.exports = router;