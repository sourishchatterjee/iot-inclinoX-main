import { Op } from 'sequelize';
import {
  SmartWallDesign,
  SmartWallRevision,
  SmartWallReinforcementCatalogue,
  Organization,
  Project,
  Site,
} from '../../models/index.js';
import {
  ENGINE_VERSION,
  CATALOGUE_VERSION,
  STRUCTURE_STANDARD_PROFILES,
  PAVEMENT_STANDARD_PROFILES,
  IS_SEISMIC_ZONES,
  FACING_SYSTEMS,
  STRUCTURE_TYPES,
  STRUCTURE_TYPE_CATALOG,
  PROVENANCE_OPTIONS,
  DEFAULT_CATALOGUE_PRODUCTS,
  DEFAULT_PAVEMENT_GEOSYNTHETICS,
  buildDefaultStructureInput,
  buildDefaultQuickDesignInput,
} from './smartwall.constants.js';
import {
  computeInputHash,
  calculateStructure,
  autoSizeStructureLayers,
  calculatePavement,
} from './smartwall.engine.js';

export class HttpError extends Error {
  constructor(statusCode, error, message) {
    super(message);
    this.statusCode = statusCode;
    this.error = error;
  }
}

export async function ensureSmartWallTables() {
  try {
    await SmartWallDesign.sync();
    await SmartWallRevision.sync();
    await SmartWallReinforcementCatalogue.sync();

    // Idempotent catalogue seed
    const allDefaults = [...DEFAULT_CATALOGUE_PRODUCTS, ...DEFAULT_PAVEMENT_GEOSYNTHETICS];
    for (const item of allDefaults) {
      await SmartWallReinforcementCatalogue.findOrCreate({
        where: { productCode: item.productCode },
        defaults: item,
      }).catch(() => {});
    }
    return true;
  } catch (err) {
    console.warn('[SmartWall Table Sync Notice]', err.message);
    return false;
  }
}

const HIERARCHY_INCLUDES = [
  { model: Organization, attributes: ['id', 'name', 'code'], required: false },
  { model: Project, attributes: ['id', 'name', 'code', 'organizationId'], required: false },
  { model: Site, attributes: ['id', 'siteId', 'name', 'code', 'location', 'projectId', 'organizationId'], required: false },
];

function getProfile(designType, standardProfileId) {
  if (designType === 'QUICK_PAVEMENT') {
    return PAVEMENT_STANDARD_PROFILES[standardProfileId] || PAVEMENT_STANDARD_PROFILES.IRC_37;
  }
  return STRUCTURE_STANDARD_PROFILES[standardProfileId] || STRUCTURE_STANDARD_PROFILES.IS_18591_2024;
}

function buildTenantWhere(user, query = {}) {
  const where = {};
  if (user?.role !== 'SUPER_ADMIN') {
    if (user?.organizationId) {
      where.organizationId = user.organizationId;
    } else {
      return null; // No org assigned -> empty set
    }
    if (user?.projectId && (user.role === 'PROJECT_ADMIN' || user.role === 'PROJECT_MANAGER')) {
      where.projectId = user.projectId;
    }
    if (user?.siteId && (user.role === 'SITE_ADMIN' || user.role === 'SITE_USER')) {
      where.siteId = user.siteId;
    }
  } else if (query.organizationId) {
    where.organizationId = Number(query.organizationId);
  }

  if (query.projectId) where.projectId = Number(query.projectId);
  if (query.siteId) where.siteId = String(query.siteId).trim();
  if (query.designType) where.designType = String(query.designType).toUpperCase();
  if (query.status) where.status = String(query.status).toUpperCase();
  if (query.standardProfileId) where.standardProfileId = String(query.standardProfileId);

  if (query.search && String(query.search).trim()) {
    const q = `%${String(query.search).trim()}%`;
    where[Op.or] = [
      { name: { [Op.iLike]: q } },
      { designCode: { [Op.iLike]: q } },
      { sectionCode: { [Op.iLike]: q } },
      { structureType: { [Op.iLike]: q } },
      { siteId: { [Op.iLike]: q } },
    ];
  }
  return where;
}

