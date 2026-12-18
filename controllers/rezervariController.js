const fs = require('fs');
const { Op, fn, col } = require('sequelize');
const PDFDocument = require('pdfkit');
const Rezervare = require('../models/Rezervare');
const Teren = require('../models/Teren');
const Utilizator = require('../models/Utilizator');
const ListaAsteptare = require('../models/ListaAsteptare');
const Notificare = require('../models/Notificare');
const BlocajMentenanta = require('../models/BlocajMentenanta');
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
    const {
      UtilizatorID,
      TerenID,
      OraStart,
      OraFinal,
      DataRezervare,
      OraInceput,
      OraSfarsit,
      Status,
    } = req.body || {};

    const rawStart = OraStart || (DataRezervare && OraInceput ? `${DataRezervare} ${OraInceput}` : null);
    const rawFinal = OraFinal || (DataRezervare && OraSfarsit ? `${DataRezervare} ${OraSfarsit}` : null);

    if (!UtilizatorID || !TerenID || !rawStart || !rawFinal) {
      return res.status(400).json({ error: 'Toate câmpurile sunt obligatorii.' });
    }

    const plainStart = toPlainTimestamp(rawStart);
    const plainFinal = toPlainTimestamp(rawFinal);
    if (!plainStart || !plainFinal) {
      return res.status(400).json({ error: 'Interval orar invalid.' });
    }

    const startDate = new Date(plainStart.replace(' ', 'T'));
    const endDate = new Date(plainFinal.replace(' ', 'T'));

    if (isNaN(startDate) || isNaN(endDate) || startDate >= endDate) {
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

    const durationHours = (endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60);
    const maxOre = Number(teren.MaxOreConsecutive) || 2;

    if (!Number.isInteger(durationHours) || durationHours < 1) {
      return res.status(400).json({
        error: 'Durata rezervării trebuie să fie de cel puțin o oră (număr întreg de ore).',
      });
    }

    if (durationHours > maxOre) {
      return res.status(400).json({
        error: `Poți rezerva maxim ${maxOre} ore consecutive pentru acest teren.`,
      });
    }

    const bookingDatePart = formatDatePart(plainStart);
    const maintenanceBlock = await BlocajMentenanta.findOne({
      where: {
        TerenID: Number(TerenID),
        DataBlocaj: bookingDatePart,
      },
    });
    if (maintenanceBlock) {
      return res.status(409).json({
        error: `Terenul este blocat pentru mentenanță în această dată (${maintenanceBlock.Motiv || 'Mentenanță suprafață'}).`,
      });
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
        error: 'Unul sau mai multe intervale orare selectate sunt deja ocupate.',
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

// GET /api/rezervari/stats
exports.getRezervariStats = async (req, res) => {
  try {
    const [statusRows, facilityRows, peakHourRows, terenuri] = await Promise.all([
      Rezervare.findAll({
        attributes: [
          'Status',
          [fn('COUNT', col('rezervareid')), 'count'],
        ],
        group: [col('status')],
        raw: true,
      }),
      Rezervare.findAll({
        attributes: [
          'TerenID',
          [fn('COUNT', col('rezervareid')), 'count'],
        ],
        group: [col('terenid')],
        order: [[fn('COUNT', col('rezervareid')), 'DESC']],
        raw: true,
      }),
      Rezervare.findAll({
        attributes: [
          [fn('TO_CHAR', col('orastart'), 'HH24:00'), 'oraInceput'],
          [fn('COUNT', col('rezervareid')), 'count'],
        ],
        where: {
          Status: { [Op.ne]: 'Anulata' },
        },
        group: [fn('TO_CHAR', col('orastart'), 'HH24:00')],
        order: [[fn('COUNT', col('rezervareid')), 'DESC']],
        raw: true,
      }),
      Teren.findAll({ raw: true }),
    ]);

    let totalBookings = 0;
    let canceledBookings = 0;
    let activeBookings = 0;

    statusRows.forEach((row) => {
      const count = Number(row.count) || 0;
      totalBookings += count;
      if (row.Status === 'Anulata') {
        canceledBookings += count;
      } else {
        activeBookings += count;
      }
    });

    const cancellationRate =
      totalBookings > 0
        ? Number(((canceledBookings / totalBookings) * 100).toFixed(1))
        : 0;

    const terenMap = {};
    terenuri.forEach((t) => {
      terenMap[Number(t.TerenID)] = t;
    });

    const bookingsByFacility = facilityRows
      .map((row) => {
        const terenId = Number(row.TerenID);
        const teren = terenMap[terenId];
        return {
          terenId,
          numeTeren: teren?.Denumire || `Teren #${terenId}`,
          sport: teren?.Sport || '—',
          count: Number(row.count) || 0,
        };
      })
      .sort((a, b) => b.count - a.count);

    const peakHours = peakHourRows
      .map((row) => ({
        oraInceput: row.oraInceput,
        count: Number(row.count) || 0,
      }))
      .sort((a, b) => b.count - a.count);

    res.status(200).json({
      totalBookings,
      activeBookings,
      canceledBookings,
      cancellationRate,
      bookingsByFacility,
      peakHours,
    });
  } catch (error) {
    console.error('Error generating reservation stats:', error);
    res.status(500).json({ error: 'Eroare la calcularea statisticilor.' });
  }
};

function escapeCsvCell(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// GET /api/rezervari/export
exports.exportRezervari = async (req, res) => {
  try {
    const format = String(req.query.format || 'csv').trim().toLowerCase();
    if (format !== 'csv' && format !== 'pdf') {
      return res.status(400).json({ error: 'Format invalid. Folosește csv sau pdf.' });
    }

    const startDate = formatDatePart(req.query.startDate);
    const endDate = formatDatePart(req.query.endDate);

    if (startDate && endDate && startDate > endDate) {
      return res.status(400).json({
        error: 'Data de început nu poate fi ulterioară datei de sfârșit.',
      });
    }

    const whereClause = {};
    if (startDate && endDate) {
      whereClause.OraStart = {
        [Op.gte]: `${startDate} 00:00:00`,
        [Op.lte]: `${endDate} 23:59:59`,
      };
    } else if (startDate) {
      whereClause.OraStart = { [Op.gte]: `${startDate} 00:00:00` };
    } else if (endDate) {
      whereClause.OraStart = { [Op.lte]: `${endDate} 23:59:59` };
    }

    const [rezervari, terenuri, utilizatori] = await Promise.all([
      Rezervare.findAll({
        where: whereClause,
        order: [['OraStart', 'ASC']],
        raw: true,
      }),
      Teren.findAll({ raw: true }),
      Utilizator.findAll({
        attributes: { exclude: ['Parola'] },
        raw: true,
      }),
    ]);

    const terenMap = {};
    terenuri.forEach((t) => {
      terenMap[Number(t.TerenID)] = t;
    });

    const userMap = {};
    utilizatori.forEach((u) => {
      userMap[Number(u.UtilizatorID)] = u;
    });

    const rows = rezervari.map((rez) => {
      const teren = terenMap[Number(rez.TerenID)];
      const user = userMap[Number(rez.UtilizatorID)];
      return {
        id: rez.RezervareID,
        teren: teren?.Denumire || `Teren #${rez.TerenID}`,
        sport: teren?.Sport || '—',
        utilizator: user?.Nume || `Utilizator #${rez.UtilizatorID}`,
        email: user?.Email || '—',
        data: formatDatePart(rez.OraStart),
        oraInceput: formatHourPart(rez.OraStart),
        oraSfarsit: formatHourPart(rez.OraFinal),
        status: rez.Status || 'Confirmata',
      };
    });

    const startLabel = startDate || 'toate';
    const endLabel = endDate || 'toate';

    if (format === 'csv') {
      const headers = [
        'ID',
        'Teren',
        'Sport',
        'Utilizator',
        'Email',
        'Data',
        'Ora Început',
        'Ora Sfârșit',
        'Status',
      ];
      const csvLines = [
        headers.map(escapeCsvCell).join(','),
        ...rows.map((r) =>
          [
            r.id,
            r.teren,
            r.sport,
            r.utilizator,
            r.email,
            r.data,
            r.oraInceput,
            r.oraSfarsit,
            r.status,
          ]
            .map(escapeCsvCell)
            .join(',')
        ),
      ];
      const csvContent = '\uFEFF' + csvLines.join('\r\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="rezervari_${startLabel}_${endLabel}.csv"`
      );
      return res.status(200).send(csvContent);
    }

    // PDF report generation
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 36,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="rezervari_${startLabel}_${endLabel}.pdf"`
    );
    doc.pipe(res);

    const arialRegular = 'C:\\Windows\\Fonts\\arial.ttf';
    const arialBold = 'C:\\Windows\\Fonts\\arialbd.ttf';
    let fontRegular = 'Helvetica';
    let fontBold = 'Helvetica-Bold';
    if (fs.existsSync(arialRegular) && fs.existsSync(arialBold)) {
      doc.registerFont('ReportRegular', arialRegular);
      doc.registerFont('ReportBold', arialBold);
      fontRegular = 'ReportRegular';
      fontBold = 'ReportBold';
    }

    const columns = [
      { label: 'ID', width: 38 },
      { label: 'Teren', width: 135 },
      { label: 'Sport', width: 75 },
      { label: 'Utilizator', width: 120 },
      { label: 'Email', width: 165 },
      { label: 'Data', width: 72 },
      { label: 'Interval', width: 82 },
      { label: 'Status', width: 82 },
    ];

    const tableWidth = columns.reduce((sum, c) => sum + c.width, 0);
    const startX = 36;

    const drawHeader = () => {
      doc.font(fontBold).fontSize(16).fillColor('#0f172a').text(
        'Raport Rezervări Campus Sports Booking',
        startX,
        36
      );
      doc.font(fontRegular).fontSize(10).fillColor('#475569').text(
        `Perioada: ${startDate || 'Început'} – ${endDate || 'Prezent'}   |   Total rezervări: ${rows.length}`,
        startX,
        58
      );
    };

    const drawTableHeader = (yPos) => {
      doc.rect(startX, yPos, tableWidth, 22).fill('#1e293b');
      let xPos = startX;
      doc.font(fontBold).fontSize(9).fillColor('#ffffff');
      columns.forEach((colDef) => {
        doc.text(colDef.label, xPos + 5, yPos + 6, {
          width: colDef.width - 10,
          ellipsis: true,
        });
        xPos += colDef.width;
      });
      return yPos + 22;
    };

    drawHeader();
    let y = drawTableHeader(84);

    if (rows.length === 0) {
      doc.font(fontRegular).fontSize(11).fillColor('#64748b').text(
        'Nu există rezervări în intervalul selectat.',
        startX,
        y + 16
      );
    } else {
      rows.forEach((r, idx) => {
        if (y + 22 > doc.page.height - 36) {
          doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 });
          y = drawTableHeader(36);
        }

        if (idx % 2 === 1) {
          doc.rect(startX, y, tableWidth, 20).fill('#f8fafc');
        }
        doc
          .moveTo(startX, y + 20)
          .lineTo(startX + tableWidth, y + 20)
          .strokeColor('#e2e8f0')
          .lineWidth(0.5)
          .stroke();

        const values = [
          `#${r.id}`,
          r.teren,
          r.sport,
          r.utilizator,
          r.email,
          r.data,
          `${r.oraInceput} - ${r.oraSfarsit}`,
          r.status,
        ];

        let xPos = startX;
        doc.font(fontRegular).fontSize(8.5).fillColor('#0f172a');
        values.forEach((val, colIdx) => {
          doc.text(String(val), xPos + 5, y + 6, {
            width: columns[colIdx].width - 10,
            lineBreak: false,
            ellipsis: true,
          });
          xPos += columns[colIdx].width;
        });

        y += 20;
      });
    }

    doc.end();
  } catch (error) {
    console.error('Error exporting reservations:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Eroare la exportul rezervărilor.' });
    }
  }
};