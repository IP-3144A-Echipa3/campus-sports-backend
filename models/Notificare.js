const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Notificare = sequelize.define('Notificare', {
  NotificareID: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
    field: 'notificareid',
  },
  UtilizatorID: {
    type: DataTypes.INTEGER,
    allowNull: false,
    field: 'utilizatorid',
  },
  Mesaj: {
    type: DataTypes.TEXT,
    allowNull: false,
    field: 'mesaj',
  },
  Tip: {
    type: DataTypes.STRING(50),
    defaultValue: 'Info',
    field: 'tip',
  },
  Citita: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    field: 'citita',
  },
  DataCreare: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
    field: 'datacreare',
  },
}, {
  tableName: 'notificari',
  timestamps: false,
});

module.exports = Notificare;
