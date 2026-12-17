const ListaAsteptare = require('../models/ListaAsteptare');
const Rezervare = require('../models/Rezervare');
const Teren = require('../models/Teren');
const BlocajMentenanta = require('../models/BlocajMentenanta');

function normalizeDateStr(val) {
  const match = String(val || '').trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function normalizeHourStr(val) {
  const str = String(val || '').trim();
  const match = str.match(/(?:^|[T ])(\d{2}:\d{2})/);
  return match ? match[1] : '';
}

function toMinutes(hhmm, isEnd = false) {
  const [h, m] = hhmm.split(':').map(Number);
  if (isEnd && h === 0 && m === 0) return 24 * 60;
  return h * 60 + m;
}

function bookingMatchesSlot(booking, dateStr, slotStartMin, slotEndMin) {
  const bDate = normalizeDateStr(booking.OraStart);
  if (bDate !== dateStr) return false;
  const bStartStr = normalizeHourStr(booking.OraStart);
  const bEndStr = normalizeHourStr(booking.OraFinal);
  if (!bStartStr || !bEndStr) return false;
  const bStartMin = toMinutes(bStartStr, false);
  const bEndMin = Math.max(bStartMin + 1, toMinutes(bEndStr, true));
  return bStartMin < slotEndMin && bEndMin > slotStartMin;
}

// POST /api/waitlist
exports.joinWaitlist = async (req, res) => {
  try {
    const body = req.body || {};
    const terenId = Number(body.TerenID);
    const dateStr = normalizeDateStr(body.DataRezervare);
    const oraInceput = normalizeHourStr(body.OraInceput);
    const oraSfarsit = normalizeHourStr(body.OraSfarsit);
    const utilizatorId =
      req.user?.TipUser === 'Admin' && body.UtilizatorID
        ? Number(body.UtilizatorID)
        : Number(req.user?.UtilizatorID);

    if (!utilizatorId || !terenId || !dateStr || !oraInceput || !oraSfarsit) {
      return res.status(400).json({
        error: 'Terenul, data și intervalul orar sunt obligatorii.',
      });
    }

    const slotStartMin = toMinutes(oraInceput, false);
    const slotEndMin = toMinutes(oraSfarsit, true);
    if (slotEndMin <= slotStartMin) {
      return res.status(400).json({ error: 'Interval orar invalid.' });
    }

    const slotStartDate = new Date(`${dateStr}T${oraInceput}:00`);
    if (isNaN(slotStartDate) || slotStartDate <= new Date()) {
      return res.status(400).json({
        error: 'Nu te poți înscrie pe lista de așteptare pentru un interval din trecut.',
      });
    }

    const teren = await Teren.findByPk(terenId);
    if (!teren) {
      return res.status(404).json({ error: 'Terenul nu a fost găsit.' });
    }
    if (!teren.Disponibil) {
      return res.status(400).json({ error: 'Terenul este indisponibil momentan.' });
    }

    const maintenanceBlock = await BlocajMentenanta.findOne({
      where: {
        TerenID: terenId,
        DataBlocaj: dateStr,
      },
    });
    if (maintenanceBlock) {
      return res.status(400).json({
        error: `Terenul este blocat pentru mentenanță în această dată (${maintenanceBlock.Motiv || 'Mentenanță suprafață'}).`,
      });
    }

    const confirmedBookings = await Rezervare.findAll({
      where: {
        TerenID: terenId,
        Status: 'Confirmata',
      },
    });

    const overlappingConfirmed = confirmedBookings.filter((b) =>
      bookingMatchesSlot(b, dateStr, slotStartMin, slotEndMin)
    );

    if (overlappingConfirmed.length === 0) {
      return res.status(400).json({
        error: 'Acest interval orar este liber. Îl poți rezerva direct.',
      });
    }

    if (overlappingConfirmed.some((b) => Number(b.UtilizatorID) === utilizatorId)) {
      return res.status(400).json({
        error: 'Ai deja o rezervare confirmată pentru acest interval.',
      });
    }

    const existingWaitlist = await ListaAsteptare.findOne({
      where: {
        UtilizatorID: utilizatorId,
        TerenID: terenId,
        DataRezervare: dateStr,
        OraInceput: oraInceput,
        Status: 'InAsteptare',
      },
    });

    if (existingWaitlist) {
      return res.status(400).json({
        error: 'Ești deja înscris pe lista de așteptare pentru acest interval.',
      });
    }

    const entry = await ListaAsteptare.create({
      UtilizatorID: utilizatorId,
      TerenID: terenId,
      DataRezervare: dateStr,
      OraInceput: oraInceput,
      OraSfarsit: oraSfarsit,
      Status: 'InAsteptare',
    });

    res.status(201).json(entry);
  } catch (error) {
    console.error('Error joining waitlist:', error);
    res.status(500).json({ error: 'Eroare la înscrierea pe lista de așteptare.' });
  }
};

// GET /api/waitlist/user/:userId
exports.getUserWaitlist = async (req, res) => {
  try {
    const targetUserId = Number(req.params.userId);
    if (req.user?.UtilizatorID !== targetUserId && req.user?.TipUser !== 'Admin') {
      return res.status(403).json({ error: 'Acces interzis.' });
    }

    const entries = await ListaAsteptare.findAll({
      where: { UtilizatorID: targetUserId },
      order: [['AsteptareID', 'DESC']],
    });

    const terenuri = await Teren.findAll();
    const terenMap = {};
    terenuri.forEach((t) => {
      const plain = typeof t.toJSON === 'function' ? t.toJSON() : t;
      terenMap[Number(plain.TerenID)] = plain;
    });

    const enriched = entries.map((entry) => {
      const plain = typeof entry.toJSON === 'function' ? entry.toJSON() : { ...entry };
      return {
        ...plain,
        Teren: plain.Teren || terenMap[Number(plain.TerenID)] || null,
      };
    });

    res.status(200).json(enriched);
  } catch (error) {
    console.error('Error fetching waitlist:', error);
    res.status(500).json({ error: 'Eroare la preluarea listei de așteptare.' });
  }
};

// DELETE /api/waitlist/:id
exports.leaveWaitlist = async (req, res) => {
  try {
    const entry = await ListaAsteptare.findByPk(req.params.id);
    if (!entry) {
      return res.status(404).json({ error: 'Înscrierea pe lista de așteptare nu a fost găsită.' });
    }

    if (
      Number(entry.UtilizatorID) !== Number(req.user?.UtilizatorID) &&
      req.user?.TipUser !== 'Admin'
    ) {
      return res.status(403).json({ error: 'Acces interzis.' });
    }

    await entry.destroy();
    res.status(200).json({ message: 'Ai părăsit lista de așteptare.' });
  } catch (error) {
    console.error('Error leaving waitlist:', error);
    res.status(500).json({ error: 'Eroare la părăsirea listei de așteptare.' });
  }
};