function assertTenantReadAccess(design, user) {
  if (!design) throw new HttpError(404, 'Not Found', 'SmartWall design not found.');
  if (user?.role === 'SUPER_ADMIN') return;
  if (Number(design.organizationId) !== Number(user?.organizationId)) {
    throw new HttpError(403, 'Forbidden', 'Access denied to design in another organization.');
  }
}

function appendAudit(history, actor, action, details = {}) {
  const arr = Array.isArray(history) ? [...history] : [];
  arr.unshift({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    actorId: actor?.id || null,
    actorName: actor?.fullName || actor?.username || actor?.email || 'System',
    actorRole: actor?.role || 'USER',
    action,
    ...details,
  });
  return arr.slice(0, 200);
}

async function generateDesignCode(designType) {
  const prefix = designType === 'QUICK_PAVEMENT' ? 'SWQ' : 'SWS';
  const year = new Date().getFullYear();
  const count = await SmartWallDesign.count({ paranoid: false }).catch(() => 0);
  const seq = String(count + 1).padStart(4, '0');
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `${prefix}-${year}-${seq}-${suffix}`;
}

export async function getStandardsMetadata() {
  return {
    engineVersion: ENGINE_VERSION,
    catalogueVersion: CATALOGUE_VERSION,
    structureStandards: Object.values(STRUCTURE_STANDARD_PROFILES),
    pavementStandards: Object.values(PAVEMENT_STANDARD_PROFILES),
    seismicZones: IS_SEISMIC_ZONES,
    facingSystems: FACING_SYSTEMS,
    structureTypes: STRUCTURE_TYPES,
    structureTypeCatalog: STRUCTURE_TYPE_CATALOG,
    provenanceOptions: PROVENANCE_OPTIONS,
  };
}

export async function getCatalogueProducts(category = null) {
  const where = { isActive: true };
  if (category) where.category = String(category).toUpperCase();
  const rows = await SmartWallReinforcementCatalogue.findAll({
    where,
    order: [['id', 'ASC']],
  });
  return rows;
}

export async function listDesigns(user, query = {}) {
  const where = buildTenantWhere(user, query);
  if (where === null) return [];
  const rows = await SmartWallDesign.findAll({
    where,
    include: HIERARCHY_INCLUDES,
    order: [['updatedAt', 'DESC']],
  });
  return rows;
}

export async function getDesignById(id, user) {
  const design = await SmartWallDesign.findByPk(id, {
    include: [
      ...HIERARCHY_INCLUDES,
      {
        model: SmartWallRevision,
        as: 'revisions',
        required: false,
      },
    ],
    order: [[{ model: SmartWallRevision, as: 'revisions' }, 'revision', 'DESC']],
  });
  assertTenantReadAccess(design, user);
  return design;
}

