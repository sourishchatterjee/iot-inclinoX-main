import pkg from 'sequelize';
const { DataTypes } = pkg;
import { sequelize } from '../config/sequelize.js';

export const SmartWallDesign = sequelize.define('SmartWallDesign', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  designCode: {
    type: DataTypes.STRING(64),
    allowNull: false,
    unique: true,
  },
  name: {
    type: DataTypes.STRING(255),
    allowNull: false,
  },
  designType: {
    type: DataTypes.STRING(32),
    allowNull: false,
    defaultValue: 'STRUCTURE', // STRUCTURE | QUICK_PAVEMENT
  },
  // Hierarchy: Organization -> Project -> Location (Site)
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
  sectionCode: {
    type: DataTypes.STRING(128),
    allowNull: true,
  },
  chainage: {
    type: DataTypes.STRING(128),
    allowNull: true,
  },
  structureType: {
    type: DataTypes.STRING(128),
    allowNull: true,
  },
  // Locked primary standard & edition (never mix factor tables)
  standardProfileId: {
    type: DataTypes.STRING(64),
    allowNull: false,
    defaultValue: 'IS_18591_2024',
  },
  standardEdition: {
    type: DataTypes.STRING(128),
    allowNull: false,
    defaultValue: 'IS 18591:2024',
  },
  revision: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1,
  },
  currentStage: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1,
  },
  status: {
    type: DataTypes.STRING(48),
    allowNull: false,
    defaultValue: 'DRAFT', // DRAFT | SUBMITTED | UNDER_REVIEW | APPROVED | REJECTED | ENGINEERING_REVIEW_REQUIRED
  },
  // Approval roles
  createdBy: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  updatedBy: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  reviewerId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  approverId: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  reviewerName: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  approverName: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  // Flexible PostgreSQL JSONB storage for full engineering snapshots & audit logs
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
  workflowHistory: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: [],
  },
  metadata: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: {},
  },
  lastCalculatedAt: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  inputHash: {
    type: DataTypes.STRING(128),
    allowNull: true,
  },
}, {
  tableName: 'smartwall_designs',
  timestamps: true,
  paranoid: true,
  indexes: [
    { fields: ['organizationId'] },
    { fields: ['projectId'] },
    { fields: ['siteId'] },
    { fields: ['designType'] },
    { fields: ['status'] },
    { fields: ['standardProfileId'] },
  ],
});
