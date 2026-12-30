import { Partner } from './Partner.js';
import { Plan } from './Plan.js';
import { Subscription } from './Subscription.js';
import { Organization } from './Organization.js';
import { Project } from './Project.js';
import { Site } from './Site.js';
import { MonitoredZone, Structure } from './MonitoredZone.js';
import { Device } from './Device.js';
import { User } from './User.js';
import { TelemetryRecord } from './TelemetryRecord.js';
import { Alarm } from './Alarm.js';
import { Event } from './Event.js';
import { AlertRule } from './AlertRule.js';
import { NotificationGroup } from './NotificationGroup.js';
import { Incident } from './Incident.js';
import { MaintenanceRecord } from './MaintenanceRecord.js';
import { DigitalTwin } from './DigitalTwin.js';
import { Instrument } from './Instrument.js';
import { DataloggerChannel } from './DataloggerChannel.js';
import { InstrumentCalibration } from './InstrumentCalibration.js';
import { InstrumentInstallation } from './InstrumentInstallation.js';
import { CommissioningChecklist } from './CommissioningChecklist.js';
import { CustomReportConfig } from './CustomReportConfig.js';
import { CustomReportEntry } from './CustomReportEntry.js';
import { AssetType } from './AssetType.js';
import { SensorType } from './SensorType.js';
import { InstrumentType } from './InstrumentType.js';
import { SmartWallDesign } from './SmartWallDesign.js';
import { SmartWallRevision } from './SmartWallRevision.js';
import { SmartWallReinforcementCatalogue } from './SmartWallReinforcementCatalogue.js';
import { SmartWallCadModel } from './SmartWallCadModel.js';

// Multi-Tenant Partner & Reseller Hierarchy
Partner.hasMany(Organization, { foreignKey: 'partnerId' });
Organization.belongsTo(Partner, { foreignKey: 'partnerId' });

Partner.hasMany(User, { foreignKey: 'partnerId' });
User.belongsTo(Partner, { foreignKey: 'partnerId' });

// Organization Self-Referencing Hierarchy (Parent Org -> Sub Orgs)
Organization.hasMany(Organization, { as: 'subOrganizations', foreignKey: 'parentOrganizationId' });
Organization.belongsTo(Organization, { as: 'parentOrganization', foreignKey: 'parentOrganizationId' });

// Organization to Site direct connection
Organization.hasMany(Site, { foreignKey: 'organizationId' });
Site.belongsTo(Organization, { foreignKey: 'organizationId' });

// SaaS Subscription & Billing Associations
Organization.hasOne(Subscription, { foreignKey: 'organizationId' });
Subscription.belongsTo(Organization, { foreignKey: 'organizationId' });

Plan.hasMany(Subscription, { foreignKey: 'planId' });
Subscription.belongsTo(Plan, { foreignKey: 'planId' });

// Hierarchical Structure Associations
Organization.hasMany(Project, { foreignKey: 'organizationId' });
Project.belongsTo(Organization, { foreignKey: 'organizationId' });

Organization.hasMany(Structure, { foreignKey: 'organizationId' });
Structure.belongsTo(Organization, { foreignKey: 'organizationId' });

Project.hasMany(Structure, { foreignKey: 'projectId' });
Structure.belongsTo(Project, { foreignKey: 'projectId' });

Project.hasMany(Site, { foreignKey: 'projectId' });
Site.belongsTo(Project, { foreignKey: 'projectId' });

Site.hasMany(Structure, { foreignKey: 'siteId', sourceKey: 'siteId', constraints: false });
Structure.belongsTo(Site, { foreignKey: 'siteId', targetKey: 'siteId', constraints: false });

Structure.hasMany(Device, { foreignKey: 'structureId', sourceKey: 'code', constraints: false });
Device.belongsTo(Structure, { foreignKey: 'structureId', targetKey: 'code', constraints: false });

Site.hasMany(Device, { foreignKey: 'siteId', sourceKey: 'siteId', constraints: false });
Device.belongsTo(Site, { foreignKey: 'siteId', targetKey: 'siteId', constraints: false });

Project.hasMany(Device, { foreignKey: 'projectId' });
Device.belongsTo(Project, { foreignKey: 'projectId' });