export async function createDesign(body, user) {
  const designType = body.designType === 'QUICK_PAVEMENT' ? 'QUICK_PAVEMENT' : 'STRUCTURE';
  const defaultStandard = designType === 'QUICK_PAVEMENT' ? 'IRC_37' : 'IS_18591_2024';
  const standardProfileId = body.standardProfileId || defaultStandard;
  const profile = getProfile(designType, standardProfileId);

  const organizationId = user?.role === 'ORG_ADMIN'
    ? user.organizationId
    : (body.organizationId ? Number(body.organizationId) : user?.organizationId || null);

  const projectId = body.projectId ? Number(body.projectId) : null;
  const siteId = body.siteId ? String(body.siteId).trim() : null;

  const inputData = body.inputData && Object.keys(body.inputData).length > 0
    ? body.inputData
    : (designType === 'QUICK_PAVEMENT'
      ? buildDefaultQuickDesignInput(profile.id)
      : buildDefaultStructureInput(profile.id));

  const catalogue = await getCatalogueProducts().catch(() => []);
  const calcResult = designType === 'QUICK_PAVEMENT'
    ? calculatePavement(inputData, profile.id, ENGINE_VERSION)
    : calculateStructure(inputData, profile.id, catalogue, ENGINE_VERSION);

  const inputHash = computeInputHash(inputData, profile.id, profile.edition, ENGINE_VERSION);
  const designCode = await generateDesignCode(designType);
  const now = new Date();

  const history = appendAudit([], user, 'CREATED', {
    standardProfileId: profile.id,
    standardEdition: profile.edition,
    designType,
    revision: 1,
    reason: 'Initial design created',
  });

  const created = await SmartWallDesign.create({
    designCode,
    name: String(body.name || `${designType === 'QUICK_PAVEMENT' ? 'Quick Pavement' : 'SmartWall'} Design`).trim(),
    designType,
    organizationId,
    projectId,
    siteId,
    sectionCode: body.sectionCode || inputData?.identification?.sectionCode || null,
    chainage: body.chainage || inputData?.identification?.chainage || null,
    structureType: body.structureType || inputData?.identification?.structureType || null,
    standardProfileId: profile.id,
    standardEdition: body.standardEdition || profile.edition,
    revision: 1,
    currentStage: Number(body.currentStage) || 1,
    status: 'DRAFT',
    createdBy: user?.id || null,
    updatedBy: user?.id || null,
    reviewerId: body.reviewerId ? Number(body.reviewerId) : null,
    approverId: body.approverId ? Number(body.approverId) : null,
    reviewerName: body.reviewerName || null,
    approverName: body.approverName || null,
    inputData,
    calculationResult: calcResult,
    overrides: Array.isArray(body.overrides) ? body.overrides : [],
    workflowHistory: history,
    metadata: {
      engineVersion: ENGINE_VERSION,
      catalogueVersion: CATALOGUE_VERSION,
      normativeStatus: profile.normativeStatus,
      warnings: calcResult.warnings || [],
      missingEvidence: calcResult.missingEvidence || [],
    },
    lastCalculatedAt: now,
    inputHash,
  });

  await SmartWallRevision.create({
    designId: created.id,
    revision: 1,
    eventType: 'CREATED',
    reason: 'Initial draft snapshot',
    standardProfileId: profile.id,
    standardEdition: created.standardEdition,
    engineVersion: ENGINE_VERSION,
    inputHash,
    inputData,
    calculationResult: calcResult,
    overrides: created.overrides,
    metadata: created.metadata,
    createdBy: user?.id || null,
    createdByName: user?.fullName || user?.username || 'User',
  });

  return getDesignById(created.id, user);
}

