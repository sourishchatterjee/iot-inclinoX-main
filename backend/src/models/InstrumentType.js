import { DataTypes } from 'sequelize';
import { sequelize } from '../config/sequelize.js';

export const InstrumentType = sequelize.define('InstrumentType', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  type: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  label: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  deviceCategory: {
    type: DataTypes.STRING(64),
    allowNull: true,
  },
  sensorType: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  icon: {
    type: DataTypes.STRING(64),
    defaultValue: 'gauge',
  },
  color: {
    type: DataTypes.STRING(64),
    defaultValue: '#0ea5e9',
  },
  rawUnit: {
    type: DataTypes.STRING(64),
    defaultValue: 'Hz',
  },
  engUnit: {
    type: DataTypes.STRING(64),
    defaultValue: 'unit',
  },
  compatibleInterfaces: {
    type: DataTypes.JSONB,
    defaultValue: [],
  },
  description: {
    type: DataTypes.TEXT,
  },
  isActive: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
}, {
  tableName: 'instrument_types',
  timestamps: true,
});

