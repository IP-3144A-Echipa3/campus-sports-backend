const { Op } = require('sequelize');
const Teren = require('../models/Teren');
const Rezervare = require('../models/Rezervare');
const BlocajMentenanta = require('../models/BlocajMentenanta');

function getLocalTodayStr() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function normalizeDateStr(val) {
  const match = String(val || '').trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function normalizeTimeStr(val) {
  const str = String(val || '').trim();
  if (/^\d{2}:\d{2}$/.test(str)) return `${str}:00`;
  return str;
}

// GET /api/terenuri
exports.getTerenuri = async (req, res) => {
  try {
    const terenuri = await Teren.findAll({
      order: [['TerenID', 'ASC']],
    });
    res.status(200).json(terenuri);
  } catch (error) {
    console.error('Error retrieving terenuri:', error);
    res.status(500).json({ error: 'Eroare la preluarea terenurilor.' });
  }
};

// GET /api/terenuri/:id
exports.getTerenById = async (req, res) => {
  try {
    const teren = await Teren.findByPk(req.params.id);
    if (!teren) {
      return res.status(404).json({ error: 'Terenul nu a fost găsit.' });
    }
    res.status(200).json(teren);
  } catch (error) {
    console.error('Error retrieving teren:', error);
    res.status(500).json({ error: 'Eroare la preluarea terenului.' });
  }
};

// POST /api/terenuri
exports.createTeren = async (req, res) => {
  try {
    const body = req.body || {};
    const denumire = body.Denumire ?? body.NumeTeren;
    const sport = body.Sport;
    const oraDeschidere = body.OraDeschidere;
    const oraInchidere = body.OraInchidere;
    const tarifOrar = body.TarifOrar ?? body.Tarif;
    const disponibil = body.Disponibil ?? body.Activ;

    if (!denumire || !String(denumire).trim() || !sport || !String(sport).trim()) {
      return res.status(400).json({ error: 'Denumirea terenului și sportul sunt obligatorii.' });
    }

    const newTeren = await Teren.create({
      Denumire: String(denumire).trim(),
      OraDeschidere: normalizeTimeStr(oraDeschidere || '08:00:00'),
      OraInchidere: normalizeTimeStr(oraInchidere || '22:00:00'),
      Sport: String(sport).trim(),
      TarifOrar: Number(tarifOrar) || 0,
      Disponibil: disponibil !== undefined ? Boolean(disponibil) : true,
    });
    res.status(201).json(newTeren);
  } catch (error) {
    console.error('Error creating teren:', error);
    res.status(500).json({ error: 'Eroare la crearea terenului.' });
  }
};

// PUT /api/terenuri/:id
exports.updateTeren = async (req, res) => {
  try {
    const { id } = req.params;
    const body = req.body || {};
    const denumire = body.Denumire ?? body.NumeTeren;
    const sport = body.Sport;
    const oraDeschidere = body.OraDeschidere;
    const oraInchidere = body.OraInchidere;
    const tarifOrar = body.TarifOrar ?? body.Tarif;
    const disponibil =
      body.Disponibil !== undefined
        ? body.Disponibil
        : body.Activ !== undefined
          ? body.Activ
          : body.Status !== undefined
            ? body.Status === true || body.Status === 'Activ'
            : undefined;

    const teren = await Teren.findByPk(id);
    if (!teren) {
      return res.status(404).json({ error: 'Terenul nu a fost găsit.' });
    }

    const updates = {};
    if (denumire !== undefined) {
      const trimmed = String(denumire).trim();
      if (!trimmed) {
        return res.status(400).json({ error: 'Denumirea terenului este obligatorie.' });
      }
      updates.Denumire = trimmed;
    }
    if (sport !== undefined) {
      const trimmedSport = String(sport).trim();
      if (!trimmedSport) {
        return res.status(400).json({ error: 'Sportul este obligatoriu.' });
      }
      updates.Sport = trimmedSport;
    }
    if (oraDeschidere !== undefined) {
      updates.OraDeschidere = normalizeTimeStr(oraDeschidere);
    }
    if (oraInchidere !== undefined) {
      updates.OraInchidere = normalizeTimeStr(oraInchidere);
    }
    if (tarifOrar !== undefined) {
      const numericTarif = Number(tarifOrar);
      if (isNaN(numericTarif) || numericTarif < 0) {
        return res.status(400).json({ error: 'Tariful orar trebuie să fie un număr pozitiv.' });
      }
      updates.TarifOrar = numericTarif;
    }
    if (disponibil !== undefined) {
      updates.Disponibil = Boolean(disponibil);
    }

    await teren.update(updates);
    res.status(200).json(teren);
  } catch (error) {
    console.error('Error updating teren:', error);
    res.status(500).json({ error: 'Eroare la actualizarea terenului.' });
  }
};

// DELETE /api/terenuri/:id
exports.deleteTeren = async (req, res) => {
  try {
    const { id } = req.params;
    const terenId = Number(id);

    const teren = await Teren.findByPk(terenId);
    if (!teren) {
      return res.status(404).json({ error: 'Terenul nu a fost găsit.' });
    }

    const todayStr = getLocalTodayStr();
    const activeReservations = await Rezervare.findAll({
      where: {
        TerenID: terenId,
        Status: { [Op.ne]: 'Anulata' },
      },
    });

    const hasActiveFutureBookings = activeReservations.some((rez) => {
      const rezDate = normalizeDateStr(rez.OraStart);
      return rezDate && rezDate >= todayStr;
    });

    if (hasActiveFutureBookings) {
      return res.status(400).json({
        error: 'Nu poți șterge un teren care are rezervări active viitoare.',
      });
    }

    await BlocajMentenanta.destroy({ where: { TerenID: terenId } });
    await teren.destroy();
    res.status(200).json({ message: 'Terenul a fost șters cu succes.' });
  } catch (error) {
    console.error('Error deleting teren:', error);
    res.status(500).json({ error: 'Eroare la ștergerea terenului.' });
  }
};

// GET /api/terenuri/:id/maintenance
exports.getMaintenanceBlocks = async (req, res) => {
  try {
    const terenId = Number(req.params.id);
    const teren = await Teren.findByPk(terenId);
    if (!teren) {
      return res.status(404).json({ error: 'Terenul nu a fost găsit.' });
    }

    const blocks = await BlocajMentenanta.findAll({
      where: { TerenID: terenId },
      order: [
        ['DataBlocaj', 'ASC'],
        ['BlocajID', 'ASC'],
      ],
    });
    res.status(200).json(blocks);
  } catch (error) {
    console.error('Error retrieving maintenance blocks:', error);
    res.status(500).json({ error: 'Eroare la preluarea blocajelor de mentenanță.' });
  }
};

// POST /api/terenuri/:id/maintenance
exports.addMaintenanceBlock = async (req, res) => {
  try {
    const terenId = Number(req.params.id);
    const teren = await Teren.findByPk(terenId);
    if (!teren) {
      return res.status(404).json({ error: 'Terenul nu a fost găsit.' });
    }

    const body = req.body || {};
    const dataBlocaj = normalizeDateStr(body.DataBlocaj ?? body.dataBlocaj);
    const rawMotiv = body.Motiv ?? body.motiv;
    const motiv = typeof rawMotiv === 'string' ? rawMotiv.trim() : '';

    if (!dataBlocaj) {
      return res.status(400).json({ error: 'Te rugăm să selectezi o dată validă.' });
    }

    const existing = await BlocajMentenanta.findOne({
      where: {
        TerenID: terenId,
        DataBlocaj: dataBlocaj,
      },
    });

    if (existing) {
      return res.status(400).json({
        error: 'Această dată este deja blocată pentru mentenanță.',
      });
    }

    const block = await BlocajMentenanta.create({
      TerenID: terenId,
      DataBlocaj: dataBlocaj,
      Motiv: motiv || 'Mentenanță suprafață',
    });

    res.status(201).json(block);
  } catch (error) {
    console.error('Error creating maintenance block:', error);
    res.status(500).json({ error: 'Eroare la blocarea datei pentru mentenanță.' });
  }
};

// DELETE /api/terenuri/:id/maintenance/:blocajId
exports.removeMaintenanceBlock = async (req, res) => {
  try {
    const terenId = Number(req.params.id);
    const blocajId = Number(req.params.blocajId);

    const block = await BlocajMentenanta.findOne({
      where: {
        BlocajID: blocajId,
        TerenID: terenId,
      },
    });

    if (!block) {
      return res.status(404).json({ error: 'Blocajul de mentenanță nu a fost găsit.' });
    }

    await block.destroy();
    res.status(200).json({ message: 'Blocajul de mentenanță a fost eliminat.' });
  } catch (error) {
    console.error('Error removing maintenance block:', error);
    res.status(500).json({ error: 'Eroare la eliminarea blocajului de mentenanță.' });
  }
};