export async function updateDesign(id, body, user) {
  const design = await SmartWallDesign.findByPk(id);
  assertTenantReadAccess(design, user);

  const nextStandardId = body.standardProfileId || design.standardProfileId;
  const standardChanged = nextStandardId !== design.standardProfileId;
  const profile = getProfile(design.designType, nextStandardId);
  const nextEdition = body.standardEdition || (standardChanged ? profile.edition : design.standardEdition);

  const shouldBumpRevision = standardChanged || ['APPROVED', 'SUBMITTED', 'UNDER_REVIEW'].includes(design.status);
  const nextRevision = shouldBumpRevision ? design.revision + 1 : design.revision;

  const nextInputData = body.inputData !== undefined ? body.inputData : design.inputData;
  const nextOverrides = body.overrides !== undefined ? body.overrides : design.overrides;
  const inputHash = computeInputHash(nextInputData, profile.id, nextEdition, ENGINE_VERSION);

  let auditAction = 'DRAFT_SAVED';
  let auditReason = body.reason || 'Draft autosaved';
  let nextStatus = design.status;

  if (standardChanged) {
    auditAction = 'STANDARD_CHANGED';
    auditReason = `Standard switched from ${design.standardProfileId} to ${profile.id} (new independent revision R${nextRevision})`;
    nextStatus = 'DRAFT';
  } else if (shouldBumpRevision && body.inputData !== undefined) {
    auditAction = 'REVISION_CREATED';
    auditReason = `Edited after ${design.status} — created revision R${nextRevision}`;
    nextStatus = 'DRAFT';
  }

  const updateFields = {
    updatedBy: user?.id || null,
    standardProfileId: profile.id,
    standardEdition: nextEdition,
    revision: nextRevision,
    status: nextStatus,
    inputData: nextInputData,
    overrides: nextOverrides,
    inputHash,
    workflowHistory: appendAudit(design.workflowHistory, user, auditAction, {
      revision: nextRevision,
      standardProfileId: profile.id,
      reason: auditReason,
    }),
  };

  if (body.name !== undefined) updateFields.name = String(body.name).trim() || design.name;
  if (body.organizationId !== undefined && user?.role === 'SUPER_ADMIN') {
    updateFields.organizationId = body.organizationId ? Number(body.organizationId) : null;
  }
  if (body.projectId !== undefined) updateFields.projectId = body.projectId ? Number(body.projectId) : null;
  if (body.siteId !== undefined) updateFields.siteId = body.siteId ? String(body.siteId).trim() : null;
  if (body.sectionCode !== undefined) updateFields.sectionCode = body.sectionCode || null;
  if (body.chainage !== undefined) updateFields.chainage = body.chainage || null;
  if (body.structureType !== undefined) updateFields.structureType = body.structureType || null;
  if (body.currentStage !== undefined) updateFields.currentStage = Math.min(8, Math.max(1, Number(body.currentStage) || 1));
  if (body.reviewerId !== undefined) updateFields.reviewerId = body.reviewerId ? Number(body.reviewerId) : null;
  if (body.approverId !== undefined) updateFields.approverId = body.approverId ? Number(body.approverId) : null;
  if (body.reviewerName !== undefined) updateFields.reviewerName = body.reviewerName || null;
  if (body.approverName !== undefined) updateFields.approverName = body.approverName || null;

  await design.update(updateFields);

  if (shouldBumpRevision) {
    await SmartWallRevision.create({
      designId: design.id,
      revision: nextRevision,
      eventType: standardChanged ? 'STANDARD_CHANGED' : 'REVISION_CREATED',
      reason: auditReason,
      standardProfileId: profile.id,
      standardEdition: nextEdition,
      engineVersion: ENGINE_VERSION,
      inputHash,
      inputData: nextInputData,
      calculationResult: design.calculationResult,
      overrides: nextOverrides,
      metadata: design.metadata,
      createdBy: user?.id || null,
      createdByName: user?.fullName || user?.username || 'User',
    });
  }

  return getDesignById(design.id, user);
}

export async function runDesignCalculation(id, body, user) {
  const design = await SmartWallDesign.findByPk(id);
  assertTenantReadAccess(design, user);

  const inputSnapshot = body?.inputData || design.inputData || {};
  const standardProfileId = body?.standardProfileId || design.standardProfileId;
  const profile = getProfile(design.designType, standardProfileId);
  const standardChanged = standardProfileId !== design.standardProfileId;

  const catalogue = await getCatalogueProducts().catch(() => []);
  const calcResult = design.designType === 'QUICK_PAVEMENT'
    ? calculatePavement(inputSnapshot, profile.id, ENGINE_VERSION)
    : calculateStructure(inputSnapshot, profile.id, catalogue, ENGINE_VERSION);

  const nextRevision = standardChanged ? design.revision + 1 : design.revision;
  const inputHash = computeInputHash(inputSnapshot, profile.id, profile.edition, ENGINE_VERSION);
  const now = new Date();

  const nextStatus = design.status === 'APPROVED' && !standardChanged
    ? design.status
    : (calcResult.overallStatus === 'FAIL' ? 'DRAFT' : (design.status === 'DRAFT' ? 'DRAFT' : design.status));

  await design.update({
    standardProfileId: profile.id,
    standardEdition: profile.edition,
    revision: nextRevision,
    status: nextStatus,
    inputData: inputSnapshot,
    calculationResult: calcResult,
    overrides: body?.overrides !== undefined ? body.overrides : design.overrides,
    lastCalculatedAt: now,
    inputHash,
    updatedBy: user?.id || null,
    metadata: {
      engineVersion: ENGINE_VERSION,
      catalogueVersion: CATALOGUE_VERSION,
      normativeStatus: profile.normativeStatus,
      overallStatus: calcResult.overallStatus,
      warnings: calcResult.warnings || [],
      missingEvidence: calcResult.missingEvidence || [],
    },
    workflowHistory: appendAudit(design.workflowHistory, user, 'CALCULATION_RUN', {
      revision: nextRevision,
      standardProfileId: profile.id,
      overallStatus: calcResult.overallStatus,
      inputHash: inputHash.slice(0, 12),
      reason: standardChanged ? 'Recalculated under new standard profile' : 'Server-side calculation executed',
    }),
  });

  await SmartWallRevision.create({
    designId: design.id,
    revision: nextRevision,
    eventType: 'CALCULATION_RUN',
    reason: body?.reason || `Calculated with ${profile.name} (${ENGINE_VERSION})`,
    standardProfileId: profile.id,
    standardEdition: profile.edition,
    engineVersion: ENGINE_VERSION,
    inputHash,
    inputData: inputSnapshot,
    calculationResult: calcResult,
    overrides: design.overrides,
    metadata: design.metadata,
    createdBy: user?.id || null,
    createdByName: user?.fullName || user?.username || 'User',
  });

  return {
    design: await getDesignById(design.id, user),
    calculationResult: calcResult,
  };
}

