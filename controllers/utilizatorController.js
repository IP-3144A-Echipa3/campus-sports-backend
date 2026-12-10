const bcrypt = require('bcryptjs');
const Utilizator = require('../models/Utilizator');

function sanitizeUser(user) {
  const plain = user.toJSON();
  delete plain.Parola;
  return plain;
}

// POST /api/utilizatori/register
exports.registerUser = async (req, res) => {
  try {
    const { Nume, Email, Telefon, TipUser, Parola } = req.body;

    if (!Nume || !Email || !Parola) {
      return res.status(400).json({ error: 'Nume, email și parolă sunt obligatorii.' });
    }
    if (Parola.length < 6) {
      return res.status(400).json({ error: 'Parola trebuie să aibă minim 6 caractere.' });
    }

    const normalizedEmail = Email.trim().toLowerCase();

    const existingUser = await Utilizator.findOne({ where: { Email: normalizedEmail } });
    if (existingUser) {
      return res.status(400).json({ error: 'Acest email este deja înregistrat.' });
    }

    const hashedPassword = await bcrypt.hash(Parola, 10);

    const newUser = await Utilizator.create({
      Nume,
      Email: normalizedEmail,
      Telefon,
      TipUser: TipUser || 'Client',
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
    const email = req.body.Email || req.body.email;
    const parola = req.body.Parola || req.body.parola;

    if (!email || !parola) {
      return res.status(400).json({ error: 'Te rugăm să introduci emailul și parola.' });
    }

    const user = await Utilizator.findOne({
      where: { Email: email.trim().toLowerCase() },
    });

    if (!user) {
      return res.status(401).json({ error: 'Email sau parolă incorectă.' });
    }

    if (!user.Parola) {
      if (parola.length < 6) {
        return res.status(400).json({ error: 'Parola trebuie să aibă minim 6 caractere.' });
      }
      user.Parola = await bcrypt.hash(parola, 10);
      await user.save();
      return res.status(200).json(sanitizeUser(user));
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
    res.status(200).json(users);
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
    res.status(200).json(user);
  } catch (error) {
    console.error('Error fetching user:', error);
    res.status(500).json({ error: 'Eroare la preluarea utilizatorului.' });
  }
};

// PUT /api/utilizatori/:id
exports.updateUser = async (req, res) => {
  try {
    const { Nume, Email, Telefon, TipUser, Parola } = req.body;
    const user = await Utilizator.findByPk(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'Utilizatorul nu a fost găsit.' });
    }

    const updates = { Nume, Email, Telefon, TipUser };
    if (Parola) {
      if (Parola.length < 6) {
        return res.status(400).json({ error: 'Parola trebuie să aibă minim 6 caractere.' });
      }
      updates.Parola = await bcrypt.hash(Parola, 10);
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