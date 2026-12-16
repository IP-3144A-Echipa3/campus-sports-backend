const { Op } = require('sequelize');
const Rezervare = require('../models/Rezervare');
const Teren = require('../models/Teren');
const Utilizator = require('../models/Utilizator');
const ListaAsteptare = require('../models/ListaAsteptare');
const Notificare = require('../models/Notificare');
const {
  sendBookingConfirmationEmail,
  sendBookingCancellationEmail,
  sendWaitlistPromotionEmail,
} = require('../services/emailService');

function formatDatePart(val) {
  const match = String(val || '').trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function formatHourPart(val) {
  const str = String(val || '').trim();
  const match = str.match(/(?:^|[T ])(\d{2}:\d{2})/);
  return match ? match[1] : '';
}

async function createNotificationSafe(payload) {
  try {
    await Notificare.create(payload);
  } catch (err) {
    console.error('Error creating in-app notification:', err.message);
  }
}

async function processCancellationAndPromote({
  terenId,
  cancelingUserId,
  oraStart,
  oraFinal,
  facilityName,
}) {
  const date = formatDatePart(oraStart);
  const startTime = formatHourPart(oraStart);
  const endTime = formatHourPart(oraFinal);

  try {
    const cancelingUser = await Utilizator.findByPk(cancelingUserId);
    await createNotificationSafe({
      UtilizatorID: cancelingUserId,
      Mesaj: `Rezervarea ta pentru ${facilityName} pe ${date} (${startTime} - ${endTime}) a fost anulată.`,
      Tip: 'Anulare',
      Citita: false,
    });

    await sendBookingCancellationEmail({
      to: cancelingUser?.Email,
      userName: cancelingUser?.Nume,
      facilityName,
      date,
      startTime,
      endTime,
    });
  } catch (err) {
    console.error('Error handling cancellation notification/email:', err.message);
  }

  if (!date || !startTime) {
    return null;
  }

  try {
    const waitingEntry = await ListaAsteptare.findOne({
      where: {
        TerenID: terenId,
        DataRezervare: date,
        OraInceput: startTime,
        Status: 'InAsteptare',
      },
      order: [
        ['AsteptareID', 'ASC'],
        ['DataInscriere', 'ASC'],
      ],
    });

    if (!waitingEntry) {
      return null;
    }

    const promotedStart = `${waitingEntry.DataRezervare} ${waitingEntry.OraInceput}:00`;
    const promotedEnd = `${waitingEntry.DataRezervare} ${waitingEntry.OraSfarsit}:00`;

    const promotedReservation = await Rezervare.create({
      UtilizatorID: waitingEntry.UtilizatorID,
      TerenID: waitingEntry.TerenID,
      OraStart: promotedStart,
      OraFinal: promotedEnd,
      Status: 'Confirmata',
    });

    await waitingEntry.update({ Status: 'Promovat' });

    await createNotificationSafe({
      UtilizatorID: waitingEntry.UtilizatorID,
      Mesaj: `Loc eliberat! Ai fost promovat automat din lista de așteptare pentru ${facilityName} pe ${waitingEntry.DataRezervare} (${waitingEntry.OraInceput} - ${waitingEntry.OraSfarsit}).`,
      Tip: 'Promovare',
      Citita: false,
    });

    try {
      const promotedUser = await Utilizator.findByPk(waitingEntry.UtilizatorID);
      await sendWaitlistPromotionEmail({
        to: promotedUser?.Email,
        userName: promotedUser?.Nume,
        facilityName,
        date: waitingEntry.DataRezervare,
        startTime: waitingEntry.OraInceput,
        endTime: waitingEntry.OraSfarsit,
      });
    } catch (emailErr) {
      console.error('Error sending waitlist promotion email:', emailErr.message);
    }

    return promotedReservation;
  } catch (promoteErr) {
    console.error('Error auto-promoting from waitlist:', promoteErr.message);
    return null;
  }
}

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

    if (newRezervare.Status === 'Confirmata') {
      const date = formatDatePart(plainStart);
      const startTime = formatHourPart(plainStart);
      const endTime = formatHourPart(plainFinal);

      await createNotificationSafe({
        UtilizatorID: newRezervare.UtilizatorID,
        Mesaj: `Rezervare confirmată pentru ${teren.Denumire} pe ${date} (${startTime} - ${endTime}).`,
        Tip: 'Confirmare',
        Citita: false,
      });

      try {
        const user = await Utilizator.findByPk(newRezervare.UtilizatorID);
        await sendBookingConfirmationEmail({
          to: user?.Email,
          userName: user?.Nume,
          facilityName: teren.Denumire,
          date,
          startTime,
          endTime,
        });
      } catch (emailErr) {
        console.error('Error sending booking confirmation email:', emailErr.message);
      }
    }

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

    if (
      Number(rezervare.UtilizatorID) !== Number(req.user?.UtilizatorID) &&
      req.user?.TipUser !== 'Admin'
    ) {
      return res.status(403).json({ error: 'Acces interzis.' });
    }

    const previousStatus = rezervare.Status;
    await rezervare.update({ Status });

    if (Status === 'Anulata' && previousStatus !== 'Anulata') {
      const teren = await Teren.findByPk(rezervare.TerenID);
      const facilityName = teren?.Denumire || `Teren #${rezervare.TerenID}`;
      await processCancellationAndPromote({
        terenId: rezervare.TerenID,
        cancelingUserId: rezervare.UtilizatorID,
        oraStart: rezervare.OraStart,
        oraFinal: rezervare.OraFinal,
        facilityName,
      });
    }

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

    if (
      Number(rezervare.UtilizatorID) !== Number(req.user?.UtilizatorID) &&
      req.user?.TipUser !== 'Admin'
    ) {
      return res.status(403).json({ error: 'Acces interzis.' });
    }

    const snapshot = {
      terenId: rezervare.TerenID,
      cancelingUserId: rezervare.UtilizatorID,
      oraStart: rezervare.OraStart,
      oraFinal: rezervare.OraFinal,
      previousStatus: rezervare.Status,
    };

    const teren = await Teren.findByPk(snapshot.terenId);
    const facilityName = teren?.Denumire || `Teren #${snapshot.terenId}`;

    await rezervare.destroy();

    let promoted = null;
    if (snapshot.previousStatus !== 'Anulata') {
      promoted = await processCancellationAndPromote({
        terenId: snapshot.terenId,
        cancelingUserId: snapshot.cancelingUserId,
        oraStart: snapshot.oraStart,
        oraFinal: snapshot.oraFinal,
        facilityName,
      });
    }

    res.status(200).json({
      message: 'Rezervarea a fost ștearsă.',
      promoted: Boolean(promoted),
    });
  } catch (error) {
    console.error('Error deleting rezervare:', error);
    res.status(500).json({ error: 'Eroare la ștergerea rezervării.' });
  }
};