export async function runAutoSize(id, body, user) {
  const design = await SmartWallDesign.findByPk(id);
  assertTenantReadAccess(design, user);
  if (design.designType !== 'STRUCTURE') {
    throw new HttpError(400, 'Bad Request', 'Auto-Size applies only to Structure Design.');
  }

  const inputSnapshot = body?.inputData || design.inputData || {};
  const catalogue = await getCatalogueProducts().catch(() => []);
  const result = autoSizeStructureLayers(inputSnapshot, design.standardProfileId, catalogue);

  const nextInput = {
    ...inputSnapshot,
    sizing: {
      ...(inputSnapshot.sizing || {}),
      layers: result.layers,
    },
  };
  const calcResult = calculateStructure(nextInput, design.standardProfileId, catalogue, ENGINE_VERSION);
  const inputHash = computeInputHash(nextInput, design.standardProfileId, design.standardEdition, ENGINE_VERSION);

  await design.update({
    inputData: nextInput,
    calculationResult: calcResult,
    lastCalculatedAt: new Date(),
    inputHash,
    updatedBy: user?.id || null,
    workflowHistory: appendAudit(design.workflowHistory, user, 'AUTO_SIZE', {
      revision: design.revision,
      updatedCount: result.diffs.filter((d) => d.action === 'UPDATED').length,
      preservedLockedCount: result.diffs.filter((d) => d.action === 'PRESERVED_LOCKED').length,
    }),
  });

  return {
    design: await getDesignById(design.id, user),
    autoSizeDiffs: result.diffs,
    calculationResult: calcResult,
  };
}

