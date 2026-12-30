import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import techfabLogoUrl from '../assets/logo/TECHFAB.png';

// ---------------------------------------------------------------------------
// Palette — official TechFab India geotechnical engineering submittal theme
// ---------------------------------------------------------------------------
const C = {
  ink: [22, 29, 39],           // Deep charcoal (#161d27)
  inkSoft: [44, 55, 70],
  slate: [71, 85, 105],
  muted: [108, 120, 136],
  red: [198, 28, 28],          // TechFab brand accent (#c61c1c)
  surface: [247, 248, 250],
  surfaceAlt: [251, 252, 253],
  headBg: [238, 241, 245],
  border: [220, 225, 232],
  borderStrong: [176, 186, 198],
  white: [255, 255, 255],
  // Muted status tones
  passBg: [232, 243, 236],
  passTx: [26, 84, 48],
  passDot: [46, 125, 74],
  warnBg: [251, 244, 228],
  warnTx: [122, 82, 14],
  warnDot: [184, 128, 26],
  failBg: [251, 235, 235],
  failTx: [138, 34, 34],
  failDot: [185, 48, 48],
  neutralBg: [239, 242, 246],
  neutralTx: [63, 75, 91],
  neutralDot: [116, 128, 144],
};

// Page geometry (A4 Portrait: 210 × 297 mm)
const PAGE_W = 210;
const PAGE_H = 297;
const M_X = 14;
const C_W = PAGE_W - M_X * 2; // 182 mm exact usable width
const HEADER_BOTTOM_Y = 33.5;
const BODY_TOP_Y = 40;        // Clear gap below running header
const FOOTER_Y = 278;
const BOTTOM_LIMIT_Y = 270;   // Clear gap above running footer

// Cached transparent logo for instant repeat previews
let cachedLogoPromise = null;

function loadLogoImage(src) {
  if (cachedLogoPromise) return cachedLogoPromise;
  cachedLogoPromise = new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const srcW = img.naturalWidth || 600;
          const srcH = img.naturalHeight || 300;
          const maxPx = 440;
          const scale = Math.min(1, maxPx / Math.max(srcW, srcH));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(srcW * scale));
          canvas.height = Math.max(1, Math.round(srcH * scale));
          const ctx = canvas.getContext('2d');
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve({
            dataUrl: canvas.toDataURL('image/png'),
            aspect: srcW / Math.max(1, srcH),
          });
        } catch {
          cachedLogoPromise = null;
          resolve(null);
        }
      };
      img.onerror = () => {
        cachedLogoPromise = null;
        resolve(null);
      };
      img.src = src;
    } catch {
      cachedLogoPromise = null;
      resolve(null);
    }
  });
  return cachedLogoPromise;
}

// ---------------------------------------------------------------------------
// Global preview modal pub/sub
// ---------------------------------------------------------------------------
let previewState = {
  open: false,
  loading: false,
  error: '',
  blobUrl: '',
  fileName: '',
  title: '',
  subtitle: '',
  pageCount: 0,
  sizeKb: 0,
};

const listeners = new Set();

function emitPreview(patch) {
  previewState = { ...previewState, ...patch };
  listeners.forEach((fn) => fn(previewState));
}

export function subscribePdfPreview(listener) {
  listeners.add(listener);
  listener(previewState);
  return () => listeners.delete(listener);
}

export function closePdfPreview() {
  if (previewState.blobUrl) {
    try {
      URL.revokeObjectURL(previewState.blobUrl);
    } catch {
      // ignore
    }
  }
  emitPreview({
    open: false,
    loading: false,
    error: '',
    blobUrl: '',
    fileName: '',
    title: '',
    subtitle: '',
    pageCount: 0,
    sizeKb: 0,
  });
}

