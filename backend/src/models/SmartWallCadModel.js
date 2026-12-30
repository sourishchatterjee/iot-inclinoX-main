import pkg from 'sequelize';
const { DataTypes } = pkg;
import { sequelize } from '../config/sequelize.js';

export const SmartWallCadModel = sequelize.define('SmartWallCadModel', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  cadCode: {
    type: DataTypes.STRING(64),
    allowNull: false,
    unique: true,
  },
  name: {
    type: DataTypes.STRING(255),
    allowNull: false,
  },
  organizationId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  projectId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  siteId: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  designId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  originalFileName: {
    type: DataTypes.STRING(512),
    allowNull: false,
  },
  fileFormat: {
    type: DataTypes.STRING(16),
    allowNull: false,
    defaultValue: 'DWG', // DWG | DXF
  },
  dwgVersion: {
    type: DataTypes.STRING(64),
    allowNull: true,
  },
  fileSizeBytes: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  fileUrl: {
    type: DataTypes.STRING(512),
    allowNull: false,
  },
  storagePath: {
    type: DataTypes.STRING(1024),
    allowNull: true,
  },
  unitCode: {
    type: DataTypes.STRING(32),
    allowNull: false,
    defaultValue: 'm',
  },
  unitScale: {
    type: DataTypes.DOUBLE,
    allowNull: false,
    defaultValue: 1.0,
  },
  projectionMode: {
    type: DataTypes.STRING(32),
    allowNull: false,
    defaultValue: 'ELEVATION_WALL', // ELEVATION_WALL | PLAN_3D
  },
  layerCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  entityCount: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  layers: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: [],
  },
  bounds: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: {},
  },
  parsedGeometry: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: {},
  },
  previewSvg: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  extractedParams: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: {},
  },
  metadata: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: {},
  },
  status: {
    type: DataTypes.STRING(32),
    allowNull: false,
    defaultValue: 'PARSED', // PARSED | FAILED
  },
  latitude: {
    type: DataTypes.DOUBLE,
    allowNull: true,
  },
  longitude: {
    type: DataTypes.DOUBLE,
    allowNull: true,
  },
  bearingDeg: {
    type: DataTypes.DOUBLE,
    allowNull: true,
    defaultValue: 0,
  },
  parseError: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  createdBy: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  updatedBy: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  tableName: 'smartwall_cad_models',
  timestamps: true,
  paranoid: true,
  indexes: [
    { fields: ['organizationId'] },
    { fields: ['projectId'] },
    { fields: ['siteId'] },
    { fields: ['designId'] },
    { fields: ['fileFormat'] },
    { fields: ['status'] },
  ],
});
