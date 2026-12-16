require('dotenv').config({ override: true });
const express = require('express');
const cors = require('cors');
const sequelize = require('./config/database');
const terenRoutes = require('./routes/terenRoutes');
const utilizatorRoutes = require('./routes/utilizatorRoutes');
const rezervariRoutes = require('./routes/rezervariRoutes');
const waitlistRoutes = require('./routes/waitlistRoutes');
const notificariRoutes = require('./routes/notificariRoutes');

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Routes
app.use('/api/terenuri', terenRoutes);
app.use('/api/utilizatori', utilizatorRoutes);
app.use('/api/rezervari', rezervariRoutes);
app.use('/api/waitlist', waitlistRoutes);
app.use('/api/notificari', notificariRoutes);

const PORT = process.env.PORT || 3000;

// Test DB and start server
sequelize.authenticate()
  .then(() => {
    console.log('Database connected...');
    return sequelize.sync(); 
  })
  .then(() => {
    app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
  })
  .catch(err => console.error('Error connecting to database:', err));