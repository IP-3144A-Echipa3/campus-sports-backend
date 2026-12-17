const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const BlocajMentenanta = sequelize.define('BlocajMentenanta', {
  BlocajID: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
    field: 'blocajid',
  },
  TerenID: {
    type: DataTypes.INTEGER,
    allowNull: false,
    field: 'terenid',
  },
  DataBlocaj: {
    type: DataTypes.DATEONLY,
    allowNull: false,
    field: 'datablocaj',
  },
  Motiv: {
    type: DataTypes.STRING(255),
    allowNull: true,
    field: 'motiv',
  },
}, {
  tableName: 'blocaje_mentenanta',
  timestamps: false,
});

module.exports = BlocajMentenanta;
