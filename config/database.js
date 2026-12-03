const path = require('path');
require('dotenv').config({
  path: path.resolve(__dirname, '../.env'),
  override: true,
});
const { Sequelize } = require('sequelize');
const pg = require('pg');

// Return raw database timestamp strings without Node/UTC offset shifting
pg.types.setTypeParser(1114, (str) => str);
pg.types.setTypeParser(1184, (str) => str);

const dbPassword = String(process.env.DB_PASSWORD ?? process.env.DB_PASS ?? '');
const useSSL =
  process.env.DB_SSL === 'true' ||
  (process.env.DB_HOST && process.env.DB_HOST !== 'localhost');

console.log('Active DB connection:', {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT) || 5432,
  database: process.env.DB_NAME,
  user: process.env.DB_USER,
  ssl: useSSL,
});

const sequelize = new Sequelize(
  process.env.DB_NAME,
  process.env.DB_USER,
  dbPassword,
  {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 5432,
    dialect: 'postgres',
    timezone: '+00:00',
    logging: false,
    dialectOptions: useSSL
      ? {
          ssl: {
            require: true,
            rejectUnauthorized: false,
          },
        }
      : {},
  }
);

module.exports = sequelize;