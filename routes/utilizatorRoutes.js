// JavaScript source code
const express = require('express');
const router = express.Router();
const utilizatorController = require('../controllers/utilizatorController');
const { verifyToken } = require('../middleware/authMiddleware');

router.post('/register', utilizatorController.registerUser);
router.post('/login', utilizatorController.loginUser);
router.get('/', utilizatorController.getAllUsers);
router.get('/:id', utilizatorController.getUserById);
router.put('/:id/password', verifyToken, utilizatorController.updatePassword);
router.put('/:id', verifyToken, utilizatorController.updateUser);
router.delete('/:id', verifyToken, utilizatorController.deleteUser);

module.exports = router;