export async function transitionDesignStatus(id, body, user) {
  const design = await SmartWallDesign.findByPk(id);
  assertTenantReadAccess(design, user);

  const action = String(body?.action || '').toUpperCase();
  const comment = body?.comment ? String(body.comment).trim() : '';
  const role = user?.role || 'VIEWER';

  const isPrivilegedReviewer = ['SUPER_ADMIN', 'ORG_ADMIN', 'PROJECT_ADMIN', 'PROJECT_MANAGER', 'SITE_ADMIN'].includes(role);
  let nextStatus = design.status;
  let eventType = action;

  if (action === 'SUBMIT') {
    nextStatus = design.calculationResult?.missingEvidence?.length > 0 ? 'ENGINEERING_REVIEW_REQUIRED' : 'SUBMITTED';
    eventType = 'SUBMITTED';
  } else if (action === 'START_REVIEW') {
    if (!isPrivilegedReviewer) throw new HttpError(403, 'Forbidden', 'Only Reviewer / Manager / Admin can start review.');
    nextStatus = 'UNDER_REVIEW';
    eventType = 'REVIEWED';
  } else if (action === 'APPROVE') {
    if (!isPrivilegedReviewer) throw new HttpError(403, 'Forbidden', 'Only authorized Approver / Admin can approve designs.');
    if (design.calculationResult?.overallStatus === 'FAIL') {
      throw new HttpError(400, 'Validation Failed', 'Cannot approve a design with failing checks.');
    }
    nextStatus = 'APPROVED';
    eventType = 'APPROVED';
  } else if (action === 'REJECT') {
    if (!isPrivilegedReviewer) throw new HttpError(403, 'Forbidden', 'Only Reviewer / Approver / Admin can reject designs.');
    nextStatus = 'REJECTED';
    eventType = 'REJECTED';
  } else if (action === 'REOPEN') {
    nextStatus = 'DRAFT';
    eventType = 'REOPENED';
  } else {
    throw new HttpError(400, 'Bad Request', `Unknown workflow action: ${action}`);
  }

  await design.update({
    status: nextStatus,
    updatedBy: user?.id || null,
    workflowHistory: appendAudit(design.workflowHistory, user, `WORKFLOW_${eventType}`, {
      fromStatus: design.status,
      toStatus: nextStatus,
      revision: design.revision,
      comment,
    }),
  });

  await SmartWallRevision.create({
    designId: design.id,
    revision: design.revision,
    eventType,
    reason: comment || `Transitioned ${design.status} -> ${nextStatus}`,
    standardProfileId: design.standardProfileId,
    standardEdition: design.standardEdition,
    engineVersion: ENGINE_VERSION,
    inputHash: design.inputHash,
    inputData: design.inputData,
    calculationResult: design.calculationResult,
    overrides: design.overrides,
    metadata: design.metadata,
    createdBy: user?.id || null,
    createdByName: user?.fullName || user?.username || 'User',
  });

  return getDesignById(design.id, user);
}

// Run independent side-by-side comparison across standards (NEVER mixes factors)
export async function compareStandardsForDesign(id, user) {
  const design = await SmartWallDesign.findByPk(id);
  assertTenantReadAccess(design, user);
  const catalogue = await getCatalogueProducts().catch(() => []);

  if (design.designType === 'QUICK_PAVEMENT') {
    return {
      designId: design.id,
      designType: design.designType,
      results: Object.keys(PAVEMENT_STANDARD_PROFILES).map((stdId) =>
        calculatePavement(design.inputData, stdId, ENGINE_VERSION)
      ),
    };
  }

  return {
    designId: design.id,
    designType: design.designType,
    results: Object.keys(STRUCTURE_STANDARD_PROFILES).map((stdId) =>
      calculateStructure(design.inputData, stdId, catalogue, ENGINE_VERSION)
    ),
  };
}

export async function previewCalculation(body) {
  const designType = body?.designType === 'QUICK_PAVEMENT' ? 'QUICK_PAVEMENT' : 'STRUCTURE';
  const inputData = body?.inputData || {};
  const standardProfileId = body?.standardProfileId || (designType === 'QUICK_PAVEMENT' ? 'IRC_37' : 'IS_18591_2024');
  if (designType === 'QUICK_PAVEMENT') {
    return calculatePavement(inputData, standardProfileId, ENGINE_VERSION);
  }
  const catalogue = await getCatalogueProducts().catch(() => []);
  return calculateStructure(inputData, standardProfileId, catalogue, ENGINE_VERSION);
}

export async function deleteDesign(id, user) {
  const design = await SmartWallDesign.findByPk(id);
  assertTenantReadAccess(design, user);
  await design.destroy();
  return true;
}

export async function listDesignRevisions(id, user) {
  const design = await SmartWallDesign.findByPk(id);
  assertTenantReadAccess(design, user);
  return SmartWallRevision.findAll({
    where: { designId: design.id },
    order: [['revision', 'DESC'], ['id', 'DESC']],
  });
}
