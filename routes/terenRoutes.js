const express = require('express');
const router = express.Router();
const terenController = require('../controllers/terenController');
const { verifyToken, requireAdmin } = require('../middleware/authMiddleware');

router.get('/', terenController.getTerenuri);
router.get('/:id/maintenance', terenController.getMaintenanceBlocks);
router.post('/:id/maintenance', verifyToken, requireAdmin, terenController.addMaintenanceBlock);
router.delete('/:id/maintenance/:blocajId', verifyToken, requireAdmin, terenController.removeMaintenanceBlock);
router.get('/:id', terenController.getTerenById);
router.post('/', verifyToken, requireAdmin, terenController.createTeren);
router.put('/:id', verifyToken, requireAdmin, terenController.updateTeren);
router.delete('/:id', verifyToken, requireAdmin, terenController.deleteTeren);

module.exports = router;