Organization.hasMany(Device, { foreignKey: 'organizationId' });
Device.belongsTo(Organization, { foreignKey: 'organizationId' });

// Device Telemetry, Alarms, Incidents, & Maintenance
Device.hasMany(TelemetryRecord, { foreignKey: 'deviceId', sourceKey: 'deviceCode', constraints: false });
TelemetryRecord.belongsTo(Device, { foreignKey: 'deviceId', targetKey: 'deviceCode', constraints: false });

Device.hasMany(Alarm, { foreignKey: 'deviceId', sourceKey: 'deviceCode', constraints: false });
Alarm.belongsTo(Device, { foreignKey: 'deviceId', targetKey: 'deviceCode', constraints: false });

Device.hasMany(Event, { foreignKey: 'deviceId', sourceKey: 'deviceCode', constraints: false });
Event.belongsTo(Device, { foreignKey: 'deviceId', targetKey: 'deviceCode', constraints: false });

Device.hasMany(Incident, { foreignKey: 'deviceId', sourceKey: 'deviceCode', constraints: false });
Incident.belongsTo(Device, { foreignKey: 'deviceId', targetKey: 'deviceCode', constraints: false });

Site.hasMany(Incident, { foreignKey: 'siteId', sourceKey: 'siteId', constraints: false });
Incident.belongsTo(Site, { foreignKey: 'siteId', targetKey: 'siteId', constraints: false });

Structure.hasMany(Incident, { foreignKey: 'structureId', sourceKey: 'code', constraints: false });
Incident.belongsTo(Structure, { foreignKey: 'structureId', targetKey: 'code', constraints: false });

User.hasMany(Incident, { as: 'assignedIncidents', foreignKey: 'assignedUserId' });
Incident.belongsTo(User, { as: 'assignedUser', foreignKey: 'assignedUserId' });

Device.hasMany(MaintenanceRecord, { foreignKey: 'deviceId', sourceKey: 'deviceCode', constraints: false });
MaintenanceRecord.belongsTo(Device, { foreignKey: 'deviceId', targetKey: 'deviceCode', constraints: false });

// Alert Rules & Notification Groups
Organization.hasMany(AlertRule, { foreignKey: 'organizationId' });
AlertRule.belongsTo(Organization, { foreignKey: 'organizationId' });

Organization.hasMany(NotificationGroup, { foreignKey: 'organizationId' });
NotificationGroup.belongsTo(Organization, { foreignKey: 'organizationId' });

// User RBAC Associations
Organization.hasMany(User, { foreignKey: 'organizationId' });
User.belongsTo(Organization, { foreignKey: 'organizationId' });

Project.hasMany(User, { foreignKey: 'projectId' });
User.belongsTo(Project, { foreignKey: 'projectId' });

Site.hasMany(User, { foreignKey: 'siteId', sourceKey: 'siteId', constraints: false });
User.belongsTo(Site, { foreignKey: 'siteId', targetKey: 'siteId', constraints: false });

// Digital Twin Associations (constraints: false allows saving remote Org/Project/Site IDs in local partial DB mode)
Organization.hasMany(DigitalTwin, { foreignKey: 'organizationId', constraints: false });
DigitalTwin.belongsTo(Organization, { foreignKey: 'organizationId', constraints: false });

Project.hasMany(DigitalTwin, { foreignKey: 'projectId', constraints: false });
DigitalTwin.belongsTo(Project, { foreignKey: 'projectId', constraints: false });

Site.hasMany(DigitalTwin, { foreignKey: 'siteId', sourceKey: 'siteId', constraints: false });
DigitalTwin.belongsTo(Site, { foreignKey: 'siteId', targetKey: 'siteId', constraints: false });

// Instrumentation Associations
Device.hasMany(Instrument, { foreignKey: 'associatedDeviceId', sourceKey: 'deviceCode', constraints: false });
Instrument.belongsTo(Device, { foreignKey: 'associatedDeviceId', targetKey: 'deviceCode', constraints: false });

Device.hasMany(DataloggerChannel, { foreignKey: 'dataloggerDeviceId', sourceKey: 'deviceCode', constraints: false });
DataloggerChannel.belongsTo(Device, { foreignKey: 'dataloggerDeviceId', targetKey: 'deviceCode', constraints: false });

