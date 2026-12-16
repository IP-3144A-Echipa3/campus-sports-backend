const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ListaAsteptare = sequelize.define('ListaAsteptare', {
  AsteptareID: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
    field: 'asteptareid',
  },
  UtilizatorID: {
    type: DataTypes.INTEGER,
    allowNull: false,
    field: 'utilizatorid',
  },
  TerenID: {
    type: DataTypes.INTEGER,
    allowNull: false,
    field: 'terenid',
  },
  DataRezervare: {
    type: DataTypes.STRING(10),
    allowNull: false,
    field: 'datarezervare',
  },
  OraInceput: {
    type: DataTypes.STRING(10),
    allowNull: false,
    field: 'orainceput',
  },
  OraSfarsit: {
    type: DataTypes.STRING(10),
    allowNull: false,
    field: 'orasfarsit',
  },
  Status: {
    type: DataTypes.STRING(50),
    defaultValue: 'InAsteptare',
    field: 'status',
  },
  DataInscriere: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW,
    field: 'datainscriere',
  },
}, {
  tableName: 'lista_asteptare',
  timestamps: false,
});

module.exports = ListaAsteptare;
