import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Op } from 'sequelize';
import {
  SmartWallCadModel,
  Organization,
  Project,
  Site,
  SmartWallDesign,
} from '../../models/index.js';
import { HttpError } from './smartwall.service.js';
import { parseCadBuffer } from './smartwallCad.parser.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CAD_UPLOADS_DIR = path.resolve(__dirname, '..', '..', '..', 'uploads', 'cad_files');

export const MAX_CAD_BYTES = 50 * 1024 * 1024; // 50 MB limit for DWG/DXF CAD files

export async function ensureSmartWallCadTables() {
  try {
    if (!fs.existsSync(CAD_UPLOADS_DIR)) {
      fs.mkdirSync(CAD_UPLOADS_DIR, { recursive: true });
    }
    await SmartWallCadModel.sync();
    // Ensure new geolocation columns exist on previously created smartwall_cad_models tables
    await SmartWallCadModel.sequelize.query(`
      ALTER TABLE smartwall_cad_models
      ADD COLUMN IF NOT EXISTS "latitude" DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS "longitude" DOUBLE PRECISION,
      ADD COLUMN IF NOT EXISTS "bearingDeg" DOUBLE PRECISION DEFAULT 0;
    `).catch(() => {});
    return true;
  } catch (err) {
    console.warn('[SmartWall CAD Table Sync Notice]', err.message);
    return false;
  }
}

function buildTenantScopeWhere(user, filters = {}) {
  const where = {};
  if (user && user.role !== 'SUPER_ADMIN') {
    if (user.organizationId) where.organizationId = Number(user.organizationId);
    if (user.projectId) where.projectId = Number(user.projectId);
    if (user.siteId) where.siteId = String(user.siteId);
  } else {
    if (filters.organizationId) where.organizationId = Number(filters.organizationId);
    if (filters.projectId) where.projectId = Number(filters.projectId);
    if (filters.siteId) where.siteId = String(filters.siteId);
  }
  if (filters.designId) where.designId = Number(filters.designId);
  if (filters.fileFormat) where.fileFormat = String(filters.fileFormat).toUpperCase();
  if (filters.search) {
    const q = `%${String(filters.search).trim()}%`;
    where[Op.or] = [
      { name: { [Op.iLike]: q } },
      { cadCode: { [Op.iLike]: q } },
      { originalFileName: { [Op.iLike]: q } },
    ];
  }
  return where;
}

function sanitizeCadFileName(rawName = 'drawing.dwg') {
  const decoded = decodeURIComponent(String(rawName || 'drawing.dwg'));
  const base = path.basename(decoded).replace(/[^a-zA-Z0-9._\-+@() ]+/g, '_').trim();
  const ext = path.extname(base).toLowerCase();
  if (ext !== '.dwg' && ext !== '.dxf') {
    return `${base || 'drawing'}.dwg`;
  }
  return base || 'drawing.dwg';
}

async function nextCadCode() {
  const year = new Date().getFullYear();
  const count = await SmartWallCadModel.count({ paranoid: false }).catch(() => Math.floor(Math.random() * 9000));
  const seq = String(count + 1).padStart(4, '0');
  const rnd = Math.floor(10 + Math.random() * 89);
  return `CAD-${year}-${seq}-${rnd}`;
}

export async function listCadModels(user, filters = {}) {
  const where = buildTenantScopeWhere(user, filters);
  const models = await SmartWallCadModel.findAll({
    where,
    attributes: {
      exclude: ['parsedGeometry', 'previewSvg'],
    },
    include: [
      { model: Organization, attributes: ['id', 'name'], required: false },
      { model: Project, attributes: ['id', 'name'], required: false },
      { model: Site, attributes: ['siteId', 'name'], required: false },
      { model: SmartWallDesign, attributes: ['id', 'designCode', 'name'], required: false },
    ],
    order: [['updatedAt', 'DESC']],
    limit: Math.min(Number(filters.limit) || 100, 200),
  });
  return models;
}

