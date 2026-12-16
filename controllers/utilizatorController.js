const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const Utilizator = require('../models/Utilizator');
const { JWT_SECRET } = require('../middleware/authMiddleware');

function sanitizeUser(user) {
  const plain = user && typeof user.toJSON === 'function' ? user.toJSON() : { ...user };
  delete plain.Parola;
  delete plain.parola;
  return plain;
}

function signUserToken(user) {
  return jwt.sign(
    {
      UtilizatorID: user.UtilizatorID,
      Email: user.Email,
      TipUser: user.TipUser,
    },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

const PHONE_REGEX = /^(\+40|0)[237]\d{8}$/;
const PHONE_VALIDATION_ERROR =
  'Numărul de telefon nu este valid (ex: 0740123456 sau +40740123456).';

function normalizeAndValidatePhone(rawPhone) {
  if (rawPhone === undefined || rawPhone === null) {
    return { valid: true, value: rawPhone };
  }
  if (typeof rawPhone !== 'string') {
    return { valid: false };
  }
  const normalized = rawPhone.replace(/[\s-]/g, '');
  if (!normalized) {
    return { valid: true, value: '' };
  }
  if (!PHONE_REGEX.test(normalized)) {
    return { valid: false };
  }
  return { valid: true, value: normalized };
}

function canManageUser(req, targetId) {
  return (
    req.user?.UtilizatorID === Number(targetId) ||
    req.user?.TipUser === 'Admin'
  );
}

// POST /api/utilizatori/register
exports.registerUser = async (req, res) => {
  try {
    const body = req.body || {};
    const numeRaw = body.Nume ?? body.nume;
    const emailRaw = body.Email ?? body.email;
    const telefon = body.Telefon ?? body.telefon;
    const tipUser = body.TipUser ?? body.tipUser;
    const parola = body.Parola ?? body.parola;

    const nume = typeof numeRaw === 'string' ? numeRaw.trim() : '';
    const email = typeof emailRaw === 'string' ? emailRaw.trim() : '';

    if (!nume || !email || !parola || typeof parola !== 'string') {
      return res.status(400).json({ error: 'Nume, email și parolă sunt obligatorii.' });
    }
    if (parola.length < 6) {
      return res.status(400).json({ error: 'Parola trebuie să aibă minim 6 caractere.' });
    }

    const phoneCheck = normalizeAndValidatePhone(telefon);
    if (!phoneCheck.valid) {
      return res.status(400).json({ error: PHONE_VALIDATION_ERROR });
    }

    const normalizedEmail = email.toLowerCase();

    const existingUser = await Utilizator.findOne({ where: { Email: normalizedEmail } });
    if (existingUser) {
      return res.status(400).json({ error: 'Acest email este deja înregistrat.' });
    }

    const hashedPassword = await bcrypt.hash(parola, 10);

    const newUser = await Utilizator.create({
      Nume: nume,
      Email: normalizedEmail,
      Telefon: phoneCheck.value,
      TipUser: tipUser || 'Client',
      Parola: hashedPassword,
    });

    const token = signUserToken(newUser);
    res.status(201).json({ token, user: sanitizeUser(newUser) });
  } catch (error) {
    console.error('Error registering user:', error);
    res.status(500).json({ error: 'Eroare la înregistrarea utilizatorului.' });
  }
};

// POST /api/utilizatori/login
exports.loginUser = async (req, res) => {
  try {
    const body = req.body || {};
    const emailRaw = body.Email ?? body.email;
    const parola = body.Parola ?? body.parola;

    const email = typeof emailRaw === 'string' ? emailRaw.trim() : '';

    if (!email || !parola || typeof parola !== 'string') {
      return res.status(400).json({ error: 'Te rugăm să introduci emailul și parola.' });
    }

    const user = await Utilizator.findOne({
      where: { Email: email.toLowerCase() },
    });

    if (!user || typeof user.Parola !== 'string' || !user.Parola.trim()) {
      return res.status(401).json({ error: 'Email sau parolă incorectă.' });
    }

    const match = await bcrypt.compare(parola, user.Parola);
    if (!match) {
      return res.status(401).json({ error: 'Email sau parolă incorectă.' });
    }

    const token = signUserToken(user);
    res.status(200).json({ token, user: sanitizeUser(user) });
  } catch (error) {
    console.error('Error logging in:', error);
    res.status(500).json({ error: 'Eroare la autentificare.' });
  }
};

// GET /api/utilizatori
exports.getAllUsers = async (req, res) => {
  try {
    const users = await Utilizator.findAll({
      attributes: { exclude: ['Parola'] },
    });
    res.status(200).json(users.map(sanitizeUser));
  } catch (error) {
    console.error('Error fetching users:', error);
    res.status(500).json({ error: 'Eroare la preluarea utilizatorilor.' });
  }
};

// GET /api/utilizatori/:id
exports.getUserById = async (req, res) => {
  try {
    const user = await Utilizator.findByPk(req.params.id, {
      attributes: { exclude: ['Parola'] },
    });
    if (!user) {
      return res.status(404).json({ error: 'Utilizatorul nu a fost găsit.' });
    }
    res.status(200).json(sanitizeUser(user));
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({ error: 'Eroare la preluarea utilizatorului.' });
  }
};

// PUT /api/utilizatori/:id
exports.updateUser = async (req, res) => {
  try {
    if (!canManageUser(req, req.params.id)) {
      return res.status(403).json({ error: 'Acces interzis. Nu poți modifica acest cont.' });
    }

    const body = req.body || {};
    const numeRaw = body.Nume ?? body.nume;
    const emailRaw = body.Email ?? body.email;
    const telefonRaw = body.Telefon ?? body.telefon;
    const tipUserRaw = body.TipUser ?? body.tipUser;
    const parola = body.Parola ?? body.parola;

    const user = await Utilizator.findByPk(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'Utilizatorul nu a fost găsit.' });
    }

    const updates = {};

    if (numeRaw !== undefined) {
      const trimmedNume = typeof numeRaw === 'string' ? numeRaw.trim() : '';
      if (!trimmedNume) {
        return res.status(400).json({ error: 'Numele complet este obligatoriu.' });
      }
      updates.Nume = trimmedNume;
    }

    if (telefonRaw !== undefined) {
      const phoneCheck = normalizeAndValidatePhone(telefonRaw);
      if (!phoneCheck.valid) {
        return res.status(400).json({ error: PHONE_VALIDATION_ERROR });
      }
      updates.Telefon = phoneCheck.value;
    }

    if (emailRaw !== undefined && emailRaw !== null && String(emailRaw).trim() !== '') {
      const normalizedEmail = String(emailRaw).trim().toLowerCase();
      if (normalizedEmail !== user.Email) {
        const existing = await Utilizator.findOne({ where: { Email: normalizedEmail } });
        if (existing && existing.UtilizatorID !== user.UtilizatorID) {
          return res.status(400).json({ error: 'Acest email este deja înregistrat.' });
        }
        updates.Email = normalizedEmail;
      }
    }

    if (tipUserRaw !== undefined && req.user?.TipUser === 'Admin') {
      updates.TipUser = tipUserRaw;
    }

    if (parola !== undefined && parola !== null && parola !== '') {
      if (typeof parola !== 'string' || parola.length < 6) {
        return res.status(400).json({ error: 'Parola trebuie să aibă minim 6 caractere.' });
      }
      updates.Parola = await bcrypt.hash(parola, 10);
    }

    await user.update(updates);
    res.status(200).json(sanitizeUser(user));
  } catch (error) {
    console.error('Error updating user:', error);
    res.status(500).json({ error: 'Eroare la actualizarea utilizatorului.' });
  }
};

