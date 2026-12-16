const express = require('express');
const router = express.Router();
const waitlistController = require('../controllers/waitlistController');
const { verifyToken } = require('../middleware/authMiddleware');

router.post('/', verifyToken, waitlistController.joinWaitlist);
router.get('/user/:userId', verifyToken, waitlistController.getUserWaitlist);
router.delete('/:id', verifyToken, waitlistController.leaveWaitlist);

module.exports = router;