export async function getCadModelById(id, user) {
  const item = await SmartWallCadModel.findByPk(Number(id), {
    include: [
      { model: Organization, attributes: ['id', 'name'], required: false },
      { model: Project, attributes: ['id', 'name'], required: false },
      { model: Site, attributes: ['siteId', 'name'], required: false },
      { model: SmartWallDesign, attributes: ['id', 'designCode', 'name', 'structureType'], required: false },
    ],
  });
  if (!item) {
    throw new HttpError(404, 'Not Found', 'CAD model not found');
  }
  if (user && user.role !== 'SUPER_ADMIN' && user.organizationId && item.organizationId && Number(item.organizationId) !== Number(user.organizationId)) {
    throw new HttpError(403, 'Forbidden', 'Cross-tenant access denied');
  }
  return item;
}

export async function uploadAndParseCadModel({ fileBuffer, fileName, query = {}, user }) {
  if (!Buffer.isBuffer(fileBuffer) || fileBuffer.length === 0) {
    throw new HttpError(400, 'Bad Request', 'Uploaded CAD file buffer is empty');
  }
  if (fileBuffer.length > MAX_CAD_BYTES) {
    throw new HttpError(400, 'Bad Request', `CAD file exceeds maximum size of ${MAX_CAD_BYTES / (1024 * 1024)} MB`);
  }

  const safeOriginal = sanitizeCadFileName(fileName);
  const ext = path.extname(safeOriginal).toLowerCase() || '.dwg';
  if (ext !== '.dwg' && ext !== '.dxf') {
    throw new HttpError(400, 'Bad Request', 'Only .dwg and .dxf CAD files are supported');
  }

  if (!fs.existsSync(CAD_UPLOADS_DIR)) {
    fs.mkdirSync(CAD_UPLOADS_DIR, { recursive: true });
  }

  const storedFileName = `cad_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
  const storagePath = path.join(CAD_UPLOADS_DIR, storedFileName);
  const fileUrl = `/uploads/cad_files/${storedFileName}`;

  fs.writeFileSync(storagePath, fileBuffer);

  let parsed = null;
  let status = 'PARSED';
  let parseError = null;
  try {
    parsed = await parseCadBuffer(fileBuffer, safeOriginal);
  } catch (err) {
    status = 'FAILED';
    parseError = err?.message || 'CAD parse failed';
    console.error('[SmartWall CAD Parse Error]', err);
  }

  const displayName = String(query.name || '').trim() || safeOriginal.replace(/\.(dwg|dxf)$/i, '');
  const orgId = user && user.role !== 'SUPER_ADMIN'
    ? (user.organizationId ? Number(user.organizationId) : null)
    : (query.organizationId ? Number(query.organizationId) : null);
  const projId = query.projectId ? Number(query.projectId) : null;
  const siteId = query.siteId ? String(query.siteId).trim() : null;
  const designId = query.designId ? Number(query.designId) : null;
  const latNum = query.latitude !== undefined && query.latitude !== '' ? parseFloat(query.latitude) : NaN;
  const lngNum = query.longitude !== undefined && query.longitude !== '' ? parseFloat(query.longitude) : NaN;
  const brgNum = query.bearingDeg !== undefined && query.bearingDeg !== '' ? parseFloat(query.bearingDeg) : 0;

  const cadCode = await nextCadCode();
  const created = await SmartWallCadModel.create({
    cadCode,
    name: displayName,
    organizationId: orgId,
    projectId: projId,
    siteId,
    designId,
    latitude: Number.isFinite(latNum) ? latNum : null,
    longitude: Number.isFinite(lngNum) ? lngNum : null,
    bearingDeg: Number.isFinite(brgNum) ? brgNum : 0,
    originalFileName: safeOriginal,
    fileFormat: parsed?.fileFormat || (ext === '.dxf' ? 'DXF' : 'DWG'),
    dwgVersion: parsed?.dwgVersion || null,
    fileSizeBytes: fileBuffer.length,
    fileUrl,
    storagePath,
    unitCode: parsed?.unitCode || 'm',
    unitScale: parsed?.unitScale || 1.0,
    projectionMode: query.projectionMode || parsed?.projectionMode || 'ELEVATION_WALL',
    layerCount: parsed?.layerCount || 0,
    entityCount: parsed?.entityCount || 0,
    layers: parsed?.layers || [],
    bounds: parsed?.bounds || {},
    parsedGeometry: parsed?.parsedGeometry || {},
    previewSvg: parsed?.previewSvg || null,
    extractedParams: parsed?.extractedParams || {},
    metadata: parsed?.metadata || {},
    status,
    parseError,
    createdBy: user?.id ? Number(user.id) : null,
    updatedBy: user?.id ? Number(user.id) : null,
  });

  return await getCadModelById(created.id, user);
}

export async function reparseCadModelById(id, user) {
  const existing = await getCadModelById(id, user);
  const filePath = existing.storagePath || path.join(CAD_UPLOADS_DIR, path.basename(existing.fileUrl || ''));
  if (!filePath || !fs.existsSync(filePath)) {
    throw new HttpError(404, 'Not Found', 'Stored CAD binary file is missing on server');
  }
  const buffer = fs.readFileSync(filePath);
  const parsed = await parseCadBuffer(buffer, existing.originalFileName);

  await existing.update({
    fileFormat: parsed.fileFormat,
    dwgVersion: parsed.dwgVersion,
    unitCode: parsed.unitCode,
    unitScale: parsed.unitScale,
    projectionMode: parsed.projectionMode,
    layerCount: parsed.layerCount,
    entityCount: parsed.entityCount,
    layers: parsed.layers,
    bounds: parsed.bounds,
    parsedGeometry: parsed.parsedGeometry,
    previewSvg: parsed.previewSvg,
    extractedParams: parsed.extractedParams,
    metadata: parsed.metadata,
    status: 'PARSED',
    parseError: null,
    updatedBy: user?.id ? Number(user.id) : null,
  });

  return await getCadModelById(existing.id, user);
}

export async function updateCadModelMeta(id, body, user) {
  const existing = await getCadModelById(id, user);
  const patch = {};
  if (body?.name !== undefined) patch.name = String(body.name).trim() || existing.name;
  if (body?.projectionMode !== undefined) patch.projectionMode = String(body.projectionMode);
  if (body?.organizationId !== undefined && user?.role === 'SUPER_ADMIN') {
    patch.organizationId = body.organizationId ? Number(body.organizationId) : null;
  }
  if (body?.projectId !== undefined) patch.projectId = body.projectId ? Number(body.projectId) : null;
  if (body?.siteId !== undefined) patch.siteId = body.siteId ? String(body.siteId) : null;
  if (body?.designId !== undefined) patch.designId = body.designId ? Number(body.designId) : null;
  if (body?.latitude !== undefined) {
    const v = parseFloat(body.latitude);
    patch.latitude = Number.isFinite(v) ? v : null;
  }
  if (body?.longitude !== undefined) {
    const v = parseFloat(body.longitude);
    patch.longitude = Number.isFinite(v) ? v : null;
  }
  if (body?.bearingDeg !== undefined) {
    const v = parseFloat(body.bearingDeg);
    patch.bearingDeg = Number.isFinite(v) ? v : 0;
  }
  patch.updatedBy = user?.id ? Number(user.id) : null;

  await existing.update(patch);
  return await getCadModelById(existing.id, user);
}

export async function deleteCadModelById(id, user) {
  const existing = await getCadModelById(id, user);
  const filePath = existing.storagePath || path.join(CAD_UPLOADS_DIR, path.basename(existing.fileUrl || ''));
  await existing.destroy();
  if (filePath && fs.existsSync(filePath)) {
    fs.unlink(filePath, () => {});
  }
  return true;
}