// ---------------------------------------------------------------------------
// Typography & Formatting Helpers
// ---------------------------------------------------------------------------
function fitText(doc, value, maxWidth) {
  const str = String(value ?? '');
  if (!str || doc.getTextWidth(str) <= maxWidth) return str;
  const ell = '…';
  let out = str;
  while (out.length > 1 && doc.getTextWidth(`${out}${ell}`) > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}${ell}`;
}

function wrapLines(doc, value, maxWidth, maxLines = 3) {
  const str = String(value ?? '—');
  const lines = doc.splitTextToSize(str, maxWidth);
  if (lines.length <= maxLines) return lines;
  const sliced = lines.slice(0, maxLines);
  sliced[maxLines - 1] = fitText(doc, sliced[maxLines - 1], maxWidth);
  return sliced;
}

function formatReportDate(date = new Date()) {
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortDate(date = new Date()) {
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function statusMeta(raw) {
  const v = String(raw || '').toUpperCase();
  if (['PASS', 'SAFE', 'APPROVED', 'OK'].some((k) => v.includes(k))) {
    return { bg: C.passBg, tx: C.passTx, dot: C.passDot, border: [179, 212, 191], key: 'PASS' };
  }
  if (['FAIL', 'REJECT'].some((k) => v.includes(k))) {
    return { bg: C.failBg, tx: C.failTx, dot: C.failDot, border: [224, 179, 179], key: 'FAIL' };
  }
  if (['WARN', 'REVIEW', 'PENDING'].some((k) => v.includes(k))) {
    return { bg: C.warnBg, tx: C.warnTx, dot: C.warnDot, border: [224, 200, 148], key: 'WARN' };
  }
  return { bg: C.neutralBg, tx: C.neutralTx, dot: C.neutralDot, border: C.borderStrong, key: 'OTHER' };
}

function cleanStatusLabel(raw) {
  const s = String(raw || 'DRAFT').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  // Clean Title Case for neat display in KPI card / summary rows
  return s
    .toLowerCase()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

function drawStatusPill(doc, label, x, y, options = {}) {
  const { align = 'left', maxWidth = 54, fontSize = 5.4 } = options;
  const meta = statusMeta(label);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(fontSize);
  const full = cleanStatusLabel(label).toUpperCase();
  const padX = 2.8;
  const text = fitText(doc, full, Math.max(10, maxWidth - padX * 2));
  const h = fontSize * 0.72 + 2.0;
  const w = Math.min(maxWidth, doc.getTextWidth(text) + padX * 2);
  const rx = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;

  doc.setFillColor(...meta.bg);
  doc.setDrawColor(...meta.border);
  doc.setLineWidth(0.22);
  doc.rect(rx, y, w, h, 'FD');
  doc.setTextColor(...meta.tx);
  doc.text(text, rx + w / 2, y + h / 2 + fontSize * 0.12, { align: 'center' });
  return { w, h };
}

function drawLogo(doc, logo, boxX, boxY, maxW, maxH) {
  if (logo?.dataUrl) {
    const h = Math.min(maxH, maxW / Math.max(0.1, logo.aspect));
    const w = h * logo.aspect;
    const x = boxX;
    const y = boxY + (maxH - h) / 2;
    doc.addImage(logo.dataUrl, 'PNG', x, y, w, h, 'techfab-logo', 'FAST');
    return w;
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...C.ink);
  doc.text('TECHFAB', boxX, boxY + maxH * 0.62);
  return 26;
}

function ensureSpace(doc, y, needed) {
  if (y + needed > BOTTOM_LIMIT_Y) {
    doc.addPage();
    return BODY_TOP_Y + 2;
  }
  return y;
}

// ---------------------------------------------------------------------------
// Watermark (subtle diagonal TECHFAB • PROJECT CODE)
// ---------------------------------------------------------------------------
function drawWatermark(doc, projectCode, opacity = 0.048) {
  const text = projectCode ? `TECHFAB  •  ${projectCode}` : 'TECHFAB SMARTWALL';
  doc.saveGraphicsState();
  if (doc.GState) {
    doc.setGState(new doc.GState({ opacity }));
  }
  doc.setTextColor(...C.ink);
  doc.setFont('helvetica', 'bold');

  doc.setFontSize(34);
  doc.text(text, PAGE_W / 2, PAGE_H / 2 + 8, { angle: 35, align: 'center' });

  doc.setFontSize(12);
  doc.text(text, PAGE_W / 2, PAGE_H * 0.26, { angle: 35, align: 'center' });
  doc.text(text, PAGE_W / 2, PAGE_H * 0.78, { angle: 35, align: 'center' });

  doc.restoreGraphicsState();
}

// ---------------------------------------------------------------------------
// Vector CAD Cross-Section Drawings (zero label overlap)
// ---------------------------------------------------------------------------
function drawStructureDrawing(doc, { totalH, embedDm, dwt, sizingLayers }, x, y, w, h) {
  // Clean subtle white drawing area with crisp hairline border (no busy background grid)
  doc.setFillColor(...C.white);
  doc.setDrawColor(...C.borderStrong);
  doc.setLineWidth(0.3);
  doc.rect(x, y, w, h, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(...C.slate);
  doc.text('FIGURE 1  •  REINFORCED SOIL WALL ELEVATION (NOT TO SCALE)', x + 4.5, y + 5.5);

  const H = Math.max(1, Number(totalH) || 7.9);
  const Dm = Math.max(0, Math.min(H * 0.45, Number(embedDm) || 0));
  const layers = Array.isArray(sizingLayers) ? sizingLayers : [];
  const maxL = Math.max(H * 0.72, ...layers.map((l) => Number(l.trialLengthM) || 0), 5);

  const legendW = 54;
  const padLeft = 32;
  const drawTop = y + 11.5;
  const wallH = Math.max(22, h - 22);
  const pxPerM = wallH / H;
  const maxSoilW = w - padLeft - legendW - 14;
  const soilW = Math.min(maxSoilW, Math.max(40, maxL * pxPerM * 1.15));
  const pxPerLen = soilW / maxL;
  const wallX = x + padLeft;
  const gradeY = drawTop + wallH - Dm * pxPerM;

  // Foundation soil & diagonal hatch
  const foundH = Math.max(6, Dm * pxPerM + 4);
  const maxFoundH = Math.max(6, y + h - 3.5 - gradeY);
  const clampedFoundH = Math.min(foundH, maxFoundH);
  doc.setFillColor(229, 224, 215);
  doc.rect(wallX - 8, gradeY, soilW + 14, clampedFoundH, 'F');

  doc.setDrawColor(194, 187, 176);
  doc.setLineWidth(0.15);
  for (let hx = wallX - 7; hx < wallX + soilW + 5; hx += 4.5) {
    doc.line(hx, gradeY + clampedFoundH, Math.min(hx + 3, wallX + soilW + 6), Math.max(gradeY, gradeY + clampedFoundH - 3));
  }

  // Reinforced backfill zone
  doc.setFillColor(240, 236, 229);
  doc.rect(wallX + 2.4, drawTop, soilW * 0.94, wallH, 'F');

  // Ground line & crest
  doc.setDrawColor(...C.inkSoft);
  doc.setLineWidth(0.45);
  doc.line(wallX - 9, gradeY, wallX, gradeY);
  doc.line(wallX, drawTop, wallX + soilW + 6, drawTop);

  // Subtle pavement strip along crest
  doc.setFillColor(64, 74, 88);
  doc.rect(wallX + 2.4, drawTop, Math.min(soilW * 0.65, 48), 2.0, 'F');

  // Groundwater table dashed line + triangle
  const dwtM = Number(dwt);
  if (Number.isFinite(dwtM) && dwtM >= 0 && dwtM <= H + 2) {
    const wy = drawTop + Math.min(wallH - 1, dwtM * pxPerM);
    doc.setDrawColor(76, 114, 138);
    doc.setLineWidth(0.35);
    doc.setLineDashPattern([1.8, 1.2], 0);
    doc.line(wallX + 2.6, wy, wallX + soilW + 6, wy);
    doc.setLineDashPattern([], 0);
    const tx = wallX + soilW + 2.5;
    doc.setFillColor(76, 114, 138);
    doc.triangle(tx - 1.2, wy - 1.7, tx + 1.2, wy - 1.7, tx, wy, 'F');
  }

  // Precast facing panel column
  doc.setFillColor(82, 92, 106);
  doc.rect(wallX, drawTop, 2.5, wallH, 'F');
  doc.setDrawColor(...C.white);
  doc.setLineWidth(0.18);
  const segCount = Math.max(3, Math.min(8, Math.round(H / 1.2)));
  for (let s = 1; s < segCount; s++) {
    const jy = drawTop + (wallH / segCount) * s;
    doc.line(wallX, jy, wallX + 2.5, jy);
  }

  // Reinforcement strap layers
  let elev = 0;
  doc.setDrawColor(...C.red);
  doc.setLineWidth(0.55);
  layers.forEach((l) => {
    elev += Number(l.spacingM) || 0.8;
    const ly = drawTop + wallH - Math.min(H, elev) * pxPerM;
    const len = Math.max(0.6, Number(l.trialLengthM) || 5.8) * pxPerLen;
    doc.line(wallX + 2.5, ly, wallX + 2.5 + Math.min(len, soilW + 2), ly);
    doc.setFillColor(...C.ink);
    doc.circle(wallX + 2.5, ly, 0.42, 'F');
  });

  // Left Height Dimension Line (clear gap from text)
  const dimX = wallX - 5;
  doc.setDrawColor(...C.ink);
  doc.setLineWidth(0.25);
  doc.line(dimX, drawTop, dimX, drawTop + wallH);
  doc.line(dimX - 1.3, drawTop, dimX + 1.3, drawTop);
  doc.line(dimX - 1.3, drawTop + wallH, dimX + 1.3, drawTop + wallH);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.1);
  doc.setTextColor(...C.ink);
  doc.text(`H = ${H.toFixed(2)} m`, x + 4.2, drawTop + wallH / 2 + 1, { maxWidth: padLeft - 11 });

  // Embedment text placed cleanly inside foundation zone right of panel
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.3);
  doc.setTextColor(...C.inkSoft);
  doc.text(`Embedment Dm = ${Dm.toFixed(2)} m`, wallX + 4.5, Math.min(y + h - 4.5, gradeY + clampedFoundH - 1.2));

  // Right Legend Column (separate vertical band, zero collision with drawing)
  const legX = x + w - legendW;
  let ly = drawTop + 4;
  const step = Math.min(7.2, Math.max(5.8, (h - 20) / 5));
  const drawLeg = (color, label, dashed = false, thick = 1.0) => {
    doc.setDrawColor(...color);
    doc.setLineWidth(thick);
    if (dashed) doc.setLineDashPattern([1.2, 1.0], 0);
    doc.line(legX, ly, legX + 6, ly);
    if (dashed) doc.setLineDashPattern([], 0);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(...C.slate);
    doc.text(fitText(doc, label, legendW - 10), legX + 8, ly + 1.3);
    ly += step;
  };
  drawLeg([82, 92, 106], 'Precast facing panel', false, 1.6);
  drawLeg(C.red, `Geostrap (${layers.length} layers)`, false, 0.85);
  drawLeg([76, 114, 138], `Groundwater (${Number.isFinite(dwtM) ? `${dwtM.toFixed(1)} m` : '—'})`, true, 0.45);
  drawLeg([185, 178, 166], `Foundation / Dm ${Dm.toFixed(1)} m`, false, 1.8);
  drawLeg([64, 74, 88], 'Pavement structure', false, 1.6);
}

function drawPavementDrawing(doc, { layers, totalThicknessMm, reinforcementAfter, geosynthetic }, x, y, w, h) {
  doc.setFillColor(...C.white);
  doc.setDrawColor(...C.borderStrong);
  doc.setLineWidth(0.3);
  doc.rect(x, y, w, h, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(...C.slate);
  doc.text('FIGURE 1  •  REINFORCED PAVEMENT STRUCTURE (NOT TO SCALE)', x + 4.5, y + 5.5);

  const stackX = x + 30;
  const stackW = Math.min(82, w - 84);
  const stackTop = y + 11.5;
  const availH = Math.max(20, h - 23);
  const list = Array.isArray(layers) ? layers : [];
  const totalMm = Math.max(1, Number(totalThicknessMm) || list.reduce((a, l) => a + (Number(l.thicknessMm) || 0), 0));
  const swatches = [
    [40, 49, 62],
    [68, 79, 95],
    [136, 148, 163],
    [194, 203, 214],
    [214, 208, 198],
  ];

  const rawH = list.map((l) => Math.max(3.6, ((Number(l.thicknessMm) || 0) / totalMm) * (availH - 4)));
  const rawSum = rawH.reduce((a, b) => a + b, 0) || 1;
  const scale = rawSum > availH - 4 ? (availH - 4) / rawSum : 1;

  let curY = stackTop;
  list.forEach((l, idx) => {
    const lh = rawH[idx] * scale;
    doc.setFillColor(...swatches[idx % swatches.length]);
    doc.rect(stackX, curY, stackW, lh, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(...(idx < 2 ? C.white : C.ink));
    doc.text(fitText(doc, `${l.name}`, stackW * 0.55), stackX + 3, curY + lh / 2 + 1.0);
    doc.setFont('helvetica', 'normal');
    doc.text(`${l.thicknessMm} mm`, stackX + stackW - 3, curY + lh / 2 + 1.0, { align: 'right' });

    curY += lh;
    if (String(l.name).toUpperCase() === String(reinforcementAfter || 'WMM').toUpperCase()) {
      doc.setDrawColor(...C.red);
      doc.setLineWidth(1.0);
      doc.line(stackX - 1.5, curY, stackX + stackW + 1.5, curY);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.6);
      doc.setTextColor(...C.red);
      const lblLines = wrapLines(doc, `◄ ${geosynthetic || 'TW1RX'} Reinforcement`, w - (stackX + stackW - x) - 6, 2);
      doc.text(lblLines, stackX + stackW + 3.5, curY + 0.9);
    }
  });

  // Subgrade bar
  doc.setFillColor(218, 211, 199);
  doc.rect(stackX, curY, stackW, 4.8, 'F');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.3);
  doc.setTextColor(...C.inkSoft);
  doc.text('COMPACTED SUBGRADE', stackX + 3, curY + 3.2);

  // Dimension bar on left
  doc.setDrawColor(...C.ink);
  doc.setLineWidth(0.28);
  doc.line(stackX - 5, stackTop, stackX - 5, curY);
  doc.line(stackX - 6.6, stackTop, stackX - 3.4, stackTop);
  doc.line(stackX - 6.6, curY, stackX - 3.4, curY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.1);
  doc.setTextColor(...C.ink);
  doc.text(`${totalMm} mm`, x + 4.5, (stackTop + curY) / 2 + 1);
}

// ---------------------------------------------------------------------------
// PAGE 1: Executive Consulting Cover Page (dynamic heights — zero overlap!)
// ---------------------------------------------------------------------------
function drawCoverPage(doc, ctx, schematicData, isQuick, calc) {
  // Clean simple left accent rail
  doc.setFillColor(...C.ink);
  doc.rect(0, 0, 3.2, PAGE_H, 'F');
  doc.setFillColor(...C.red);
  doc.rect(0, 0, 3.2, 28, 'F');

  // Masthead row (clean & airy, no background grid noise)
  drawLogo(doc, ctx.logo, M_X + 2, 16, 48, 22);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  doc.setTextColor(...C.muted);
  doc.text('DOCUMENT CLASSIFICATION', PAGE_W - M_X, 21.5, { align: 'right' });
  doc.setFontSize(7.6);
  doc.setTextColor(...C.ink);
  doc.text('TECHNICAL DESIGN SUBMITTAL', PAGE_W - M_X, 26.2, { align: 'right' });

  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.35);
  doc.line(M_X + 2, 46, PAGE_W - M_X, 46);

  // Title Block (sequential dynamic flow)
  let cy = 60;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.setTextColor(...C.red);
  const eyebrow = isQuick
    ? 'SMARTWALL  •  QUICK PAVEMENT DESIGN REPORT'
    : `SMARTWALL  •  ${String(ctx.structureTypeLabel || 'STRUCTURE DESIGN').toUpperCase()}`;
  const eyebrowLines = wrapLines(doc, eyebrow, C_W - 4, 2);
  doc.text(eyebrowLines, M_X + 2, cy);
  cy += eyebrowLines.length * 4.5 + 4;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20.5);
  doc.setTextColor(...C.ink);
  const titleLines = wrapLines(doc, ctx.designName || 'Techfab SmartWall Engineering Report', C_W - 4, 3);
  doc.text(titleLines, M_X + 2, cy);
  cy += titleLines.length * 8.4 + 2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...C.slate);
  const basisLines = wrapLines(
    doc,
    `Design Basis: ${ctx.standardLabel}   •   Document Code: ${ctx.designCode}  (Revision R${ctx.revision})`,
    C_W - 4,
    2
  );
  doc.text(basisLines, M_X + 2, cy);
  cy += basisLines.length * 4.8 + 2.5;

  // Brand red accent bar
  doc.setFillColor(...C.red);
  doc.rect(M_X + 2, cy, 24, 1.2, 'F');
  cy += 9;

  // Dynamic 2-column Metadata Panel (every field wraps onto next line if long!)
  const col1X = M_X + 8;
  const col2X = M_X + 100;
  const colW = 80;
  const rows = [
    ['ORGANIZATION', ctx.orgName, 'PROJECT NAME & CODE', ctx.projectLabel],
    ['LOCATION / SITE', ctx.locationLabel, 'SECTION / CHAINAGE', ctx.sectionLabel],
    ['DESIGN STANDARD', ctx.standardLabel, 'REPORT DATE & ENGINE', `${ctx.shortDate}  ·  ${calc.engineVersion || 'v1.0'}`],
  ];

  // Pre-measure every row height so zero lines ever collide
  const measuredRows = rows.map(([l1, v1, l2, v2]) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    const lines1 = wrapLines(doc, v1, colW, 3);
    const lines2 = wrapLines(doc, v2, colW, 3);
    const maxL = Math.max(lines1.length, lines2.length);
    return { l1, lines1, l2, lines2, height: 10.5 + (maxL - 1) * 4.0 + 5.5 };
  });
  // Clean bordered 2-column Metadata Table (full row & column borders)
  const panelH = measuredRows.reduce((acc, r) => acc + r.height, 0);

  doc.setFillColor(...C.white);
  doc.setDrawColor(...C.borderStrong);
  doc.setLineWidth(0.3);
  doc.rect(M_X + 2, cy, C_W - 2, panelH, 'FD');

  // Center column divider line
  doc.line(M_X + 2 + (C_W - 2) / 2, cy, M_X + 2 + (C_W - 2) / 2, cy + panelH);

  let ry = cy;
  measuredRows.forEach((r, idx) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.6);
    doc.setTextColor(...C.muted);
    doc.text(r.l1, col1X, ry + 5.2);
    doc.text(r.l2, col2X, ry + 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.0);
    doc.setTextColor(...C.ink);
    doc.text(r.lines1, col1X, ry + 9.5);
    doc.text(r.lines2, col2X, ry + 9.5);

    ry += r.height;
    if (idx < measuredRows.length - 1) {
      doc.setDrawColor(...C.borderStrong);
      doc.setLineWidth(0.25);
      doc.line(M_X + 2, ry, M_X + C_W, ry);
    }
  });

  cy += panelH + 8;

  // Cover CAD Cross-Section Drawing fits strictly above bottom document band
  const bandY = 252;
  const maxDrawH = bandY - cy - 7;
  if (maxDrawH >= 38) {
    const drawH = Math.min(62, maxDrawH);
    if (isQuick) {
      drawPavementDrawing(doc, schematicData, M_X + 2, cy, C_W - 2, drawH);
    } else {
      drawStructureDrawing(doc, schematicData, M_X + 2, cy, C_W - 2, drawH);
    }
  }

  // Bottom Document Control Footer Band (wrapping safe!)
  doc.setDrawColor(...C.borderStrong);
  doc.setLineWidth(0.35);
  doc.line(M_X + 2, bandY, PAGE_W - M_X, bandY);

  const fCols = [
    { lbl: 'DOCUMENT REF', val: `${ctx.designCode}  ·  R${ctx.revision}` },
    { lbl: 'PROJECT CODE', val: ctx.projectCode },
    { lbl: 'REVIEWER / APPROVER', val: `${ctx.reviewerName || 'Pending'} / ${ctx.approverName || 'Pending'}` },
    { lbl: 'ISSUE DATE', val: ctx.shortDate },
  ];
  const fColW = (C_W - 2) / 4;
  fCols.forEach((fc, idx) => {
    const fx = M_X + 2 + idx * fColW;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.4);
    doc.setTextColor(...C.muted);
    doc.text(fc.lbl, fx, bandY + 5.8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.1);
    doc.setTextColor(...C.ink);
    doc.text(wrapLines(doc, fc.val, fColW - 3, 2), fx, bandY + 10.0);
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.6);
  doc.setTextColor(...C.muted);
  doc.text(
    'CONFIDENTIAL & PRELIMINARY  —  Generated by Techfab SmartWall Design Platform. All design equations, partial factors, and material certifications must be independently verified against licensed standards before construction issue.',
    M_X + 2,
    275,
    { maxWidth: C_W - 2 }
  );

  // Plain small status text in cover footer (no background, no border)
  const coverStatusMeta = statusMeta(ctx.statusRaw);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.2);
  doc.setTextColor(...coverStatusMeta.tx);
  doc.text(cleanStatusLabel(ctx.statusRaw).toUpperCase(), PAGE_W - M_X, 286, { align: 'right' });

  drawWatermark(doc, ctx.projectCode, 0.032);
}

// ---------------------------------------------------------------------------
// Running Header & Footer (Pages 2+) — zero collision guaranteed
// ---------------------------------------------------------------------------
function drawRunningHeader(doc, ctx) {
  doc.setFillColor(...C.ink);
  doc.rect(0, 0, PAGE_W, 2.0, 'F');
  doc.setFillColor(...C.red);
  doc.rect(M_X, 0, 30, 2.0, 'F');

  // Left: transparent logo
  drawLogo(doc, ctx.logo, M_X, 9.0, 25, 13);

  doc.setDrawColor(...C.border);
  doc.setLineWidth(0.3);
  doc.line(M_X + 29, 7.2, M_X + 29, 28.5);

  // Center: dedicated separate line per field so nothing collides or crushes
  const tx = M_X + 33;
  const centerMaxW = 92; // Ends at 139mm, leaving generous gap before right block
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(...C.ink);
  doc.text(fitText(doc, ctx.designName, centerMaxW), tx, 10.6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(...C.slate);
  doc.text(fitText(doc, `Org: ${ctx.orgName}`, centerMaxW), tx, 15.1);
  doc.text(fitText(doc, `Project: ${ctx.projectLabel}`, centerMaxW), tx, 19.3);
  doc.text(fitText(doc, `Location: ${ctx.locationLabel}`, centerMaxW), tx, 23.5);
  doc.text(fitText(doc, `Standard: ${ctx.standardLabel}`, centerMaxW), tx, 27.7);

  // Right: right-aligned control block (max width 52mm -> 144..196mm)
  const rx = PAGE_W - M_X;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.1);
  doc.setTextColor(...C.ink);
  doc.text(fitText(doc, `${ctx.designCode}  (R${ctx.revision})`, 52), rx, 10.6, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.1);
  doc.setTextColor(...C.muted);
  doc.text(fitText(doc, ctx.reportDate, 52), rx, 15.1, { align: 'right' });
  doc.text(fitText(doc, `Project Code: ${ctx.projectCode}`, 52), rx, 19.3, { align: 'right' });

  doc.setDrawColor(...C.borderStrong);
  doc.setLineWidth(0.3);
  doc.line(M_X, HEADER_BOTTOM_Y - 1.5, PAGE_W - M_X, HEADER_BOTTOM_Y - 1.5);
  doc.setDrawColor(...C.red);
  doc.setLineWidth(0.75);
  doc.line(M_X, HEADER_BOTTOM_Y - 1.5, M_X + 16, HEADER_BOTTOM_Y - 1.5);
}

function drawRunningFooter(doc, pageNum, pageCount, ctx) {
  const rightX = PAGE_W - M_X;

  // Single crisp clean footer rule
  doc.setDrawColor(...C.borderStrong);
  doc.setLineWidth(0.3);
  doc.line(M_X, FOOTER_Y, rightX, FOOTER_Y);

  // Row 1: Left brand/project/org | Right date & page number (clean plain typography)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  doc.setTextColor(...C.ink);
  doc.text(fitText(doc, `TECHFAB  |  ${ctx.projectCode}  |  ${ctx.orgName}`, 124), M_X, FOOTER_Y + 4.8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(...C.slate);
  doc.text(`${ctx.shortDate}  |  Page ${pageNum} of ${pageCount}`, rightX, FOOTER_Y + 4.8, { align: 'right' });

  // Row 2: Simple subtle disclaimer (left) + small plain status text without background (right)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.3);
  doc.setTextColor(...C.muted);
  doc.text(
    fitText(
      doc,
      'Preliminary engineering output — verify all factors, equations & certificates against licensed standards before construction.',
      134
    ),
    M_X,
    FOOTER_Y + 9.2
  );
  const footStatusMeta = statusMeta(ctx.statusRaw);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.0);
  doc.setTextColor(...footStatusMeta.tx);
  doc.text(fitText(doc, cleanStatusLabel(ctx.statusRaw).toUpperCase(), 44), rightX, FOOTER_Y + 9.2, { align: 'right' });
}

// ---------------------------------------------------------------------------
// Body Section Helpers
// ---------------------------------------------------------------------------
function drawSectionHeader(doc, num, title, y, neededBelow = 22, tocEntries = null) {
  y = ensureSpace(doc, y, neededBelow + 10);
  const page = doc.internal.getNumberOfPages();
  const chip = String(num).padStart(2, '0');
  if (tocEntries) tocEntries.push({ chip, title, page });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.4);
  doc.setTextColor(...C.ink);
  doc.text(`${chip}.  ${fitText(doc, title, C_W - 14)}`, M_X, y);

  doc.setDrawColor(...C.borderStrong);
  doc.setLineWidth(0.35);
  doc.line(M_X, y + 2.3, M_X + C_W, y + 2.3);
  doc.setDrawColor(...C.ink);
  doc.setLineWidth(0.75);
  doc.line(M_X, y + 2.3, M_X + 18, y + 2.3);

  return y + 5.8;
}

function drawKpiRow(doc, cards, y) {
  y = ensureSpace(doc, y, 24);
  const gap = 0;
  const w = (C_W - gap * (cards.length - 1)) / cards.length;
  const h = 21;

  // Single crisp bordered table-like KPI row (ample height so 2-line statuses never collide with subtitle)
  cards.forEach((card, i) => {
    const x = M_X + i * w;
    doc.setFillColor(...(card.dark ? C.ink : C.white));
    doc.setDrawColor(...C.borderStrong);
    doc.setLineWidth(0.28);
    doc.rect(x, y, w, h, 'FD');

    if (card.topBar) {
      doc.setFillColor(...card.topBar);
      doc.rect(x + 0.15, y + 0.15, w - 0.3, 1.3, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.3);
    doc.setTextColor(...(card.dark ? [190, 200, 214] : C.muted));
    doc.text(fitText(doc, String(card.label).toUpperCase(), w - 5), x + 2.8, y + 5.1);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(card.smallVal ? 6.9 : 10.0);
    doc.setTextColor(...(card.dark ? C.white : C.ink));
    const valLines = wrapLines(doc, card.value ?? '—', w - 5.2, card.smallVal ? 2 : 1);
    doc.text(valLines, x + 2.8, card.smallVal ? y + 9.4 : y + 10.8);

    if (card.sub) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5.3);
      doc.setTextColor(...(card.dark ? [203, 213, 225] : C.slate));
      doc.text(fitText(doc, card.sub, w - 5), x + 2.8, y + 18.0);
    }
  });

  return y + h + 6.5;
}

// Check summary bar — clean bordered 5-cell grid, NUMBER on top, LABEL below
function drawCheckSummaryBar(doc, checks, y) {
  y = ensureSpace(doc, y, 18);
  const counts = { PASS: 0, WARN: 0, FAIL: 0, OTHER: 0 };
  checks.forEach((c) => {
    counts[statusMeta(c.status).key] += 1;
  });

  const h = 13.5;
  const items = [
    { label: 'TOTAL', val: checks.length, dot: C.ink },
    { label: 'PASSED', val: counts.PASS, dot: C.passDot },
    { label: 'WARNING', val: counts.WARN, dot: C.warnDot },
    { label: 'FAILED', val: counts.FAIL, dot: C.failDot },
    { label: 'NOT EVAL.', val: counts.OTHER, dot: C.neutralDot },
  ];
  const segW = C_W / items.length;
  items.forEach((it, i) => {
    const sx = M_X + i * segW;
    doc.setFillColor(...C.surface);
    doc.setDrawColor(...C.borderStrong);
    doc.setLineWidth(0.25);
    doc.rect(sx, y, segW, h, 'FD');

    const cx = sx + segW / 2;
    doc.setFillColor(...it.dot);
    doc.circle(cx - 5.2, y + 5.0, 0.9, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.8);
    doc.setTextColor(...C.ink);
    doc.text(String(it.val), cx + 1.0, y + 5.9, { align: 'center' });

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.9);
    doc.setTextColor(...C.muted);
    doc.text(fitText(doc, it.label, segW - 4), cx, y + 10.3, { align: 'center' });
  });

  return y + h + 3;
}

function drawSignOffSection(doc, { preparedBy, reviewerName, approverName, shortDate }, y) {
  y = ensureSpace(doc, y, 36);
  const sigW = 43.5;
  const stampW = C_W - sigW * 3;
  const boxH = 29;

  const people = [
    { role: 'PREPARED BY', name: preparedBy || 'SmartWall Engineer', date: shortDate },
    { role: 'REVIEWED BY', name: reviewerName || 'Pending review', date: 'Date: ___ / ___ / _____' },
    { role: 'APPROVED BY', name: approverName || 'Pending approval', date: 'Date: ___ / ___ / _____' },
  ];

  // Clean joined bordered grid row
  people.forEach((p, idx) => {
    const x = M_X + idx * sigW;
    doc.setFillColor(...C.white);
    doc.setDrawColor(...C.borderStrong);
    doc.setLineWidth(0.28);
    doc.rect(x, y, sigW, boxH, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.4);
    doc.setTextColor(...C.muted);
    doc.text(p.role, x + 3.2, y + 5.0);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...C.ink);
    doc.text(wrapLines(doc, p.name, sigW - 6.4, 2), x + 3.2, y + 9.6);

    doc.setDrawColor(...C.borderStrong);
    doc.setLineWidth(0.25);
    doc.line(x + 3.2, y + 21.8, x + sigW - 3.2, y + 21.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.3);
    doc.setTextColor(...C.muted);
    doc.text(p.date, x + 3.2, y + 25.4);
  });

  const sx = M_X + sigW * 3;
  doc.setFillColor(...C.surface);
  doc.setDrawColor(...C.borderStrong);
  doc.setLineWidth(0.28);
  doc.rect(sx, y, stampW, boxH, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(5.3);
  doc.setTextColor(...C.muted);
  doc.text('ENGINEER SEAL /', sx + stampW / 2, y + 13.0, { align: 'center' });
  doc.text('ISSUE STAMP', sx + stampW / 2, y + 16.5, { align: 'center' });

  return y + boxH + 4;
}

function drawTocBox(doc, tocEntries, boxY, boxH) {
  const rows = tocEntries.slice(0, 12);
  const perCol = Math.ceil(rows.length / 2);

  doc.setFillColor(...C.white);
  doc.setDrawColor(...C.borderStrong);
  doc.setLineWidth(0.28);
  doc.rect(M_X, boxY, C_W, boxH, 'FD');

  // Header band inside Contents box
  doc.setFillColor(...C.headBg);
  doc.rect(M_X, boxY, C_W, 6.6, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(...C.ink);
  doc.text('DOCUMENT CONTENTS', M_X + 3.8, boxY + 4.5);

  // Center vertical divider
  doc.setDrawColor(...C.borderStrong);
  doc.setLineWidth(0.22);
  doc.line(M_X + C_W / 2, boxY + 6.6, M_X + C_W / 2, boxY + boxH);

  const colW = C_W / 2 - 7.6;
  rows.forEach((entry, idx) => {
    const col = idx < perCol ? 0 : 1;
    const row = col === 0 ? idx : idx - perCol;
    const ex = M_X + 3.8 + col * (C_W / 2);
    const ey = boxY + 11.4 + row * 4.8;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(...C.ink);
    doc.text(`${entry.chip}.`, ex, ey);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.3);
    doc.setTextColor(...C.slate);
    doc.text(fitText(doc, entry.title, colW - 14), ex + 6.2, ey);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(...C.ink);
    doc.text(String(entry.page), ex + colW, ey, { align: 'right' });
  });
}

// ---------------------------------------------------------------------------
// Core PDF Builder
// ---------------------------------------------------------------------------
export async function buildSmartWallPdf(design) {
  if (!design) throw new Error('No design data supplied for PDF export.');

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const logo = await loadLogoImage(techfabLogoUrl);
  const now = new Date();
  const reportDate = formatReportDate(now);
  const shortDate = formatShortDate(now);

  const calc = design.calculationResult || {};
  const inp = design.inputData || {};
  const isQuick = design.designType === 'QUICK_PAVEMENT';

  const orgName = design.Organization?.name
    ? `${design.Organization.name}${design.Organization.code ? ` (${design.Organization.code})` : ''}`
    : (design.organizationId ? `Organization #${design.organizationId}` : '—');
  const projectCode = design.Project?.code || (design.projectId ? `PRJ-${design.projectId}` : design.designCode || 'TECHFAB');
  const projectName = design.Project?.name || (design.projectId ? `Project #${design.projectId}` : '—');
  const projectLabel = projectCode && projectName !== '—' ? `${projectName} (${projectCode})` : projectName;
  const locationLabel = design.Site?.name
    ? `${design.Site.name}${design.Site.location ? ` — ${design.Site.location}` : ''}`
    : (design.siteId || '—');
  const sectionLabel = `${design.sectionCode || '—'}${design.chainage ? `  ·  ${design.chainage}` : ''}`;

  const statusRaw = calc.overallLabel || calc.overallStatus || design.status || 'DRAFT';
  const ctx = {
    logo,
    designName: design.name || 'Techfab SmartWall Design',
    structureTypeLabel: design.structureType || 'SmartWall Structure',
    orgName,
    projectLabel,
    projectCode,
    locationLabel,
    sectionLabel,
    reportDate,
    shortDate,
    designCode: design.designCode || 'SW-DESIGN',
    revision: design.revision || 1,
    standardShort: design.standardProfileId || '-',
    standardLabel: `${design.standardProfileId || '-'} (${design.standardEdition || '-'})`,
    reviewerName: design.reviewerName,
    approverName: design.approverName,
    statusRaw,
  };

  const schematicData = isQuick
    ? {
        layers: calc.layers || inp.layers || [],
        totalThicknessMm: calc.summary?.totalThicknessMm,
        reinforcementAfter: inp.reinforcementLayerAfter || 'WMM',
        geosynthetic: calc.summary?.geosyntheticType || inp.geotechnical?.geosyntheticType || 'TW1RX',
      }
    : {
        totalH: (calc.geometrySummary || inp.geometry || {}).totalHeightH,
        embedDm: (calc.geometrySummary || inp.geometry || {}).embedmentDepthDm,
        dwt: (calc.geometrySummary || inp.geometry || {}).groundwaterDepthDWT ?? inp.soils?.groundwaterDepthDWT,
        sizingLayers: calc.sizingSummary?.layers || inp.sizing?.layers || [],
      };

  // PAGE 1 — Executive Consulting Cover Page
  drawCoverPage(doc, ctx, schematicData, isQuick, calc);

  // PAGE 2 — Body starts with reserved TOC box (36mm tall)
  doc.addPage();
  const tocEntries = [];
  const tocBoxY = BODY_TOP_Y;
  const reservedTocHeight = 36;
  let y = tocBoxY + reservedTocHeight + 8;

  // Full crisp grid borders on ALL table rows & columns; cellWidth: 'auto' prevents content spilling outside table
  const tableDefaults = {
    theme: 'grid',
    tableWidth: C_W,
    margin: { top: BODY_TOP_Y, left: M_X, right: M_X, bottom: 24 },
    styles: {
      overflow: 'linebreak',
      cellWidth: 'auto',
      lineWidth: 0.25,
      lineColor: C.borderStrong,
      valign: 'middle',
    },
    headStyles: {
      fillColor: C.headBg,
      textColor: C.ink,
      fontSize: 6.7,
      fontStyle: 'bold',
      cellPadding: { top: 2.3, right: 2.0, bottom: 2.3, left: 2.0 },
      lineWidth: 0.28,
      lineColor: C.borderStrong,
      overflow: 'linebreak',
      valign: 'middle',
    },
    bodyStyles: {
      fontSize: 6.8,
      textColor: [30, 41, 59],
      cellPadding: { top: 2.2, right: 2.0, bottom: 2.2, left: 2.0 },
      lineWidth: 0.22,
      lineColor: C.borderStrong,
      overflow: 'linebreak',
      valign: 'middle',
    },
    alternateRowStyles: { fillColor: C.surfaceAlt },
    didParseCell: (data) => {
      // Allow clean wrapping of long unbroken ENUM_KEYS / IDs with underscores inside cell borders
      if (data.cell && Array.isArray(data.cell.text)) {
        data.cell.text = data.cell.text.map((line) =>
          typeof line === 'string' && line.length > 16 && !line.includes(' ')
            ? line.replace(/_/g, ' ')
            : line
        );
      }
    },
  };

  // 32 + 59 + 32 + 59 = 182mm
  const kvStyles = {
    0: { fontStyle: 'bold', textColor: C.muted, cellWidth: 32, fillColor: C.surface },
    1: { textColor: C.ink, cellWidth: 59 },
    2: { fontStyle: 'bold', textColor: C.muted, cellWidth: 32, fillColor: C.surface },
    3: { textColor: C.ink, cellWidth: 59 },
  };

  let secNo = 1;

  // 01 — Executive Summary
  y = drawSectionHeader(doc, secNo++, 'Executive Summary', y, 30, tocEntries);
  const statusTone = statusMeta(statusRaw);
  if (isQuick) {
    const s = calc.summary || {};
    y = drawKpiRow(doc, [
      { label: 'Total Thickness', value: `${s.totalThicknessMm ?? 0} mm`, sub: `${(calc.layers || inp.layers || []).length} layers` },
      { label: 'Design Traffic', value: `${s.designTrafficMsa ?? 0} msa`, sub: 'Design period' },
      { label: 'Subgrade CBR', value: `${s.subgradeCbrPct ?? 0}%`, sub: `MIF ${s.mif ?? '—'}` },
      { label: 'Reinforced Util.', value: s.reinforcedUtilizationPct != null ? `${s.reinforcedUtilizationPct}%` : '—', sub: s.geosyntheticType || 'TW1RX', topBar: C.passDot },
      { label: 'Status', value: cleanStatusLabel(statusRaw), sub: `Rev R${design.revision || 1}`, dark: true, smallVal: true, topBar: statusTone.dot },
    ], y);
  } else {
    const geo = calc.geometrySummary || inp.geometry || {};
    const reinf = calc.reinforcementSummary || inp.reinforcement || {};
    const seis = calc.seismicSummary || {};
    const layers = calc.sizingSummary?.layers || inp.sizing?.layers || [];
    y = drawKpiRow(doc, [
      { label: 'Wall Height (H)', value: `${geo.totalHeightH ?? '—'} m`, sub: `Embed Dm ${geo.embedmentDepthDm ?? '—'} m` },
      { label: 'Reinf. Layers', value: `${layers.length}`, sub: `Sv ${reinf.verticalSpacingSv ?? inp.reinforcement?.verticalSpacingSv ?? '—'} m` },
      { label: 'RFtotal', value: `${reinf.rfTotal ?? '—'}`, sub: 'Reduction factor' },
      { label: 'Seismic Ah / kh', value: `${seis.ah ?? '—'} g`, sub: seis.method ? fitText(doc, seis.method, 29) : 'Code static', topBar: C.red },
      { label: 'Status', value: cleanStatusLabel(statusRaw), sub: `Rev R${design.revision || 1}`, dark: true, smallVal: true, topBar: statusTone.dot },
    ], y);
  }

  // 02 — Project Identification & Document Control
  y = drawSectionHeader(doc, secNo++, 'Project Identification & Document Control', y, 42, tocEntries);
  autoTable(doc, {
    ...tableDefaults,
    startY: y,
    head: [['Attribute', 'Value', 'Attribute', 'Value']],
    body: [
      ['Design Name', design.name || '—', 'Document Code', design.designCode || '—'],
      ['Organization', orgName, 'Project Code', projectCode],
      ['Project Name', projectName, 'Location / Site', locationLabel],
      ['Section / Chainage', sectionLabel, 'Revision / Status', `R${design.revision || 1}  ·  ${cleanStatusLabel(design.status || 'DRAFT')}`],
      ['Standard Profile', design.standardProfileId || '—', 'Edition', design.standardEdition || '—'],
      ['Reviewer', design.reviewerName || '—', 'Approver', design.approverName || '—'],
      ['Engine Version', calc.engineVersion || design.metadata?.engineVersion || '—', 'Input Hash', design.inputHash ? design.inputHash.slice(0, 18) : '—'],
    ],
    columnStyles: kvStyles,
  });
  y = doc.lastAutoTable.finalY + 8;

  if (isQuick) {
    const s = calc.summary || {};
    y = drawSectionHeader(doc, secNo++, 'Pavement Design Basis & Materials', y, 36, tocEntries);
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Parameter', 'Value', 'Parameter', 'Value']],
      body: [
        ['Total Thickness', `${s.totalThicknessMm ?? 0} mm`, 'Design Traffic', `${s.designTrafficMsa ?? 0} msa`],
        ['Subgrade CBR', `${s.subgradeCbrPct ?? 0}%`, 'Geosynthetic / MIF', `${s.geosyntheticType || '—'} / MIF ${s.mif ?? '—'}`],
        ['Binder Grade', s.binderGrade || '—', 'Pavement Temp', `${s.pavementTempC ?? '—'} °C`],
        ['Air Void / Bitumen', `${s.airVoidPct ?? '—'}% / ${s.bitumenContentPct ?? '—'}%`, 'Embodied Emissions', s.embodiedEmissions || 'Not set'],
        ['Unreinforced Util.', `${s.unreinforcedUtilizationPct ?? '—'}%`, 'Reinforced Util.', `${s.reinforcedUtilizationPct ?? '—'}%`],
      ],
      columnStyles: kvStyles,
    });
    y = doc.lastAutoTable.finalY + 8;

    const pLayers = calc.layers || inp.layers || [];
    if (pLayers.length) {
      y = drawSectionHeader(doc, secNo++, 'Pavement Layer Stack', y, 30, tocEntries);
      autoTable(doc, {
        ...tableDefaults,
        startY: y,
        head: [['Layer', 'Material Description', 'Thickness (mm)', 'Reinforcement Below']],
        body: pLayers.map((l) => [
          l.name,
          l.label || l.name,
          `${l.thicknessMm} mm`,
          String(l.name).toUpperCase() === String(inp.reinforcementLayerAfter || 'WMM').toUpperCase()
            ? (s.geosyntheticType || inp.geotechnical?.geosyntheticType || 'TW1RX')
            : '—',
        ]),
        // 32 + 76 + 34 + 40 = 182mm
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 32 },
          1: { cellWidth: 76 },
          2: { halign: 'right', cellWidth: 34 },
          3: { cellWidth: 40 },
        },
      });
      y = doc.lastAutoTable.finalY + 8;
    }

    if (Array.isArray(calc.checks) && calc.checks.length) {
      y = drawSectionHeader(doc, secNo++, 'Pavement Engineering Checks', y, 40, tocEntries);
      y = drawCheckSummaryBar(doc, calc.checks, y);
      autoTable(doc, {
        ...tableDefaults,
        startY: y,
        head: [['Check', 'Criterion', 'Computed', 'Status', 'Source']],
        body: calc.checks.map((c) => [c.name, c.criterion, c.computedValue, '', c.source]),
        // 38 + 44 + 34 + 28 + 38 = 182mm
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 38 },
          1: { cellWidth: 44 },
          2: { cellWidth: 34 },
          3: { cellWidth: 28, halign: 'center', minCellHeight: 8.5 },
          4: { cellWidth: 38 },
        },
        didDrawCell: (data) => {
          if (data.section === 'body' && data.column.index === 3) {
            const rawStatus = calc.checks[data.row.index]?.status;
            drawStatusPill(doc, rawStatus, data.cell.x + data.cell.width / 2, data.cell.y + (data.cell.height - 5.2) / 2, {
              align: 'center',
              maxWidth: data.cell.width - 3,
              fontSize: 5.3,
            });
          }
        },
      });
      y = doc.lastAutoTable.finalY + 8;
    }
  } else {
    const geo = calc.geometrySummary || inp.geometry || {};
    const pav = calc.pavementSummary || {};
    const reinf = calc.reinforcementSummary || inp.reinforcement || {};
    const seis = calc.seismicSummary || {};
    const soils = inp.soils || {};
    const iface = inp.interface || {};

    y = drawSectionHeader(doc, secNo++, 'Geometry, Geotechnical & Interface Data', y, 56, tocEntries);
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Parameter', 'Value', 'Parameter', 'Value']],
      body: [
        ['Facing Height (H)', `${geo.totalHeightH ?? '—'} m`, 'Embedment (Dm)', `${geo.embedmentDepthDm ?? '—'} m`],
        ['Deduction (HcBD)', `${geo.deductionHcBD ?? '—'} m`, 'Vertical Batter (β)', `${geo.verticalBatterDeg ?? 0}°`],
        ['Panel Thickness', `${geo.facingThicknessMm ?? '—'} mm`, 'Panel Width / Unit Wt', `${geo.facingPanelWidthMm ?? '—'} mm / ${geo.facingUnitWeight ?? '—'} kN/m³`],
        ['Groundwater (DWT)', `${geo.groundwaterDepthDWT ?? soils.groundwaterDepthDWT ?? '—'} m`, 'Interface δ / α', `${iface.deltaDeg ?? 0}° / ${iface.alphaExtensible ?? 0.8}`],
        ['Soil Factor fms,φ', `${iface.fmsPhi ?? '—'}`, 'Soil Factor fms,c', `${iface.fmsC ?? '—'}`],
      ],
      columnStyles: kvStyles,
    });
    y = doc.lastAutoTable.finalY + 4.5;

    const soilSwatches = [[186, 170, 146], [166, 152, 132], [142, 132, 118]];
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Soil Layer', "c' (kN/m²)", "φ' (°)", 'γ (kN/m³)', 'Provenance']],
      body: [
        ['Reinforced infill soil', soils.infill?.cohesion ?? 0, soils.infill?.frictionAngleDeg ?? 32, soils.infill?.unitWeight ?? 20, soils.infill?.source || 'DEFAULT'],
        ['Retained soil', soils.retained?.cohesion ?? 0, soils.retained?.frictionAngleDeg ?? 32, soils.retained?.unitWeight ?? 20, soils.retained?.source || 'DEFAULT'],
        ['Foundation soil', soils.foundation?.cohesion ?? 0, soils.foundation?.frictionAngleDeg ?? 30, soils.foundation?.unitWeight ?? 18, soils.foundation?.source || 'DEFAULT'],
      ],
      // 58 + 24 + 22 + 24 + 54 = 182mm
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 58, cellPadding: { top: 2.5, right: 2.2, bottom: 2.5, left: 7.5 } },
        1: { halign: 'right', cellWidth: 24 },
        2: { halign: 'right', cellWidth: 22 },
        3: { halign: 'right', cellWidth: 24 },
        4: { cellWidth: 54 },
      },
      didDrawCell: (data) => {
        if (data.section === 'body' && data.column.index === 0) {
          doc.setFillColor(...soilSwatches[data.row.index % soilSwatches.length]);
          doc.rect(data.cell.x + 2.5, data.cell.y + data.cell.height / 2 - 1.5, 3, 3, 'F');
        }
      },
    });
    y = doc.lastAutoTable.finalY + 8;

    if (Array.isArray(pav.layers) && pav.layers.length) {
      y = drawSectionHeader(doc, secNo++, 'Pavement Build-Up & External Loads', y, 48, tocEntries);
      autoTable(doc, {
        ...tableDefaults,
        startY: y,
        head: [['Layer', 'Thickness (m)', 'Unit Weight (kN/m³)', 'Load (kPa)']],
        body: [
          ...pav.layers.map((l) => [l.name, Number(l.thicknessM).toFixed(2), l.unitWeight, Number(l.loadKPa).toFixed(2)]),
          [
            { content: 'TOTAL', styles: { fontStyle: 'bold', fillColor: C.headBg, textColor: C.ink } },
            { content: `${pav.totalThicknessM ?? 0} m`, styles: { fontStyle: 'bold', fillColor: C.headBg, halign: 'right' } },
            { content: '—', styles: { fillColor: C.headBg, halign: 'right' } },
            { content: `${pav.totalLoadKPa ?? 0} kPa`, styles: { fontStyle: 'bold', fillColor: C.headBg, halign: 'right' } },
          ],
        ],
        // 56 + 42 + 42 + 42 = 182mm
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 56 },
          1: { halign: 'right', cellWidth: 42 },
          2: { halign: 'right', cellWidth: 42 },
          3: { halign: 'right', cellWidth: 42 },
        },
      });
      y = doc.lastAutoTable.finalY + 4;

      autoTable(doc, {
        ...tableDefaults,
        startY: y,
        body: [
          ['Dead Load (DL)', `${pav.deadLoadKPa ?? '—'} kPa${pav.deadLoadOverridden ? ' (Override)' : ''}`, 'Live Load (LL)', `${pav.liveLoadKPa ?? '—'} kPa`],
          ['Strip Load (SL)', `${pav.verticalStripLoadSL ?? '—'} kN/m`, 'Horizontal Strip (Sh)', `${pav.horizontalStripLoadSh ?? 0} kN/m`],
          ['Strip Width (b)', `${pav.stripWidthB ?? '—'} m`, 'Offset (d = b/2)', `${pav.stripDistanceD ?? '—'} m`],
        ],
        columnStyles: kvStyles,
      });
      y = doc.lastAutoTable.finalY + 8;
    }

    y = drawSectionHeader(doc, secNo++, 'Reinforcement Factors & Seismic Basis', y, 32, tocEntries);
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      body: [
        ['RFid / RFd / RFc', `${reinf.rfId ?? '—'} / ${reinf.rfD ?? '—'} / ${reinf.rfC ?? '—'}`, 'Total Factor (RFtotal)', `${reinf.rfTotal ?? '—'}`],
        ['Spacing (Sv)', `${reinf.verticalSpacingSv ?? inp.reinforcement?.verticalSpacingSv ?? '—'} m`, 'Test Evidence', reinf.testEvidenceConfirmed ? 'Confirmed' : 'Pending verification'],
        ['Seismic Method', seis.method || '—', 'Ah / kh (g)', `${seis.ah ?? '—'}`],
      ],
      columnStyles: kvStyles,
    });
    y = doc.lastAutoTable.finalY + 8;

    const sizing = calc.sizingSummary?.layers || inp.sizing?.layers || [];
    if (sizing.length) {
      y = drawSectionHeader(doc, secNo++, 'Reinforcement Layer Schedule', y, 36, tocEntries);
      autoTable(doc, {
        ...tableDefaults,
        startY: y,
        head: [['Layer', 'Sv (m)', 'Elev (m)', 'Grade', 'Tult (kN/m)', 'RFtot', 'Td (kN/m)', 'Length (m)', 'Lock']],
        body: sizing.map((l) => [
          `J${l.layerNo}`,
          l.spacingM,
          l.elevationM ?? '—',
          l.grade,
          l.tUltPerMeterKNm ?? '—',
          l.rfTotal ?? '—',
          l.tdPerMeterKNm ?? '—',
          l.trialLengthM,
          l.locked ? 'Yes' : 'No',
        ]),
        // 13+15+17+32+23+16+23+25+18 = 182mm
        styles: { ...tableDefaults.styles, fontSize: 6.5 },
        headStyles: { ...tableDefaults.headStyles, fontSize: 6.4 },
        bodyStyles: { ...tableDefaults.bodyStyles, fontSize: 6.6 },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 13 },
          1: { halign: 'right', cellWidth: 15 },
          2: { halign: 'right', cellWidth: 17 },
          3: { cellWidth: 32 },
          4: { halign: 'right', cellWidth: 23 },
          5: { halign: 'right', cellWidth: 16 },
          6: { halign: 'right', cellWidth: 23 },
          7: { halign: 'right', fontStyle: 'bold', textColor: C.ink, cellWidth: 25 },
          8: { halign: 'center', cellWidth: 18 },
        },
      });
      y = doc.lastAutoTable.finalY + 8;
    }

    if (Array.isArray(calc.checks) && calc.checks.length) {
      y = drawSectionHeader(doc, secNo++, 'Stability & Engineering Checks', y, 44, tocEntries);
      y = drawCheckSummaryBar(doc, calc.checks, y);
      autoTable(doc, {
        ...tableDefaults,
        startY: y,
        head: [['Family', 'Check', 'Demand', 'Resistance', 'Util.', 'Status', 'Clause Ref']],
        body: calc.checks.map((c) => [
          c.family,
          c.name,
          `${c.demand} ${c.units}`,
          `${c.resistance} ${c.units}`,
          c.utilization ?? '—',
          '',
          c.clauseRef,
        ]),
        // 22+38+24+24+18+29+27 = 182mm
        headStyles: { ...tableDefaults.headStyles, fontSize: 6.4 },
        bodyStyles: { ...tableDefaults.bodyStyles, fontSize: 6.5 },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 22 },
          1: { cellWidth: 38 },
          2: { halign: 'right', cellWidth: 24 },
          3: { halign: 'right', cellWidth: 24 },
          4: { halign: 'center', cellWidth: 18, cellPadding: { top: 2.0, right: 1.8, bottom: 4.5, left: 1.8 }, minCellHeight: 9.5 },
          5: { halign: 'center', cellWidth: 29, minCellHeight: 9.5 },
          6: { cellWidth: 27, textColor: C.slate },
        },
        didDrawCell: (data) => {
          if (data.section === 'body' && data.column.index === 4) {
            const num = parseFloat(String(data.cell.raw));
            if (Number.isFinite(num) && num >= 0) {
              const barW = data.cell.width - 4.4;
              const bx = data.cell.x + 2.2;
              const by = data.cell.y + data.cell.height - 2.2;
              const color = num > 1 ? C.failDot : num >= 0.85 ? C.warnDot : C.passDot;
              doc.setFillColor(...C.border);
              doc.rect(bx, by, barW, 0.9, 'F');
              doc.setFillColor(...color);
              doc.rect(bx, by, barW * Math.min(1, num), 0.9, 'F');
            }
          }
          if (data.section === 'body' && data.column.index === 5) {
            const rawStatus = calc.checks[data.row.index]?.status;
            drawStatusPill(doc, rawStatus, data.cell.x + data.cell.width / 2, data.cell.y + (data.cell.height - 5.2) / 2, {
              align: 'center',
              maxWidth: data.cell.width - 2.5,
              fontSize: 5.1,
            });
          }
        },
      });
      y = doc.lastAutoTable.finalY + 8;
    }
  }

  // Warnings & Missing Evidence
  const warnings = [...(calc.missingEvidence || []), ...(calc.warnings || [])];
  if (warnings.length) {
    y = drawSectionHeader(doc, secNo++, 'Warnings, Assumptions & Missing Evidence', y, 28, tocEntries);
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['#', 'Advisory / Engineering Review Item']],
      headStyles: {
        fillColor: C.warnBg,
        textColor: C.warnTx,
        fontSize: 7.0,
        fontStyle: 'bold',
        lineWidth: 0.28,
        lineColor: C.borderStrong,
      },
      body: warnings.map((w, i) => [String(i + 1), String(w)]),
      // 10 + 172 = 182mm
      columnStyles: {
        0: { cellWidth: 10, halign: 'center', fontStyle: 'bold', textColor: C.warnTx },
        1: { cellWidth: 172 },
      },
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  // Audit Trail
  const history = Array.isArray(design.workflowHistory) ? design.workflowHistory.slice(0, 10) : [];
  if (history.length) {
    y = drawSectionHeader(doc, secNo++, 'Revision & Approval Audit Trail', y, 28, tocEntries);
    autoTable(doc, {
      ...tableDefaults,
      startY: y,
      head: [['Timestamp', 'Actor', 'Action', 'Details']],
      body: history.map((h) => [
        h.timestamp ? formatReportDate(new Date(h.timestamp)) : '—',
        h.actorName || 'System',
        h.action || '—',
        h.comment || h.reason || `Rev R${design.revision || 1}`,
      ]),
      // 36 + 32 + 32 + 82 = 182mm
      columnStyles: {
        0: { cellWidth: 36 },
        1: { cellWidth: 32 },
        2: { cellWidth: 32, fontStyle: 'bold' },
        3: { cellWidth: 82 },
      },
    });
    y = doc.lastAutoTable.finalY + 8;
  }

  // Sign-off & Seal Block
  y = drawSectionHeader(doc, secNo++, 'Document Sign-Off & Approval', y, 40, tocEntries);
  drawSignOffSection(
    doc,
    {
      preparedBy: design.createdByName || 'SmartWall Engineer',
      reviewerName: design.reviewerName,
      approverName: design.approverName,
      shortDate,
    },
    y
  );

  // Backfill exact TOC page numbers on Page 2
  doc.setPage(2);
  drawTocBox(doc, tocEntries, tocBoxY, reservedTocHeight);

  // Stamp running header, subtle diagonal watermark & footer on Pages 2..N
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 2; i <= pageCount; i++) {
    doc.setPage(i);
    drawRunningHeader(doc, ctx);
    drawWatermark(doc, projectCode, 0.045);
    drawRunningFooter(doc, i, pageCount, ctx);
  }

  const safeCode = String(design.designCode || 'smartwall-design').replace(/[^a-zA-Z0-9._-]+/g, '_');
  const safeProj = String(projectCode || '').replace(/[^a-zA-Z0-9._-]+/g, '_');
  const fileName = `TECHFAB_${safeProj ? `${safeProj}_` : ''}${safeCode}_R${design.revision || 1}.pdf`;

  const blob = doc.output('blob');
  const blobUrl = URL.createObjectURL(blob);
  const sizeKb = Math.max(1, Math.round(blob.size / 1024));

  return { doc, blob, blobUrl, fileName, pageCount, sizeKb, headerCtx: ctx };
}

