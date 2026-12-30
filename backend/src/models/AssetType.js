import { DataTypes } from 'sequelize';
import { sequelize } from '../config/sequelize.js';

export const AssetType = sequelize.define('AssetType', {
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
  assetCategory: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'Disaster Management',
  },
  hazardType: {
    type: DataTypes.STRING,
    defaultValue: 'Structural / Slope',
  },
  color: {
    type: DataTypes.STRING,
    defaultValue: '#0284c7',
  },
  icon: {
    type: DataTypes.STRING,
    defaultValue: 'Mountain',
  },
  description: {
    type: DataTypes.TEXT,
  },
  isActive: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
}, {
  tableName: 'asset_types',
  timestamps: true,
});

