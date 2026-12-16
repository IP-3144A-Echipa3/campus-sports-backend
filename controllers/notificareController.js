const Notificare = require('../models/Notificare');

function canAccessNotifications(req, targetUserId) {
  return (
    Number(req.user?.UtilizatorID) === Number(targetUserId) ||
    req.user?.TipUser === 'Admin'
  );
}

// GET /api/notificari
exports.getMyNotifications = async (req, res) => {
  try {
    const notifications = await Notificare.findAll({
      where: { UtilizatorID: Number(req.user.UtilizatorID) },
      order: [
        ['DataCreare', 'DESC'],
        ['NotificareID', 'DESC'],
      ],
    });
    res.status(200).json(notifications);
  } catch (error) {
    console.error('Error fetching notifications:', error);
    res.status(500).json({ error: 'Eroare la preluarea notificărilor.' });
  }
};

// GET /api/notificari/user/:userId
exports.getUserNotifications = async (req, res) => {
  try {
    const targetUserId = Number(req.params.userId);
    if (!canAccessNotifications(req, targetUserId)) {
      return res.status(403).json({ error: 'Acces interzis.' });
    }

    const notifications = await Notificare.findAll({
      where: { UtilizatorID: targetUserId },
      order: [
        ['DataCreare', 'DESC'],
        ['NotificareID', 'DESC'],
      ],
    });
    res.status(200).json(notifications);
  } catch (error) {
    console.error('Error fetching user notifications:', error);
    res.status(500).json({ error: 'Eroare la preluarea notificărilor.' });
  }
};

// PUT /api/notificari/:id/read
exports.markAsRead = async (req, res) => {
  try {
    const notification = await Notificare.findByPk(req.params.id);
    if (!notification) {
      return res.status(404).json({ error: 'Notificarea nu a fost găsită.' });
    }

    if (!canAccessNotifications(req, notification.UtilizatorID)) {
      return res.status(403).json({ error: 'Acces interzis.' });
    }

    await notification.update({ Citita: true });
    res.status(200).json(notification);
  } catch (error) {
    console.error('Error marking notification as read:', error);
    res.status(500).json({ error: 'Eroare la actualizarea notificării.' });
  }
};

// PUT /api/notificari/user/:userId/read-all
exports.markAllAsRead = async (req, res) => {
  try {
    const targetUserId = Number(req.params.userId);
    if (!canAccessNotifications(req, targetUserId)) {
      return res.status(403).json({ error: 'Acces interzis.' });
    }

    await Notificare.update(
      { Citita: true },
      { where: { UtilizatorID: targetUserId, Citita: false } }
    );
    res.status(200).json({ message: 'Toate notificările au fost marcate ca citite.' });
  } catch (error) {
    console.error('Error marking all notifications as read:', error);
    res.status(500).json({ error: 'Eroare la actualizarea notificărilor.' });
  }
};
