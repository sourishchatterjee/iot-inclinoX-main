import pkg from 'sequelize';
const { DataTypes } = pkg;
import { sequelize } from '../config/sequelize.js';

export const SmartWallRevision = sequelize.define('SmartWallRevision', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  designId: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  revision: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  eventType: {
    type: DataTypes.STRING(64),
    allowNull: false,
    defaultValue: 'CALCULATION_RUN', // CREATED | STANDARD_CHANGED | CALCULATION_RUN | AUTO_SIZE | SUBMITTED | REVIEWED | APPROVED | REJECTED
  },
  reason: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  standardProfileId: {
    type: DataTypes.STRING(64),
    allowNull: false,
  },
  standardEdition: {
    type: DataTypes.STRING(128),
    allowNull: false,
  },
  engineVersion: {
    type: DataTypes.STRING(64),
    allowNull: false,
  },
  inputHash: {
    type: DataTypes.STRING(128),
    allowNull: true,
  },
  inputData: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: {},
  },
  calculationResult: {
    type: DataTypes.JSONB,
    allowNull: true,
    defaultValue: null,
  },
  overrides: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: [],
  },
  metadata: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: {},
  },
  createdBy: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  createdByName: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
}, {
  tableName: 'smartwall_design_revisions',
  timestamps: true,
  updatedAt: false,
  indexes: [
    { fields: ['designId', 'revision'] },
  ],
});
