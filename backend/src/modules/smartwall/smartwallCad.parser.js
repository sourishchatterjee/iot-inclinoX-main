import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import DxfParser from 'dxf-parser';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '..', '..', '..');
const LIBREDWG_DIST = path.join(BACKEND_ROOT, 'node_modules', '@mlightcad', 'libredwg-web', 'dist', 'libredwg-web.js');
const LIBREDWG_WASM_DIR = path.join(BACKEND_ROOT, 'node_modules', '@mlightcad', 'libredwg-web', 'wasm') + path.sep;

let libreDwgPromise = null;

async function getLibreDwg() {
  if (!libreDwgPromise) {
    libreDwgPromise = (async () => {
      const mod = await import(pathToFileURL(LIBREDWG_DIST).href);
      const instance = await mod.LibreDwg.create(LIBREDWG_WASM_DIR.replace(/\\/g, '/'));
      return { instance, Dwg_File_Type: mod.Dwg_File_Type };
    })();
  }
  return libreDwgPromise;
}

// Standard AutoCAD ACI (1..255) fallback palette (subset + algorithmic tint)
const ACI_COLORS = {
  0: '#94a3b8',
  1: '#ef4444', // Red
  2: '#eab308', // Yellow
  3: '#22c55e', // Green
  4: '#06b6d4', // Cyan
  5: '#3b82f6', // Blue
  6: '#ec4899', // Magenta
  7: '#334155', // White/Black (slate for light CAD paper)
  8: '#64748b', // Dark gray
  9: '#cbd5e1', // Light gray
  30: '#f97316', // Orange
  32: '#d97706', // Amber / Coping brown
  40: '#f59e0b',
  145: '#0284c7',
  251: '#475569', // Precast panel dark slate
  252: '#64748b',
  253: '#94a3b8',
  254: '#cbd5e1',
  255: '#e2e8f0',
};

const DWG_VERSIONS = {
  AC1012: 'AC1012 (AutoCAD R13)',
  AC1014: 'AC1014 (AutoCAD R14)',
  AC1015: 'AC1015 (AutoCAD 2000)',
  AC1018: 'AC1018 (AutoCAD 2004)',
  AC1021: 'AC1021 (AutoCAD 2007)',
  AC1024: 'AC1024 (AutoCAD 2010)',
  AC1027: 'AC1027 (AutoCAD 2013)',
  AC1032: 'AC1032 (AutoCAD 2018+)',
};

const INSUNITS_MAP = {
  0: { code: 'm', scale: 1.0, label: 'Unitless (assumed m)' },
  1: { code: 'in', scale: 0.0254, label: 'Inches' },
  2: { code: 'ft', scale: 0.3048, label: 'Feet' },
  3: { code: 'mi', scale: 1609.344, label: 'Miles' },
  4: { code: 'm', scale: 1.0, label: 'Drawing Units (m)' }, // Often set to 4 on civil drawings drafted in meters
  5: { code: 'cm', scale: 0.01, label: 'Centimeters' },
  6: { code: 'm', scale: 1.0, label: 'Meters' },
  7: { code: 'km', scale: 1000.0, label: 'Kilometers' },
};

function aciToHex(colorIndex, trueColor) {
  if (Number.isFinite(trueColor) && trueColor > 0 && trueColor <= 0xffffff) {
    return `#${trueColor.toString(16).padStart(6, '0')}`;
  }
  const idx = Math.abs(Math.trunc(Number(colorIndex) || 0));
  if (ACI_COLORS[idx]) return ACI_COLORS[idx];
  if (idx > 9 && idx < 250) {
    const hue = ((idx * 17) % 360);
    return hslToHex(hue, 58, 46);
  }
  return '#475569';
}

