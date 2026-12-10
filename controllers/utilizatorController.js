const bcrypt = require('bcryptjs');
const Utilizator = require('../models/Utilizator');

function sanitizeUser(user) {
  const plain = user && typeof user.toJSON === 'function' ? user.toJSON() : { ...user };
  delete plain.Parola;
  delete plain.parola;
  return plain;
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

    const normalizedEmail = email.toLowerCase();

    const existingUser = await Utilizator.findOne({ where: { Email: normalizedEmail } });
    if (existingUser) {
      return res.status(400).json({ error: 'Acest email este deja înregistrat.' });
    }

    const hashedPassword = await bcrypt.hash(parola, 10);

    const newUser = await Utilizator.create({
      Nume: nume,
      Email: normalizedEmail,
      Telefon: typeof telefon === 'string' ? telefon.trim() : telefon,
      TipUser: tipUser || 'Client',
      Parola: hashedPassword,
    });

    res.status(201).json(sanitizeUser(newUser));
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

    res.status(200).json(sanitizeUser(user));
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
    const body = req.body || {};
    const { Nume, Email, Telefon, TipUser } = body;
    const parola = body.Parola ?? body.parola;
    const user = await Utilizator.findByPk(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'Utilizatorul nu a fost găsit.' });
    }

    const updates = {
      Nume,
      Email: typeof Email === 'string' ? Email.trim().toLowerCase() : Email,
      Telefon,
      TipUser,
    };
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

// DELETE /api/utilizatori/:id
exports.deleteUser = async (req, res) => {
  try {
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