const express = require('express');
const router = express.Router();
const notificareController = require('../controllers/notificareController');
const { verifyToken } = require('../middleware/authMiddleware');

router.get('/', verifyToken, notificareController.getMyNotifications);
router.get('/user/:userId', verifyToken, notificareController.getUserNotifications);
router.put('/:id/read', verifyToken, notificareController.markAsRead);
router.put('/user/:userId/read-all', verifyToken, notificareController.markAllAsRead);

module.exports = router;