function hslToHex(h, s, l) {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const c = (1 - Math.abs(2 * lNorm - 1)) * sNorm;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lNorm - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v) => Math.round((v + m) * 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function classifyLayer(layerName = '') {
  const n = String(layerName || '').trim().toLowerCase();
  if (/panel|fascia|facing|cladding|block_wall/.test(n)) {
    return { category: 'PANEL', isStructural: true, visibleByDefault: true, defaultColor: '#64748b' };
  }
  if (/coping|cap|parapet|crash/.test(n)) {
    return { category: 'COPING', isStructural: true, visibleByDefault: true, defaultColor: '#d97706' };
  }
  if (/^bol\b|leveling|footing|embed|foundation|base|pad/.test(n)) {
    return { category: 'FOUNDATION', isStructural: true, visibleByDefault: true, defaultColor: '#475569' };
  }
  if (/reinforc|strap|strip|geogrid|grid|connector|tie/.test(n)) {
    return { category: 'REINFORCEMENT', isStructural: true, visibleByDefault: true, defaultColor: '#0284c7' };
  }
  if (/culvert|drain|opening|box/.test(n)) {
    return { category: 'CULVERT', isStructural: true, visibleByDefault: true, defaultColor: '#0891b2' };
  }
  if (/conc|rcc|ceds_rcc|filling/.test(n)) {
    return { category: 'CONCRETE', isStructural: true, visibleByDefault: true, defaultColor: '#94a3b8' };
  }
  if (/t\.o\.w|tow|s\.r\.l|srl|frl|o\.g\.l|ogl|g\.l|ground|road|center/.test(n)) {
    return { category: 'PROFILE', isStructural: true, visibleByDefault: true, defaultColor: '#16a34a' };
  }
  if (/title|defpoints|viewport|dim|height|text|leader|ttext|hatch|^200$/.test(n)) {
    return { category: 'ANNOTATION', isStructural: false, visibleByDefault: false, defaultColor: '#94a3b8' };
  }
  if (/^0$/.test(n)) {
    return { category: 'GENERAL', isStructural: false, visibleByDefault: true, defaultColor: '#475569' };
  }
  return { category: 'STRUCTURE', isStructural: true, visibleByDefault: true, defaultColor: '#475569' };
}

function round3(n) {
  return Math.round((Number(n) || 0) * 1000) / 1000;
}

function stripMtextCodes(raw = '') {
  return String(raw || '')
    .replace(/\\P/gi, ' ')
    .replace(/\{\\[^;]*;/g, '')
    .replace(/[{}]/g, '')
    .replace(/\\[A-Za-z][0-9.-]*;?/g, '')
    .replace(/%%c/gi, 'Ø')
    .replace(/%%d/gi, '°')
    .replace(/%%p/gi, '±')
    .replace(/\s+/g, ' ')
    .trim();
}

function polygonArea2D(pts) {
  if (!Array.isArray(pts) || pts.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) * 0.5;
}

function ptsAreAlmostEqual(a, b, tol = 1e-4) {
  if (!a || !b) return false;
  return Math.hypot(a[0] - b[0], a[1] - b[1]) <= tol;
}

function cleanPoly2D(rawVertices, bulgeTol = 0) {
  const pts = [];
  for (const v of rawVertices || []) {
    const x = Number(v?.x);
    const y = Number(v?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const prev = pts[pts.length - 1];
    if (!prev || Math.hypot(x - prev[0], y - prev[1]) > 1e-5) {
      pts.push([x, y]);
    }
  }
  if (pts.length >= 2 && ptsAreAlmostEqual(pts[0], pts[pts.length - 1])) {
    pts.pop();
  }
  return pts;
}

function transformPoint2D(pt, tr) {
  const sx = (tr.scaleX ?? 1) * pt[0];
  const sy = (tr.scaleY ?? 1) * pt[1];
  const cos = Math.cos(tr.rotRad || 0);
  const sin = Math.sin(tr.rotRad || 0);
  return [
    sx * cos - sy * sin + (tr.tx || 0),
    sx * sin + sy * cos + (tr.ty || 0),
  ];
}

function transformPoint3D(x, y, z, tr) {
  const [px, py] = transformPoint2D([x, y], tr);
  const pz = (tr.scaleZ ?? 1) * (Number.isFinite(z) ? z : 0) + (tr.tz || 0);
  return [px, py, pz];
}

export function detectCadFormat(buffer, fileName = '') {
  const ext = path.extname(fileName || '').toLowerCase();
  const headerAscii = buffer.subarray(0, 64).toString('ascii');
  if (/^AC10\d{2}/.test(headerAscii) || ext === '.dwg') {
    const code = headerAscii.slice(0, 6);
    return {
      format: 'DWG',
      dwgVersion: DWG_VERSIONS[code] || (/^AC10/.test(code) ? code : 'Binary DWG'),
    };
  }
  return { format: 'DXF', dwgVersion: 'ASCII DXF' };
}

/**
 * Parses a CAD buffer (.dwg or .dxf) and produces normalized layers, bounds,
 * structural 3D-ready geometry, extracted wall parameters, and a 2D SVG preview.
 */
export async function parseCadBuffer(buffer, fileName = 'drawing.dwg') {
  const tStart = Date.now();
  const { format, dwgVersion } = detectCadFormat(buffer, fileName);

  let rawDb = null;
  let previewSvg = null;
  let unitMeta = INSUNITS_MAP[4];
  let entityCount = 0;
  let entityHistogram = {};

  if (format === 'DWG') {
    const { instance, Dwg_File_Type } = await getLibreDwg();
    const dwgPtr = instance.dwg_read_data(buffer, Dwg_File_Type.DWG);
    if (!dwgPtr) {
      throw new Error('Failed to decode DWG binary structure.');
    }
    try {
      rawDb = instance.convert(dwgPtr);
      try {
        const svg = instance.dwg_to_svg(rawDb);
        if (svg && typeof svg === 'string') {
          previewSvg = svg;
        }
      } catch (svgErr) {
        console.warn('[CAD Parser] dwg_to_svg skipped:', svgErr.message);
      }
    } finally {
      instance.dwg_free(dwgPtr);
    }
  } else {
    const text = buffer.toString('utf8');
    const parser = new DxfParser();
    const dxf = parser.parseSync(text);
    rawDb = convertDxfToUnifiedDb(dxf);
  }

  const insUnits = Number(rawDb?.header?.INSUNITS ?? 4);
  unitMeta = INSUNITS_MAP[insUnits] || INSUNITS_MAP[4];

  // Collect layer table info
  const layerMap = new Map();
  const tableLayers = rawDb?.tables?.LAYER?.entries || [];
  for (const l of tableLayers) {
    const lname = String(l?.name || '0').trim() || '0';
    const meta = classifyLayer(lname);
    const colorHex = aciToHex(l?.colorIndex, l?.color) || meta.defaultColor;
    layerMap.set(lname, {
      name: lname,
      color: l?.colorIndex === 7 || l?.colorIndex === 256 ? meta.defaultColor : colorHex,
      colorIndex: l?.colorIndex ?? 7,
      category: meta.category,
      isStructural: meta.isStructural,
      visibleByDefault: meta.visibleByDefault && !l?.off && !l?.frozen,
      off: Boolean(l?.off),
      frozen: Boolean(l?.frozen),
      entityCount: 0,
      closedCount: 0,
      lineCount: 0,
      textCount: 0,
      bounds: null,
    });
  }

  const ensureLayer = (name) => {
    const lname = String(name || '0').trim() || '0';
    if (!layerMap.has(lname)) {
      const meta = classifyLayer(lname);
      layerMap.set(lname, {
        name: lname,
        color: meta.defaultColor,
        colorIndex: 7,
        category: meta.category,
        isStructural: meta.isStructural,
        visibleByDefault: meta.visibleByDefault,
        off: false,
        frozen: false,
        entityCount: 0,
        closedCount: 0,
        lineCount: 0,
        textCount: 0,
        bounds: null,
      });
    }
    return layerMap.get(lname);
  };

  // Block dictionary for INSERT resolution
  const blockMap = new Map();
  const blockEntries = rawDb?.tables?.BLOCK_RECORD?.entries || [];
  let modelSpaceEntities = null;
  for (const b of blockEntries) {
    if (b?.name) {
      blockMap.set(b.name, b);
      if (b.name === '*Model_Space' && Array.isArray(b.entities)) {
        modelSpaceEntities = b.entities;
      }
    }
  }
  const sourceEntities = Array.isArray(modelSpaceEntities) && modelSpaceEntities.length > 0
    ? modelSpaceEntities
    : (Array.isArray(rawDb?.entities) ? rawDb.entities.filter((e) => e.type !== 'VIEWPORT') : []);

  // Flatten entities (expanding non-dimension INSERTs recursively)
  const flatItems = [];
  const expandEntities = (ents, tr, depth = 0, parentLayer = null) => {
    if (!Array.isArray(ents) || depth > 4) return;
    for (const ent of ents) {
      if (!ent || ent.type === 'VIEWPORT') continue;
      entityCount++;
      entityHistogram[ent.type || 'UNKNOWN'] = (entityHistogram[ent.type || 'UNKNOWN'] || 0) + 1;

      if (ent.type === 'INSERT' && ent.name && blockMap.has(ent.name)) {
        const blk = blockMap.get(ent.name);
        if (blk?.entities?.length) {
          const insPt = ent.insertionPoint || { x: 0, y: 0, z: 0 };
          const [tx, ty, tz] = transformPoint3D(insPt.x || 0, insPt.y || 0, insPt.z || 0, tr);
          const childTr = {
            tx,
            ty,
            tz,
            scaleX: (tr.scaleX ?? 1) * (ent.xScale || 1),
            scaleY: (tr.scaleY ?? 1) * (ent.yScale || 1),
            scaleZ: (tr.scaleZ ?? 1) * (ent.zScale || 1),
            rotRad: (tr.rotRad || 0) + ((ent.rotation || 0) * Math.PI) / 180,
          };
          expandEntities(blk.entities, childTr, depth + 1, ent.layer && ent.layer !== '0' ? ent.layer : parentLayer);
        }
        continue;
      }

      const layerName = (ent.layer && ent.layer !== '0' ? ent.layer : (parentLayer || ent.layer || '0'));
      flatItems.push({ ent, tr, layerName });
    }
  };

  expandEntities(sourceEntities, { tx: 0, ty: 0, tz: 0, scaleX: 1, scaleY: 1, scaleZ: 1, rotRad: 0 }, 0, null);

  // Extract raw world-space primitives + compute structural vs overall bounds
  const sBounds = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
  const fBounds = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };

  const expandBound = (b, x, y, z = 0) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    const pz = Number.isFinite(z) ? z : 0;
    if (x < b.minX) b.minX = x;
    if (x > b.maxX) b.maxX = x;
    if (y < b.minY) b.minY = y;
    if (y > b.maxY) b.maxY = y;
    if (pz < b.minZ) b.minZ = pz;
    if (pz > b.maxZ) b.maxZ = pz;
  };

  const rawExtrusions = [];
  const rawReinforcements = [];
  const rawPolylines = [];
  const rawCircles = [];
  const rawFaces = [];
  const rawTexts = [];

  for (const { ent, tr, layerName } of flatItems) {
    const layer = ensureLayer(layerName);
    layer.entityCount++;
    const colorHex = (ent.colorIndex && ent.colorIndex !== 256 && ent.colorIndex !== 7)
      ? aciToHex(ent.colorIndex, ent.color)
      : layer.color;

    const recordLayerPt = (x, y, z = 0) => {
      expandBound(fBounds, x, y, z);
      if (layer.isStructural) expandBound(sBounds, x, y, z);
      if (!layer.bounds) {
        layer.bounds = { minX: x, minY: y, maxX: x, maxY: y };
      } else {
        layer.bounds.minX = Math.min(layer.bounds.minX, x);
        layer.bounds.maxX = Math.max(layer.bounds.maxX, x);
        layer.bounds.minY = Math.min(layer.bounds.minY, y);
        layer.bounds.maxY = Math.max(layer.bounds.maxY, y);
      }
    };

    if (ent.type === 'LWPOLYLINE' || ent.type === 'POLYLINE') {
      const pts2d = cleanPoly2D(ent.vertices || []).map((p) => transformPoint2D(p, tr));
      if (pts2d.length < 2) continue;
      const elev = Number.isFinite(ent.elevation) ? ent.elevation : 0;
      const zVal = elev + (tr.tz || 0);
      const thick = Number.isFinite(ent.thickness) ? ent.thickness : 0;
      pts2d.forEach(([x, y]) => recordLayerPt(x, y, zVal));

      const hasClosedFlag = Boolean((ent.flag || 0) & 1);
      const rawVerts = ent.vertices || [];
      const loopsBack = rawVerts.length >= 3 && ptsAreAlmostEqual([rawVerts[0].x, rawVerts[0].y], [rawVerts[rawVerts.length - 1].x, rawVerts[rawVerts.length - 1].y], 0.02);

      // In Civil RS Wall AutoCAD drawings, panels / coping / BOL / culverts are 4+ vertex loops with flag=512
      const looksLikeClosedPolygon =
        hasClosedFlag ||
        loopsBack ||
        (pts2d.length >= 3 && pts2d.length <= 24 && ['PANEL', 'COPING', 'FOUNDATION', 'CULVERT', 'CONCRETE'].includes(layer.category) && polygonArea2D(pts2d) > 1e-4);

      if (layer.category === 'REINFORCEMENT' && pts2d.length <= 4) {
        layer.lineCount++;
        const p0 = pts2d[0];
        const pLast = pts2d[pts2d.length - 1];
        rawReinforcements.push({
          layer: layer.name,
          color: colorHex,
          x1: p0[0],
          y1: p0[1],
          x2: pLast[0],
          y2: pLast[1],
          z: zVal,
        });
      } else if (looksLikeClosedPolygon && polygonArea2D(pts2d) > 1e-4) {
        layer.closedCount++;
        rawExtrusions.push({
          layer: layer.name,
          category: layer.category,
          color: colorHex,
          pts: pts2d,
          z: zVal,
          thickness: thick,
        });
      } else {
        layer.lineCount++;
        rawPolylines.push({
          layer: layer.name,
          category: layer.category,
          color: colorHex,
          pts: pts2d.map(([x, y]) => [x, y, zVal]),
          closed: hasClosedFlag || loopsBack,
          width: Number(ent.constantWidth) || 0,
        });
      }
    } else if (ent.type === 'LINE') {
      const sp = ent.startPoint || ent.start;
      const ep = ent.endPoint || ent.end;
      if (!sp || !ep) continue;
      const p1 = transformPoint3D(sp.x, sp.y, sp.z || 0, tr);
      const p2 = transformPoint3D(ep.x, ep.y, ep.z || 0, tr);
      recordLayerPt(p1[0], p1[1], p1[2]);
      recordLayerPt(p2[0], p2[1], p2[2]);
      layer.lineCount++;
      rawPolylines.push({
        layer: layer.name,
        category: layer.category,
        color: colorHex,
        pts: [p1, p2],
        closed: false,
        width: 0,
      });
    } else if (ent.type === 'CIRCLE' || ent.type === 'ARC') {
      const center = ent.center;
      const r = Number(ent.radius);
      if (!center || !Number.isFinite(r) || r <= 0) continue;
      const [cx, cy, cz] = transformPoint3D(center.x, center.y, center.z || 0, tr);
      const scaledR = r * Math.max(Math.abs(tr.scaleX || 1), Math.abs(tr.scaleY || 1));
      recordLayerPt(cx - scaledR, cy - scaledR, cz);
      recordLayerPt(cx + scaledR, cy + scaledR, cz);
      layer.lineCount++;
      rawCircles.push({
        layer: layer.name,
        category: layer.category,
        color: colorHex,
        cx,
        cy,
        cz,
        r: scaledR,
        a1: ent.type === 'ARC' ? Number(ent.startAngle || 0) : 0,
        a2: ent.type === 'ARC' ? Number(ent.endAngle || Math.PI * 2) : Math.PI * 2,
        isArc: ent.type === 'ARC',
      });
    } else if (ent.type === '3DFACE' || ent.type === 'SOLID') {
      const corners = [ent.corner1, ent.corner2, ent.corner3, ent.corner4].filter((c) => c && Number.isFinite(c.x) && Number.isFinite(c.y));
      if (corners.length >= 3) {
        const pts3d = corners.map((c) => transformPoint3D(c.x, c.y, c.z || 0, tr));
        pts3d.forEach(([x, y, z]) => recordLayerPt(x, y, z));
        layer.closedCount++;
        rawFaces.push({
          layer: layer.name,
          category: layer.category,
          color: colorHex,
          pts: pts3d,
        });
      }
    } else if (ent.type === 'TEXT' || ent.type === 'MTEXT') {
      const cleaned = stripMtextCodes(ent.text || '');
      if (!cleaned) continue;
      layer.textCount++;
      const pt = ent.startPoint || ent.insertionPoint || ent.position;
      if (!pt || !Number.isFinite(pt.x) || !Number.isFinite(pt.y)) continue;
      const [x, y, z] = transformPoint3D(pt.x, pt.y, pt.z || 0, tr);
      rawTexts.push({
        layer: layer.name,
        text: cleaned,
        x,
        y,
        z,
        h: Number(ent.textHeight || ent.height || 0.3),
      });
    }
  }

  // Fallback to overall bounds if no structural layer bounds found
  const activeBounds = Number.isFinite(sBounds.minX) ? sBounds : (Number.isFinite(fBounds.minX) ? fBounds : { minX: 0, minY: 0, minZ: 0, maxX: 10, maxY: 10, maxZ: 0 });
  const spanX = Math.max(0.01, activeBounds.maxX - activeBounds.minX);
  const spanY = Math.max(0.01, activeBounds.maxY - activeBounds.minY);
  const spanZ = Math.max(0, activeBounds.maxZ - activeBounds.minZ);

  const layersList = Array.from(layerMap.values()).filter((l) => l.entityCount > 0 || l.isStructural);
  const hasElevationWallSignature = layersList.some((l) => ['PANEL', 'COPING', 'FOUNDATION', 'REINFORCEMENT'].includes(l.category));
  const projectionMode = (hasElevationWallSignature || (spanZ < 0.05 && spanX > spanY * 1.8 && spanY <= 60))
    ? 'ELEVATION_WALL'
    : 'PLAN_3D';

  // Origin normalization so 3D scene sits crisply at origin
  const originX = (activeBounds.minX + activeBounds.maxX) / 2;
  const originY = projectionMode === 'ELEVATION_WALL' ? activeBounds.minY : (activeBounds.minY + activeBounds.maxY) / 2;
  const originZ = activeBounds.minZ;

  // Assign compact layer index lookup
  const layerIndexMap = new Map();
  layersList.forEach((l, idx) => layerIndexMap.set(l.name, idx));

  // Trim huge drawings gracefully so DB JSONB + Three.js stay fast (< ~1.5 MB JSON)
  const normExtrusions = rawExtrusions.slice(0, 6000).map((ex) => ({
    l: layerIndexMap.get(ex.layer) ?? 0,
    cat: ex.category,
    c: ex.color,
    pts: ex.pts.map(([x, y]) => [round3(x - originX), round3(y - originY)]),
    z: round3(ex.z - originZ),
    h: round3(ex.thickness),
  }));

  // Map nearby reinforcement text tags (e.g. CF2, CF2*, STRAP) onto reinforcement points
  const reinTextCandidates = rawTexts.filter((t) => /^(CF|SG|STR|GS|GEO|TW|R\d|T\d)/i.test(t.text) && t.text.length <= 16);
  const normReinforcements = rawReinforcements.slice(0, 6000).map((r) => {
    const rx = (r.x1 + r.x2) * 0.5;
    const ry = (r.y1 + r.y2) * 0.5;
    let tag = '';
    if (reinTextCandidates.length > 0 && reinTextCandidates.length <= 2000) {
      let bestDist = 0.65;
      for (const tc of reinTextCandidates) {
        const d = Math.hypot(tc.x - rx, tc.y - ry);
        if (d < bestDist) {
          bestDist = d;
          tag = tc.text;
        }
      }
    }
    return {
      l: layerIndexMap.get(r.layer) ?? 0,
      c: r.color,
      x1: round3(r.x1 - originX),
      y1: round3(r.y1 - originY),
      x2: round3(r.x2 - originX),
      y2: round3(r.y2 - originY),
      z: round3(r.z - originZ),
      tag,
    };
  });

  const normPolylines = rawPolylines.slice(0, 4000).map((pl) => ({
    l: layerIndexMap.get(pl.layer) ?? 0,
    cat: pl.category,
    c: pl.color,
    pts: pl.pts.map(([x, y, z]) => [round3(x - originX), round3(y - originY), round3(z - originZ)]),
    closed: pl.closed,
    w: round3(pl.width),
  }));

  const normCircles = rawCircles.slice(0, 1500).map((ci) => ({
    l: layerIndexMap.get(ci.layer) ?? 0,
    cat: ci.category,
    c: ci.color,
    cx: round3(ci.cx - originX),
    cy: round3(ci.cy - originY),
    cz: round3(ci.cz - originZ),
    r: round3(ci.r),
    a1: round3(ci.a1),
    a2: round3(ci.a2),
    arc: ci.isArc,
  }));

  const normFaces = rawFaces.slice(0, 3000).map((fc) => ({
    l: layerIndexMap.get(fc.layer) ?? 0,
    cat: fc.category,
    c: fc.color,
    pts: fc.pts.map(([x, y, z]) => [round3(x - originX), round3(y - originY), round3(z - originZ)]),
  }));

  // Keep unique or spatially relevant structural/height/chainage texts
  const importantTexts = [];
  const seenKey = new Set();
  for (const t of rawTexts) {
    if (t.x < activeBounds.minX - 5 || t.x > activeBounds.maxX + 5 || t.y < activeBounds.minY - 5 || t.y > activeBounds.maxY + 8) {
      continue;
    }
    const isStructuralText = /\d|chainage|height|flyover|culvert|coping|beam|match line|tow|srl|ogl|bol|frl|wall|panel|strap/i.test(t.text);
    if (!isStructuralText) continue;
    const key = `${Math.round(t.x)}_${Math.round(t.y)}_${t.text}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    importantTexts.push({
      l: layerIndexMap.get(t.layer) ?? 0,
      text: t.text.slice(0, 120),
      x: round3(t.x - originX),
      y: round3(t.y - originY),
      z: round3(t.z - originZ),
      h: round3(t.h),
    });
    if (importantTexts.length >= 450) break;
  }

  // Fix libredwg dwg_to_svg buggy viewBox width & percentage stroke-width for large civil chainages
  if (previewSvg && previewSvg.includes('<svg')) {
    const svgBounds = Number.isFinite(fBounds.minX) ? fBounds : activeBounds;
    const wSpan = Math.max(1, svgBounds.maxX - svgBounds.minX);
    const hSpan = Math.max(1, svgBounds.maxY - svgBounds.minY);
    const padX = wSpan * 0.015;
    const padY = hSpan * 0.04;
    const vbX = (svgBounds.minX - padX).toFixed(2);
    const vbY = (-svgBounds.maxY - padY).toFixed(2);
    const vbW = (wSpan + padX * 2).toFixed(2);
    const vbH = (hSpan + padY * 2).toFixed(2);
    const crispStroke = Math.max(0.012, Math.min(0.18, wSpan * 0.00018)).toFixed(4);

    previewSvg = previewSvg
      .replace(/viewBox="[^"]+"/i, `viewBox="${vbX} ${vbY} ${vbW} ${vbH}"`)
      .replace(/stroke-width="0\.1%"/gi, `stroke-width="${crispStroke}"`);
  }

  // Fallback SVG generator for DXF or if dwg_to_svg failed/exceeds 3.5MB
  if (!previewSvg || previewSvg.length > 3500000) {
    previewSvg = buildCompactPreviewSvg({
      extrusions: normExtrusions,
      reinforcements: normReinforcements,
      polylines: normPolylines,
      circles: normCircles,
      bounds: {
        minX: round3(activeBounds.minX - originX),
        maxX: round3(activeBounds.maxX - originX),
        minY: round3(activeBounds.minY - originY),
        maxY: round3(activeBounds.maxY - originY),
      },
      layers: layersList,
    });
  }

  // Extract SmartWall engineering specs summary
  const panelCount = normExtrusions.filter((e) => e.cat === 'PANEL').length;
  const copingCount = normExtrusions.filter((e) => e.cat === 'COPING').length;
  const foundationCount = normExtrusions.filter((e) => e.cat === 'FOUNDATION').length;
  const culvertCount = normExtrusions.filter((e) => e.cat === 'CULVERT').length;
  const reinTags = [...new Set(normReinforcements.map((r) => r.tag).filter(Boolean))].slice(0, 20);
  const engineeringNotes = importantTexts
    .filter((t) => t.text.length >= 8 && /flyover|wall|fill|coping|beam|joint|culvert|detail|chainage/i.test(t.text))
    .map((t) => t.text)
    .filter((v, i, a) => a.indexOf(v) === i)
    .slice(0, 15);

  const normalizedBounds = {
    world: {
      minX: round3(activeBounds.minX),
      minY: round3(activeBounds.minY),
      minZ: round3(activeBounds.minZ),
      maxX: round3(activeBounds.maxX),
      maxY: round3(activeBounds.maxY),
      maxZ: round3(activeBounds.maxZ),
    },
    origin: { x: round3(originX), y: round3(originY), z: round3(originZ) },
    width: round3(spanX),
    height: round3(spanY),
    depth: round3(spanZ),
  };

  return {
    fileFormat: format,
    dwgVersion,
    unitCode: unitMeta.code,
    unitScale: unitMeta.scale,
    projectionMode,
    layerCount: layersList.length,
    entityCount,
    layers: layersList.map((l, idx) => ({
      index: idx,
      name: l.name,
      color: l.color,
      colorIndex: l.colorIndex,
      category: l.category,
      isStructural: l.isStructural,
      visibleByDefault: l.visibleByDefault,
      entityCount: l.entityCount,
      closedCount: l.closedCount,
      lineCount: l.lineCount,
      textCount: l.textCount,
    })),
    bounds: normalizedBounds,
    parsedGeometry: {
      projectionMode,
      extrusions: normExtrusions,
      reinforcements: normReinforcements,
      polylines: normPolylines,
      circles: normCircles,
      faces: normFaces,
      texts: importantTexts,
    },
    previewSvg,
    extractedParams: {
      unitLabel: unitMeta.label,
      wallLengthM: round3(spanX),
      maxWallHeightM: round3(spanY),
      minElevationM: round3(activeBounds.minY),
      maxElevationM: round3(activeBounds.maxY),
      panelCount,
      copingCount,
      foundationCount,
      culvertCount,
      reinforcementStripCount: normReinforcements.length,
      reinforcementTags: reinTags,
      engineeringNotes,
    },
    metadata: {
      parserEngine: format === 'DWG' ? '@mlightcad/libredwg-web' : 'dxf-parser',
      parseTimeMs: Date.now() - tStart,
      entityHistogram,
      insUnits,
    },
  };
}

function buildCompactPreviewSvg({ extrusions, reinforcements, polylines, circles, bounds, layers }) {
  const pad = Math.max(1, (bounds.maxX - bounds.minX) * 0.02);
  const minX = bounds.minX - pad;
  const maxX = bounds.maxX + pad;
  const minY = bounds.minY - pad;
  const maxY = bounds.maxY + pad;
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);

  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(2)} ${(-maxY).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">`,
    `<rect x="${minX.toFixed(2)}" y="${(-maxY).toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" fill="#ffffff"/>`,
  ];

  for (const pl of polylines) {
    if (!layers[pl.l]?.isStructural) continue;
    if (!pl.pts || pl.pts.length < 2) continue;
    const d = pl.pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${(-y).toFixed(2)}`).join(' ') + (pl.closed ? ' Z' : '');
    parts.push(`<path d="${d}" fill="none" stroke="${pl.c || '#334155'}" stroke-width="${Math.max(0.08, w * 0.0007).toFixed(3)}"/>`);
  }

  for (const ex of extrusions) {
    if (!layers[ex.l]?.isStructural) continue;
    if (!ex.pts || ex.pts.length < 3) continue;
    const d = ex.pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${(-y).toFixed(2)}`).join(' ') + ' Z';
    parts.push(`<path d="${d}" fill="${ex.c || '#64748b'}" fill-opacity="0.22" stroke="${ex.c || '#475569'}" stroke-width="${Math.max(0.05, w * 0.0005).toFixed(3)}"/>`);
  }

  for (const r of reinforcements.slice(0, 3000)) {
    parts.push(`<line x1="${r.x1.toFixed(2)}" y1="${(-r.y1).toFixed(2)}" x2="${r.x2.toFixed(2)}" y2="${(-r.y2).toFixed(2)}" stroke="${r.c || '#0284c7'}" stroke-width="${Math.max(0.06, w * 0.0006).toFixed(3)}"/>`);
  }

  for (const ci of circles) {
    parts.push(`<circle cx="${ci.cx.toFixed(2)}" cy="${(-ci.cy).toFixed(2)}" r="${ci.r.toFixed(2)}" fill="none" stroke="${ci.c || '#334155'}" stroke-width="${Math.max(0.06, w * 0.0006).toFixed(3)}"/>`);
  }

  parts.push('</svg>');
  return parts.join('');
}

