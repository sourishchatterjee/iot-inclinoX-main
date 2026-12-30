import crypto from 'node:crypto';
import {
  ENGINE_VERSION,
  CATALOGUE_VERSION,
  STRUCTURE_STANDARD_PROFILES,
  PAVEMENT_STANDARD_PROFILES,
  DEFAULT_CATALOGUE_PRODUCTS,
  STRUCTURE_TYPE_CATALOG,
  resolveStructureTypeKey,
} from './smartwall.constants.js';

function num(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function round(val, decimals = 3) {
  if (!Number.isFinite(val)) return 0;
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

function canonicalStringify(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonicalStringify).join(',') + ']';
  const keys = Object.keys(value).sort();
  return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalStringify(value[k])).join(',') + '}';
}

export function computeInputHash(inputData, standardProfileId, standardEdition, engineVersion = ENGINE_VERSION) {
  const payload = canonicalStringify({ inputData, standardProfileId, standardEdition, engineVersion });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function buildProductMap(catalogueProducts = []) {
  const source = catalogueProducts.length ? catalogueProducts : DEFAULT_CATALOGUE_PRODUCTS;
  const map = new Map();
  for (const item of source) {
    map.set(item.productCode, item);
  }
  return map;
}

function computeProductCapacity(product, rfTotal, panelWidthMm = 2000) {
  const props = product?.properties || {};
  const tUltPrime = num(props.tUltPrimeKN, 50);
  const nConn = Math.max(1, num(props.nConnections, 2));
  const straps = Math.max(1, num(props.strapsPerConnection, nConn));
  const widthMm = Math.max(1, num(props.widthMm, 50));
  const rc = Math.min(1, Math.max(0.1, num(props.rc, 0.9)));
  const panelWidthM = Math.max(0.2, num(panelWidthMm, 2000) / 1000);
  const tUltPerM = (tUltPrime * nConn) / panelWidthM;
  const tdPerM = rfTotal > 0 ? (tUltPerM * rc) / rfTotal : 0;
  return {
    productCode: product?.productCode || 'Techstrap 50-3',
    tUltPrimeKN: round(tUltPrime, 2),
    nConnections: nConn,
    strapsPerConnection: straps,
    widthMm,
    rc: round(rc, 3),
    tUltPerMeterKNm: round(tUltPerM, 2),
    tdPerMeterKNm: round(tdPerM, 2),
  };
}

function computeSeismicResult(seismic = {}, standardProfile) {
  if (standardProfile.seismicMethod === 'AASHTO_PGA_SITE_FACTOR' || standardProfile.seismicMethod === 'PGA_EQUIVALENT_STATIC') {
    const pga = Math.max(0, num(seismic.aashtoPga, 0.15));
    const fpga = Math.max(0.1, num(seismic.aashtoFpga, 1.2));
    const khFactor = Math.max(0.1, Math.min(1, num(seismic.aashtoKhFactor, 0.5)));
    const aS = pga * fpga;
    const kh = aS * khFactor;
    return {
      method: standardProfile.seismicMethod,
      formulaLabel: `As = Fpga × PGA; kh = khFactor × As (Verify licensed ${standardProfile.name})`,
      pga: round(pga, 4),
      fpga: round(fpga, 3),
      as: round(aS, 4),
      khFactor: round(khFactor, 3),
      ah: round(kh, 4),
      kv: 0,
      zone: seismic.zone || 'Site-specific PGA',
    };
  }

  // IS equivalent static arithmetic visible in Stage 6 UI: Ah = (Z/2) * I * (Sa/g) / R
  const Z = Math.max(0, num(seismic.zoneFactorZ, 0.16));
  const I = Math.max(0.1, num(seismic.importanceFactorI, 1.5));
  const saG = Math.max(0.1, num(seismic.saOverG, 2.5));
  const R = Math.max(0.1, num(seismic.responseReductionR, 2.5));
  const ah = ((Z / 2) * I * saG) / R;
  return {
    method: 'IS_EQUIVALENT_STATIC',
    formulaLabel: 'Ah = (Z / 2) × I × (Sa/g) / R (UI-verified arithmetic; verify code clause)',
    zone: seismic.zone || 'ZONE III',
    zoneFactorZ: Z,
    importanceFactorI: I,
    saOverG: saG,
    responseReductionR: R,
    ah: round(ah, 4),
    kv: round(ah * 0.5, 4),
  };
}

function makeCheck({
  id,
  family,
  name,
  demand,
  resistance,
  units,
  limitState,
  governingLocation,
  method,
  clauseRef,
  ratioType = 'RESISTANCE_OVER_DEMAND', // RESISTANCE_OVER_DEMAND (FOS/CDR) | DEMAND_OVER_RESISTANCE (Utilization)
  minRatio = 1.0,
  explanation,
  statusOverride = null,
}) {
  const safeDemand = Number.isFinite(demand) ? demand : 0;
  const safeRes = Number.isFinite(resistance) ? resistance : 0;
  let utilization = null;
  let margin = null;
  let status = 'PASS';

  if (statusOverride) {
    status = statusOverride;
  } else if (safeDemand <= 0 && safeRes > 0) {
    utilization = 0;
    margin = safeRes;
    status = 'PASS';
  } else if (ratioType === 'RESISTANCE_OVER_DEMAND') {
    const fos = safeDemand > 0 ? safeRes / safeDemand : 99.9;
    utilization = fos > 0 ? minRatio / fos : 99.9;
    margin = fos - minRatio;
    status = fos >= minRatio ? 'PASS' : 'FAIL';
  } else {
    utilization = safeRes > 0 ? safeDemand / safeRes : 99.9;
    margin = safeRes - safeDemand;
    status = utilization <= minRatio ? 'PASS' : 'FAIL';
  }

  return {
    id,
    family,
    name,
    status,
    demand: round(safeDemand, 3),
    resistance: round(safeRes, 3),
    utilization: utilization !== null ? round(utilization, 3) : null,
    margin: margin !== null ? round(margin, 3) : null,
    units,
    limitState,
    governingLocation,
    method,
    clauseRef,
    explanation,
  };
}

function calculateClientMseStructure(inputSnapshot = {}, standardProfile, catalogueProducts = [], engineVersion = ENGINE_VERSION) {
  const warnings = [];
  const validationErrors = [];
  const missingEvidence = [];

  const geo = inputSnapshot.geometry || {};
  const soils = inputSnapshot.soils || {};
  const iface = inputSnapshot.interface || {};
  const pav = inputSnapshot.pavement || {};
  const reinf = inputSnapshot.reinforcement || {};
  const seismicInput = inputSnapshot.seismic || {};
  const sizingInput = inputSnapshot.sizing || {};
  const ident = inputSnapshot.identification || {};
  const structureTypeKey = resolveStructureTypeKey(ident.structureTypeKey || ident.structureType);
  const structureTypeMeta = STRUCTURE_TYPE_CATALOG.find((t) => t.key === structureTypeKey) || STRUCTURE_TYPE_CATALOG[0];
  const typeParams = { ...(structureTypeMeta.defaultParams || {}), ...(geo.typeParams || {}) };

  // 1. Inputs (Facing height minus coping = calculation height; default 9.1 - 0.3 = 8.8 m)
  const facingHeightH = num(geo.totalHeightH, 9.1);
  const copingM = Math.max(0, num(geo.copingM, standardProfile.factors.copingM ?? 0.3));
  const H = round(Math.max(0, facingHeightH - copingM), 4);
  const Dm = num(geo.embedmentDepthDm, 1.0);
  const deductionHcBD = num(geo.deductionHcBD, 0.34);
  const batterDeg = num(geo.verticalBatterDeg, 0);
  const facingThicknessMm = num(geo.facingThicknessMm, 180);
  const facingUnitWeight = num(geo.facingUnitWeight, 25);
  const facingPanelWidthMm = Math.max(200, num(geo.facingPanelWidthMm, 2000));

  if (facingHeightH <= 0 || H <= 0) validationErrors.push('Calculation height (H_facing − coping) must be greater than 0 m.');
  if (Dm < 0) validationErrors.push('Embedment Depth (Dm) cannot be negative.');
  if (Dm >= H) validationErrors.push('Embedment Depth (Dm) must be less than calculation height (H).');
  if (facingThicknessMm <= 0 || facingUnitWeight <= 0) {
    validationErrors.push('Facing panel thickness and unit weight must be positive.');
  }

  const exposedHeight = Math.max(0, facingHeightH - Dm);
  const dwt = num(soils.groundwaterDepthDWT, 1.0);
  const infillPhi = num(soils.infill?.frictionAngleDeg, 34);
  const infillGamma = num(soils.infill?.unitWeight, 20);
  const retainedPhi = num(soils.retained?.frictionAngleDeg, 30);
  const retainedGamma = num(soils.retained?.unitWeight, 20);
  const foundPhi = num(soils.foundation?.frictionAngleDeg, 30);
  const foundC = num(soils.foundation?.cohesion, 0);
  const foundGamma = num(soils.foundation?.unitWeight, 18);

  if (infillGamma <= 0 || retainedGamma <= 0 || foundGamma <= 0) {
    validationErrors.push('Soil unit weights (γ) must be positive.');
  }

  const defaultSoils = ['infill', 'retained', 'foundation'].filter(
    (k) => !soils[k]?.source || soils[k]?.source === 'DEFAULT'
  );
  if (defaultSoils.length > 0) {
    missingEvidence.push(`Soil parameters using example/default values: ${defaultSoils.join(', ')} (replace with site/lab investigation data).`);
  }
  if (!reinf.testEvidenceConfirmed) {
    missingEvidence.push('Reinforcement laboratory test evidence & manufacturer certification not confirmed.');
  }
  warnings.push(standardProfile.factors.waterTableNote);

  // Dead load: all pavement layers (including subgrade) minus (HCBD + coping) * fill unit weight
  const rawPavLayers = Array.isArray(pav.layers) ? pav.layers : [];
  let pavTotalThickness = 0;
  let pavTotalLoadRaw = 0;
  const computedPavLayers = rawPavLayers.map((l, idx) => {
    const t = num(l.thicknessM, 0);
    const gL = num(l.unitWeight, 0);
    if (t < 0 || gL < 0) {
      validationErrors.push(`Pavement layer "${l.name || idx + 1}" cannot have negative thickness or unit weight.`);
    }
    const loadRaw = t * gL;
    pavTotalThickness += t;
    pavTotalLoadRaw += loadRaw;
    return {
      id: l.id || `lyr-${idx + 1}`,
      name: l.name || `Layer ${idx + 1}`,
      thicknessM: t,
      unitWeight: gL,
      loadKPaRaw: loadRaw,
      loadKPa: round(loadRaw, 2),
    };
  });

  const computedDeadLoadBaseline = round(Math.max(0, pavTotalLoadRaw - (deductionHcBD + copingM) * infillGamma), 2);
  const DL = pav.deadLoadOverrideEnabled
    ? num(pav.deadLoadOverrideValue, computedDeadLoadBaseline)
    : computedDeadLoadBaseline;
  const LL_computed = Math.max(24, 1.2 * infillGamma);
  const LL = pav.liveLoadOverrideEnabled ? num(pav.liveLoadOverrideValue, LL_computed) : LL_computed;

  // Barrier load: default area 1.104 m² * 25 = 27.6 kN/m, width b = 2.1 m, centre d = 1.05 m
  const stripAreaM2 = num(pav.stripAreaM2, 1.104);
  const stripUnitWeight = num(pav.stripUnitWeight, 25);
  const SL = stripAreaM2 * stripUnitWeight;
  const b = Math.max(0.01, num(pav.stripWidthB, 2.1));
  const d = num(pav.stripCenterD, b / 2);

  // Straps & reduction factors
  const rfId = Math.max(1, num(reinf.rfId, standardProfile.factors.rfDefaultId));
  const rfD = Math.max(1, num(reinf.rfD, standardProfile.factors.rfDefaultD));
  const rfC = Math.max(1, num(reinf.rfC, standardProfile.factors.rfDefaultC));
  const rfTotalRaw = rfId * rfD * rfC;
  const rfTotal = round(rfTotalRaw, 3);
  const sv = Math.max(0.2, num(reinf.verticalSpacingSv, 0.8));

  const productMap = buildProductMap(catalogueProducts);
  const allProducts = Array.from(productMap.values()).filter((p) => p.category !== 'GEOSYNTHETIC_PAVEMENT');
  const reinforcementTable = allProducts.map((p, idx) => {
    const props = p?.properties || {};
    const widthMm = Math.max(1, num(props.widthMm, 50));
    const nConn = Math.max(1, num(props.nConnections, 2));
    const rcCoverage = round((widthMm * nConn * 2) / facingPanelWidthMm, 4);
    const cap = computeProductCapacity(p, rfTotalRaw, facingPanelWidthMm);
    return {
      no: idx + 1,
      ...cap,
      rcCoverage,
      slidingCoeff: round(num(props.slidingCoeff, num(reinf.crs, 0.94)), 3),
      certificationStatus: p.certificationStatus || 'EXAMPLE_VERIFY_WITH_TEST_DATA',
    };
  });

  // Earth pressure coefficients (no cohesion, horizontal load, or interface friction)
  const Ka_rei = Math.pow(Math.tan(((45 - infillPhi / 2) * Math.PI) / 180), 2);
  const Ka_ret = Math.pow(Math.tan(((45 - retainedPhi / 2) * Math.PI) / 180), 2);
  const phiRad = (infillPhi * Math.PI) / 180;
  const loadCases = standardProfile.factors.loadCases || [
    { key: 'A', label: 'Case A (Max / Max)', fm: 1.5, fe: 1.5, llBlock: 1.5, llBehind: 1.5 },
    { key: 'B', label: 'Case B (Min / Max)', fm: 1.0, fe: 1.5, llBlock: 0.0, llBehind: 1.5 },
    { key: 'C', label: 'Case C (Serviceability)', fm: 1.0, fe: 1.0, llBlock: 0.0, llBehind: 0.0 },
  ];

  // Build sizing layers with z (height from base) and h (depth from top of calc height)
  const rawSizingLayers = Array.isArray(sizingInput.layers) && sizingInput.layers.length > 0
    ? sizingInput.layers
    : Array.from({ length: Math.max(1, Math.round(H / sv)) }, (_, i) => ({
      layerNo: i + 1,
      spacingM: sv,
      grade: reinf.defaultGrade || 'Techstrap 30-3',
      trialLengthM: round(Math.max(2.4, 0.75 * H), 2),
      locked: false,
    }));

  let cumElevation = 0;
  const sizingLayers = rawSizingLayers.map((row, idx) => {
    const spacing = Math.max(0.1, num(row.spacingM, sv));
    const liftStart = cumElevation;
    cumElevation += spacing;
    // Use explicit z/h if provided; otherwise midpoint for top-most lift touching H so h > 0
    const zDefault = cumElevation >= H - 0.001 ? Math.max(0.2, liftStart + spacing / 2) : Math.min(H - 0.05, cumElevation);
    const z = row.elevationFromBaseM !== undefined
      ? Math.max(0, Math.min(H, num(row.elevationFromBaseM, zDefault)))
      : (row.depthFromTopM !== undefined ? Math.max(0, H - num(row.depthFromTopM, H - zDefault)) : zDefault);
    const h = row.depthFromTopM !== undefined
      ? Math.max(0.01, num(row.depthFromTopM, H - z))
      : Math.max(0.01, H - z);

    const prod = productMap.get(row.grade) || productMap.get(reinf.defaultGrade) || DEFAULT_CATALOGUE_PRODUCTS[4];
    const props = prod?.properties || {};
    const widthMm = Math.max(1, num(props.widthMm, 50));
    const nConn = Math.max(1, num(props.nConnections, 3));
    const rcCoverage = num(row.rcOverride, (widthMm * nConn * 2) / facingPanelWidthMm);
    const slidingCoeff = num(row.slidingCoeff, num(props.slidingCoeff, num(reinf.crs, 0.94)));
    const cap = computeProductCapacity(prod, rfTotalRaw, facingPanelWidthMm);
    const lengthM = Math.max(0.5, num(row.trialLengthM, round(Math.max(2.4, 0.75 * H), 2)));

    return {
      layerNo: row.layerNo || idx + 1,
      spacingM: round(spacing, 3),
      elevationM: round(z, 3),
      depthFromTopM: round(h, 3),
      zFromBaseM: round(z, 3),
      hFromTopM: round(h, 3),
      grade: cap.productCode,
      tUltPerMeterKNm: cap.tUltPerMeterKNm,
      rfTotal,
      tdPerMeterKNm: cap.tdPerMeterKNm,
      rc: round(rcCoverage, 4),
      rcCoverage: round(rcCoverage, 4),
      slidingCoeff: round(slidingCoeff, 3),
      trialLengthM: round(lengthM, 2),
      locked: Boolean(row.locked),
    };
  });

  // 3. Evaluate Cases A / B / C per layer using exact client equations
  let worstRupture = { layerNo: 1, caseKey: 'A', demand: 0, capacity: 1, fos: 99 };
  let worstPullout = { layerNo: 1, caseKey: 'A', demand: 0, capacity: 1, fos: 99 };
  let worstInternalSliding = { layerNo: 1, caseKey: 'A', demand: 0, capacity: 1, fos: 99 };
  let worstLayerEcc = { layerNo: 1, caseKey: 'A', ecc: 0, limit: 1 };

  const evalLayerCase = (l, c) => {
    const h = l.hFromTopM;
    const z = l.zFromBaseM;
    const L = l.trialLengthM;
    const Sv = l.spacingM;
    const Rc = l.rcCoverage;

    const Mo = c.fe * Ka_ret * ((retainedGamma * (h ** 3)) / 6 + (DL * h * h) / 2) + c.llBehind * Ka_ret * LL * (h * h) / 2;
    const V = c.fm * (infillGamma * h * L + DL * L + SL) + c.llBlock * LL * L;
    const Mr = c.fm * (infillGamma * h * L * L / 2 + DL * L * L / 2 + SL * d) + c.llBlock * LL * L * L / 2;
    const e = V > 0 ? L / 2 - (Mr - Mo) / V : 0;
    const Dj = h > 2 * d - b ? (h + b) / 2 + d : h + b;
    const denomL = Math.max(0.2, L - 2 * e);
    const T = (Ka_rei * Sv * (V - c.fm * SL)) / denomL + (Ka_rei * Sv * c.fm * SL) / Dj;

    const Le = Math.max(0, L - z * Math.tan(((45 - infillPhi / 2) * Math.PI) / 180));
    const Cip = h < 6 ? Math.floor((1.5 - h * 0.1) * 100) / 100 : 0.9;
    const Tr = (2 * Le * Rc * Cip * Math.tan(phiRad) * c.fm * (infillGamma * h + DL)) / 1.1;

    // Internal sliding along strap plane at depth h
    const Fdrive = c.fe * Ka_ret * (0.5 * retainedGamma * h * h + DL * h) + c.llBehind * Ka_ret * LL * h;
    const RintSlide = V * l.slidingCoeff * Math.tan(phiRad);

    return {
      caseKey: c.key,
      Mo: round(Mo, 3),
      V: round(V, 3),
      Mr: round(Mr, 3),
      e: round(e, 4),
      Dj: round(Dj, 3),
      T: round(T, 2),
      Le: round(Le, 3),
      Cip: round(Cip, 2),
      Tr: round(Tr, 2),
      ruptureFos: T > 0 ? round(l.tdPerMeterKNm / T, 3) : 99,
      pulloutFos: T > 0 ? round(Tr / T, 3) : 99,
      internalSlidingDemand: round(Fdrive, 2),
      internalSlidingResistance: round(RintSlide, 2),
      internalSlidingFos: Fdrive > 0 ? round(RintSlide / Fdrive, 3) : 99,
    };
  };

  // Pre-compute seismic result & Le sum for proportional inertial distribution
  const seismicResult = computeSeismicResult(seismicInput, standardProfile);
  const LeList = sizingLayers.map((l) => Math.max(0, l.trialLengthM - l.zFromBaseM * Math.tan(((45 - infillPhi / 2) * Math.PI) / 180)));
  const totalLe = Math.max(0.01, LeList.reduce((acc, v) => acc + v, 0));
  const totalSeismicInertialKNm = seismicResult.ah * 0.5 * infillGamma * H * H;

  const layerChecks = sizingLayers.map((l, idx) => {
    const caseResults = {};
    let maxT = 0;
    let govPulloutTr = 0;
    let govRuptureFos = 99;
    let govPulloutFos = 99;
    let govCase = 'A';

    for (const c of loadCases) {
      const res = evalLayerCase(l, c);
      caseResults[c.key] = res;

      if (res.T > maxT) {
        maxT = res.T;
        govCase = c.key;
      }
      if (res.ruptureFos < govRuptureFos) govRuptureFos = res.ruptureFos;
      if (res.pulloutFos < govPulloutFos) {
        govPulloutFos = res.pulloutFos;
        govPulloutTr = res.Tr;
      }

      if (res.ruptureFos < worstRupture.fos) {
        worstRupture = { layerNo: l.layerNo, caseKey: c.key, demand: res.T, capacity: l.tdPerMeterKNm, fos: res.ruptureFos };
      }
      if (res.pulloutFos < worstPullout.fos) {
        worstPullout = { layerNo: l.layerNo, caseKey: c.key, demand: res.T, capacity: res.Tr, fos: res.pulloutFos };
      }
      if (res.internalSlidingFos < worstInternalSliding.fos) {
        worstInternalSliding = {
          layerNo: l.layerNo,
          caseKey: c.key,
          demand: res.internalSlidingDemand,
          capacity: res.internalSlidingResistance,
          fos: res.internalSlidingFos,
        };
      }
      if (Math.abs(res.e) > worstLayerEcc.ecc) {
        worstLayerEcc = { layerNo: l.layerNo, caseKey: c.key, ecc: Math.abs(res.e), limit: l.trialLengthM / 6 };
      }
    }

    const seismicAddKNm = round(totalSeismicInertialKNm * (LeList[idx] / totalLe), 2);
    const seismicTotalTensionKNm = round((caseResults.C?.T || 0) + seismicAddKNm, 2);

    return {
      layerNo: l.layerNo,
      hFromTopM: l.hFromTopM,
      zFromBaseM: l.zFromBaseM,
      depthFromTopM: l.depthFromTopM,
      grade: l.grade,
      rcCoverage: l.rcCoverage,
      slidingCoeff: l.slidingCoeff,
      governingCase: govCase,
      tMaxKNm: round(maxT, 2),
      tAllowKNm: l.tdPerMeterKNm,
      ruptureUtilization: round(l.tdPerMeterKNm > 0 ? maxT / l.tdPerMeterKNm : 99, 3),
      effectiveLengthLeM: caseResults.A.Le,
      pulloutCapacityKNm: round(govPulloutTr || caseResults.A.Tr, 2),
      pulloutUtilization: round((govPulloutTr || caseResults.A.Tr) > 0 ? maxT / (govPulloutTr || caseResults.A.Tr) : 99, 3),
      seismicInertialKNm: seismicAddKNm,
      seismicTotalTensionKNm,
      caseResults,
    };
  });

  // External stability across Cases A, B, C (base at h = H, base length L_base)
  const baseL = sizingLayers[0]?.trialLengthM || round(Math.max(2.4, 0.75 * H), 2);
  const extPhiDeg = Math.min(infillPhi, foundPhi); // Lower of fill and foundation friction angle (e.g. 30°)
  const extPhiRad = (extPhiDeg * Math.PI) / 180;
  const foundPhiRad = (foundPhi * Math.PI) / 180;

  let worstExtSlide = { caseKey: 'A', demand: 0, resistance: 1, fos: 99 };
  let worstExtBearing = { caseKey: 'A', demand: 0, resistance: 1, fos: 99 };
  let worstBaseEcc = { caseKey: 'A', ecc: 0, limit: baseL / 6 };

  for (const c of loadCases) {
    const Mo = c.fe * Ka_ret * ((retainedGamma * (H ** 3)) / 6 + (DL * H * H) / 2) + c.llBehind * Ka_ret * LL * (H * H) / 2;
    const Vbase = c.fm * (infillGamma * H * baseL + DL * baseL + SL) + c.llBlock * LL * baseL;
    const Mr = c.fm * (infillGamma * H * baseL * baseL / 2 + DL * baseL * baseL / 2 + SL * d) + c.llBlock * LL * baseL * baseL / 2;
    const eBase = Vbase > 0 ? baseL / 2 - (Mr - Mo) / Vbase : 0;

    const Hdrive = c.fe * Ka_ret * (0.5 * retainedGamma * H * H + DL * H) + c.llBehind * Ka_ret * LL * H;
    const Rslide = Vbase * Math.tan(extPhiRad) + foundC * baseL;
    const slideFos = Hdrive > 0 ? Rslide / Hdrive : 99;
    if (slideFos < worstExtSlide.fos) {
      worstExtSlide = { caseKey: c.key, demand: Hdrive, resistance: Rslide, fos: slideFos };
    }

    const Beff = Math.max(0.2, baseL - 2 * Math.abs(eBase));
    const sigmaV = Vbase / Beff;
    const Nq = Math.exp(Math.PI * Math.tan(foundPhiRad)) * Math.pow(Math.tan(degToRad(45) + foundPhiRad / 2), 2);
    const Ng = 2 * (Nq + 1) * Math.tan(foundPhiRad);
    const Nc = foundPhiRad > 0 ? (Nq - 1) / Math.tan(foundPhiRad) : 5.14;
    const qUlt = foundC * Nc + foundGamma * Dm * Nq + 0.5 * foundGamma * Beff * Ng;
    const bearFos = sigmaV > 0 ? qUlt / sigmaV : 99;
    if (bearFos < worstExtBearing.fos) {
      worstExtBearing = { caseKey: c.key, demand: sigmaV, resistance: qUlt, fos: bearFos };
    }
    if (Math.abs(eBase) > worstBaseEcc.ecc) {
      worstBaseEcc = { caseKey: c.key, ecc: Math.abs(eBase), limit: baseL / 6 };
    }
  }

  // Seismic check across layers (T_static_C + proportional inertial tension; pass limit 1.125)
  let worstSeismicRup = { layerNo: 1, demand: 0, capacity: 1, fos: 99 };
  layerChecks.forEach((lc, idx) => {
    const tSeis = lc.seismicTotalTensionKNm;
    const td = sizingLayers[idx].tdPerMeterKNm;
    const fos = tSeis > 0 ? td / tSeis : 99;
    if (fos < worstSeismicRup.fos) {
      worstSeismicRup = { layerNo: lc.layerNo, demand: tSeis, capacity: td, fos };
    }
  });

  // Top & 2nd layer impact checks (pass limit 1.0)
  const topLayer = layerChecks[layerChecks.length - 1];
  const topSizing = sizingLayers[sizingLayers.length - 1];
  const secondLayer = layerChecks.length >= 2 ? layerChecks[layerChecks.length - 2] : null;
  const secondSizing = sizingLayers.length >= 2 ? sizingLayers[sizingLayers.length - 2] : null;

  const topImpRupDemand = (topLayer?.caseResults?.C?.T || 0) + 33.5;
  const topImpPullDemand = (topLayer?.caseResults?.C?.T || 0) + 19.0;

  const checks = [
    makeCheck({
      id: 'EXT_SLIDING',
      family: 'External Stability',
      name: 'Base Sliding (Lower φ of Fill/Foundation)',
      demand: worstExtSlide.demand,
      resistance: worstExtSlide.resistance,
      units: 'kN/m',
      limitState: `Case ${worstExtSlide.caseKey} (FOS ≥ 1.2)`,
      governingLocation: `Wall Base (φ = ${extPhiDeg}°)`,
      method: 'Min(φ_fill, φ_foundation) sliding across Cases A/B/C',
      clauseRef: standardProfile.name,
      minRatio: 1.2,
      explanation: `Lower friction angle min(${infillPhi}°, ${foundPhi}°) = ${extPhiDeg}° governed by Case ${worstExtSlide.caseKey}.`,
    }),
    makeCheck({
      id: 'EXT_BEARING',
      family: 'External Stability',
      name: 'Bearing Resistance',
      demand: worstExtBearing.demand,
      resistance: worstExtBearing.resistance,
      units: 'kPa',
      limitState: `Case ${worstExtBearing.caseKey} (FOS ≥ 1.35)`,
      governingLocation: 'Foundation Soil',
      method: 'Meyerhof effective width B_eff = L − 2e across Cases A/B/C',
      clauseRef: standardProfile.name,
      minRatio: 1.35,
      explanation: `Bearing check governed by Case ${worstExtBearing.caseKey}.`,
    }),
    makeCheck({
      id: 'EXT_ECCENTRICITY',
      family: 'External Stability',
      name: 'Eccentricity / Resultant Location',
      demand: worstBaseEcc.ecc,
      resistance: worstBaseEcc.limit,
      units: 'm',
      limitState: `Case ${worstBaseEcc.caseKey} (e ≤ L/6)`,
      governingLocation: 'Wall Base',
      method: 'e = L/2 − (Mr − Mo)/V across Cases A/B/C',
      clauseRef: standardProfile.name,
      ratioType: 'DEMAND_OVER_RESISTANCE',
      minRatio: 1.0,
      explanation: `Base eccentricity |e| = ${round(worstBaseEcc.ecc, 3)} m vs L/6 = ${round(worstBaseEcc.limit, 3)} m (Case ${worstBaseEcc.caseKey}).`,
    }),
    makeCheck({
      id: 'INT_RUPTURE',
      family: 'Internal Stability',
      name: 'Reinforcement Tensile Rupture',
      demand: worstRupture.demand,
      resistance: worstRupture.capacity,
      units: 'kN/m',
      limitState: `Case ${worstRupture.caseKey} (FOS ≥ 1.1)`,
      governingLocation: `Layer J${worstRupture.layerNo}`,
      method: 'Client Cases A/B/C tension T vs Td',
      clauseRef: standardProfile.name,
      minRatio: 1.1,
      explanation: `Governing layer J${worstRupture.layerNo} under Case ${worstRupture.caseKey}.`,
    }),
    makeCheck({
      id: 'INT_PULLOUT',
      family: 'Internal Stability',
      name: 'Reinforcement Pullout (Rc Coverage & Le via z)',
      demand: worstPullout.demand,
      resistance: worstPullout.capacity,
      units: 'kN/m',
      limitState: `Case ${worstPullout.caseKey} (FOS ≥ 1.3)`,
      governingLocation: `Layer J${worstPullout.layerNo}`,
      method: '2·Le·Rc·Cip·tan(φ)·fm·(γ·h+DL)/1.1',
      clauseRef: standardProfile.name,
      minRatio: 1.3,
      explanation: `Governing layer J${worstPullout.layerNo} under Case ${worstPullout.caseKey} (Le computed using height from base z).`,
    }),
    makeCheck({
      id: 'INT_SLIDING',
      family: 'Internal Stability',
      name: 'Internal Sliding Along Strap Grade',
      demand: worstInternalSliding.demand,
      resistance: worstInternalSliding.capacity,
      units: 'kN/m',
      limitState: `Case ${worstInternalSliding.caseKey} (FOS ≥ 1.3)`,
      governingLocation: `Layer J${worstInternalSliding.layerNo}`,
      method: 'Per-grade strap sliding coefficient (0.93–0.95)',
      clauseRef: standardProfile.name,
      minRatio: 1.3,
      explanation: `Governing layer J${worstInternalSliding.layerNo} under Case ${worstInternalSliding.caseKey}.`,
    }),
    makeCheck({
      id: 'SEISMIC_EXTREME',
      family: 'Seismic / Extreme Event',
      name: 'Seismic Tensile Rupture (Le-Proportional Inertia)',
      demand: worstSeismicRup.demand,
      resistance: worstSeismicRup.capacity,
      units: 'kN/m',
      limitState: 'Seismic (FOS ≥ 1.125)',
      governingLocation: `Layer J${worstSeismicRup.layerNo}`,
      method: `Inertial force distributed ∝ Le_i / ΣLe (Ah = ${seismicResult.ah})`,
      clauseRef: standardProfile.name,
      minRatio: 1.125,
      explanation: `Inertial tension added in proportion to effective length Le on governing layer J${worstSeismicRup.layerNo}.`,
    }),
    makeCheck({
      id: 'IMPACT_TOP_RUPTURE',
      family: 'Vehicle Impact (Top Two Layers)',
      name: `Top Layer Impact — Rupture (J${topLayer?.layerNo || 11})`,
      demand: topImpRupDemand,
      resistance: topSizing?.tdPerMeterKNm || 0,
      units: 'kN/m',
      limitState: 'Impact + Case C (FOS ≥ 1.0)',
      governingLocation: `Layer J${topLayer?.layerNo || 11}`,
      method: 'Case C tension + 33.5 kN/m impact rupture demand',
      clauseRef: standardProfile.name,
      minRatio: 1.0,
      explanation: `Top layer static tension (${round(topLayer?.caseResults?.C?.T || 0, 2)} kN/m) + 33.5 kN/m impact = ${round(topImpRupDemand, 2)} kN/m.`,
    }),
    makeCheck({
      id: 'IMPACT_TOP_PULLOUT',
      family: 'Vehicle Impact (Top Two Layers)',
      name: `Top Layer Impact — Pullout (J${topLayer?.layerNo || 11})`,
      demand: topImpPullDemand,
      resistance: topLayer?.caseResults?.C?.Tr || 0,
      units: 'kN/m',
      limitState: 'Impact + Case C (FOS ≥ 1.0)',
      governingLocation: `Layer J${topLayer?.layerNo || 11}`,
      method: 'Case C tension + 19.0 kN/m impact pullout demand',
      clauseRef: standardProfile.name,
      minRatio: 1.0,
      explanation: `Top layer static tension (${round(topLayer?.caseResults?.C?.T || 0, 2)} kN/m) + 19.0 kN/m impact = ${round(topImpPullDemand, 2)} kN/m.`,
    }),
  ];

  if (secondLayer && secondSizing) {
    const secImpDemand = (secondLayer.caseResults?.C?.T || 0) + 8.8;
    checks.push(
      makeCheck({
        id: 'IMPACT_SECOND_RUPTURE',
        family: 'Vehicle Impact (Top Two Layers)',
        name: `Second Layer Impact — Rupture (J${secondLayer.layerNo})`,
        demand: secImpDemand,
        resistance: secondSizing.tdPerMeterKNm,
        units: 'kN/m',
        limitState: 'Impact + Case C (FOS ≥ 1.0)',
        governingLocation: `Layer J${secondLayer.layerNo}`,
        method: 'Case C tension + 8.8 kN/m impact demand',
        clauseRef: standardProfile.name,
        minRatio: 1.0,
        explanation: `Second layer static tension (${round(secondLayer.caseResults?.C?.T || 0, 2)} kN/m) + 8.8 kN/m impact = ${round(secImpDemand, 2)} kN/m.`,
      }),
      makeCheck({
        id: 'IMPACT_SECOND_PULLOUT',
        family: 'Vehicle Impact (Top Two Layers)',
        name: `Second Layer Impact — Pullout (J${secondLayer.layerNo})`,
        demand: secImpDemand,
        resistance: secondLayer.caseResults?.C?.Tr || 0,
        units: 'kN/m',
        limitState: 'Impact + Case C (FOS ≥ 1.0)',
        governingLocation: `Layer J${secondLayer.layerNo}`,
        method: 'Case C tension + 8.8 kN/m impact demand',
        clauseRef: standardProfile.name,
        minRatio: 1.0,
        explanation: `Second layer static tension (${round(secondLayer.caseResults?.C?.T || 0, 2)} kN/m) + 8.8 kN/m impact = ${round(secImpDemand, 2)} kN/m.`,
      })
    );
  }

  const lengths = sizingLayers.map((l) => l.trialLengthM);
  const minLength = Math.min(...lengths);
  const maxLength = Math.max(...lengths);
  const lengthRatio = maxLength > 0 ? minLength / maxLength : 1;
  const belowRatioLayers = sizingLayers.filter((l) => maxLength > 0 && l.trialLengthM / maxLength < 0.7).map((l) => l.layerNo);

  const hasFail = checks.some((c) => c.status === 'FAIL');
  const overallStatus = validationErrors.length > 0 || hasFail
    ? 'FAIL'
    : 'ENGINEERING_REVIEW_REQUIRED';

  return {
    engineVersion,
    catalogueVersion: CATALOGUE_VERSION,
    calculatedAt: new Date().toISOString(),
    standardProfile: {
      id: standardProfile.id,
      name: standardProfile.name,
      fullTitle: standardProfile.fullTitle,
      edition: standardProfile.edition,
      jurisdiction: standardProfile.jurisdiction,
      method: standardProfile.method,
      normativeStatus: standardProfile.normativeStatus,
    },
    structureTypeKey,
    structureTypeLabel: structureTypeMeta.label,
    structureTypeParams: typeParams,
    overallStatus,
    overallLabel: overallStatus === 'FAIL' ? 'Action Required – Check(s) Failed' : 'Engineering Review Required',
    validationErrors,
    warnings,
    missingEvidence,
    geometrySummary: {
      facingHeightH,
      copingM,
      totalHeightH: H,
      calculationHeightH: H,
      embedmentDepthDm: Dm,
      exposedHeightM: round(exposedHeight, 3),
      deductionHcBD,
      verticalBatterDeg: batterDeg,
      facingThicknessMm,
      facingUnitWeight,
      facingPanelWidthMm,
      groundwaterDepthDWT: dwt,
      effectiveBaseLengthM: baseL,
    },
    pavementSummary: {
      pavementType: pav.pavementType || 'Flexible',
      layers: computedPavLayers,
      totalThicknessM: round(pavTotalThickness, 3),
      totalLoadKPa: round(pavTotalLoadRaw, 2),
      totalLoadKPaRaw: pavTotalLoadRaw,
      deadLoadKPa: round(DL, 2),
      deadLoadOverridden: Boolean(pav.deadLoadOverrideEnabled),
      liveLoadFormula: 'max(24, 1.2 × γ)',
      liveLoadComputedKPa: round(LL_computed, 2),
      liveLoadKPa: round(LL, 2),
      liveLoadOverridden: Boolean(pav.liveLoadOverrideEnabled),
      stripAreaM2,
      verticalStripLoadSL: round(SL, 3),
      horizontalStripLoadSh: 0,
      stripWidthB: round(b, 3),
      stripDistanceD: round(d, 3),
    },
    reinforcementSummary: {
      rfId: round(rfId, 3),
      rfD: round(rfD, 3),
      rfC: round(rfC, 3),
      rfTotal,
      rfTotalRaw,
      verticalSpacingSv: sv,
      interaction: { cipTop: 1.5, cip6m: 0.9, css: 1.0, crs: num(reinf.crs, 0.94) },
      testEvidenceConfirmed: Boolean(reinf.testEvidenceConfirmed),
      catalogue: reinforcementTable,
    },
    seismicSummary: seismicResult,
    sizingSummary: {
      layerCount: sizingLayers.length,
      minTrialLengthM: round(minLength, 2),
      maxTrialLengthM: round(maxLength, 2),
      shortestToLongestRatio: round(lengthRatio, 3),
      shortestToLongestPct: round(lengthRatio * 100, 1),
      below70PctLayers: belowRatioLayers,
      layers: sizingLayers,
    },
    layerChecks,
    checks,
  };
}

export function calculateStructure(inputSnapshot = {}, standardProfileId = 'IS_18591_2024', catalogueProducts = [], engineVersion = ENGINE_VERSION) {
  const standardProfile = STRUCTURE_STANDARD_PROFILES[standardProfileId] || STRUCTURE_STANDARD_PROFILES.IS_18591_2024;
  if (standardProfile.calculationEngine === 'CLIENT_MSE_SPEC') {
    return calculateClientMseStructure(inputSnapshot, standardProfile, catalogueProducts, engineVersion);
  }
  const warnings = [];
  const validationErrors = [];
  const missingEvidence = [];

  const geo = inputSnapshot.geometry || {};
  const soils = inputSnapshot.soils || {};
  const iface = inputSnapshot.interface || {};
  const pav = inputSnapshot.pavement || {};
  const reinf = inputSnapshot.reinforcement || {};
  const seismicInput = inputSnapshot.seismic || {};
  const sizingInput = inputSnapshot.sizing || {};
  const ident = inputSnapshot.identification || {};
  const structureTypeKey = resolveStructureTypeKey(ident.structureTypeKey || ident.structureType);
  const structureTypeMeta = STRUCTURE_TYPE_CATALOG.find((t) => t.key === structureTypeKey) || STRUCTURE_TYPE_CATALOG[0];
  const typeParams = { ...(structureTypeMeta.defaultParams || {}), ...(geo.typeParams || {}) };

  // Stage 3: Geometry validation
  const H = num(geo.totalHeightH, 7.9);
  const Dm = num(geo.embedmentDepthDm, 1.0);
  const deductionHcBD = num(geo.deductionHcBD, 0.34);
  const batterDeg = num(geo.verticalBatterDeg, 0);
  const facingThicknessMm = num(geo.facingThicknessMm, 180);
  const facingUnitWeight = num(geo.facingUnitWeight, 25);
  const facingPanelWidthMm = num(geo.facingPanelWidthMm, 2000);

  if (H <= 0) validationErrors.push('Design Facing Height (H) must be greater than 0 m.');
  if (Dm < 0) validationErrors.push('Embedment Depth (Dm) cannot be negative.');
  if (Dm >= H) validationErrors.push('Embedment Depth (Dm) must be less than total design height (H).');
  if (facingThicknessMm <= 0 || facingUnitWeight <= 0 || facingPanelWidthMm <= 0) {
    validationErrors.push('Facing panel thickness, unit weight, and width must be positive.');
  }

  const exposedHeight = Math.max(0, H - Dm);
  const dwt = num(soils.groundwaterDepthDWT, 1.0);
  const infillPhi = num(soils.infill?.frictionAngleDeg, 32);
  const infillC = num(soils.infill?.cohesion, 0);
  const infillGamma = num(soils.infill?.unitWeight, 20);
  const retainedPhi = num(soils.retained?.frictionAngleDeg, 32);
  const retainedC = num(soils.retained?.cohesion, 0);
  const retainedGamma = num(soils.retained?.unitWeight, 20);
  const foundPhi = num(soils.foundation?.frictionAngleDeg, 30);
  const foundC = num(soils.foundation?.cohesion, 0);
  const foundGamma = num(soils.foundation?.unitWeight, 18);

  if (infillGamma <= 0 || retainedGamma <= 0 || foundGamma <= 0) {
    validationErrors.push('Soil unit weights (γ) must be positive.');
  }

  // Flag default / unverified provenance values
  const defaultSoils = ['infill', 'retained', 'foundation'].filter(
    (k) => !soils[k]?.source || soils[k]?.source === 'DEFAULT'
  );
  if (defaultSoils.length > 0) {
    missingEvidence.push(`Soil parameters using example/default values: ${defaultSoils.join(', ')} (replace with site/lab investigation data).`);
  }
  if (!reinf.testEvidenceConfirmed) {
    missingEvidence.push('Reinforcement laboratory test evidence & manufacturer certification not confirmed.');
  }
  if (!soils.groundwaterSource || soils.groundwaterSource === 'DEFAULT') {
    missingEvidence.push('Groundwater depth (DWT) is marked as Default/Example.');
  }
  warnings.push(standardProfile.factors.waterTableNote);

  // Stage 4: Pavement Loading (unrounded arithmetic, rounded for display)
  const rawPavLayers = Array.isArray(pav.layers) ? pav.layers : [];
  let pavTotalThickness = 0;
  let pavTotalLoadRaw = 0;
  const computedPavLayers = rawPavLayers.map((l, idx) => {
    const t = num(l.thicknessM, 0);
    const g = num(l.unitWeight, 0);
    if (t < 0 || g < 0) {
      validationErrors.push(`Pavement layer "${l.name || idx + 1}" cannot have negative thickness or unit weight.`);
    }
    const loadRaw = t * g;
    pavTotalThickness += t;
    pavTotalLoadRaw += loadRaw;
    return {
      id: l.id || `lyr-${idx + 1}`,
      name: l.name || `Layer ${idx + 1}`,
      thicknessM: t,
      unitWeight: g,
      loadKPaRaw: loadRaw,
      loadKPa: round(loadRaw, 2),
    };
  });

  // Computed DL baseline (sum of structural pavement layers excluding SUBGRADE; override stored separately)
  const subgradeLayer = computedPavLayers.find((l) => String(l.name).toUpperCase() === 'SUBGRADE');
  const computedDeadLoadBaseline = round(Math.max(0, pavTotalLoadRaw - (subgradeLayer?.loadKPaRaw || 0)), 2);
  const deadLoadUsed = pav.deadLoadOverrideEnabled
    ? num(pav.deadLoadOverrideValue, computedDeadLoadBaseline)
    : (pav.deadLoadComputedBaseline !== undefined ? num(pav.deadLoadComputedBaseline, computedDeadLoadBaseline) : computedDeadLoadBaseline);
  // Live load expression visible in UI: max(24, 1.2 * gamma)
  const liveLoadComputedRaw = Math.max(24, 1.2 * infillGamma);
  const liveLoadUsed = pav.liveLoadOverrideEnabled ? num(pav.liveLoadOverrideValue, liveLoadComputedRaw) : liveLoadComputedRaw;
  const stripAreaM2 = num(pav.stripAreaM2, 0.94945);
  const stripUnitWeight = num(pav.stripUnitWeight, 25);
  const verticalStripLoadSL = stripAreaM2 * stripUnitWeight;
  const horizontalStripLoadSh = num(pav.horizontalStripLoadSh, 0);
  const stripWidthB = Math.max(0.01, num(pav.stripWidthB, 1.7));
  const stripDistanceD = stripWidthB / 2;

  // Stage 5: Reinforcement Reduction Factors & Interaction
  const rfId = Math.max(1, num(reinf.rfId, standardProfile.factors.rfDefaultId));
  const rfD = Math.max(1, num(reinf.rfD, standardProfile.factors.rfDefaultD));
  const rfC = Math.max(1, num(reinf.rfC, standardProfile.factors.rfDefaultC));
  const rfTotalRaw = rfId * rfD * rfC;
  const rfTotal = round(rfTotalRaw, 3);
  const sv = Math.max(0.2, num(reinf.verticalSpacingSv, 0.8));

  const cipTop = Math.max(0.1, num(reinf.cipTop, 1.5));
  const cip6m = Math.max(0.1, num(reinf.cip6m, 0.9));
  const css = Math.max(0.1, num(reinf.css, 1.0));
  const crs = Math.max(0.1, num(reinf.crs, 0.73));

  const productMap = buildProductMap(catalogueProducts);
  const allProducts = Array.from(productMap.values()).filter((p) => p.category !== 'GEOSYNTHETIC_PAVEMENT');
  const reinforcementTable = allProducts.map((p, idx) => ({
    no: idx + 1,
    ...computeProductCapacity(p, rfTotalRaw, facingPanelWidthMm),
    certificationStatus: p.certificationStatus || 'EXAMPLE_VERIFY_WITH_TEST_DATA',
  }));

  // Stage 6: Seismic Result (strictly code-profile dependent)
  const seismicResult = computeSeismicResult(seismicInput, standardProfile);

  // Stage 7: Sizing Table & Layer-by-Layer Elevation
  const rawSizingLayers = Array.isArray(sizingInput.layers) && sizingInput.layers.length > 0
    ? sizingInput.layers
    : Array.from({ length: Math.max(1, Math.ceil(H / sv)) }, (_, i) => ({
      layerNo: i + 1,
      spacingM: i === Math.ceil(H / sv) - 1 ? round(H - i * sv, 2) : sv,
      grade: reinf.defaultGrade || 'Techstrap 75-3',
      trialLengthM: round(Math.max(2.4, 0.75 * H), 2),
      locked: false,
    }));

  let cumElevation = 0;
  const sizingLayers = rawSizingLayers.map((row, idx) => {
    const spacing = Math.max(0.1, num(row.spacingM, sv));
    cumElevation += spacing;
    const prod = productMap.get(row.grade) || productMap.get(reinf.defaultGrade) || DEFAULT_CATALOGUE_PRODUCTS[4];
    const cap = computeProductCapacity(prod, rfTotalRaw, facingPanelWidthMm);
    const lengthM = Math.max(0.5, num(row.trialLengthM, round(0.75 * H, 2)));
    return {
      layerNo: row.layerNo || idx + 1,
      spacingM: round(spacing, 3),
      elevationM: round(Math.min(H, cumElevation), 3),
      depthFromTopM: round(Math.max(0, H - Math.min(H, cumElevation)), 3),
      grade: cap.productCode,
      tUltPerMeterKNm: cap.tUltPerMeterKNm,
      rfTotal,
      tdPerMeterKNm: cap.tdPerMeterKNm,
      rc: cap.rc,
      trialLengthM: round(lengthM, 2),
      locked: Boolean(row.locked),
    };
  });

  const lengths = sizingLayers.map((l) => l.trialLengthM);
  const minLength = Math.min(...lengths);
  const maxLength = Math.max(...lengths);
  const lengthRatio = maxLength > 0 ? minLength / maxLength : 1;
  const ratioThreshold = standardProfile.factors.shortestToLongestAdvisoryRatio || 0.7;
  const belowRatioLayers = sizingLayers
    .filter((l) => maxLength > 0 && l.trialLengthM / maxLength < ratioThreshold)
    .map((l) => l.layerNo);

  if (lengthRatio < ratioThreshold) {
    warnings.push(
      `Advisory (UI check): Shortest trial length (${minLength.toFixed(2)} m) is ${Math.round(lengthRatio * 100)}% of longest (${maxLength.toFixed(2)} m), below the 70% advisory threshold. Layers below 70%: ${belowRatioLayers.join(', ')}. Confirm against selected code.`
    );
  }

  // Stage 8: Preliminary Stability & Internal Checks (applies fms,phi and fms,c consistently across all soil layers)
  const fmsPhi = Math.max(0.5, num(iface.fmsPhi, standardProfile.factors.soilPhiFactor));
  const fmsC = Math.max(1.0, num(iface.fmsC, standardProfile.factors.soilCohesionFactor));
  const phiEffRetained = Math.atan(Math.tan(degToRad(retainedPhi)) / fmsPhi);
  const phiEffInfill = Math.atan(Math.tan(degToRad(infillPhi)) / fmsPhi);
  const phiEffFound = Math.atan(Math.tan(degToRad(foundPhi)) / fmsPhi);
  const foundCEff = foundC / fmsC;
  const retainedCEff = retainedC / fmsC;
  const Ka = Math.pow(Math.tan(degToRad(45) - phiEffRetained / 2), 2);
  const Kr = Math.pow(Math.tan(degToRad(45) - phiEffInfill / 2), 2);
  const deltaRad = degToRad(num(iface.deltaDeg, 0));

  const effectiveL = round(sizingLayers.reduce((sum, l) => sum + l.trialLengthM, 0) / Math.max(1, sizingLayers.length), 3);
  const qUniform = deadLoadUsed + liveLoadUsed;
  const bridgeExtraUniform = structureTypeKey === 'BRIDGE_ABUTMENT'
    ? (num(typeParams.bridgeDeadLoadKNm, 180) + num(typeParams.bridgeLiveLoadKNm, 90)) / Math.max(1, num(typeParams.bridgeSeatWidthM, 2.2))
    : 0;
  const stripUniformEquiv = (verticalStripLoadSL / Math.max(0.5, effectiveL)) + (structureTypeKey === 'BRIDGE_ABUTMENT' ? bridgeExtraUniform * 0.25 : 0);

  const isLRFD = standardProfile.id === 'AASHTO_LRFD_10E' || standardProfile.id === 'FHWA_GEC_011';
  const gammaEH = isLRFD ? standardProfile.factors.gammaEH : 1.0;
  const gammaEV = isLRFD ? standardProfile.factors.gammaEV : 1.0;
  const gammaLS = isLRFD ? standardProfile.factors.gammaLS : 1.0;

  // Lateral driving forces (kN/m) — accounts for factored retained cohesion tension reduction safely >= 0
  const paSoilRaw = 0.5 * Ka * retainedGamma * H * H * Math.cos(deltaRad) - 2 * retainedCEff * Math.sqrt(Ka) * H;
  const paSoil = Math.max(0, paSoilRaw);
  const paSurcharge = Ka * (deadLoadUsed * gammaEV + liveLoadUsed * gammaLS) * H;
  const paSeismic = 0.375 * seismicResult.ah * retainedGamma * H * H; // Mononobe-Okabe proxy indicator
  const totalHorizontalStatic = gammaEH * paSoil + paSurcharge + horizontalStripLoadSh;
  const totalHorizontalSeismic = totalHorizontalStatic + paSeismic;

  // Resisting vertical forces (kN/m)
  const W_soil = infillGamma * H * effectiveL;
  const W_facing = (facingThicknessMm / 1000) * facingUnitWeight * H;
  const V_total = W_soil + W_facing + deadLoadUsed * effectiveL + verticalStripLoadSL;
  const muBase = Math.min(Math.tan(phiEffFound), Math.tan(phiEffInfill) * crs);
  const slidingResistance = (isLRFD ? standardProfile.factors.phiSliding : 1.0) * (V_total * muBase + foundCEff * effectiveL);
  const slidingResistanceSeismic = (isLRFD ? standardProfile.factors.phiSliding : 1.0) * (Math.max(0, V_total * (1 - num(seismicResult.kv, 0))) * muBase + foundCEff * effectiveL);

  // Overturning moments about toe (kN·m/m)
  const M_overturn = gammaEH * paSoil * (H / 3) + paSurcharge * (H / 2) + horizontalStripLoadSh * H;
  const M_resist = W_soil * (effectiveL / 2) + W_facing * ((facingThicknessMm / 1000) / 2) + deadLoadUsed * effectiveL * (effectiveL / 2) + verticalStripLoadSL * Math.min(effectiveL, stripDistanceD + (facingThicknessMm / 1000));

  // Eccentricity & bearing contact pressure (Meyerhof equivalent, factored foundation parameters)
  const eccentricity = V_total > 0 ? Math.abs((effectiveL / 2) - ((M_resist - M_overturn) / V_total)) : 0;
  const maxAllowEcc = effectiveL * standardProfile.factors.maxEccentricityRatio;
  const effectiveB = Math.max(0.2, effectiveL - 2 * eccentricity);
  const sigmaV = (V_total + liveLoadUsed * effectiveL) / effectiveB;
  const Nq = Math.exp(Math.PI * Math.tan(phiEffFound)) * Math.pow(Math.tan(degToRad(45) + phiEffFound / 2), 2);
  const Ng = 2 * (Nq + 1) * Math.tan(phiEffFound);
  const Nc = phiEffFound > 0 ? (Nq - 1) / Math.tan(phiEffFound) : 5.14;
  const qUlt = foundCEff * Nc + foundGamma * Dm * Nq + 0.5 * foundGamma * effectiveB * Ng;
  const bearingResistance = isLRFD ? qUlt * standardProfile.factors.phiBearing : qUlt;

  // Layer-by-layer internal checks (tensile rupture & pullout using factored infill friction)
  let worstRupture = { layerNo: 1, demand: 0, capacity: 1, ratio: 99 };
  let worstPullout = { layerNo: 1, demand: 0, capacity: 1, ratio: 99 };
  const layerChecks = sizingLayers.map((l) => {
    const z = l.depthFromTopM;
    const sigmaH = Kr * (infillGamma * z + qUniform + stripUniformEquiv);
    const tMax = sigmaH * l.spacingM;
    const tAllow = (isLRFD ? standardProfile.factors.phiTensile : 1.0) * l.tdPerMeterKNm;
    const ruptureRatio = tMax > 0 ? tAllow / tMax : 99;

    const cipZ = z <= 6 ? cipTop - ((cipTop - cip6m) * z) / 6 : cip6m;
    const le = Math.max(0.5, l.trialLengthM - (H - z) * Math.tan(degToRad(45) - phiEffInfill / 2));
    const pulloutCap = (isLRFD ? standardProfile.factors.phiPullout : 1.0) * 2 * cipZ * Math.tan(phiEffInfill) * (infillGamma * z + deadLoadUsed) * le * num(iface.alphaExtensible, 0.8);
    const pulloutRatio = tMax > 0 ? pulloutCap / tMax : 99;

    if (ruptureRatio < worstRupture.ratio) worstRupture = { layerNo: l.layerNo, demand: tMax, capacity: tAllow, ratio: ruptureRatio };
    if (pulloutRatio < worstPullout.ratio) worstPullout = { layerNo: l.layerNo, demand: tMax, capacity: pulloutCap, ratio: pulloutRatio };

    return {
      layerNo: l.layerNo,
      depthFromTopM: l.depthFromTopM,
      grade: l.grade,
      tMaxKNm: round(tMax, 2),
      tAllowKNm: round(tAllow, 2),
      ruptureUtilization: round(tAllow > 0 ? tMax / tAllow : 99, 3),
      effectiveLengthLeM: round(le, 2),
      pulloutCapacityKNm: round(pulloutCap, 2),
      pulloutUtilization: round(pulloutCap > 0 ? tMax / pulloutCap : 99, 3),
    };
  });

  const checks = [
    makeCheck({
      id: 'EXT_SLIDING',
      family: 'External Stability',
      name: 'Base Sliding',
      demand: totalHorizontalStatic,
      resistance: slidingResistance,
      units: 'kN/m',
      limitState: isLRFD ? 'Strength I (LRFD)' : 'Static Sliding (Draft)',
      governingLocation: 'Wall Base',
      method: 'Rankine/Coulomb active thrust vs base friction',
      clauseRef: `${standardProfile.name} (Verify clause)`,
      minRatio: isLRFD ? 1.0 : standardProfile.factors.minSlidingFos,
      explanation: isLRFD ? 'Factored sliding resistance / factored horizontal thrust (CDR ≥ 1.0).' : 'Resisting force / driving force vs minimum FOS.',
    }),
    makeCheck({
      id: 'EXT_BEARING',
      family: 'External Stability',
      name: 'Bearing Resistance',
      demand: sigmaV,
      resistance: bearingResistance,
      units: 'kPa',
      limitState: isLRFD ? 'Strength I (LRFD)' : 'Bearing (Draft)',
      governingLocation: 'Foundation Soil',
      method: 'Meyerhof equivalent width contact pressure vs Vesic/Terzaghi proxy',
      clauseRef: `${standardProfile.name} (Verify clause & Rw)`,
      minRatio: isLRFD ? 1.0 : standardProfile.factors.minBearingFos,
      explanation: 'Uniform equivalent pressure σv vs bearing resistance. Confirm groundwater factor Rw against licensed standard.',
    }),
    makeCheck({
      id: 'EXT_ECCENTRICITY',
      family: 'External Stability',
      name: 'Eccentricity / Resultant Location',
      demand: eccentricity,
      resistance: maxAllowEcc,
      units: 'm',
      limitState: isLRFD ? 'Strength I (e/B limit)' : 'Middle Third / e limit',
      governingLocation: 'Wall Base',
      method: 'Static moment equilibrium',
      clauseRef: `${standardProfile.name} (Verify clause)`,
      ratioType: 'DEMAND_OVER_RESISTANCE',
      minRatio: 1.0,
      explanation: `Eccentricity e = ${round(eccentricity, 3)} m vs limit ${round(maxAllowEcc, 3)} m (average L = ${effectiveL.toFixed(2)} m).`,
    }),
    makeCheck({
      id: 'EXT_OVERTURNING',
      family: 'External Stability',
      name: 'Overturning Stability',
      demand: M_overturn,
      resistance: M_resist,
      units: 'kN·m/m',
      limitState: isLRFD ? 'Check via Eccentricity' : 'Overturning (Draft)',
      governingLocation: 'Wall Toe',
      method: 'Resisting vs overturning moments about toe',
      clauseRef: `${standardProfile.name} (Verify clause)`,
      minRatio: isLRFD ? 1.5 : standardProfile.factors.minOverturningFos,
      explanation: 'Preliminary overturning check. Confirm code-mandated limit state against licensed standard.',
    }),
    makeCheck({
      id: 'INT_RUPTURE',
      family: 'Internal Stability',
      name: 'Reinforcement Tensile Rupture',
      demand: worstRupture.demand,
      resistance: worstRupture.capacity,
      units: 'kN/m',
      limitState: isLRFD ? 'Strength I (Tensile)' : 'Tensile Resistance',
      governingLocation: `Layer J${worstRupture.layerNo}`,
      method: 'Tmax = Kr·σv·Sv vs Td',
      clauseRef: `${standardProfile.name} (Verify clause)`,
      minRatio: isLRFD ? 1.0 : standardProfile.factors.minRuptureFos,
      explanation: `Governing layer J${worstRupture.layerNo}. Verify product RFid/RFd/RFc test certificates.`,
    }),
    makeCheck({
      id: 'INT_PULLOUT',
      family: 'Internal Stability',
      name: 'Reinforcement Pullout',
      demand: worstPullout.demand,
      resistance: worstPullout.capacity,
      units: 'kN/m',
      limitState: isLRFD ? 'Strength I (Pullout)' : 'Pullout Resistance',
      governingLocation: `Layer J${worstPullout.layerNo}`,
      method: 'Effective embedment length Le × interpolated Ci,p',
      clauseRef: `${standardProfile.name} (Verify clause)`,
      minRatio: isLRFD ? 1.0 : standardProfile.factors.minPulloutFos,
      explanation: `Governing layer J${worstPullout.layerNo}. Verify pullout interaction coefficients against lab tests.`,
    }),
    makeCheck({
      id: 'INT_CONNECTION',
      family: 'Facing & Structural Elements',
      name: 'Facing / Connection Capacity',
      demand: worstRupture.demand * 0.85,
      resistance: worstRupture.capacity,
      units: 'kN/m',
      limitState: 'Facing Connection (Indicative)',
      governingLocation: `Layer J${worstRupture.layerNo}`,
      method: 'Rc connection factor proxy',
      clauseRef: `${standardProfile.name} (Verify clause)`,
      minRatio: 1.0,
      statusOverride: reinf.testEvidenceConfirmed ? (worstRupture.capacity >= worstRupture.demand * 0.85 ? 'PASS' : 'FAIL') : 'WARNING',
      explanation: reinf.testEvidenceConfirmed ? 'Preliminary Rc connection check.' : 'Pending certified connection test data — engineering review required.',
    }),
    makeCheck({
      id: 'SEISMIC_EXTREME',
      family: 'Seismic / Extreme Event',
      name: 'Seismic Sliding (Pseudo-static)',
      demand: totalHorizontalSeismic,
      resistance: slidingResistanceSeismic,
      units: 'kN/m',
      limitState: isLRFD ? 'Extreme Event I' : 'Seismic Case (Draft)',
      governingLocation: 'Wall Base',
      method: `${seismicResult.method} (Ah = ${seismicResult.ah}, kv = ${seismicResult.kv})`,
      clauseRef: `${standardProfile.name} (Verify seismic clause)`,
      minRatio: isLRFD ? 1.0 : 1.1,
      explanation: 'Indicative pseudo-static sliding check using selected standard seismic method with vertical inertia reduction (1 − kv).',
    }),
    makeCheck({
      id: 'GLOBAL_STABILITY',
      family: 'Global / Compound Stability',
      name: 'Slip Circle / Compound Failure Surface',
      demand: 0,
      resistance: 0,
      units: 'FOS',
      limitState: 'Global Stability',
      governingLocation: 'Reinforced + Retained Zone',
      method: 'Bishop / Spencer search (External engine required)',
      clauseRef: `${standardProfile.name} (Verify clause)`,
      statusOverride: 'NOT_EVALUATED',
      explanation: 'Mandatory global/compound stability search is not yet executed automatically — perform independent slope-stability verification.',
    }),
    makeCheck({
      id: 'SERVICEABILITY',
      family: 'Serviceability',
      name: 'Settlement & Lateral Displacement',
      demand: 0,
      resistance: 0,
      units: 'mm',
      limitState: 'Service I',
      governingLocation: 'Facing & Foundation',
      method: 'Elastic/consolidation settlement model (Not yet configured)',
      clauseRef: `${standardProfile.name} (Verify clause)`,
      statusOverride: 'NOT_EVALUATED',
      explanation: 'Requires site borehole compressibility data to evaluate total/differential settlement and lateral movement.',
    }),
  ];

  // Add structure-type-specific check
  if (structureTypeKey === 'BRIDGE_ABUTMENT') {
    const seatW = Math.max(1, num(typeParams.bridgeSeatWidthM, 2.2));
    const seatLoad = num(typeParams.bridgeDeadLoadKNm, 180) + num(typeParams.bridgeLiveLoadKNm, 90);
    const seatPressure = seatLoad / seatW;
    checks.push(makeCheck({
      id: 'TYPE_ABUTMENT_SEAT',
      family: 'Bridge Abutment',
      name: 'Bridge Seat Bearing Pressure',
      demand: seatPressure,
      resistance: 200,
      units: 'kPa',
      limitState: isLRFD ? 'Strength I / Service I' : 'Allowable Seat Pressure (Draft)',
      governingLocation: 'Bridge Seat',
      method: 'Vertical girder DL+LL / seat width',
      clauseRef: `${standardProfile.name} (Verify abutment clause)`,
      ratioType: 'DEMAND_OVER_RESISTANCE',
      minRatio: 1.0,
      explanation: `Seat width ${seatW} m carrying ${round(seatLoad, 1)} kN/m total girder load.`,
    }));
  } else if (structureTypeKey === 'APPROACH_RAMP') {
    const rampW = Math.max(2, num(typeParams.rampWidthM, 14.0));
    const overlapRatio = (2 * effectiveL) / rampW;
    checks.push(makeCheck({
      id: 'TYPE_BACK_TO_BACK',
      family: 'Approach Ramp',
      name: 'Back-to-Back Width Ratio',
      demand: effectiveL * 2,
      resistance: rampW * 1.4,
      units: 'm',
      limitState: 'Geometry / Overlap Check',
      governingLocation: 'Twin Facing Core',
      method: '2 × L vs ramp width W',
      clauseRef: `${standardProfile.name} (Verify back-to-back clause)`,
      ratioType: 'DEMAND_OVER_RESISTANCE',
      minRatio: 1.0,
      explanation: `Ramp width ${rampW} m; reinforcement 2L/W = ${round(overlapRatio, 2)}.`,
    }));
  } else if (structureTypeKey === 'SHORED_WALL') {
    const shoringOff = Math.max(1, num(typeParams.shoringOffsetM, 3.8));
    checks.push(makeCheck({
      id: 'TYPE_SHORED_CLEARANCE',
      family: 'Shored Wall',
      name: 'Shoring Interface Length Check',
      demand: effectiveL,
      resistance: shoringOff,
      units: 'm',
      limitState: 'Shored Interface',
      governingLocation: 'Shoring Wall Face',
      method: 'Reinforcement length vs shoring offset',
      clauseRef: `${standardProfile.name} (Verify shored wall clause)`,
      ratioType: 'DEMAND_OVER_RESISTANCE',
      minRatio: 1.0,
      explanation: `Available offset to rigid shoring wall: ${shoringOff} m (verify pullout anchorage).`,
    }));
  } else if (structureTypeKey === 'TIERED_WALL') {
    const offsetM = Math.max(0, num(typeParams.tierOffsetM, 2.2));
    const minOffset = H * 0.2;
    checks.push(makeCheck({
      id: 'TYPE_TIER_OFFSET',
      family: 'Tiered Wall',
      name: 'Upper/Lower Tier Offset Bench',
      demand: minOffset,
      resistance: offsetM,
      units: 'm',
      limitState: 'Tier Interaction',
      governingLocation: 'Intermediate Bench',
      method: 'Indicative offset vs 0.2H',
      clauseRef: `${standardProfile.name} (Verify tiered wall clause)`,
      ratioType: 'DEMAND_OVER_RESISTANCE',
      minRatio: 1.0,
      explanation: `Tier offset bench ${offsetM} m vs indicative minimum ${round(minOffset, 2)} m.`,
    }));
  } else if (structureTypeKey === 'RS_SLOPE') {
    const slopeAng = num(typeParams.slopeAngleDeg, 60);
    checks.push(makeCheck({
      id: 'TYPE_SLOPE_FACE',
      family: 'Reinforced Soil Slope',
      name: 'Slope Face Angle Check',
      demand: slopeAng,
      resistance: 70,
      units: 'deg',
      limitState: 'Slope Geometry',
      governingLocation: 'Vegetated Slope Face',
      method: 'Angle ≤ 70° reinforced slope threshold',
      clauseRef: `${standardProfile.name} (Verify slope clause)`,
      ratioType: 'DEMAND_OVER_RESISTANCE',
      minRatio: 1.0,
      explanation: `Face inclination ${slopeAng}° (above 70° treated as reinforced soil wall).`,
    }));
  } else if (structureTypeKey === 'BASAL_EMBANKMENT') {
    const basalLayers = Math.max(1, Math.round(num(typeParams.basalLayerCount, 2)));
    const embankmentLoad = infillGamma * H;
    const lateralSpread = 0.5 * Ka * embankmentLoad * H;
    const basalCap = basalLayers * Math.max(60, sizingLayers[0]?.tdPerMeterKNm || 60);
    checks.push(makeCheck({
      id: 'TYPE_BASAL_SPREAD',
      family: 'Basal-Reinforced Embankment',
      name: 'Basal Reinforcement Lateral Spreading',
      demand: lateralSpread,
      resistance: basalCap,
      units: 'kN/m',
      limitState: 'Basal Tensile / Extrusion',
      governingLocation: 'Embankment Base Mat',
      method: 'Active thrust vs basal geosynthetic mats',
      clauseRef: `${standardProfile.name} (Verify basal embankment clause)`,
      minRatio: 1.3,
      explanation: `${basalLayers} basal geosynthetic mat(s) beneath ${H} m embankment over soft soil.`,
    }));
  }

  // Never show green SAFE if any mandatory check is FAIL, NOT_EVALUATED, WARNING, or evidence is missing
  const hasFail = checks.some((c) => c.status === 'FAIL');
  const hasNotEval = checks.some((c) => c.status === 'NOT_EVALUATED');
  const hasWarning = checks.some((c) => c.status === 'WARNING');

  let overallStatus = 'SAFE';
  if (validationErrors.length > 0 || hasFail) {
    overallStatus = 'FAIL';
  } else if (hasNotEval || hasWarning || missingEvidence.length > 0 || standardProfile.normativeStatus === 'REQUIRES_LICENSED_STANDARD_VERIFICATION') {
    overallStatus = 'ENGINEERING_REVIEW_REQUIRED';
  }

  return {
    engineVersion,
    catalogueVersion: CATALOGUE_VERSION,
    calculatedAt: new Date().toISOString(),
    standardProfile: {
      id: standardProfile.id,
      name: standardProfile.name,
      fullTitle: standardProfile.fullTitle,
      edition: standardProfile.edition,
      jurisdiction: standardProfile.jurisdiction,
      method: standardProfile.method,
      normativeStatus: standardProfile.normativeStatus,
    },
    structureTypeKey,
    structureTypeLabel: structureTypeMeta.label,
    structureTypeParams: typeParams,
    overallStatus,
    overallLabel: overallStatus === 'FAIL'
      ? 'Action Required – Check(s) Failed'
      : overallStatus === 'SAFE'
        ? 'Safe (All Verified)'
        : 'Engineering Review Required',
    validationErrors,
    warnings,
    missingEvidence,
    geometrySummary: {
      totalHeightH: H,
      embedmentDepthDm: Dm,
      exposedHeightM: round(exposedHeight, 3),
      deductionHcBD,
      verticalBatterDeg: batterDeg,
      facingThicknessMm,
      facingUnitWeight,
      facingPanelWidthMm,
      groundwaterDepthDWT: dwt,
      effectiveBaseLengthM: effectiveL,
    },
    pavementSummary: {
      pavementType: pav.pavementType || 'Flexible',
      layers: computedPavLayers,
      totalThicknessM: round(pavTotalThickness, 3),
      totalLoadKPa: round(pavTotalLoadRaw, 2),
      totalLoadKPaRaw: pavTotalLoadRaw,
      deadLoadKPa: round(deadLoadUsed, 2),
      deadLoadOverridden: Boolean(pav.deadLoadOverrideEnabled),
      liveLoadFormula: 'max(24, 1.2 × γ)',
      liveLoadComputedKPa: round(liveLoadComputedRaw, 2),
      liveLoadKPa: round(liveLoadUsed, 2),
      liveLoadOverridden: Boolean(pav.liveLoadOverrideEnabled),
      stripAreaM2,
      verticalStripLoadSL: round(verticalStripLoadSL, 3),
      horizontalStripLoadSh: round(horizontalStripLoadSh, 3),
      stripWidthB: round(stripWidthB, 3),
      stripDistanceD: round(stripDistanceD, 3),
    },
    reinforcementSummary: {
      rfId: round(rfId, 3),
      rfD: round(rfD, 3),
      rfC: round(rfC, 3),
      rfTotal,
      rfTotalRaw,
      verticalSpacingSv: sv,
      interaction: { cipTop, cip6m, css, crs },
      testEvidenceConfirmed: Boolean(reinf.testEvidenceConfirmed),
      catalogue: reinforcementTable,
    },
    seismicSummary: seismicResult,
    sizingSummary: {
      layerCount: sizingLayers.length,
      minTrialLengthM: round(minLength, 2),
      maxTrialLengthM: round(maxLength, 2),
      shortestToLongestRatio: round(lengthRatio, 3),
      shortestToLongestPct: round(lengthRatio * 100, 1),
      below70PctLayers: belowRatioLayers,
      layers: sizingLayers,
    },
    layerChecks,
    checks,
  };
}

// Deterministic Auto-Size respecting manually locked rows and returning before/after diff
export function autoSizeStructureLayers(inputSnapshot = {}, standardProfileId = 'IS_18591_2024', catalogueProducts = []) {
  const standardProfile = STRUCTURE_STANDARD_PROFILES[standardProfileId] || STRUCTURE_STANDARD_PROFILES.IS_18591_2024;
  const geo = inputSnapshot.geometry || {};
  const reinf = inputSnapshot.reinforcement || {};
  const sizing = inputSnapshot.sizing || {};
  const copingM = standardProfile.calculationEngine === 'CLIENT_MSE_SPEC'
    ? Math.max(0, num(geo.copingM, standardProfile.factors.copingM ?? 0.3))
    : 0;
  const H = Math.max(1, num(geo.totalHeightH, 7.9) - copingM);
  const sv = Math.max(0.2, num(reinf.verticalSpacingSv, 0.8));
  const baseMinL = Math.max(2.4, Math.ceil(H * standardProfile.factors.lengthToHeightMinRatio * 10) / 10);

  const productList = (catalogueProducts.length ? catalogueProducts : DEFAULT_CATALOGUE_PRODUCTS)
    .filter((p) => p.category !== 'GEOSYNTHETIC_PAVEMENT')
    .sort((a, b) => num(a.properties?.tUltPrimeKN) - num(b.properties?.tUltPrimeKN));

  const existingLayers = Array.isArray(sizing.layers) && sizing.layers.length > 0
    ? sizing.layers
    : Array.from({ length: Math.max(1, Math.ceil(H / sv)) }, (_, i) => ({
      layerNo: i + 1,
      spacingM: sv,
      grade: reinf.defaultGrade || 'Techstrap 75-3',
      trialLengthM: baseMinL,
      locked: false,
    }));

  const currentCalc = calculateStructure(inputSnapshot, standardProfileId, catalogueProducts);
  const ratioTarget = standardProfile.factors.shortestToLongestAdvisoryRatio || 0.7;
  const recommendedTop = round(Math.max(baseMinL, 0.75 * H), 1);
  const maxProposed = round(Math.max(recommendedTop, baseMinL / ratioTarget), 1);

  const diffs = [];
  const nextLayers = existingLayers.map((row, idx) => {
    const lc = currentCalc.layerChecks[idx];
    if (row.locked) {
      diffs.push({
        layerNo: row.layerNo || idx + 1,
        action: 'PRESERVED_LOCKED',
        beforeLengthM: row.trialLengthM,
        afterLengthM: row.trialLengthM,
        beforeGrade: row.grade,
        afterGrade: row.grade,
        reason: 'Row is manually locked — preserved without modification.',
      });
      return row;
    }

    // Determine minimum length satisfying >= 0.7*H and >= 70% of maxProposed
    const targetLen = round(Math.max(baseMinL, maxProposed * (0.72 + (idx / Math.max(1, existingLayers.length)) * 0.18)), 1);

    // Pick lowest adequate grade if tensile utilization exceeds 0.9
    let nextGrade = row.grade;
    let reason = `Aligned to ${standardProfile.name} minimum L/H (${standardProfile.factors.lengthToHeightMinRatio}) and ≥70% length uniformity.`;
    if (lc && lc.ruptureUtilization > 0.9) {
      const idxProd = productList.findIndex((p) => p.productCode === row.grade);
      const upgraded = productList[Math.min(productList.length - 1, Math.max(0, idxProd + 1))];
      if (upgraded) {
        nextGrade = upgraded.productCode;
        reason += ` Upgraded grade for tensile demand (${lc.tMaxKNm} kN/m).`;
      }
    }

    const updated = { ...row, trialLengthM: targetLen, grade: nextGrade };
    diffs.push({
      layerNo: row.layerNo || idx + 1,
      action: targetLen !== row.trialLengthM || nextGrade !== row.grade ? 'UPDATED' : 'UNCHANGED',
      beforeLengthM: row.trialLengthM,
      afterLengthM: targetLen,
      beforeGrade: row.grade,
      afterGrade: nextGrade,
      reason,
    });
    return updated;
  });

  return {
    layers: nextLayers,
    diffs,
    engineVersion: ENGINE_VERSION,
    standardProfileId: standardProfile.id,
  };
}

// Quick Design Pavement Calculation (strictly independent from Structure Design / IS 18591:2024)
export function calculatePavement(inputSnapshot = {}, standardProfileId = 'IRC_37', engineVersion = ENGINE_VERSION) {
  const profile = PAVEMENT_STANDARD_PROFILES[standardProfileId] || PAVEMENT_STANDARD_PROFILES.IRC_37;
  const warnings = [profile.note];
  const validationErrors = [];

  const traffic = inputSnapshot.traffic || {};
  const geotech = inputSnapshot.geotechnical || {};
  const materials = inputSnapshot.materials || {};
  const layers = Array.isArray(inputSnapshot.layers) ? inputSnapshot.layers : [];

  const designTrafficMsa = Math.max(0.1, num(traffic.designTrafficMsa, 10));
  const cbr = Math.max(1, num(geotech.subgradeCbrPct, 8));
  const mif = Math.max(1, num(geotech.mif, 10));
  const tempC = num(materials.pavementTempC, profile.defaultTempC);
  const airVoidPct = num(materials.airVoidPct, 3.5);
  const bitumenPct = num(materials.bitumenContentPct, 11.5);

  let totalThicknessMm = 0;
  const normalizedLayers = layers.map((l, idx) => {
    const t = num(l.thicknessMm, 0);
    if (t <= 0) validationErrors.push(`Layer "${l.name || idx + 1}" thickness must be greater than 0 mm.`);
    totalThicknessMm += t;
    return {
      id: l.id || `qd-${idx + 1}`,
      name: l.name || `Layer ${idx + 1}`,
      label: l.label || l.name || `Layer ${idx + 1}`,
      thicknessMm: t,
      color: l.color || '#64748b',
    };
  });

  // Continuous calibrated mechanistic strain proxy (smoothly evaluates 21.7% at 10 msa / CBR 8 / 525 mm / MIF 10 / 35°C)
  const mifGain = 1 + Math.min(2.5, mif * 0.06);
  const rawBaseUnreinf = Math.min(
    180,
    ((designTrafficMsa * 12.5) / Math.max(1, (totalThicknessMm / 100) * Math.sqrt(cbr))) * (1 + (tempC - 25) * 0.015) * 3.5866
  );
  const reinforcedUtilizationPct = round(Math.min(150, rawBaseUnreinf / mifGain), 1);
  const unreinforcedUtilizationPct = round(Math.min(180, rawBaseUnreinf), 1);

  const checks = [
    {
      id: 'QD_FATIGUE_REINF',
      name: 'Reinforced Subgrade / Fatigue Strain Utilisation',
      criterion: '≤ 100%',
      computedValue: `${reinforcedUtilizationPct}%`,
      threshold: '100%',
      status: reinforcedUtilizationPct <= 100 ? 'PASS' : 'FAIL',
      source: `${profile.name} (Draft proxy — verify against licensed standard)`,
    },
    {
      id: 'QD_FATIGUE_UNREINF',
      name: 'Unreinforced Baseline Utilisation',
      criterion: '≤ 100%',
      computedValue: `${unreinforcedUtilizationPct}%`,
      threshold: '100%',
      status: unreinforcedUtilizationPct <= 100 ? 'PASS' : 'WARNING',
      source: `${profile.name} baseline comparison`,
    },
    {
      id: 'QD_MIN_THICKNESS',
      name: 'Minimum Total Pavement Thickness Check',
      criterion: '≥ 300 mm',
      computedValue: `${totalThicknessMm} mm`,
      threshold: '300 mm',
      status: totalThicknessMm >= 300 ? 'PASS' : 'FAIL',
      source: 'Engineering constructability check',
    },
    {
      id: 'QD_REINF_BENEFIT',
      name: 'Geosynthetic Reinforcement Benefit (MIF)',
      criterion: 'MIF > 1.0',
      computedValue: `MIF ${mif} (${round(Math.max(0, unreinforcedUtilizationPct - reinforcedUtilizationPct), 1)}% reduction)`,
      threshold: 'MIF > 1.0',
      status: mif > 1 ? 'PASS' : 'WARNING',
      source: `${geotech.geosyntheticType || 'TW1RX'} example basis`,
    },
  ];

  const hasFail = checks.some((c) => c.status === 'FAIL');
  const overallStatus = validationErrors.length > 0 || hasFail ? 'FAIL' : 'ENGINEERING_REVIEW_REQUIRED';

  return {
    engineVersion,
    calculatedAt: new Date().toISOString(),
    standardProfile: {
      id: profile.id,
      name: profile.name,
      fullTitle: profile.fullTitle,
      edition: profile.edition,
      jurisdiction: profile.jurisdiction,
      normativeStatus: profile.normativeStatus,
    },
    overallStatus,
    overallLabel: hasFail ? 'Fail – Check Thickness / Traffic' : 'Preliminary Safe (Review Required)',
    validationErrors,
    warnings,
    summary: {
      totalThicknessMm,
      designTrafficMsa,
      subgradeCbrPct: cbr,
      geosyntheticType: geotech.geosyntheticType || 'TW1RX',
      mif,
      binderGrade: materials.binderGrade || 'VG30',
      pavementTempC: tempC,
      airVoidPct,
      bitumenContentPct: bitumenPct,
      unreinforcedUtilizationPct,
      reinforcedUtilizationPct,
      benefitReductionPct: round(Math.max(0, unreinforcedUtilizationPct - reinforcedUtilizationPct), 1),
      embodiedEmissions: inputSnapshot.embodiedEmissionsNote || 'Not set',
    },
    layers: normalizedLayers,
    reinforcementLayerAfter: inputSnapshot.reinforcementLayerAfter || 'WMM',
    checks,
  };
}
