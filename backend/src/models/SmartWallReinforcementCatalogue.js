import pkg from 'sequelize';
const { DataTypes } = pkg;
import { sequelize } from '../config/sequelize.js';

export const SmartWallReinforcementCatalogue = sequelize.define('SmartWallReinforcementCatalogue', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  productCode: {
    type: DataTypes.STRING(64),
    allowNull: false,
    unique: true,
  },
  name: {
    type: DataTypes.STRING(128),
    allowNull: false,
  },
  category: {
    type: DataTypes.STRING(64),
    allowNull: false,
    defaultValue: 'GEOSTRAP', // GEOSTRAP | GEOSYNTHETIC_PAVEMENT
  },
  catalogueVersion: {
    type: DataTypes.STRING(64),
    allowNull: false,
    defaultValue: '2026.1-draft',
  },
  certificationStatus: {
    type: DataTypes.STRING(64),
    allowNull: false,
    defaultValue: 'EXAMPLE_VERIFY_WITH_TEST_DATA',
  },
  isActive: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
  },
  properties: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: {},
  },
}, {
  tableName: 'smartwall_reinforcement_catalogue',
  timestamps: true,
});