Instrument.hasOne(DataloggerChannel, { foreignKey: 'instrumentId', sourceKey: 'instrumentCode', constraints: false });
DataloggerChannel.belongsTo(Instrument, { foreignKey: 'instrumentId', targetKey: 'instrumentCode', constraints: false });

Instrument.hasOne(InstrumentCalibration, { as: 'calibration', foreignKey: 'instrumentId', sourceKey: 'instrumentCode', onDelete: 'CASCADE', constraints: false });
InstrumentCalibration.belongsTo(Instrument, { foreignKey: 'instrumentId', targetKey: 'instrumentCode', constraints: false });

Instrument.hasOne(InstrumentInstallation, { as: 'installation', foreignKey: 'instrumentId', sourceKey: 'instrumentCode', onDelete: 'CASCADE', constraints: false });
InstrumentInstallation.belongsTo(Instrument, { foreignKey: 'instrumentId', targetKey: 'instrumentCode', constraints: false });

Instrument.hasMany(CommissioningChecklist, { as: 'commissioningChecks', foreignKey: 'instrumentId', sourceKey: 'instrumentCode', onDelete: 'CASCADE', constraints: false });
CommissioningChecklist.belongsTo(Instrument, { foreignKey: 'instrumentId', targetKey: 'instrumentCode', constraints: false });

// Custom Scheduled Reports Associations
CustomReportConfig.hasMany(CustomReportEntry, { as: 'entries', foreignKey: 'configId', onDelete: 'CASCADE', constraints: false });
CustomReportEntry.belongsTo(CustomReportConfig, { foreignKey: 'configId', constraints: false });

// SmartWall Design Application Associations (Org -> Project -> Site/Location -> SmartWallDesign -> Revisions)
Organization.hasMany(SmartWallDesign, { foreignKey: 'organizationId', constraints: false });
SmartWallDesign.belongsTo(Organization, { foreignKey: 'organizationId', constraints: false });

Project.hasMany(SmartWallDesign, { foreignKey: 'projectId', constraints: false });
SmartWallDesign.belongsTo(Project, { foreignKey: 'projectId', constraints: false });

Site.hasMany(SmartWallDesign, { foreignKey: 'siteId', sourceKey: 'siteId', constraints: false });
SmartWallDesign.belongsTo(Site, { foreignKey: 'siteId', targetKey: 'siteId', constraints: false });

SmartWallDesign.hasMany(SmartWallRevision, { as: 'revisions', foreignKey: 'designId', onDelete: 'CASCADE', constraints: false });
SmartWallRevision.belongsTo(SmartWallDesign, { foreignKey: 'designId', constraints: false });

// SmartWall CAD to 3D Model Associations
Organization.hasMany(SmartWallCadModel, { foreignKey: 'organizationId', constraints: false });
SmartWallCadModel.belongsTo(Organization, { foreignKey: 'organizationId', constraints: false });

Project.hasMany(SmartWallCadModel, { foreignKey: 'projectId', constraints: false });
SmartWallCadModel.belongsTo(Project, { foreignKey: 'projectId', constraints: false });

Site.hasMany(SmartWallCadModel, { foreignKey: 'siteId', sourceKey: 'siteId', constraints: false });
SmartWallCadModel.belongsTo(Site, { foreignKey: 'siteId', targetKey: 'siteId', constraints: false });

SmartWallDesign.hasMany(SmartWallCadModel, { as: 'cadModels', foreignKey: 'designId', constraints: false });
SmartWallCadModel.belongsTo(SmartWallDesign, { foreignKey: 'designId', constraints: false });

export {
  Partner,
  Plan,
  Subscription,
  Organization,
  Project,
  Site,
  Structure,
  MonitoredZone,
  Device,
  User,
  TelemetryRecord,
  Alarm,
  Event,
  AlertRule,
  NotificationGroup,
  Incident,
  MaintenanceRecord,
  DigitalTwin,
  Instrument,
  DataloggerChannel,
  InstrumentCalibration,
  InstrumentInstallation,
  CommissioningChecklist,
  CustomReportConfig,
  CustomReportEntry,
  AssetType,
  SensorType,
  InstrumentType,
  SmartWallDesign,
  SmartWallRevision,
  SmartWallReinforcementCatalogue,
  SmartWallCadModel,
};