function convertDxfToUnifiedDb(dxf) {
  const layersMap = dxf?.tables?.layer?.layers || {};
  const layerEntries = Object.values(layersMap).map((l) => ({
    name: l.name,
    colorIndex: l.colorIndex ?? l.color ?? 7,
    off: Boolean(l.color < 0),
    frozen: Boolean(l.frozen),
  }));

  const blockEntries = Object.values(dxf?.blocks || {}).map((b) => ({
    name: b.name,
    entities: (b.entities || []).map(normalizeDxfEntity),
  }));

  return {
    header: {
      INSUNITS: Number(dxf?.header?.$INSUNITS ?? 6),
    },
    tables: {
      LAYER: { entries: layerEntries },
      BLOCK_RECORD: { entries: blockEntries },
    },
    entities: (dxf?.entities || []).map(normalizeDxfEntity),
  };
}

function normalizeDxfEntity(e) {
  const type = e.type;
  if (type === 'LWPOLYLINE' || type === 'POLYLINE') {
    return {
      type: 'LWPOLYLINE',
      layer: e.layer || '0',
      colorIndex: e.colorIndex ?? 256,
      flag: e.shape ? 1 : 0,
      elevation: e.elevation ?? 0,
      thickness: e.thickness ?? 0,
      vertices: (e.vertices || []).map((v) => ({ x: v.x, y: v.y })),
    };
  }
  if (type === 'LINE') {
    return {
      type: 'LINE',
      layer: e.layer || '0',
      colorIndex: e.colorIndex ?? 256,
      startPoint: e.vertices?.[0] || e.start,
      endPoint: e.vertices?.[1] || e.end,
    };
  }
  if (type === 'CIRCLE' || type === 'ARC') {
    return {
      type,
      layer: e.layer || '0',
      colorIndex: e.colorIndex ?? 256,
      center: e.center,
      radius: e.radius,
      startAngle: e.startAngle,
      endAngle: e.endAngle,
    };
  }
  if (type === '3DFACE' || type === 'SOLID') {
    const v = e.vertices || [];
    return {
      type,
      layer: e.layer || '0',
      colorIndex: e.colorIndex ?? 256,
      corner1: v[0],
      corner2: v[1],
      corner3: v[2],
      corner4: v[3],
    };
  }
  if (type === 'TEXT' || type === 'MTEXT') {
    return {
      type,
      layer: e.layer || '0',
      text: e.text || '',
      startPoint: e.startPoint || e.position,
      textHeight: e.textHeight || e.height || 0.3,
    };
  }
  if (type === 'INSERT') {
    return {
      type: 'INSERT',
      layer: e.layer || '0',
      name: e.name,
      insertionPoint: e.position || { x: 0, y: 0, z: 0 },
      xScale: e.xScale || 1,
      yScale: e.yScale || 1,
      zScale: e.zScale || 1,
      rotation: e.rotation || 0,
    };
  }
  return e;
}
