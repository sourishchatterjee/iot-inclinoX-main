import bcrypt from 'bcryptjs';
import {
  Organization,
  Project,
  Site,
  MonitoredZone,
  Device,
  User,
  SmartWallDesign,
  SmartWallRevision,
  SmartWallReinforcementCatalogue,
} from '../models/index.js';
import {
  ENGINE_VERSION,
  CATALOGUE_VERSION,
  STRUCTURE_STANDARD_PROFILES,
  PAVEMENT_STANDARD_PROFILES,
  DEFAULT_CATALOGUE_PRODUCTS,
  DEFAULT_PAVEMENT_GEOSYNTHETICS,
  buildDefaultStructureInput,
  buildDefaultQuickDesignInput,
} from '../modules/smartwall/smartwall.constants.js';
import {
  computeInputHash,
  calculateStructure,
  calculatePavement,
} from '../modules/smartwall/smartwall.engine.js';

function makeLayersForHeight(H, sv = 0.8, gradeSet = ['Techstrap 100-4', 'Techstrap 85-4', 'Techstrap 75-3', 'Techstrap 50-3', 'Techstrap 40-3', 'Techstrap 30-3']) {
  const count = Math.max(4, Math.ceil(H / sv));
  const layers = [];
  for (let i = 0; i < count; i++) {
    const isLast = i === count - 1;
    const spacing = isLast ? Number(Math.max(0.4, H - i * sv).toFixed(2)) : sv;
    const gIdx = Math.min(gradeSet.length - 1, Math.floor((i / count) * gradeSet.length));
    const trialL = Number(Math.max(2.4, Math.max(0.7 * H, 0.72 * H + (count - i) * 0.12)).toFixed(1));
    layers.push({
      layerNo: i + 1,
      spacingM: spacing,
      grade: gradeSet[gIdx],
      trialLengthM: trialL,
      locked: false,
    });
  }
  return layers;
}

