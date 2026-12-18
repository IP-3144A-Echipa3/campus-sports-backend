require('dotenv').config({ override: true });
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const sequelize = require('./config/database');
const terenRoutes = require('./routes/terenRoutes');
const utilizatorRoutes = require('./routes/utilizatorRoutes');
const rezervariRoutes = require('./routes/rezervariRoutes');
const waitlistRoutes = require('./routes/waitlistRoutes');
const notificariRoutes = require('./routes/notificariRoutes');

const app = express();

// Ensure uploads directory exists
const uploadsTerenuriDir = path.join(__dirname, 'uploads', 'terenuri');
fs.mkdirSync(uploadsTerenuriDir, { recursive: true });

// Middleware
app.use(cors());
app.use(express.json());
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Routes
app.use('/api/terenuri', terenRoutes);
app.use('/api/utilizatori', utilizatorRoutes);
app.use('/api/rezervari', rezervariRoutes);
app.use('/api/waitlist', waitlistRoutes);
app.use('/api/notificari', notificariRoutes);

const PORT = process.env.PORT || 3000;

// Test DB, safely ensure new columns exist, and start server
sequelize.authenticate()
  .then(() => {
    console.log('Database connected...');
    return sequelize.sync();
  })
  .then(() => {
    return sequelize.query(`
      ALTER TABLE terenuri
      ADD COLUMN IF NOT EXISTS imagineurl VARCHAR(500),
      ADD COLUMN IF NOT EXISTS maxoreconsecutive INTEGER NOT NULL DEFAULT 2;
    `);
  })
  .then(() => {
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch((err) => console.error('Error connecting to database:', err));