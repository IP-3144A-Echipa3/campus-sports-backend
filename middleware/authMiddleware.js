const jwt = require('jsonwebtoken');

const JWT_SECRET = process.env.JWT_SECRET || 'campus_sports_v1_secret_key';

function verifyToken(req, res, next) {
  const authHeader = req.headers.authorization;
  const parts = typeof authHeader === 'string' ? authHeader.trim().split(/\s+/) : [];
  const [scheme, token] = parts.length === 2 ? parts : [];

  if (!scheme || !/^Bearer$/i.test(scheme) || !token) {
    return res.status(401).json({
      error: 'Autentificare necesară. Token lipsă sau invalid.',
    });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (!decoded || !decoded.UtilizatorID) {
      return res.status(401).json({
        error: 'Autentificare necesară. Token lipsă sau invalid.',
      });
    }

    req.user = {
      UtilizatorID: decoded.UtilizatorID,
      Email: decoded.Email,
      TipUser: decoded.TipUser,
    };
    return next();
  } catch (error) {
    return res.status(401).json({
      error: 'Autentificare necesară. Token lipsă sau invalid.',
    });
  }
}

function requireAdmin(req, res, next) {
  if (req.user?.TipUser !== 'Admin') {
    return res.status(403).json({
      error: 'Acces interzis. Necesită rol de Administrator.',
    });
  }
  return next();
}

module.exports = {
  JWT_SECRET,
  verifyToken,
  requireAdmin,
};