export async function seedSmartWallDemoData({ onlyIfEmptyOrgs = false } = {}) {
  if (onlyIfEmptyOrgs) {
    const existingOrgs = await Organization.count().catch(() => 0);
    if (existingOrgs > 0) {
      return { skipped: true, reason: 'Organizations already present' };
    }
  }

  // Ensure SmartWall tables exist
  await SmartWallDesign.sync();
  await SmartWallRevision.sync();
  await SmartWallReinforcementCatalogue.sync();

  // 1. Seed Reinforcement Catalogue
  const allProducts = [...DEFAULT_CATALOGUE_PRODUCTS, ...DEFAULT_PAVEMENT_GEOSYNTHETICS];
  for (const item of allProducts) {
    await SmartWallReinforcementCatalogue.findOrCreate({
      where: { productCode: item.productCode },
      defaults: item,
    });
  }
  const catalogue = await SmartWallReinforcementCatalogue.findAll({ where: { isActive: true } });

  // 2. Seed Organizations
  const orgDefs = [
    {
      name: 'Techfab GeoTech Infrastructure Pvt. Ltd.',
      code: 'TECHFAB-GEO',
      description: 'Primary geosynthetic reinforced soil wall & pavement engineering workspace',
      address: '712 Embassy Centre, Nariman Point, Mumbai 400021',
      contactEmail: 'engineering@techfab-demo.in',
      type: 'PARENT_ORG',
      status: 'ACTIVE',
    },
    {
      name: 'NHAI Corridor Engineering Partners',
      code: 'NHAI-CORR',
      description: 'National highway MSE retaining structures & flexible pavement corridor designs',
      address: 'G-5 & 6, Sector 10, Dwarka, New Delhi 110075',
      contactEmail: 'corridors@nhai-demo.in',
      type: 'PARENT_ORG',
      status: 'ACTIVE',
    },
  ];
  const orgMap = {};
  for (const def of orgDefs) {
    const [org] = await Organization.findOrCreate({ where: { code: def.code }, defaults: def });
    orgMap[def.code] = org;
  }

  // 3. Seed Projects
  const projDefs = [
    {
      orgCode: 'TECHFAB-GEO',
      name: 'Mumbai–Pune Expressway RS Wall Upgrade',
      code: 'MPE-RSW-01',
      location: 'Raigad & Pune, Maharashtra',
      description: 'Precast panel Techstrap reinforced soil walls and service-road rehabilitation.',
      budget: 'INR 48 Cr',
      status: 'ACTIVE',
    },
    {
      orgCode: 'TECHFAB-GEO',
      name: 'NH-48 Surat–Vadodara Elevated Approaches',
      code: 'NH48-APP-02',
      location: 'Bharuch & Ankleshwar, Gujarat',
      description: 'Flyover approach ramps, true bridge abutments, and toll plaza pavement design.',
      budget: 'INR 62 Cr',
      status: 'ACTIVE',
    },
    {
      orgCode: 'NHAI-CORR',
      name: 'Delhi–Mumbai Expressway Package 14',
      code: 'DME-PKG-14',
      location: 'Sohna & Dausa, Haryana / Rajasthan',
      description: 'High-height MSE approach walls and rural feeder road flexible pavements.',
      budget: 'INR 85 Cr',
      status: 'ACTIVE',
    },
  ];
  const projMap = {};
  for (const def of projDefs) {
    const organizationId = orgMap[def.orgCode].id;
    const [proj] = await Project.findOrCreate({
      where: { code: def.code },
      defaults: {
        organizationId,
        name: def.name,
        code: def.code,
        location: def.location,
        description: def.description,
        budget: def.budget,
        status: def.status,
      },
    });
    projMap[def.code] = proj;
  }

  // 4. Seed Locations / Sites
  const siteDefs = [
    { siteId: 'LOC-MPE-KHALAPUR', orgCode: 'TECHFAB-GEO', projCode: 'MPE-RSW-01', name: 'Khalapur Interchange Approach', code: 'KHL-01', address: 'NH-48 / MPEW Ch 31+200', location: 'Khalapur, Maharashtra', latitude: 18.8142, longitude: 73.2856, elevation: 62.5 },
    { siteId: 'LOC-MPE-LONAVALA', orgCode: 'TECHFAB-GEO', projCode: 'MPE-RSW-01', name: 'Lonavala Ghat Retaining Section', code: 'LON-02', address: 'MPEW Ghat Km 48+500', location: 'Lonavala, Maharashtra', latitude: 18.7557, longitude: 73.4091, elevation: 624.0 },
    { siteId: 'LOC-NH48-BHARUCH', orgCode: 'TECHFAB-GEO', projCode: 'NH48-APP-02', name: 'Bharuch Flyover North Ramp', code: 'BHR-01', address: 'NH-48 Km 194+400', location: 'Bharuch, Gujarat', latitude: 21.7051, longitude: 72.9959, elevation: 15.2 },
    { siteId: 'LOC-NH48-ANKLESH', orgCode: 'TECHFAB-GEO', projCode: 'NH48-APP-02', name: 'Ankleshwar ROB South Approach', code: 'ANK-02', address: 'NH-48 Km 206+800', location: 'Ankleshwar, Gujarat', latitude: 21.6264, longitude: 73.0152, elevation: 17.8 },
    { siteId: 'LOC-DME-SOHNA', orgCode: 'NHAI-CORR', projCode: 'DME-PKG-14', name: 'Sohna Elevated Viaduct Ramp', code: 'SOH-01', address: 'DME Pkg-14 Ch 12+600', location: 'Sohna, Haryana', latitude: 28.2487, longitude: 77.0655, elevation: 215.4 },
    { siteId: 'LOC-DME-DAUSA', orgCode: 'NHAI-CORR', projCode: 'DME-PKG-14', name: 'Dausa Interchange Embankment', code: 'DAU-02', address: 'DME Pkg-14 Ch 142+100', location: 'Dausa, Rajasthan', latitude: 26.8912, longitude: 76.3375, elevation: 327.0 },
  ];
  const siteMap = {};
  for (const def of siteDefs) {
    const [site] = await Site.findOrCreate({
      where: { siteId: def.siteId },
      defaults: {
        siteId: def.siteId,
        organizationId: orgMap[def.orgCode].id,
        projectId: projMap[def.projCode].id,
        name: def.name,
        code: def.code,
        address: def.address,
        location: def.location,
        latitude: def.latitude,
        longitude: def.longitude,
        elevation: def.elevation,
      },
    });
    siteMap[def.siteId] = site;
  }

  // 5. Seed Monitored Zones & Sample Devices (for Map / Dashboard richness)
  const zoneDefs = [
    { code: 'ZONE-KHL-WEST', siteId: 'LOC-MPE-KHALAPUR', name: 'Khalapur West RS Wall Face', type: 'RS Wall', assetCategory: 'Retaining & Earth Structures', hazardType: 'Wall Tilt / Earth Pressure', lat: 18.8142, lng: 73.2856, color: '#2563eb' },
    { code: 'ZONE-LON-GHAT', siteId: 'LOC-MPE-LONAVALA', name: 'Lonavala Tiered Retaining Zone', type: 'RS Wall', assetCategory: 'Retaining & Earth Structures', hazardType: 'Slope Failure / Landslide', lat: 18.7557, lng: 73.4091, color: '#0ea5e9' },
    { code: 'ZONE-BHR-NORTH', siteId: 'LOC-NH48-BHARUCH', name: 'Bharuch Flyover Abutment', type: 'Bridge & Viaduct', assetCategory: 'Transport & Bridges', hazardType: 'Wall Tilt / Earth Pressure', lat: 21.7051, lng: 72.9959, color: '#059669' },
    { code: 'ZONE-SOH-RAMP', siteId: 'LOC-DME-SOHNA', name: 'Sohna Approach Embankment', type: 'RS Wall', assetCategory: 'Retaining & Earth Structures', hazardType: 'Settlement / Lateral Drift', lat: 28.2487, lng: 77.0655, color: '#7c3aed' },
  ];
  for (const z of zoneDefs) {
    const s = siteMap[z.siteId];
    await MonitoredZone.findOrCreate({
      where: { code: z.code },
      defaults: {
        code: z.code,
        organizationId: s.organizationId,
        projectId: s.projectId,
        siteId: s.siteId,
        name: z.name,
        type: z.type,
        assetCategory: z.assetCategory,
        hazardType: z.hazardType,
        latitude: z.lat,
        longitude: z.lng,
        heightElevation: s.elevation,
        description: `SmartWall instrumented retaining zone at ${s.name}`,
        polygon: [
          [z.lat + 0.0008, z.lng - 0.001],
          [z.lat + 0.0008, z.lng + 0.001],
          [z.lat - 0.0008, z.lng + 0.001],
          [z.lat - 0.0008, z.lng - 0.001],
        ],
        polygonColor: z.color,
      },
    }).catch(() => {});
  }

  const deviceDefs = [
    { deviceCode: 'SW-KHL-TM01', siteId: 'LOC-MPE-KHALAPUR', structureId: 'ZONE-KHL-WEST', name: 'Khalapur Tiltmeter #01', xTilt: 0.14, yTilt: -0.08, temp: 29.4 },
    { deviceCode: 'SW-LON-TM01', siteId: 'LOC-MPE-LONAVALA', structureId: 'ZONE-LON-GHAT', name: 'Lonavala Tiltmeter #01', xTilt: 0.21, yTilt: 0.06, temp: 24.8 },
    { deviceCode: 'SW-BHR-TM01', siteId: 'LOC-NH48-BHARUCH', structureId: 'ZONE-BHR-NORTH', name: 'Bharuch Abutment Tilt #01', xTilt: 0.09, yTilt: -0.04, temp: 33.1 },
    { deviceCode: 'SW-SOH-TM01', siteId: 'LOC-DME-SOHNA', structureId: 'ZONE-SOH-RAMP', name: 'Sohna Viaduct Tilt #01', xTilt: 0.18, yTilt: 0.11, temp: 27.6 },
  ];
  for (const d of deviceDefs) {
    const s = siteMap[d.siteId];
    await Device.findOrCreate({
      where: { deviceCode: d.deviceCode },
      defaults: {
        deviceCode: d.deviceCode,
        organizationId: s.organizationId,
        projectId: s.projectId,
        siteId: s.siteId,
        structureId: d.structureId,
        name: d.name,
        serialNumber: `SN-${d.deviceCode}`,
        status: 'ONLINE',
        battery: '94%',
        signalStrength: '88%',
        temperature: d.temp,
        xTilt: d.xTilt,
        yTilt: d.yTilt,
        resultantTilt: Number(Math.hypot(d.xTilt, d.yTilt).toFixed(4)),
        latitude: s.latitude,
        longitude: s.longitude,
        elevation: s.elevation,
        category: 'Standalone device',
        deviceModel: 'InclinoX-360',
        communicationType: '4G / MQTT',
        lastSeen: new Date(),
      },
    }).catch(() => {});
  }

  // 6. Seed Demo Role Users (password: demo123)
  const demoHash = await bcrypt.hash('demo123', 10);
  const demoUsers = [
    {
      username: 'orgadmin',
      email: 'orgadmin@techfab-demo.in',
      passwordHash: demoHash,
      fullName: 'Priya Sharma (Org Admin)',
      role: 'ORG_ADMIN',
      organizationId: orgMap['TECHFAB-GEO'].id,
      projectId: null,
      siteId: null,
      scopeType: 'ALL',
      status: 'ACTIVE',
    },
    {
      username: 'designer',
      email: 'designer@techfab-demo.in',
      passwordHash: demoHash,
      fullName: 'Arjun Mehta (Lead Designer)',
      role: 'PROJECT_MANAGER',
      organizationId: orgMap['TECHFAB-GEO'].id,
      projectId: projMap['MPE-RSW-01'].id,
      siteId: null,
      scopeType: 'ALL',
      status: 'ACTIVE',
    },
    {
      username: 'reviewer',
      email: 'reviewer@techfab-demo.in',
      passwordHash: demoHash,
      fullName: 'Dr. Kavita Rao (Checker)',
      role: 'SITE_ADMIN',
      organizationId: orgMap['TECHFAB-GEO'].id,
      projectId: projMap['MPE-RSW-01'].id,
      siteId: 'LOC-MPE-KHALAPUR',
      scopeType: 'ALL',
      status: 'ACTIVE',
    },
  ];
  for (const u of demoUsers) {
    await User.findOrCreate({ where: { username: u.username }, defaults: u }).catch(() => {});
  }

  // 7. Seed SmartWall Designs (JSONB Structure & Quick Pavement designs)
  const superAdmin = await User.findOne({ where: { username: 'superadmin' } }).catch(() => null);
  const createdBy = superAdmin?.id || 1;
  const nowIso = new Date().toISOString();

  // Structure 1: Exact Appendix A example (IS 18591:2024, Review Required)
  const st1Input = buildDefaultStructureInput('IS_18591_2024');
  st1Input.identification = {
    structureType: 'Reinforced Soil Retaining Wall',
    sectionCode: 'KHL-SEC-01',
    chainage: 'CH 31+200 to CH 31+360',
    projectCriteriaNote: 'Appendix A baseline example — replace Default soils & verify product certificates.',
  };

  // Structure 2: Lonavala Ghat (AASHTO LRFD 10E, Approved, lab evidence confirmed)
  const st2Input = buildDefaultStructureInput('AASHTO_LRFD_10E');
  st2Input.identification = {
    structureType: 'Tiered Reinforced Soil Wall',
    sectionCode: 'LON-SEC-02',
    chainage: 'CH 48+500 to CH 48+680',
    projectCriteriaNote: 'Independent AASHTO LRFD 10th Edition (2024) design basis.',
  };
  st2Input.geometry = { ...st2Input.geometry, totalHeightH: 9.2, embedmentDepthDm: 1.2, deductionHcBD: 0.4, verticalBatterDeg: 2 };
  st2Input.soils = {
    infill: { cohesion: 0, frictionAngleDeg: 34, unitWeight: 20.5, source: 'LAB_TEST' },
    retained: { cohesion: 0, frictionAngleDeg: 33, unitWeight: 20, source: 'SITE_INVESTIGATION' },
    foundation: { cohesion: 10, frictionAngleDeg: 32, unitWeight: 19, source: 'SITE_INVESTIGATION' },
    groundwaterDepthDWT: 3.5,
    groundwaterSource: 'SITE_INVESTIGATION',
  };
  st2Input.reinforcement = {
    ...st2Input.reinforcement,
    testEvidenceConfirmed: true,
    testCertificateRef: 'TECHSTRAP-CERT-2026-042',
    rfId: 1.05,
    rfD: 1.15,
    rfC: 1.45,
  };
  st2Input.seismic = { ...st2Input.seismic, aashtoPga: 0.22, aashtoFpga: 1.2, aashtoKhFactor: 0.5, source: 'SITE_INVESTIGATION' };
  st2Input.sizing = { topLayerConnections: 4, bulkTrialLengthM: 7.4, layers: makeLayersForHeight(9.2, 0.8) };

  // Structure 3: Bharuch Flyover True Abutment (IS 18591:2024, Submitted, DL Override)
  const st3Input = buildDefaultStructureInput('IS_18591_2024');
  st3Input.identification = {
    structureType: 'True Bridge Abutment',
    sectionCode: 'BHR-ABU-N1',
    chainage: 'CH 194+400',
    projectCriteriaNote: 'Higher dead load applied from approach slab & bearing pedestal.',
  };
  st3Input.geometry = { ...st3Input.geometry, totalHeightH: 8.5, embedmentDepthDm: 1.1 };
  st3Input.soils = {
    infill: { cohesion: 0, frictionAngleDeg: 33, unitWeight: 20, source: 'LAB_TEST' },
    retained: { cohesion: 5, frictionAngleDeg: 31, unitWeight: 19.5, source: 'SITE_INVESTIGATION' },
    foundation: { cohesion: 8, frictionAngleDeg: 31, unitWeight: 18.5, source: 'SITE_INVESTIGATION' },
    groundwaterDepthDWT: 2.2,
    groundwaterSource: 'SITE_INVESTIGATION',
  };
  st3Input.pavement = {
    ...st3Input.pavement,
    deadLoadOverrideEnabled: true,
    deadLoadOverrideValue: 14.5,
    deadLoadOverrideReason: 'Includes approach slab + concrete pedestal DL',
  };
  st3Input.sizing = { topLayerConnections: 4, bulkTrialLengthM: 6.8, layers: makeLayersForHeight(8.5, 0.8) };

  // Structure 4: Ankleshwar ROB Shored Wall (AASHTO LRFD 10E, Under Review)
  const st4Input = buildDefaultStructureInput('AASHTO_LRFD_10E');
  st4Input.identification = {
    structureType: 'Shored Reinforced Soil Wall',
    sectionCode: 'ANK-ROB-S1',
    chainage: 'CH 206+800',
    projectCriteriaNote: 'Constrained right-of-way shored retaining section.',
  };
  st4Input.geometry = { ...st4Input.geometry, totalHeightH: 6.4, embedmentDepthDm: 0.9 };
  st4Input.sizing = { topLayerConnections: 3, bulkTrialLengthM: 5.2, layers: makeLayersForHeight(6.4, 0.8) };

  // Structure 5: Sohna Viaduct Approach Ramp (Back-to-Back, IS 18591:2024, Zone IV, Draft)
  const st5Input = buildDefaultStructureInput('IS_18591_2024');
  st5Input.identification = {
    structureType: 'Approach Ramp / Flyover Wall',
    structureTypeKey: 'APPROACH_RAMP',
    sectionCode: 'SOH-RMP-01',
    chainage: 'CH 12+600 to CH 12+840',
    projectCriteriaNote: 'Double-sided back-to-back flyover ramp in seismic Zone IV.',
  };
  st5Input.geometry = { ...st5Input.geometry, totalHeightH: 7.5, embedmentDepthDm: 1.0, typeParams: { rampWidthM: 14.0, rampGradePct: 4.0 } };
  st5Input.seismic = { ...st5Input.seismic, zone: 'ZONE IV', zoneFactorZ: 0.24, importanceFactorI: 1.5, saOverG: 2.5, responseReductionR: 2.5, source: 'SITE_INVESTIGATION' };
  st5Input.sizing = { topLayerConnections: 4, bulkTrialLengthM: 6.0, layers: makeLayersForHeight(7.5, 0.8) };

  // Structure 6: Reinforced Soil Slope (Vegetated, IS 18591:2024)
  const st6Input = buildDefaultStructureInput('IS_18591_2024');
  st6Input.identification = {
    structureType: 'Reinforced Soil Slope',
    structureTypeKey: 'RS_SLOPE',
    sectionCode: 'LON-SLP-03',
    chainage: 'CH 49+100 to CH 49+260',
    projectCriteriaNote: 'Steep vegetated reinforced soil slope (60 deg) with wrap-around geogrid face.',
  };
  st6Input.geometry = { ...st6Input.geometry, totalHeightH: 7.0, embedmentDepthDm: 0.6, verticalBatterDeg: 30, facingSystem: 'WRAP_AROUND', typeParams: { slopeAngleDeg: 60 } };
  st6Input.sizing = { topLayerConnections: 3, bulkTrialLengthM: 5.5, layers: makeLayersForHeight(7.0, 0.8) };

  // Structure 7: Basal-Reinforced Embankment (Soft Soil, IS 18591:2024)
  const st7Input = buildDefaultStructureInput('IS_18591_2024');
  st7Input.identification = {
    structureType: 'Basal-Reinforced Embankment',
    structureTypeKey: 'BASAL_EMBANKMENT',
    sectionCode: 'DAU-EMB-04',
    chainage: 'CH 142+800 to CH 143+100',
    projectCriteriaNote: 'Trapezoidal highway embankment over soft clay with 2 basal geosynthetic mats.',
  };
  st7Input.geometry = { ...st7Input.geometry, totalHeightH: 6.0, embedmentDepthDm: 0.5, verticalBatterDeg: 35, facingSystem: 'WRAP_AROUND', typeParams: { crestWidthM: 12.0, sideSlopeRatio: 1.5, basalLayerCount: 2, softSoilDepthM: 4.0 } };
  st7Input.sizing = { topLayerConnections: 2, bulkTrialLengthM: 9.0, layers: makeLayersForHeight(6.0, 1.0) };

  // Quick Design 1: Exact Appendix A example (IRC-37, Approved)
  const qd1Input = buildDefaultQuickDesignInput('IRC_37');

  // Quick Design 2: Bharuch Toll Plaza (AASHTO Pavement, Under Review)
  const qd2Input = buildDefaultQuickDesignInput('AASHTO_PAVEMENT');
  qd2Input.traffic = { designTrafficMsa: 25, designPeriodYears: 20, growthRatePct: 6.0, source: 'SITE_INVESTIGATION' };
  qd2Input.geotechnical = { subgradeCbrPct: 6, geosyntheticType: 'TW2RX', improvementApproach: 'Heavy-duty base reinforcement', mif: 12, testBasis: 'Soaked CBR Lab Report', source: 'LAB_TEST' };
  qd2Input.materials = { binderGrade: 'VG40', pavementTempC: 38, airVoidPct: 3.8, bitumenContentPct: 11.2, source: 'LAB_TEST' };
  qd2Input.layers = [
    { id: 'qd-bc', name: 'BC', label: 'Bituminous Concrete', thicknessMm: 50, color: '#334155' },
    { id: 'qd-dbm', name: 'DBM', label: 'Dense Bituminous Macadam', thicknessMm: 110, color: '#475569' },
    { id: 'qd-wmm', name: 'WMM', label: 'Wet Mix Macadam', thicknessMm: 250, color: '#94a3b8' },
    { id: 'qd-gsb', name: 'GSB', label: 'Granular Sub-Base', thicknessMm: 200, color: '#cbd5e1' },
  ];

  // Quick Design 3: Dausa Rural Corridor (Rural Road, Draft)
  const qd3Input = buildDefaultQuickDesignInput('RURAL_ROAD');
  qd3Input.traffic = { designTrafficMsa: 5, designPeriodYears: 10, growthRatePct: 4.5, source: 'USER_ASSUMPTION' };
  qd3Input.geotechnical = { subgradeCbrPct: 5, geosyntheticType: 'TW1RX', improvementApproach: 'Subbase separation & stabilization', mif: 8, testBasis: 'Preliminary DCP correlation', source: 'DEFAULT' };
  qd3Input.layers = [
    { id: 'qd-bc', name: 'BC', label: 'Bituminous Concrete', thicknessMm: 40, color: '#334155' },
    { id: 'qd-wmm', name: 'WMM', label: 'Wet Mix Macadam', thicknessMm: 185, color: '#94a3b8' },
    { id: 'qd-gsb', name: 'GSB', label: 'Granular Sub-Base', thicknessMm: 200, color: '#cbd5e1' },
  ];

  const designSpecs = [
    {
      designCode: 'SWS-DEMO-0001',
      name: 'Khalapur Ramp West RS Wall',
      designType: 'STRUCTURE',
      siteId: 'LOC-MPE-KHALAPUR',
      standardProfileId: 'IS_18591_2024',
      revision: 1,
      currentStage: 8,
      status: 'ENGINEERING_REVIEW_REQUIRED',
      reviewerName: 'Dr. Kavita Rao',
      approverName: 'Priya Sharma',
      inputData: st1Input,
      overrides: [],
    },
    {
      designCode: 'SWS-DEMO-0002',
      name: 'Lonavala Ghat Tiered Wall',
      designType: 'STRUCTURE',
      siteId: 'LOC-MPE-LONAVALA',
      standardProfileId: 'AASHTO_LRFD_10E',
      revision: 2,
      currentStage: 8,
      status: 'APPROVED',
      reviewerName: 'Dr. Kavita Rao',
      approverName: 'Priya Sharma',
      inputData: st2Input,
      overrides: [],
    },
    {
      designCode: 'SWS-DEMO-0003',
      name: 'Bharuch Flyover North True Abutment',
      designType: 'STRUCTURE',
      siteId: 'LOC-NH48-BHARUCH',
      standardProfileId: 'IS_18591_2024',
      revision: 1,
      currentStage: 8,
      status: 'SUBMITTED',
      reviewerName: 'Dr. Kavita Rao',
      approverName: 'Priya Sharma',
      inputData: st3Input,
      overrides: [
        { field: 'pavement.deadLoad', computedValue: 9.63, overrideValue: 14.5, reason: 'Includes approach slab + concrete pedestal DL', timestamp: nowIso },
      ],
    },
    {
      designCode: 'SWS-DEMO-0004',
      name: 'Ankleshwar ROB Shored Wall',
      designType: 'STRUCTURE',
      siteId: 'LOC-NH48-ANKLESH',
      standardProfileId: 'AASHTO_LRFD_10E',
      revision: 2,
      currentStage: 7,
      status: 'UNDER_REVIEW',
      reviewerName: 'Dr. Kavita Rao',
      approverName: 'Priya Sharma',
      inputData: st4Input,
      overrides: [],
    },
    {
      designCode: 'SWS-DEMO-0005',
      name: 'Sohna Viaduct Approach Ramp (Back-to-Back)',
      designType: 'STRUCTURE',
      siteId: 'LOC-DME-SOHNA',
      standardProfileId: 'IS_18591_2024',
      revision: 1,
      currentStage: 7,
      status: 'DRAFT',
      reviewerName: 'NHAI Independent Checker',
      approverName: 'Corridor Director',
      inputData: st5Input,
      overrides: [],
    },
    {
      designCode: 'SWS-DEMO-0006',
      name: 'Lonavala Vegetated Soil Slope',
      designType: 'STRUCTURE',
      siteId: 'LOC-MPE-LONAVALA',
      standardProfileId: 'IS_18591_2024',
      revision: 1,
      currentStage: 7,
      status: 'SUBMITTED',
      reviewerName: 'Dr. Kavita Rao',
      approverName: 'Priya Sharma',
      inputData: st6Input,
      overrides: [],
    },
    {
      designCode: 'SWS-DEMO-0007',
      name: 'Dausa Basal-Reinforced Embankment',
      designType: 'STRUCTURE',
      siteId: 'LOC-DME-DAUSA',
      standardProfileId: 'IS_18591_2024',
      revision: 1,
      currentStage: 7,
      status: 'ENGINEERING_REVIEW_REQUIRED',
      reviewerName: 'NHAI Independent Checker',
      approverName: 'Corridor Director',
      inputData: st7Input,
      overrides: [],
    },
    {
      designCode: 'SWQ-DEMO-0001',
      name: 'Khalapur Service Road Pavement (10 msa)',
      designType: 'QUICK_PAVEMENT',
      siteId: 'LOC-MPE-KHALAPUR',
      standardProfileId: 'IRC_37',
      revision: 1,
      currentStage: 1,
      status: 'APPROVED',
      reviewerName: 'Dr. Kavita Rao',
      approverName: 'Priya Sharma',
      inputData: qd1Input,
      overrides: [],
    },
    {
      designCode: 'SWQ-DEMO-0002',
      name: 'Bharuch Toll Plaza Approach Pavement',
      designType: 'QUICK_PAVEMENT',
      siteId: 'LOC-NH48-BHARUCH',
      standardProfileId: 'AASHTO_PAVEMENT',
      revision: 1,
      currentStage: 1,
      status: 'UNDER_REVIEW',
      reviewerName: 'Dr. Kavita Rao',
      approverName: 'Priya Sharma',
      inputData: qd2Input,
      overrides: [],
    },
    {
      designCode: 'SWQ-DEMO-0003',
      name: 'Dausa Feeder Rural Corridor',
      designType: 'QUICK_PAVEMENT',
      siteId: 'LOC-DME-DAUSA',
      standardProfileId: 'RURAL_ROAD',
      revision: 1,
      currentStage: 1,
      status: 'DRAFT',
      reviewerName: 'NHAI Independent Checker',
      approverName: 'Corridor Director',
      inputData: qd3Input,
      overrides: [],
    },
  ];

  let designsSeeded = 0;
  for (const spec of designSpecs) {
    const existing = await SmartWallDesign.findOne({ where: { designCode: spec.designCode }, paranoid: false });
    if (existing) continue;

    const site = siteMap[spec.siteId];
    const profile = spec.designType === 'QUICK_PAVEMENT'
      ? PAVEMENT_STANDARD_PROFILES[spec.standardProfileId]
      : STRUCTURE_STANDARD_PROFILES[spec.standardProfileId];

    const calcResult = spec.designType === 'QUICK_PAVEMENT'
      ? calculatePavement(spec.inputData, profile.id, ENGINE_VERSION)
      : calculateStructure(spec.inputData, profile.id, catalogue, ENGINE_VERSION);

    const inputHash = computeInputHash(spec.inputData, profile.id, profile.edition, ENGINE_VERSION);
    const workflowHistory = [
      {
        id: `${Date.now()}-status`,
        timestamp: nowIso,
        actorId: createdBy,
        actorName: 'Seed Script',
        actorRole: 'SUPER_ADMIN',
        action: `SEEDED_${spec.status}`,
        revision: spec.revision,
        standardProfileId: profile.id,
        reason: 'Demo dataset populated from Techfab SmartWall specification',
      },
    ];

    const created = await SmartWallDesign.create({
      designCode: spec.designCode,
      name: spec.name,
      designType: spec.designType,
      organizationId: site.organizationId,
      projectId: site.projectId,
      siteId: site.siteId,
      sectionCode: spec.inputData.identification?.sectionCode || null,
      chainage: spec.inputData.identification?.chainage || null,
      structureType: spec.inputData.identification?.structureType || (spec.designType === 'QUICK_PAVEMENT' ? 'Flexible Pavement' : null),
      standardProfileId: profile.id,
      standardEdition: profile.edition,
      revision: spec.revision,
      currentStage: spec.currentStage,
      status: spec.status,
      createdBy,
      updatedBy: createdBy,
      reviewerName: spec.reviewerName,
      approverName: spec.approverName,
      inputData: spec.inputData,
      calculationResult: calcResult,
      overrides: spec.overrides,
      workflowHistory,
      metadata: {
        engineVersion: ENGINE_VERSION,
        catalogueVersion: CATALOGUE_VERSION,
        normativeStatus: profile.normativeStatus,
        overallStatus: calcResult.overallStatus,
        warnings: calcResult.warnings || [],
        missingEvidence: calcResult.missingEvidence || [],
        isSeededDemo: true,
      },
      lastCalculatedAt: new Date(),
      inputHash,
    });

    await SmartWallRevision.create({
      designId: created.id,
      revision: spec.revision,
      eventType: spec.status === 'APPROVED' ? 'APPROVED' : 'CALCULATION_RUN',
      reason: `Seeded ${profile.name} calculation snapshot`,
      standardProfileId: profile.id,
      standardEdition: profile.edition,
      engineVersion: ENGINE_VERSION,
      inputHash,
      inputData: spec.inputData,
      calculationResult: calcResult,
      overrides: spec.overrides,
      metadata: created.metadata,
      createdBy,
      createdByName: 'Seed Script',
    });

    designsSeeded++;
  }

  // Link any existing draft design missing projectId/siteId (e.g., initial manual browser test)
  const firstSite = siteMap['LOC-MPE-KHALAPUR'];
  if (firstSite) {
    await SmartWallDesign.update(
      { organizationId: firstSite.organizationId, projectId: firstSite.projectId, siteId: firstSite.siteId },
      { where: { designCode: 'SWS-2026-0001-8DH', projectId: null } }
    ).catch(() => {});
  }

  return {
    organizations: orgDefs.length,
    projects: projDefs.length,
    sites: siteDefs.length,
    zones: zoneDefs.length,
    devices: deviceDefs.length,
    demoUsers: demoUsers.length,
    catalogueProducts: allProducts.length,
    designsSeeded,
  };
}