// PUT /api/utilizatori/:id/password
exports.updatePassword = async (req, res) => {
  try {
    if (!canManageUser(req, req.params.id)) {
      return res.status(403).json({ error: 'Acces interzis. Nu poți schimba parola acestui cont.' });
    }

    const body = req.body || {};
    const currentPassword = body.currentPassword;
    const newPassword = body.newPassword;

    if (
      !currentPassword ||
      typeof currentPassword !== 'string' ||
      !newPassword ||
      typeof newPassword !== 'string'
    ) {
      return res.status(400).json({ error: 'Parola curentă și parola nouă sunt obligatorii.' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ error: 'Parola nouă trebuie să aibă minim 6 caractere.' });
    }

    const user = await Utilizator.findByPk(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'Utilizatorul nu a fost găsit.' });
    }

    if (typeof user.Parola !== 'string' || !user.Parola.trim()) {
      return res.status(401).json({ error: 'Parola curentă este incorectă.' });
    }

    const isMatch = await bcrypt.compare(currentPassword, user.Parola);
    if (!isMatch) {
      return res.status(401).json({ error: 'Parola curentă este incorectă.' });
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await user.update({ Parola: hashedPassword });
    res.status(200).json({ message: 'Parola a fost actualizată cu succes.' });
  } catch (error) {
    console.error('Error updating password:', error);
    res.status(500).json({ error: 'Eroare la actualizarea parolei.' });
  }
};

// DELETE /api/utilizatori/:id
exports.deleteUser = async (req, res) => {
  try {
    if (!canManageUser(req, req.params.id)) {
      return res.status(403).json({ error: 'Acces interzis. Nu poți șterge acest cont.' });
    }
    const user = await Utilizator.findByPk(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'Utilizatorul nu a fost găsit.' });
    }
    await user.destroy();
    res.status(200).json({ message: 'Utilizatorul a fost șters cu succes.' });
  } catch (error) {
    console.error('Error deleting user:', error);
    res.status(500).json({ error: 'Eroare la ștergerea utilizatorului.' });
  }
};