// Primary entry point — opens fast PDF preview modal first, user clicks Download inside
export async function exportSmartWallDesignPdf(design) {
  if (!design) return;

  if (previewState.blobUrl) {
    try {
      URL.revokeObjectURL(previewState.blobUrl);
    } catch {
      // ignore
    }
  }

  emitPreview({
    open: true,
    loading: true,
    error: '',
    blobUrl: '',
    title: design.name || 'SmartWall Design Report',
    subtitle: `${design.designCode || 'SW-DESIGN'} · Revision R${design.revision || 1}`,
    fileName: '',
    pageCount: 0,
    sizeKb: 0,
  });

  try {
    await new Promise((r) => setTimeout(r, 20));
    const result = await buildSmartWallPdf(design);
    emitPreview({
      open: true,
      loading: false,
      error: '',
      blobUrl: result.blobUrl,
      fileName: result.fileName,
      title: design.name || 'SmartWall Design Report',
      subtitle: `${result.headerCtx.projectCode} · ${result.headerCtx.locationLabel}`,
      pageCount: result.pageCount,
      sizeKb: result.sizeKb,
    });
  } catch (err) {
    emitPreview({
      open: true,
      loading: false,
      error: err?.message || 'Unexpected error while building PDF.',
    });
    throw err;
  }
}

export async function downloadSmartWallDesignPdf(design) {
  const { blobUrl, fileName } = await buildSmartWallPdf(design);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
}
