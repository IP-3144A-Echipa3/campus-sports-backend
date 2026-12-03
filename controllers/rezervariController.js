const { Op } = require('sequelize');
const Rezervare = require('../models/Rezervare');
const Teren = require('../models/Teren');
const Utilizator = require('../models/Utilizator');

// GET /api/rezervari
exports.getAllRezervari = async (req, res) => {
  try {
    const rezervari = await Rezervare.findAll({
      order: [['OraStart', 'ASC']],
    });
    res.status(200).json(rezervari);
  } catch (error) {
    console.error('Error fetching rezervari:', error);
    res.status(500).json({ error: 'Eroare la preluarea rezervărilor.' });
  }
};

// Helper to keep wall-clock "YYYY-MM-DD HH:mm:ss" without UTC shifting
function toPlainTimestamp(val) {
  const str = String(val || '').trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?/);
  if (match) {
    return `${match[1]} ${match[2]}:${match[3] || '00'}`;
  }
  const d = new Date(val);
  if (isNaN(d)) return null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// POST /api/rezervari
exports.createRezervare = async (req, res) => {
  try {
    const { UtilizatorID, TerenID, OraStart, OraFinal, Status } = req.body;

    if (!UtilizatorID || !TerenID || !OraStart || !OraFinal) {
      return res.status(400).json({ error: 'Toate câmpurile sunt obligatorii.' });
    }

    const plainStart = toPlainTimestamp(OraStart);
    const plainFinal = toPlainTimestamp(OraFinal);
    const startDate = new Date(plainStart.replace(' ', 'T'));
    const endDate = new Date(plainFinal.replace(' ', 'T'));

    if (!plainStart || !plainFinal || isNaN(startDate) || isNaN(endDate) || startDate >= endDate) {
      return res.status(400).json({ error: 'Interval orar invalid.' });
    }

    if (startDate <= new Date()) {
      return res.status(400).json({ error: 'Nu poți face o rezervare în trecut.' });
    }

    const teren = await Teren.findByPk(TerenID);
    if (!teren) {
      return res.status(404).json({ error: 'Terenul nu a fost găsit.' });
    }
    if (!teren.Disponibil) {
      return res.status(400).json({ error: 'Terenul este indisponibil momentan.' });
    }

    // Check existing active (confirmed) bookings using plain strings
    const overlappingConfirmed = await Rezervare.findOne({
      where: {
        TerenID,
        Status: 'Confirmata',
        OraStart: { [Op.lt]: plainFinal },
        OraFinal: { [Op.gt]: plainStart },
      },
    });

    // If user explicitly requests waitlist, allow it when slot is already confirmed
    if (Status === 'In Asteptare') {
      const alreadyWaiting = await Rezervare.findOne({
        where: {
          TerenID,
          UtilizatorID,
          Status: { [Op.ne]: 'Anulata' },
          OraStart: { [Op.lt]: plainFinal },
          OraFinal: { [Op.gt]: plainStart },
        },
      });

      if (alreadyWaiting) {
        return res.status(409).json({
          error: 'Ai deja o rezervare sau ești deja pe lista de așteptare pentru acest interval.',
        });
      }

      const waitlistRez = await Rezervare.create({
        UtilizatorID,
        TerenID,
        OraStart: plainStart,
        OraFinal: plainFinal,
        Status: 'In Asteptare',
      });
      return res.status(201).json(waitlistRez);
    }

    // Standard confirmed booking check
    if (overlappingConfirmed) {
      return res.status(409).json({
        error: 'Terenul este deja rezervat în acest interval orar. Poți intra pe lista de așteptare.',
      });
    }

    const newRezervare = await Rezervare.create({
      UtilizatorID,
      TerenID,
      OraStart: plainStart,
      OraFinal: plainFinal,
      Status: Status || 'Confirmata',
    });

    res.status(201).json(newRezervare);
  } catch (error) {
    console.error('Error creating reservation:', error);
    res.status(500).json({ error: 'Eroare la crearea rezervării.' });
  }
};

// PUT /api/rezervari/:id/status (e.g., Cancel a booking)
exports.updateRezervareStatus = async (req, res) => {
  try {
    const { Status } = req.body;
    const rezervare = await Rezervare.findByPk(req.params.id);

    if (!rezervare) {
      return res.status(404).json({ error: 'Rezervarea nu a fost găsită.' });
    }

    await rezervare.update({ Status });
    res.status(200).json(rezervare);
  } catch (error) {
    console.error('Error updating rezervare:', error);
    res.status(500).json({ error: 'Eroare la actualizarea rezervării.' });
  }
};

// DELETE /api/rezervari/:id
exports.deleteRezervare = async (req, res) => {
  try {
    const rezervare = await Rezervare.findByPk(req.params.id);
    if (!rezervare) {
      return res.status(404).json({ error: 'Rezervarea nu a fost găsită.' });
    }

    await rezervare.destroy();
    res.status(200).json({ message: 'Rezervarea a fost ștearsă.' });
  } catch (error) {
    console.error('Error deleting rezervare:', error);
    res.status(500).json({ error: 'Eroare la ștergerea rezervării.' });
  }
};