import pkg from 'sequelize';
const { DataTypes } = pkg;
import { sequelize } from '../config/sequelize.js';

export const MonitoredZone = sequelize.define('Structure', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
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
    type: DataTypes.STRING,
    allowNull: false,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  code: {
    type: DataTypes.STRING,
  },
  type: {
    type: DataTypes.STRING, // Slope, RS Wall, Dam & Reservoir, Landslide Zone, Bridge & Viaduct, Tunnel & Cavern, Flood & River Basin, etc.
    defaultValue: 'Slope',
  },
  assetCategory: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'Disaster Management',
  },
  hazardType: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'Structural / Slope',
  },
  status: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: 'ACTIVE',
  },
  latitude: {
    type: DataTypes.FLOAT,
    defaultValue: 22.5726,
  },
  longitude: {
    type: DataTypes.FLOAT,
    defaultValue: 88.3639,
  },
  heightElevation: {
    type: DataTypes.FLOAT,
    defaultValue: 15.0,
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  polygon: {
    type: DataTypes.JSONB,
    allowNull: true,
    defaultValue: [], // Array of { lat, lng } polygon boundary points
  },
  polygonColor: {
    type: DataTypes.STRING,
    allowNull: true,
    defaultValue: '#7c3aed',
  },
}, {
  timestamps: true,
  tableName: 'monitored_zones',
});

export { MonitoredZone as Structure };

