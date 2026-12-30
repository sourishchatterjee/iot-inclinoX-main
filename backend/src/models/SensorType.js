import { DataTypes } from 'sequelize';
import { sequelize } from '../config/sequelize.js';

export const SensorType = sequelize.define('SensorType', {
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
  deviceCategory: {
    type: DataTypes.STRING(64),
    allowNull: true,
  },
  parameterName: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'value',
  },
  unit: {
    type: DataTypes.STRING(64),
    allowNull: false,
    defaultValue: 'unit',
  },
  rawUnit: {
    type: DataTypes.STRING(64),
    defaultValue: 'unit',
  },
  defaultWarning: {
    type: DataTypes.DOUBLE,
    defaultValue: 10,
  },
  defaultCritical: {
    type: DataTypes.DOUBLE,
    defaultValue: 20,
  },
  color: {
    type: DataTypes.STRING(64),
    defaultValue: '#0284c7',
  },
  description: {
    type: DataTypes.TEXT,
  },
  isActive: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
}, {
  tableName: 'sensor_types',
  timestamps: true,
});

