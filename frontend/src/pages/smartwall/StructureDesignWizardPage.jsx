import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  Unlock,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  GripVertical,
  CheckCircle2,
  AlertCircle,
  Copy,
  FileJson,
  Save,
} from 'lucide-react';
import {
  getSmartWallStandards,
  getSmartWallCatalogue,
  getSmartWallDesign,
  createSmartWallDesign,
  updateSmartWallDesign,
  calculateSmartWallDesign,
  autoSizeSmartWallDesign,
  transitionSmartWallDesign,
  compareSmartWallStandards,
  getOrganizations,
  getProjects,
  getSites,
} from '../../api/apiClient';
import HierarchySelector from '../../components/smartwall/HierarchySelector';
import SmartWallStatusBadge from '../../components/smartwall/SmartWallStatusBadge';
import WallElevationSvg from '../../components/smartwall/WallElevationSvg';
import SmartWall3DViewer from '../../components/smartwall/SmartWall3DViewer';
import SmartWallDataTable from '../../components/smartwall/SmartWallDataTable';
import { exportSmartWallDesignPdf } from '../../utils/smartwallPdfExporter';
import { SMARTWALL_TYPES, resolveSmartWallTypeKey } from '../../utils/smartwallTypes';
import StructureTypeIcon from '../../components/smartwall/StructureTypeIcon';
import LocationPickerMap from '../../components/smartwall/LocationPickerMap';
import { InfoTip, MathTip } from '../../components/smartwall/InfoTip';

const STAGES = [
  { num: 1, title: 'Standard' },
  { num: 2, title: 'Identification' },
  { num: 3, title: 'Geometry & soil' },
  { num: 4, title: 'Pavement load' },
  { num: 5, title: 'Reinforcement' },
  { num: 6, title: 'Seismic' },
  { num: 7, title: 'Sizing & views' },
  { num: 8, title: 'Final results' },
];

const PAV_CANONICAL_COLORS = {
  BC: '#334155',
  DBM: '#4e6378',
  WMM: '#5c7a78',
  GSB: '#8f7d65',
  SUBGRADE: '#b59a72',
  PQC: '#6b7280',
  DLC: '#8e9aab',
};

const PAV_LAYER_PALETTE = [
  '#334155', '#4e6378', '#5c7a78', '#8f7d65',
  '#b59a72', '#6b7280', '#8e9aab', '#8b6254',
  '#5f7560', '#6d647c', '#a67c52', '#4a6b82',
  '#7c8462', '#966d74', '#758999', '#9c8d5e',
];

function hslToHex(h, s, l) {
  const sn = s / 100;
  const ln = l / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n) => Math.round(255 * (ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

function pickNextPavColor(existingLayers = [], preferredName = '') {
  const used = new Set(existingLayers.map((l) => String(l?.color || '').toLowerCase()).filter(Boolean));
  // Also reserve canonical colors currently implied by existing unnamed-color layers
  existingLayers.forEach((l) => {
    if (!l?.color) {
      const c = PAV_CANONICAL_COLORS[String(l?.name || '').trim().toUpperCase()];
      if (c) used.add(c.toLowerCase());
    }
  });
  const canonical = PAV_CANONICAL_COLORS[String(preferredName || '').trim().toUpperCase()];
  if (canonical && !used.has(canonical.toLowerCase())) return canonical;
  const unused = PAV_LAYER_PALETTE.find((hex) => !used.has(hex.toLowerCase()));
  if (unused) return unused;
  let step = existingLayers.length;
  while (step < existingLayers.length + 120) {
    const hue = (step * 137.508) % 360;
    const light = step % 2 === 0 ? 44 : 58;
    const hex = hslToHex(hue, 26, light);
    if (!used.has(hex.toLowerCase())) return hex;
    step += 1;
  }
  return '#64748b';
}

function resolvePavLayerColors(layers = []) {
  const used = new Set();
  const colors = layers.map(() => null);

  // First pass: honor explicit saved colors when unique
  layers.forEach((l, i) => {
    const c = typeof l?.color === 'string' && /^#[0-9a-f]{6}$/i.test(l.color) ? l.color : null;
    if (c && !used.has(c.toLowerCase())) {
      colors[i] = c;
      used.add(c.toLowerCase());
    }
  });

  // Second pass: canonical engineering color for standard layers (keeps color tied to layer type)
  layers.forEach((l, i) => {
    if (colors[i]) return;
    const c = PAV_CANONICAL_COLORS[String(l?.name || '').trim().toUpperCase()];
    if (c && !used.has(c.toLowerCase())) {
      colors[i] = c;
      used.add(c.toLowerCase());
    }
  });

  // Third pass: assign guaranteed unique muted shades to every remaining / newly added layer
  layers.forEach((l, i) => {
    if (colors[i]) return;
    let chosen = PAV_LAYER_PALETTE.find((hex) => !used.has(hex.toLowerCase()));
    if (!chosen) {
      let seed = 0;
      const key = String(l?.id ?? i);
      for (let k = 0; k < key.length; k += 1) seed = (seed * 31 + key.charCodeAt(k)) % 360;
      let step = 0;
      while (step < 120) {
        const hue = (seed + step * 137.508) % 360;
        const light = (i + step) % 2 === 0 ? 44 : 58;
        const candidate = hslToHex(hue, 26, light);
        if (!used.has(candidate.toLowerCase())) {
          chosen = candidate;
          break;
        }
        step += 1;
      }
    }
    colors[i] = chosen || '#64748b';
    used.add(colors[i].toLowerCase());
  });

  return colors;
}

function isHexColorDark(hex) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 152;
}

const DEFAULT_STRUCTURE_INPUT = {
  identification: {
    structureType: 'Reinforced Soil Retaining Wall',
    sectionCode: 'SEC-01',
    chainage: 'CH 0+000 to CH 0+120',
    projectCriteriaNote: '',
  },
  geometry: {
    totalHeightH: 7.9,
    embedmentDepthDm: 1.0,
    deductionHcBD: 0.34,
    verticalBatterDeg: 0,
    facingSystem: 'PRECAST_PANEL',
    facingThicknessMm: 180,
    facingUnitWeight: 25,
    facingPanelWidthMm: 2000,
  },
  soils: {
    infill: { cohesion: 0, frictionAngleDeg: 32, unitWeight: 20, source: 'DEFAULT' },
    retained: { cohesion: 0, frictionAngleDeg: 32, unitWeight: 20, source: 'DEFAULT' },
    foundation: { cohesion: 0, frictionAngleDeg: 30, unitWeight: 18, source: 'DEFAULT' },
    groundwaterDepthDWT: 1.0,
    groundwaterSource: 'DEFAULT',
  },
  interface: { deltaDeg: 0, fmsPhi: 1.0, fmsC: 1.6, alphaExtensible: 0.8, source: 'DEFAULT' },
  pavement: {
    pavementType: 'Flexible',
    layers: [
      { id: 'lyr-bc', name: 'BC', thicknessM: 0.05, unitWeight: 24 },
      { id: 'lyr-dbm', name: 'DBM', thicknessM: 0.12, unitWeight: 24 },
      { id: 'lyr-wmm', name: 'WMM', thicknessM: 0.25, unitWeight: 23 },
      { id: 'lyr-gsb', name: 'GSB', thicknessM: 0.20, unitWeight: 22 },
      { id: 'lyr-sub', name: 'SUBGRADE', thicknessM: 0.50, unitWeight: 22 },
    ],
    deadLoadOverrideEnabled: false,
    deadLoadOverrideValue: 9.63,
    deadLoadOverrideReason: '',
    liveLoadOverrideEnabled: false,
    liveLoadOverrideValue: 24.0,
    liveLoadOverrideReason: '',
    stripAreaM2: 0.94945,
    stripUnitWeight: 25,
    horizontalStripLoadSh: 0,
    stripWidthB: 1.7,
  },
  reinforcement: {
    selectedProductCodes: ['Techstrap 100-4', 'Techstrap 85-4', 'Techstrap 75-3', 'Techstrap 50-3', 'Techstrap 40-3', 'Techstrap 30-3'],
    defaultGrade: 'Techstrap 75-3',
    rfId: 1.03,
    rfD: 1.2,
    rfC: 1.42,
    verticalSpacingSv: 0.8,
    cipTop: 1.5,
    cip6m: 0.9,
    css: 1.0,
    crs: 0.73,
    testEvidenceConfirmed: false,
    testCertificateRef: '',
  },
  seismic: {
    zone: 'ZONE III',
    zoneFactorZ: 0.16,
    importanceFactorI: 1.5,
    saOverG: 2.5,
    responseReductionR: 2.5,
    aashtoPga: 0.15,
    aashtoFpga: 1.2,
    aashtoKhFactor: 0.5,
    source: 'DEFAULT',
  },
  sizing: {
    topLayerConnections: 4,
    bulkTrialLengthM: 6.5,
    layers: [
      { layerNo: 1, spacingM: 0.8, grade: 'Techstrap 100-4', trialLengthM: 8.4, locked: false },
      { layerNo: 2, spacingM: 0.8, grade: 'Techstrap 100-4', trialLengthM: 5.8, locked: false },
      { layerNo: 3, spacingM: 0.8, grade: 'Techstrap 85-4', trialLengthM: 5.8, locked: false },
      { layerNo: 4, spacingM: 0.8, grade: 'Techstrap 75-3', trialLengthM: 5.8, locked: false },
      { layerNo: 5, spacingM: 0.8, grade: 'Techstrap 75-3', trialLengthM: 5.8, locked: false },
      { layerNo: 6, spacingM: 0.8, grade: 'Techstrap 50-3', trialLengthM: 5.8, locked: false },
      { layerNo: 7, spacingM: 0.8, grade: 'Techstrap 50-3', trialLengthM: 5.8, locked: false },
      { layerNo: 8, spacingM: 0.8, grade: 'Techstrap 40-3', trialLengthM: 6.4, locked: false },
      { layerNo: 9, spacingM: 0.8, grade: 'Techstrap 40-3', trialLengthM: 6.8, locked: false },
      { layerNo: 10, spacingM: 0.7, grade: 'Techstrap 30-3', trialLengthM: 7.2, locked: false },
    ],
  },
};

export default function StructureDesignWizardPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [design, setDesign] = useState(null);
  const [stage, setStage] = useState(1);
  const [metadata, setMetadata] = useState({
    structureStandards: [],
    seismicZones: [],
    facingSystems: [],
    structureTypes: [],
    provenanceOptions: [],
  });
  const [catalogue, setCatalogue] = useState([]);
  const [orgs, setOrgs] = useState([]);
  const [projects, setProjects] = useState([]);
  const [sites, setSites] = useState([]);

  const [name, setName] = useState('SmartWall Structure Design');
  const [standardProfileId, setStandardProfileId] = useState('IS_18591_2024');
  const [hierarchy, setHierarchy] = useState({ organizationId: null, projectId: null, siteId: null });
  const [reviewerName, setReviewerName] = useState('');
  const [approverName, setApproverName] = useState('');
  const [inputData, setInputData] = useState(DEFAULT_STRUCTURE_INPUT);
  const [overrides, setOverrides] = useState([]);
  const [dragIdx, setDragIdx] = useState(null);
  const [movedRowId, setMovedRowId] = useState(null);
  const pavTbodyRef = useRef(null);
  const dragCleanupRef = useRef(null);
  const dragIdxRef = useRef(null);
  const dragIdRef = useRef(null);
  const dragGrabOffsetRef = useRef(0);
  const dragPointerYRef = useRef(0);
  const flipPrevTopsRef = useRef(null);
  const movedTimerRef = useRef(null);

  useEffect(() => () => {
    dragCleanupRef.current?.();
    if (movedTimerRef.current) clearTimeout(movedTimerRef.current);
  }, []);
  const [calcResult, setCalcResult] = useState(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(null);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const [sizingTab, setSizingTab] = useState('3d');
  const [reinfSearch, setReinfSearch] = useState('');
  const [reinfConnFilter, setReinfConnFilter] = useState('ALL');
  const [reinfOnlySelected, setReinfOnlySelected] = useState(false);
  const [reinfSort, setReinfSort] = useState('default');
  const [reinfPreviewMode, setReinfPreviewMode] = useState('elevation');
  const [seismicPreviewMode, setSeismicPreviewMode] = useState('forces');
  const [autoSizeDiffs, setAutoSizeDiffs] = useState(null);
  const [compareModal, setCompareModal] = useState({ open: false, loading: false, results: [] });
  const [showRevisions, setShowRevisions] = useState(false);
  const [modalView, setModalView] = useState(null); // null | '3d' | '2d' | 'table'
  const [workflowComment, setWorkflowComment] = useState('');

  const flash = (type, text) => {
    setMsg({ type, text });
    setTimeout(() => setMsg({ type: '', text: '' }), 4500);
  };

  const hydrate = useCallback((d) => {
    setDesign(d);
    setName(d.name || 'SmartWall Structure Design');
    setStandardProfileId(d.standardProfileId || 'IS_18591_2024');
    setStage(Math.min(8, Math.max(1, Number(d.currentStage) || 1)));
    setHierarchy({ organizationId: d.organizationId || null, projectId: d.projectId || null, siteId: d.siteId || null });
    setReviewerName(d.reviewerName || '');
    setApproverName(d.approverName || '');
    setInputData(d.inputData && Object.keys(d.inputData).length ? d.inputData : DEFAULT_STRUCTURE_INPUT);
    setOverrides(Array.isArray(d.overrides) ? d.overrides : []);
    setCalcResult(d.calculationResult || null);
    setDirty(false);
    setLastSavedAt(d.updatedAt || new Date().toISOString());
  }, []);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      getSmartWallStandards().catch(() => ({})),
      getSmartWallCatalogue('GEOSTRAP').catch(() => ({ products: [] })),
      getOrganizations().catch(() => ({ organizations: [] })),
      getProjects().catch(() => ({ projects: [] })),
      getSites().catch(() => ({ sites: [] })),
      id ? getSmartWallDesign(id).catch(() => null) : Promise.resolve(null),
    ])
      .then(([stdRes, catRes, orgRes, projRes, siteRes, designRes]) => {
        if (!mounted) return;
        setMetadata({
          structureStandards: stdRes?.structureStandards || [],
          seismicZones: stdRes?.seismicZones || [],
          facingSystems: stdRes?.facingSystems || [],
          structureTypes: stdRes?.structureTypes || [],
          provenanceOptions: stdRes?.provenanceOptions || [],
        });
        setCatalogue(catRes?.products || []);
        setOrgs(orgRes?.organizations || []);
        setProjects(projRes?.projects || []);
        setSites(siteRes?.sites || []);
        if (designRes?.design) hydrate(designRes.design);
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [id, hydrate]);

  const activeStd = metadata.structureStandards.find((s) => s.id === standardProfileId) || null;
  const isLRFD = activeStd ? activeStd.seismicMethod !== 'IS_EQUIVALENT_STATIC' : standardProfileId !== 'IS_18591_2024' && standardProfileId !== 'IRC_SP_102_2014';

  const pavPreview = useMemo(() => {
    const layers = inputData.pavement?.layers || [];
    let totalT = 0;
    let totalLoad = 0;
    const rows = layers.map((l) => {
      const t = Number(l.thicknessM) || 0;
      const g = Number(l.unitWeight) || 0;
      const load = t * g;
      totalT += t;
      totalLoad += load;
      return { ...l, loadKPa: load };
    });
    const infillG = Number(inputData.soils?.infill?.unitWeight) || 20;
    const subLoad = rows.find((r) => String(r.name || '').toUpperCase() === 'SUBGRADE')?.loadKPa || 0;
    const isClientMse = standardProfileId === 'CLIENT_MSE_SPEC';
    const hcbd = Number(inputData.geometry?.deductionHcBD) || 0;
    const coping = isClientMse ? (Number(inputData.geometry?.copingM ?? 0.3) || 0) : 0;
    const computedDl = isClientMse
      ? Math.max(0, totalLoad - (hcbd + coping) * infillG)
      : Math.max(0, totalLoad - subLoad);
    const ll = Math.max(24, 1.2 * infillG);
    const area = Number(inputData.pavement?.stripAreaM2) || 0;
    const sl = area * (Number(inputData.pavement?.stripUnitWeight) || 25);
    const b = Math.max(0.01, Number(inputData.pavement?.stripWidthB) || 1.7);
    return { rows, totalT, totalLoad, computedDl, ll, sl, d: b / 2 };
  }, [inputData.pavement, inputData.soils, inputData.geometry, standardProfileId]);

  const rfTotalPreview = useMemo(() => {
    const r = inputData.reinforcement || {};
    return (Number(r.rfId) || 1) * (Number(r.rfD) || 1) * (Number(r.rfC) || 1);
  }, [inputData.reinforcement]);

  const seismicPreviewAh = useMemo(() => {
    const s = inputData.seismic || {};
    if (isLRFD) {
      return (Number(s.aashtoPga) || 0) * (Number(s.aashtoFpga) || 1) * (Number(s.aashtoKhFactor) || 0.5);
    }
    return ((Number(s.zoneFactorZ) || 0) / 2) * (Number(s.importanceFactorI) || 1) * (Number(s.saOverG) || 1) / Math.max(0.1, Number(s.responseReductionR) || 1);
  }, [inputData.seismic, isLRFD]);

  const sizingPreview = useMemo(() => {
    const layers = inputData.sizing?.layers || [];
    let elev = 0;
    const enriched = layers.map((l) => {
      elev += Number(l.spacingM) || 0;
      const prod = catalogue.find((p) => p.productCode === l.grade);
      const tUltPrime = Number(prod?.properties?.tUltPrimeKN) || 75;
      const nConn = Number(prod?.properties?.nConnections) || 3;
      const rc = Number(prod?.properties?.rc) || 0.9;
      const panelWM = Math.max(0.2, (Number(inputData.geometry?.facingPanelWidthMm) || 2000) / 1000);
      const tUltM = (tUltPrime * nConn) / panelWM;
      const tdM = rfTotalPreview > 0 ? (tUltM * rc) / rfTotalPreview : 0;
      return { ...l, elevationM: Number(elev.toFixed(3)), tUltPerMeterKNm: Number(tUltM.toFixed(2)), rfTotal: Number(rfTotalPreview.toFixed(3)), tdPerMeterKNm: Number(tdM.toFixed(2)) };
    });
    const lens = enriched.map((l) => Number(l.trialLengthM) || 0);
    const minL = lens.length ? Math.min(...lens) : 0;
    const maxL = lens.length ? Math.max(...lens) : 0;
    const ratioPct = maxL > 0 ? (minL / maxL) * 100 : 100;
    const below70 = enriched.filter((l) => maxL > 0 && (Number(l.trialLengthM) || 0) / maxL < 0.7).map((l) => l.layerNo);
    return { enriched, minL, maxL, ratioPct, below70 };
  }, [inputData.sizing, inputData.geometry, catalogue, rfTotalPreview]);

  const updateSection = (section, patch) => {
    setDirty(true);
    setInputData((prev) => ({
      ...prev,
      [section]: { ...(prev[section] || {}), ...patch },
    }));
  };

  // Real-time per-stage readiness validation
  const stageStatus = useMemo(() => {
    const H = Number(inputData.geometry?.totalHeightH) || 0;
    const Dm = Number(inputData.geometry?.embedmentDepthDm) || 0;
    const pavLayers = inputData.pavement?.layers || [];
    const hasNegPav = pavLayers.some((l) => Number(l.thicknessM) < 0 || Number(l.unitWeight) < 0);
    return {
      1: standardProfileId ? 'ok' : 'warn',
      2: name.trim() && hierarchy.organizationId && hierarchy.projectId ? 'ok' : 'warn',
      3: H > 0 && Dm >= 0 && Dm < H && Number(inputData.geometry?.facingThicknessMm) > 0 ? 'ok' : 'error',
      4: pavLayers.length > 0 && !hasNegPav ? 'ok' : 'warn',
      5: inputData.reinforcement?.testEvidenceConfirmed ? 'ok' : 'warn',
      6: seismicPreviewAh > 0 ? 'ok' : 'warn',
      7: sizingPreview.below70.length === 0 && sizingPreview.enriched.length > 0 ? 'ok' : 'warn',
      8: calcResult ? (calcResult.overallStatus === 'FAIL' ? 'error' : 'ok') : 'pending',
    };
  }, [standardProfileId, name, hierarchy, inputData, seismicPreviewAh, sizingPreview, calcResult]);

  // Warn on tab close when unsaved edits exist
  useEffect(() => {
    const onBeforeUnload = (e) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // Ctrl/Cmd + S quick save draft shortcut
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!saving) saveDraft(stage);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleDuplicate = async () => {
    setSaving(true);
    try {
      const payload = {
        name: `${name} (Copy)`,
        designType: 'STRUCTURE',
        standardProfileId,
        organizationId: hierarchy.organizationId,
        projectId: hierarchy.projectId,
        siteId: hierarchy.siteId,
        sectionCode: inputData.identification?.sectionCode,
        chainage: inputData.identification?.chainage,
        structureType: inputData.identification?.structureType,
        currentStage: stage,
        reviewerName,
        approverName,
        inputData,
        overrides,
      };
      const res = await createSmartWallDesign(payload);
      hydrate(res.design);
      navigate(`/smartwall/structure/${res.design.id}`, { replace: true });
      flash('success', `Duplicated as ${res.design.designCode}`);
    } catch (err) {
      flash('error', err?.message || 'Duplicate failed');
    } finally {
      setSaving(false);
    }
  };

  const handleExportJson = () => {
    const snapshot = {
      exportedAt: new Date().toISOString(),
      designCode: design?.designCode || 'NEW_DRAFT',
      name,
      revision: design?.revision || 1,
      standardProfileId,
      hierarchy,
      reviewerName,
      approverName,
      inputData,
      overrides,
    };
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(design?.designCode || 'smartwall_draft').replace(/[^a-zA-Z0-9._-]+/g, '_')}_R${design?.revision || 1}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    flash('success', 'Exported design JSON snapshot');
  };

  const saveDraft = async (nextStage = stage, silent = false) => {
    setSaving(true);
    try {
      const payload = {
        name,
        designType: 'STRUCTURE',
        standardProfileId,
        organizationId: hierarchy.organizationId,
        projectId: hierarchy.projectId,
        siteId: hierarchy.siteId,
        sectionCode: inputData.identification?.sectionCode,
        chainage: inputData.identification?.chainage,
        structureType: inputData.identification?.structureType,
        currentStage: nextStage,
        reviewerName,
        approverName,
        inputData,
        overrides,
      };
      if (design?.id) {
        const res = await updateSmartWallDesign(design.id, payload);
        hydrate(res.design);
        if (!silent) flash('success', `Saved draft (R${res.design.revision})`);
        return res.design;
      }
      const res = await createSmartWallDesign(payload);
      hydrate(res.design);
      navigate(`/smartwall/structure/${res.design.id}`, { replace: true });
      if (!silent) flash('success', `Created ${res.design.designCode}`);
      return res.design;
    } catch (err) {
      flash('error', err?.message || 'Save failed');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleContinue = async () => {
    const next = Math.min(8, stage + 1);
    setStage(next);
    if (design?.id) await saveDraft(next, true);
  };

  const handleCalculate = async () => {
    setSaving(true);
    try {
      let current = design;
      if (!current?.id) {
        current = await saveDraft(stage, true);
        if (!current) return;
      }
      const res = await calculateSmartWallDesign(current.id, { inputData, standardProfileId, overrides });
      hydrate(res.design);
      setStage(8);
      flash('success', `Analysis complete: ${res.calculationResult?.overallLabel || 'Done'}`);
    } catch (err) {
      flash('error', err?.message || 'Calculation failed');
    } finally {
      setSaving(false);
    }
  };

  const handleAutoSize = async () => {
    setSaving(true);
    try {
      let current = design;
      if (!current?.id) {
        current = await saveDraft(7, true);
        if (!current) return;
      }
      const res = await autoSizeSmartWallDesign(current.id, { inputData });
      hydrate(res.design);
      setAutoSizeDiffs(res.autoSizeDiffs || []);
      flash('success', 'Auto-size finished. Locked rows were preserved.');
    } catch (err) {
      flash('error', err?.message || 'Auto-size failed');
    } finally {
      setSaving(false);
    }
  };

  const handleStandardSwitch = (newStdId) => {
    if (newStdId === standardProfileId) return;
    if (design?.id && !window.confirm(`Switch from ${standardProfileId} to ${newStdId}? This creates a new independent revision.`)) return;
    const target = metadata.structureStandards.find((s) => s.id === newStdId);
    setStandardProfileId(newStdId);
    if (target?.factors) {
      setInputData((prev) => ({
        ...prev,
        geometry: {
          ...prev.geometry,
          copingM: target.factors.copingM ?? (newStdId === 'CLIENT_MSE_SPEC' ? 0.3 : 0),
        },
        interface: {
          ...prev.interface,
          fmsPhi: target.factors.soilPhiFactor ?? prev.interface.fmsPhi,
          fmsC: target.factors.soilCohesionFactor ?? prev.interface.fmsC,
        },
      }));
    }
  };

  const handleCompare = async () => {
    if (!design?.id) {
      flash('error', 'Save the design first to compare standards.');
      return;
    }
    setCompareModal({ open: true, loading: true, results: [] });
    try {
      const res = await compareSmartWallStandards(design.id);
      setCompareModal({ open: true, loading: false, results: res?.comparison?.results || [] });
    } catch (err) {
      setCompareModal({ open: false, loading: false, results: [] });
      flash('error', err?.message || 'Comparison failed');
    }
  };

  const handleTransition = async (action) => {
    if (!design?.id) {
      flash('error', 'Save and calculate the design first.');
      return;
    }
    try {
      const res = await transitionSmartWallDesign(design.id, action, workflowComment);
      hydrate(res.design);
      setWorkflowComment('');
      flash('success', `Status updated to ${res.design.status}`);
    } catch (err) {
      flash('error', err?.message || 'Action failed');
    }
  };

  const updatePavLayer = (idx, key, val) => {
    setDirty(true);
    setInputData((prev) => {
      const next = [...(prev.pavement?.layers || [])];
      next[idx] = { ...next[idx], [key]: key === 'name' || key === 'color' ? val : Number(val) };
      return { ...prev, pavement: { ...prev.pavement, layers: next } };
    });
  };

  const getNaturalPavSlots = () => {
    const tbody = pavTbodyRef.current;
    if (!tbody) return [];
    const tbodyTop = tbody.getBoundingClientRect().top;
    const rows = Array.from(tbody.querySelectorAll('tr[data-pav-id]'));
    let cursor = tbodyTop;
    return rows.map((el) => {
      const height = el.offsetHeight || 44;
      const slot = { el, id: el.getAttribute('data-pav-id'), top: cursor, height };
      cursor += height;
      return slot;
    });
  };

  const snapshotPavRowTops = () => {
    const tbody = pavTbodyRef.current;
    if (!tbody) return;
    const map = new Map();
    tbody.querySelectorAll('tr[data-pav-id]').forEach((el) => {
      map.set(el.getAttribute('data-pav-id'), el.getBoundingClientRect().top);
    });
    flipPrevTopsRef.current = map;
  };

  const flashMovedRow = (rowId) => {
    if (!rowId) return;
    if (movedTimerRef.current) clearTimeout(movedTimerRef.current);
    setMovedRowId(String(rowId));
    movedTimerRef.current = setTimeout(() => {
      setMovedRowId(null);
      movedTimerRef.current = null;
    }, 750);
  };

  useLayoutEffect(() => {
    const prevTops = flipPrevTopsRef.current;
    if (!prevTops) return;
    flipPrevTopsRef.current = null;
    const slots = getNaturalPavSlots();
    const activeDragId = dragIdRef.current !== null ? String(dragIdRef.current) : null;

    slots.forEach(({ el, id, top }) => {
      if (activeDragId && id === activeDragId) {
        const ty = dragPointerYRef.current - dragGrabOffsetRef.current - top;
        el.style.transition = 'none';
        el.style.transform = `translateY(${ty}px)`;
        el.style.position = 'relative';
        el.style.zIndex = '20';
        el.style.backgroundColor = '#f1f5f9';
        el.style.boxShadow = '0 8px 22px rgba(15, 23, 42, 0.14)';
        return;
      }

      const prevTop = prevTops.get(id);
      if (prevTop == null) return;
      const curTop = el.getBoundingClientRect().top;
      const deltaY = prevTop - curTop;
      if (Math.abs(deltaY) < 0.5) return;

      el.style.transition = 'none';
      el.style.transform = `translateY(${deltaY}px)`;
      // Force reflow so the browser commits the starting position before animating to 0
      void el.offsetHeight;
      el.style.transition = 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'translateY(0px)';

      const clearFlip = () => {
        el.style.transition = '';
        el.style.transform = '';
      };
      const onEnd = (ev) => {
        if (ev.propertyName !== 'transform') return;
        el.removeEventListener('transitionend', onEnd);
        clearFlip();
      };
      el.addEventListener('transitionend', onEnd);
      setTimeout(() => {
        el.removeEventListener('transitionend', onEnd);
        if (dragIdRef.current !== id) clearFlip();
      }, 300);
    });
  }, [inputData.pavement?.layers]);

  const movePavLayer = (idx, dir) => {
    const layers = inputData.pavement?.layers || [];
    const t = idx + dir;
    if (t < 0 || t >= layers.length) return;
    snapshotPavRowTops();
    const movingId = layers[idx]?.id ?? idx;
    flashMovedRow(movingId);
    setDirty(true);
    setInputData((prev) => {
      const next = [...(prev.pavement?.layers || [])];
      if (t < 0 || t >= next.length) return prev;
      [next[idx], next[t]] = [next[t], next[idx]];
      return { ...prev, pavement: { ...prev.pavement, layers: next } };
    });
  };

  const reorderPavLayer = (fromIdx, toIdx) => {
    if (fromIdx === toIdx || fromIdx == null || toIdx == null) return;
    setDirty(true);
    setInputData((prev) => {
      const next = [...(prev.pavement?.layers || [])];
      if (fromIdx < 0 || fromIdx >= next.length || toIdx < 0 || toIdx >= next.length) return prev;
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, pavement: { ...prev.pavement, layers: next } };
    });
  };

  const startPavRowDrag = (e, startIdx) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    dragCleanupRef.current?.();

    const startSlots = getNaturalPavSlots();
    const startSlot = startSlots[startIdx];
    if (!startSlot) return;

    dragIdRef.current = startSlot.id;
    dragIdxRef.current = startIdx;
    dragGrabOffsetRef.current = e.clientY - startSlot.top;
    dragPointerYRef.current = e.clientY;
    setDragIdx(startIdx);

    // Lift the grabbed row visually immediately
    startSlot.el.style.transition = 'box-shadow 140ms ease, background-color 140ms ease';
    startSlot.el.style.position = 'relative';
    startSlot.el.style.zIndex = '20';
    startSlot.el.style.backgroundColor = '#f1f5f9';
    startSlot.el.style.boxShadow = '0 8px 22px rgba(15, 23, 42, 0.14)';
    startSlot.el.style.willChange = 'transform';

    const onMove = (ev) => {
      const currentIdx = dragIdxRef.current;
      const activeId = dragIdRef.current;
      if (currentIdx === null || activeId === null) return;

      dragPointerYRef.current = ev.clientY;
      const slots = getNaturalPavSlots();
      if (!slots.length) return;

      // Update dragged row transform directly at 60/120fps
      const activeSlot = slots.find((s) => s.id === activeId);
      if (activeSlot) {
        const ty = ev.clientY - dragGrabOffsetRef.current - activeSlot.top;
        activeSlot.el.style.transition = 'none';
        activeSlot.el.style.transform = `translateY(${ty}px)`;
      }

      // Hit-test against natural untransformed slot centers
      let targetIdx = slots.length - 1;
      for (let i = 0; i < slots.length; i += 1) {
        if (ev.clientY <= slots[i].top + slots[i].height / 2) {
          targetIdx = i;
          break;
        }
      }

      if (targetIdx !== currentIdx) {
        snapshotPavRowTops();
        dragIdxRef.current = targetIdx;
        setDragIdx(targetIdx);
        reorderPavLayer(currentIdx, targetIdx);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      dragCleanupRef.current = null;
    };

    const finishDrag = () => {
      const settledId = dragIdRef.current;
      cleanup();
      dragIdRef.current = null;
      dragIdxRef.current = null;
      setDragIdx(null);

      // Smoothly settle the released row into its final slot
      const el = settledId
        ? pavTbodyRef.current?.querySelector(`tr[data-pav-id="${CSS.escape(settledId)}"]`)
        : null;
      if (el) {
        el.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 200ms ease, background-color 220ms ease';
        el.style.transform = 'translateY(0px)';
        el.style.boxShadow = 'none';
        setTimeout(() => {
          el.style.transition = '';
          el.style.transform = '';
          el.style.position = '';
          el.style.zIndex = '';
          el.style.backgroundColor = '';
          el.style.boxShadow = '';
          el.style.willChange = '';
        }, 230);
      }

      if (settledId) flashMovedRow(settledId);
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
  };

  const updateSizingRow = (idx, patch) => {
    setDirty(true);
    setInputData((prev) => {
      const next = [...(prev.sizing?.layers || [])];
      next[idx] = { ...next[idx], ...patch };
      return { ...prev, sizing: { ...prev.sizing, layers: next } };
    });
  };

  if (loading) {
    return <div className="p-10 text-center text-sm text-slate-500">Loading structure design...</div>;
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => navigate('/smartwall/designs')} className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer">
            <ArrowLeft className="w-4 h-4 text-slate-700" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg text-slate-900">{name}</h1>
              <SmartWallStatusBadge status={design?.status || 'DRAFT'} />
              {dirty ? (
                <span className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800">
                  ● Unsaved changes
                </span>
              ) : lastSavedAt ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700">
                  <CheckCircle2 className="w-3 h-3" /> Saved
                </span>
              ) : null}
            </div>
            <p className="text-xs text-slate-500">
              {design?.designCode || 'New design'} · Revision {design?.revision || 1} · {standardProfileId}
              <span className="ml-2 text-slate-400">· Press Ctrl/⌘+S to save</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={() => setModalView('table')} className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer">
            Table view
          </button>
          <button type="button" onClick={() => setModalView('2d')} className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer">
            2D view
          </button>
          <button type="button" onClick={() => setModalView('3d')} className="px-3 py-1.5 text-xs rounded-md border border-[#cbd5e1] bg-[#f8fafc] text-[#1f2937] hover:bg-[#e2e8f0] cursor-pointer">
            3D view
          </button>
          <button type="button" onClick={() => setShowRevisions(true)} className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer">
            Revisions
          </button>
          <button type="button" onClick={handleCompare} className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer">
            Compare
          </button>
          <button type="button" onClick={handleExportJson} title="Export input snapshot as JSON" className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer">
            <FileJson className="w-3.5 h-3.5" />
            JSON
          </button>
          {design?.id && (
            <button type="button" onClick={handleDuplicate} disabled={saving} title="Clone this design as a new draft" className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer disabled:opacity-60">
              <Copy className="w-3.5 h-3.5" />
              Duplicate
            </button>
          )}
          <button type="button" onClick={() => saveDraft(stage)} disabled={saving} className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer disabled:opacity-60">
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save draft'}
          </button>
          <button type="button" onClick={handleCalculate} disabled={saving} className="px-3.5 py-1.5 text-xs rounded-md bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer disabled:opacity-60">
            Run analysis
          </button>
          {design && (
            <button
              type="button"
              onClick={() => {
                const org = orgs.find((o) => Number(o.id) === Number(hierarchy.organizationId)) || design.Organization;
                const proj = projects.find((p) => Number(p.id) === Number(hierarchy.projectId)) || design.Project;
                const site = sites.find((s) => s.siteId === hierarchy.siteId || String(s.id) === String(hierarchy.siteId)) || design.Site;
                exportSmartWallDesignPdf({
                  ...design,
                  name,
                  standardProfileId,
                  organizationId: hierarchy.organizationId,
                  projectId: hierarchy.projectId,
                  siteId: hierarchy.siteId,
                  reviewerName,
                  approverName,
                  inputData,
                  calculationResult: calcResult || design.calculationResult,
                  Organization: org,
                  Project: proj,
                  Site: site,
                }).catch((err) => flash('error', err?.message || 'PDF export failed'));
              }}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
            >
              Export PDF
            </button>
          )}
        </div>
      </div>

      {/* Stage Stepper */}
      <div className="bg-white border border-slate-200 rounded-lg p-2 overflow-x-auto">
        <div className="flex items-center gap-1 min-w-[680px]">
          {STAGES.map((st) => {
            const active = stage === st.num;
            const stState = stageStatus[st.num];
            return (
              <button
                key={st.num}
                type="button"
                onClick={() => setStage(st.num)}
                className={`flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-md text-xs text-center cursor-pointer transition-colors border ${active
                  ? 'bg-[#1f2937] text-white border-[#1f2937]'
                  : stage > st.num
                    ? 'bg-[#f4f5f7] text-[#1f2937] border-[#d5d8de] hover:bg-[#e8eaee]'
                    : 'text-[#64748b] border-transparent hover:bg-[#f4f5f7]'
                  }`}
              >
                {stState === 'ok' && <CheckCircle2 className={`w-3 h-3 shrink-0 ${active ? 'text-emerald-300' : 'text-emerald-600'}`} />}
                {stState === 'warn' && <AlertCircle className={`w-3 h-3 shrink-0 ${active ? 'text-amber-300' : 'text-amber-600'}`} />}
                {stState === 'error' && <AlertCircle className={`w-3 h-3 shrink-0 ${active ? 'text-red-300' : 'text-red-600'}`} />}
                <span>{st.num}. {st.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {msg.text && (
        <div className={`p-3 rounded-md text-xs border ${msg.type === 'error' ? 'bg-[#f9f1f1] border-[#dfc5c5] text-[#7f2b2b]' : 'bg-[#f0f6f2] border-[#c6d8ce] text-[#22543d]'}`}>
          {msg.text}
        </div>
      )}

      {/* Stage Content */}
      <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        <div className="border-b border-slate-100 pb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base text-slate-900">
            Stage {stage}: {STAGES[stage - 1]?.title}
          </h2>
          <span className="text-xs text-slate-500">Standard: {standardProfileId}</span>
        </div>

        {/* STAGE 1 */}
        {stage === 1 && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm text-[#111827]">
              <span>Design standard</span>
              <InfoTip
                title="Standards separation"
                text="Each standard uses its own separate factor table and seismic method. Switching standards creates a new independent revision. Verify all factors against the licensed publication."
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {metadata.structureStandards.map((std) => {
                const selected = std.id === standardProfileId;
                return (
                  <button
                    key={std.id}
                    type="button"
                    onClick={() => handleStandardSwitch(std.id)}
                    className={`text-left rounded-md p-3.5 border cursor-pointer space-y-1 transition-colors ${selected ? 'border-[#1f2937] bg-[#f4f5f7]' : 'border-[#e2e5ea] bg-white hover:bg-[#f9fafb]'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm text-[#111827]">{std.name}</span>
                      {selected && <span className="text-xs text-[#1f2937] underline">Active</span>}
                    </div>
                    <div className="text-xs text-slate-500">{std.jurisdiction}</div>
                    <div className="text-xs text-slate-600">{std.edition}</div>
                    <div className="text-xs text-slate-500">{std.method}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STAGE 2 — Identification & Location (rearranged for fast, clear engineering workflow) */}
        {stage === 2 && (() => {
          const activeTypeKey = resolveSmartWallTypeKey(inputData);
          const activeTypeMeta = SMARTWALL_TYPES.find((t) => t.key === activeTypeKey) || SMARTWALL_TYPES[0];
          return (
            <div className="space-y-4">
              {/* 1. Single-Row Visual SmartWall Structure Type Selector */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                    <span>1. Structure type</span>
                    <InfoTip title={activeTypeMeta.label} text={activeTypeMeta.description} />
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Selected: <span className="text-slate-900">{activeTypeMeta.label}</span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    Default H {activeTypeMeta.defaultHeightH} m · Batter {activeTypeMeta.defaultBatterDeg}°
                  </div>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
                  {SMARTWALL_TYPES.map((t) => {
                    const isSel = activeTypeKey === t.key;
                    return (
                      <button
                        key={t.key}
                        type="button"
                        onClick={() => {
                          updateSection('identification', { structureType: t.label, structureTypeKey: t.key });
                          updateSection('geometry', {
                            facingSystem: t.defaultFacing,
                            verticalBatterDeg: t.defaultBatterDeg,
                            totalHeightH: t.defaultHeightH,
                          });
                        }}
                        title={t.description}
                        className={`text-center p-2 rounded-md border cursor-pointer transition-colors flex flex-col items-center gap-1.5 ${isSel ? 'border-[#1f2937] bg-[#f4f5f7] ring-1 ring-[#1f2937]/20' : 'border-[#e2e5ea] bg-white hover:bg-[#f9fafb]'}`}
                      >
                        <div className={`w-full rounded border px-1 py-1.5 flex items-center justify-center ${isSel ? 'bg-white border-[#cbd5e1]' : 'bg-[#f8fafc] border-[#e2e5ea]'}`}>
                          <StructureTypeIcon typeKey={t.key} active={isSel} className="w-12 h-8" />
                        </div>
                        <div className={`text-[11px] leading-tight ${isSel ? 'text-[#111827]' : 'text-slate-700'}`}>{t.short}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 2. Side-by-Side Workspace: Identity / Hierarchy / Approvals (Left) + Map Picker (Right) */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                {/* Left Column: Structured Form */}
                <div className="xl:col-span-5 rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
                  {/* Design Identity */}
                  <div className="p-3.5 space-y-3">
                    <div className="text-xs text-slate-700">2. Design identity</div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Design name</label>
                      <input
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. Khalapur Ramp West RS Wall"
                        className="w-full px-3 py-1.5 text-sm rounded-md border border-slate-200 focus:outline-none focus:border-[#1f2937]"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">Section code</label>
                        <input
                          value={inputData.identification?.sectionCode || ''}
                          onChange={(e) => updateSection('identification', { sectionCode: e.target.value })}
                          placeholder="SEC-01"
                          className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-200 focus:outline-none focus:border-[#1f2937]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">Chainage</label>
                        <input
                          value={inputData.identification?.chainage || ''}
                          onChange={(e) => updateSection('identification', { chainage: e.target.value })}
                          placeholder="CH 0+000"
                          className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-200 focus:outline-none focus:border-[#1f2937]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Workspace Hierarchy */}
                  <div className="p-3.5 space-y-2.5">
                    <div className="text-xs text-slate-700">3. Organization &amp; project</div>
                    <HierarchySelector
                      organizations={orgs}
                      projects={projects}
                      sites={sites}
                      organizationId={hierarchy.organizationId}
                      projectId={hierarchy.projectId}
                      siteId={hierarchy.siteId}
                      stacked
                      onChange={(next) => {
                        setHierarchy(next);
                        if (next.siteId) {
                          const s = sites.find((item) => (item.siteId || String(item.id)) === String(next.siteId));
                          if (s && s.latitude != null && s.longitude != null) {
                            updateSection('identification', {
                              locationName: s.location || s.address || s.name || '',
                              latitude: Number(Number(s.latitude).toFixed(6)),
                              longitude: Number(Number(s.longitude).toFixed(6)),
                            });
                          }
                        }
                      }}
                    />
                  </div>

                  {/* Approvals & Basis Note */}
                  <div className="p-3.5 space-y-3">
                    <div className="text-xs text-slate-700">4. Review &amp; design basis</div>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">Reviewer</label>
                        <input
                          value={reviewerName}
                          onChange={(e) => setReviewerName(e.target.value)}
                          placeholder="Engineer name"
                          className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-200 focus:outline-none focus:border-[#1f2937]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-600 mb-1">Approver</label>
                        <input
                          value={approverName}
                          onChange={(e) => setApproverName(e.target.value)}
                          placeholder="Approver name"
                          className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-200 focus:outline-none focus:border-[#1f2937]"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">Project criteria note</label>
                      <textarea
                        rows="2"
                        value={inputData.identification?.projectCriteriaNote || ''}
                        onChange={(e) => updateSection('identification', { projectCriteriaNote: e.target.value })}
                        placeholder="Owner requirements, highway authority specs, or special site notes..."
                        className="w-full px-2.5 py-1.5 text-sm rounded-md border border-slate-200 focus:outline-none focus:border-[#1f2937]"
                      />
                    </div>
                  </div>
                </div>

                {/* Right Column: Interactive Location Search & Map Picker */}
                <div className="xl:col-span-7">
                  <LocationPickerMap
                    locationName={inputData.identification?.locationName || ''}
                    latitude={inputData.identification?.latitude ?? ''}
                    longitude={inputData.identification?.longitude ?? ''}
                    sites={sites}
                    selectedSiteId={hierarchy.siteId}
                    onChange={({ locationName: locName, latitude: lat, longitude: lng }) => {
                      updateSection('identification', {
                        locationName: locName,
                        latitude: lat === '' ? '' : Number(lat),
                        longitude: lng === '' ? '' : Number(lng),
                      });
                    }}
                    onSelectSite={(site) => {
                      setHierarchy({
                        organizationId: site.organizationId || hierarchy.organizationId,
                        projectId: site.projectId || hierarchy.projectId,
                        siteId: site.siteId || String(site.id),
                      });
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })()}

        {/* STAGE 3 — Geometry & Geotechnical Definition (all screenshot fields, provenance & typeParams) */}
        {stage === 3 && (() => {
          const activeTypeKey = resolveSmartWallTypeKey(inputData);
          const Hval = Number(inputData.geometry.totalHeightH) || 0;
          const DmVal = Number(inputData.geometry.embedmentDepthDm) || 0;
          const exposedH = Math.max(0, Hval - DmVal);
          const dmInvalid = DmVal >= Hval && Hval > 0;
          const tp = inputData.geometry?.typeParams || {};
          const setTP = (patch) => updateSection('geometry', { typeParams: { ...tp, ...patch } });
          const panelThicknessPresets = [140, 160, 180, 200, 220, 250, 300, 500];
          const curThick = Number(inputData.geometry.facingThicknessMm) || 180;
          const isCustomThick = !panelThicknessPresets.includes(curThick);
          const provList = metadata.provenanceOptions.length
            ? metadata.provenanceOptions
            : [
              { id: 'DEFAULT', label: 'Example / Default' },
              { id: 'SITE_INVESTIGATION', label: 'Site investigation' },
              { id: 'LAB_TEST', label: 'Laboratory test' },
              { id: 'USER_ASSUMPTION', label: 'User assumption' },
              { id: 'IMPORTED', label: 'Imported dataset' },
            ];

          return (
            <div className="space-y-4">
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Left Column: Simple plain-text engineering input sheet */}
                <div className="xl:col-span-7 space-y-5">
                  {/* 1. Wall geometry */}
                  <div className="border-t border-slate-200 pt-3 space-y-2">
                    <div className="flex items-center justify-between text-sm text-slate-900 pb-1">
                      <span className="inline-flex items-center gap-1.5">
                        <span>Wall geometry</span>
                        <InfoTip
                          title="Geometry & geotechnical inputs"
                          text="Set wall geometry and facing panel details, then enter soil properties, groundwater depth (DWT), and interface factors."
                        />
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                        <span>Exposed H: {exposedH.toFixed(2)} m</span>
                        <MathTip
                          title="Exposed height"
                          formula="H_exp = H − Dm"
                          substitution={`${Hval.toFixed(2)} − ${DmVal.toFixed(2)}`}
                          result={`${exposedH.toFixed(2)} m`}
                        />
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded bg-white">
                      {[
                        { label: 'Design facing height including embedment (H)', field: 'totalHeightH', unit: 'm', step: '0.1', min: '0.5', tip: 'Total facing height measured from leveling pad top to top of coping.' },
                        ...(standardProfileId === 'CLIENT_MSE_SPEC'
                          ? [{ label: 'Coping deduction (Client profile Calc H = H − coping)', field: 'copingM', unit: 'm', step: '0.05', min: '0', tip: 'Subtracted from facing height H to form calculation height (e.g. 9.1 − 0.3 = 8.8 m).' }]
                          : []),
                        { label: 'Embedment depth (Dm)', field: 'embedmentDepthDm', unit: 'm', step: '0.1', min: '0', error: dmInvalid ? 'Dm must be less than H' : '', tip: 'Depth buried below finished ground level at wall toe (must be < H).' },
                        { label: 'Deduction (HcBD = FRL − Top of Coping)', field: 'deductionHcBD', unit: 'm', step: '0.01', tip: 'Vertical datum difference between Finished Road Level (FRL) and Top of Coping.' },
                        { label: 'Vertical batter (β)', field: 'verticalBatterDeg', unit: '°', step: '0.5', tip: 'Inclination angle of the wall facing from vertical (0° = vertical face).' },
                      ].map((item) => (
                        <div key={item.field} className="px-3 py-2 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <label className="inline-flex items-center gap-1.5 text-sm text-slate-800">
                              <span>{item.label}</span>
                              {item.tip && <InfoTip text={item.tip} />}
                            </label>
                            {item.error && <div className="text-xs text-red-700">{item.error}</div>}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              step={item.step}
                              min={item.min}
                              value={inputData.geometry[item.field] ?? 0}
                              onChange={(e) => updateSection('geometry', { [item.field]: Number(e.target.value) })}
                              className={`w-28 px-2.5 py-1 text-sm text-right rounded border bg-white focus:outline-none focus:border-slate-500 ${item.error ? 'border-red-400' : 'border-slate-300'}`}
                            />
                            <span className="w-9 text-xs text-slate-500">{item.unit}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Type-specific geometry (only when non-default wall type is selected) */}
                  {activeTypeKey !== 'RS_WALL' && (
                    <div className="border-t border-slate-200 pt-3 space-y-2">
                      <div className="text-sm text-slate-900 pb-1">
                        {inputData.identification?.structureType || activeTypeKey} parameters
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border border-slate-200 rounded bg-white p-3">
                        {activeTypeKey === 'BRIDGE_ABUTMENT' && (
                          <>
                            <label className="block text-xs text-slate-600">Bridge seat width (m)
                              <input type="number" step="0.1" value={tp.bridgeSeatWidthM ?? 2.2} onChange={(e) => setTP({ bridgeSeatWidthM: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                            <label className="block text-xs text-slate-600">Girder depth (m)
                              <input type="number" step="0.1" value={tp.girderDepthM ?? 1.4} onChange={(e) => setTP({ girderDepthM: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                            <label className="block text-xs text-slate-600">Bridge dead load (kN/m)
                              <input type="number" step="5" value={tp.bridgeDeadLoadKNm ?? 180} onChange={(e) => setTP({ bridgeDeadLoadKNm: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                            <label className="block text-xs text-slate-600">Bridge live load (kN/m)
                              <input type="number" step="5" value={tp.bridgeLiveLoadKNm ?? 90} onChange={(e) => setTP({ bridgeLiveLoadKNm: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                          </>
                        )}
                        {activeTypeKey === 'APPROACH_RAMP' && (
                          <>
                            <label className="block text-xs text-slate-600">Ramp width (m)
                              <input type="number" step="0.5" value={tp.rampWidthM ?? 14} onChange={(e) => setTP({ rampWidthM: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                            <label className="block text-xs text-slate-600">Ramp grade (%)
                              <input type="number" step="0.5" value={tp.rampGradePct ?? 4} onChange={(e) => setTP({ rampGradePct: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                          </>
                        )}
                        {activeTypeKey === 'SHORED_WALL' && (
                          <>
                            <label className="block text-xs text-slate-600">Offset to shoring wall (m)
                              <input type="number" step="0.1" value={tp.shoringOffsetM ?? 3.8} onChange={(e) => setTP({ shoringOffsetM: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                            <label className="block text-xs text-slate-600">Shoring embedment depth (m)
                              <input type="number" step="0.1" value={tp.shoringDepthM ?? 2.5} onChange={(e) => setTP({ shoringDepthM: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                          </>
                        )}
                        {activeTypeKey === 'TIERED_WALL' && (
                          <>
                            <label className="block text-xs text-slate-600">Lower tier height ratio
                              <input type="number" step="0.05" min="0.2" max="0.8" value={tp.lowerTierRatio ?? 0.55} onChange={(e) => setTP({ lowerTierRatio: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                            <label className="block text-xs text-slate-600">Horizontal tier offset bench (m)
                              <input type="number" step="0.1" value={tp.tierOffsetM ?? 2.2} onChange={(e) => setTP({ tierOffsetM: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                          </>
                        )}
                        {activeTypeKey === 'RS_SLOPE' && (
                          <label className="block text-xs text-slate-600">Slope face angle (°)
                            <input type="number" step="1" min="25" max="70" value={tp.slopeAngleDeg ?? 60} onChange={(e) => setTP({ slopeAngleDeg: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                          </label>
                        )}
                        {activeTypeKey === 'BASAL_EMBANKMENT' && (
                          <>
                            <label className="block text-xs text-slate-600">Crest width (m)
                              <input type="number" step="0.5" value={tp.crestWidthM ?? 12} onChange={(e) => setTP({ crestWidthM: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                            <label className="block text-xs text-slate-600">Side slope (1V : nH)
                              <input type="number" step="0.1" value={tp.sideSlopeRatio ?? 1.5} onChange={(e) => setTP({ sideSlopeRatio: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                            <label className="block text-xs text-slate-600">Basal mat layers
                              <input type="number" step="1" min="1" max="6" value={tp.basalLayerCount ?? 2} onChange={(e) => setTP({ basalLayerCount: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                            <label className="block text-xs text-slate-600">Soft foundation depth (m)
                              <input type="number" step="0.5" value={tp.softSoilDepthM ?? 4} onChange={(e) => setTP({ softSoilDepthM: Number(e.target.value) })} className="mt-1 w-full px-2.5 py-1.5 text-sm text-slate-900 rounded border border-slate-300" />
                            </label>
                          </>
                        )}
                      </div>
                    </div>
                  )}

                  {/* 2. Facing panel details */}
                  <div className="border-t border-slate-200 pt-3 space-y-2">
                    <div className="text-sm text-slate-900 pb-1">Facing panel details</div>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded bg-white">
                      <div className="px-3 py-2 flex items-center justify-between gap-3">
                        <label className="text-sm text-slate-800">Facing system</label>
                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            value={inputData.geometry.facingSystem}
                            onChange={(e) => {
                              const f = metadata.facingSystems.find((x) => x.id === e.target.value);
                              updateSection('geometry', {
                                facingSystem: e.target.value,
                                ...(f ? { facingThicknessMm: f.defaultThicknessMm, facingUnitWeight: f.defaultUnitWeight, facingPanelWidthMm: f.defaultWidthMm } : {}),
                              });
                            }}
                            className="w-56 px-2.5 py-1 text-sm rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                          >
                            {(metadata.facingSystems.length ? metadata.facingSystems : [{ id: 'PRECAST_PANEL', label: 'Precast concrete segmental panel' }]).map((f) => (
                              <option key={f.id} value={f.id}>{f.label}</option>
                            ))}
                          </select>
                          <span className="w-9 text-xs text-slate-400" />
                        </div>
                      </div>
                      <div className="px-3 py-2 flex items-center justify-between gap-3">
                        <label className="text-sm text-slate-800">Thickness of facing panel</label>
                        <div className="flex items-center gap-2 shrink-0">
                          <select
                            value={isCustomThick ? 'custom' : String(curThick)}
                            onChange={(e) => {
                              if (e.target.value === 'custom') return;
                              updateSection('geometry', { facingThicknessMm: Number(e.target.value) });
                            }}
                            className="w-28 px-2 py-1 text-sm rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                          >
                            {panelThicknessPresets.map((mm) => (
                              <option key={mm} value={String(mm)}>{mm} mm</option>
                            ))}
                            <option value="custom">Custom</option>
                          </select>
                          <input
                            type="number"
                            step="10"
                            min="50"
                            value={inputData.geometry.facingThicknessMm}
                            onChange={(e) => updateSection('geometry', { facingThicknessMm: Number(e.target.value) })}
                            className="w-20 px-2 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                          />
                          <span className="w-9 text-xs text-slate-500">mm</span>
                        </div>
                      </div>
                      <div className="px-3 py-2 flex items-center justify-between gap-3">
                        <label className="text-sm text-slate-800">Unit weight of facing panel</label>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            step="0.5"
                            value={inputData.geometry.facingUnitWeight}
                            onChange={(e) => updateSection('geometry', { facingUnitWeight: Number(e.target.value) })}
                            className="w-28 px-2.5 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                          />
                          <span className="w-9 text-xs text-slate-500">kN/m³</span>
                        </div>
                      </div>
                      <div className="px-3 py-2 flex items-center justify-between gap-3">
                        <label className="text-sm text-slate-800">Average width of facing panel</label>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            step="50"
                            value={inputData.geometry.facingPanelWidthMm}
                            onChange={(e) => updateSection('geometry', { facingPanelWidthMm: Number(e.target.value) })}
                            className="w-28 px-2.5 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                          />
                          <span className="w-9 text-xs text-slate-500">mm</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3. Soil parameters */}
                  <div className="border-t border-slate-200 pt-3 space-y-2">
                    <div className="text-sm text-slate-900 pb-1">Soil parameters</div>
                    <div className="border border-slate-200 rounded bg-white overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                          <tr>
                            <th className="px-3 py-2 font-normal">Soil layer</th>
                            <th className="px-3 py-2 font-normal">c′ (kN/m²)</th>
                            <th className="px-3 py-2 font-normal">φ′ (°)</th>
                            <th className="px-3 py-2 font-normal">γ (kN/m³)</th>
                            <th className="px-3 py-2 font-normal">Source</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {[
                            { key: 'infill', label: 'Reinforced infill soil (cr, φr, γr)' },
                            { key: 'retained', label: 'Retained soil (co, φo, γo)' },
                            { key: 'foundation', label: 'Foundation soil (cf, φf, γf)' },
                          ].map((s) => {
                            const row = inputData.soils[s.key] || {};
                            return (
                              <tr key={s.key}>
                                <td className="px-3 py-2 text-slate-800 whitespace-nowrap">{s.label}</td>
                                <td className="px-3 py-2"><input type="number" step="0.5" value={row.cohesion} onChange={(e) => updateSection('soils', { [s.key]: { ...row, cohesion: Number(e.target.value) } })} className="w-20 px-2 py-1 text-right rounded border border-slate-300 focus:outline-none focus:border-slate-500" /></td>
                                <td className="px-3 py-2"><input type="number" step="0.5" value={row.frictionAngleDeg} onChange={(e) => updateSection('soils', { [s.key]: { ...row, frictionAngleDeg: Number(e.target.value) } })} className="w-20 px-2 py-1 text-right rounded border border-slate-300 focus:outline-none focus:border-slate-500" /></td>
                                <td className="px-3 py-2"><input type="number" step="0.5" value={row.unitWeight} onChange={(e) => updateSection('soils', { [s.key]: { ...row, unitWeight: Number(e.target.value) } })} className="w-20 px-2 py-1 text-right rounded border border-slate-300 focus:outline-none focus:border-slate-500" /></td>
                                <td className="px-3 py-2">
                                  <select value={row.source || 'DEFAULT'} onChange={(e) => updateSection('soils', { [s.key]: { ...row, source: e.target.value } })} className="px-2 py-1 text-xs rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500">
                                    {provList.map((o) => (
                                      <option key={o.id} value={o.id}>{o.label}</option>
                                    ))}
                                  </select>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                      <div className="px-3 py-2.5 border-t border-slate-200 bg-slate-50/50">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-1.5 text-sm text-slate-800">
                            <span>Depth of ground water table below GL (DWT)</span>
                            <InfoTip
                              title="Groundwater & Rw note"
                              text="For IS 18591:2024, bearing water-table correction (Rw) is shown as a fixed reference value (1.0 static / 0.5 seismic). Confirm the applicable clause and value against the licensed standard before final approval."
                            />
                          </label>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              value={inputData.soils.groundwaterDepthDWT}
                              onChange={(e) => updateSection('soils', { groundwaterDepthDWT: Number(e.target.value) })}
                              className="w-20 px-2 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                            />
                            <span className="text-xs text-slate-500">m</span>
                            <select
                              value={inputData.soils.groundwaterSource || 'DEFAULT'}
                              onChange={(e) => updateSection('soils', { groundwaterSource: e.target.value })}
                              className="px-2 py-1 text-xs rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                            >
                              {provList.map((o) => (
                                <option key={o.id} value={o.id}>{o.label}</option>
                              ))}
                            </select>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 4. Interface data */}
                  <div className="border-t border-slate-200 pt-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 pb-1">
                      <span className="text-sm text-slate-900">Interface data</span>
                      <div className="flex items-center gap-2 text-xs text-slate-600">
                        <span>Source</span>
                        <select
                          value={inputData.interface.source || 'DEFAULT'}
                          onChange={(e) => updateSection('interface', { source: e.target.value })}
                          className="px-2 py-1 text-xs rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                        >
                          {provList.map((o) => (
                            <option key={o.id} value={o.id}>{o.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded bg-white">
                      {[
                        { label: 'Interface friction angle between retained and infill soil (δ)', field: 'deltaDeg', step: '0.5', unit: '°', tip: 'Angle of friction along the virtual plane between retained backfill and reinforced soil block.' },
                        { label: 'Soil material factor applied to tan φ′ (fms,φ)', field: 'fmsPhi', step: '0.05', unit: '', tip: 'Partial material factor applied as tan(φ′_d) = tan(φ′) / fms,φ. Verify against the active standard profile.' },
                        { label: 'Soil material factor applied to c′ (fms,c′)', field: 'fmsC', step: '0.05', unit: '', tip: 'Partial material factor applied as c′_d = c′ / fms,c′. Verify against the active standard profile.' },
                        { label: 'Scale correction factor for extensible reinforcement (α)', field: 'alphaExtensible', step: '0.05', unit: '', tip: 'Accounts for non-linear stress redistribution along extensible geosynthetic reinforcement during pullout.' },
                      ].map((item) => (
                        <div key={item.field} className="px-3 py-2 flex items-center justify-between gap-3">
                          <label className="inline-flex items-center gap-1.5 text-sm text-slate-800">
                            <span>{item.label}</span>
                            {item.tip && <InfoTip text={item.tip} />}
                          </label>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              step={item.step}
                              value={inputData.interface[item.field]}
                              onChange={(e) => updateSection('interface', { [item.field]: Number(e.target.value) })}
                              className="w-28 px-2.5 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                            />
                            <span className="w-9 text-xs text-slate-500">{item.unit}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Right Column: Interactive CAD cross-section preview & plain summary */}
                <div className="xl:col-span-5 xl:sticky xl:top-4 space-y-3">
                  <WallElevationSvg
                    totalHeightH={inputData.geometry.totalHeightH}
                    embedmentDepthDm={inputData.geometry.embedmentDepthDm}
                    dwt={inputData.soils.groundwaterDepthDWT}
                    sizingLayers={sizingPreview.enriched}
                    below70PctLayers={sizingPreview.below70}
                    structureType={inputData.identification?.structureType}
                    inputData={inputData}
                    compact
                  />

                  <div className="border border-slate-200 rounded bg-white divide-y divide-slate-100 text-xs">
                    {[
                      {
                        k: 'Exposed height (H − Dm)',
                        v: `${exposedH.toFixed(2)} m`,
                        math: { title: 'Exposed height', formula: 'H_exp = H − Dm', substitution: `${Hval.toFixed(2)} − ${DmVal.toFixed(2)}`, result: `${exposedH.toFixed(2)} m` },
                      },
                      { k: 'Deduction (HcBD)', v: `${Number(inputData.geometry.deductionHcBD || 0).toFixed(2)} m` },
                      {
                        k: 'Facing panel weight',
                        v: `${(((Number(inputData.geometry.facingThicknessMm) || 180) / 1000) * (Number(inputData.geometry.facingUnitWeight) || 25) * Hval).toFixed(1)} kN/m`,
                        math: {
                          title: 'Facing panel weight per meter run',
                          formula: 'Wf = (t / 1000) × γf × H',
                          substitution: `(${Number(inputData.geometry.facingThicknessMm) || 180} / 1000) × ${Number(inputData.geometry.facingUnitWeight) || 25} × ${Hval.toFixed(2)}`,
                          result: `${(((Number(inputData.geometry.facingThicknessMm) || 180) / 1000) * (Number(inputData.geometry.facingUnitWeight) || 25) * Hval).toFixed(1)} kN/m`,
                        },
                      },
                      { k: 'Groundwater depth (DWT)', v: `${Number(inputData.soils.groundwaterDepthDWT || 0).toFixed(2)} m` },
                      { k: 'Factors (fms,φ / fms,c′)', v: `${inputData.interface.fmsPhi} / ${inputData.interface.fmsC}` },
                      { k: 'Angle δ / Scale α', v: `${inputData.interface.deltaDeg}° / ${inputData.interface.alphaExtensible}` },
                    ].map(({ k, v, math }) => (
                      <div key={k} className="px-3 py-1.5 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-slate-600">
                          <span>{k}</span>
                          {math && <MathTip {...math} />}
                        </span>
                        <span className="text-slate-900">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* STAGE 4 — Pavement loading (simple plain-text 2-col layout + presets + live stack preview) */}
        {stage === 4 && (() => {
          const dlUsed = inputData.pavement.deadLoadOverrideEnabled
            ? Number(inputData.pavement.deadLoadOverrideValue ?? pavPreview.computedDl)
            : pavPreview.computedDl;
          const llUsed = inputData.pavement.liveLoadOverrideEnabled
            ? Number(inputData.pavement.liveLoadOverrideValue ?? pavPreview.ll)
            : pavPreview.ll;
          const stripUw = Number(inputData.pavement.stripUnitWeight) || 25;
          const layerColors = resolvePavLayerColors(pavPreview.rows);

          const applyPreset = (pType, layers) => {
            const built = [];
            layers.forEach(([lname, t, g], i) => {
              built.push({
                id: `lyr-${Date.now()}-${i}`,
                name: lname,
                thicknessM: t,
                unitWeight: g,
                color: pickNextPavColor(built, lname),
              });
            });
            updateSection('pavement', {
              pavementType: pType,
              layers: built,
            });
          };

          const svgW = 420;
          const stackX = 56;
          const stackW = 196;
          const topY = 24;
          const maxStackH = 200;
          const totalT = Math.max(0.01, pavPreview.totalT);
          const layerHeights = pavPreview.rows.map((pl) => Math.max(18, (Math.max(0.01, Number(pl.thicknessM) || 0) / totalT) * maxStackH));
          const renderedStackH = layerHeights.reduce((sum, h) => sum + h, 0);
          const svgH = Math.max(260, topY + renderedStackH + 28);
          let curY = topY;

          return (
            <div className="space-y-4">
              {/* Controls & Presets Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <InfoTip
                    title="Pavement loading"
                    text="Define pavement layer build-up and external surcharge loads. Layer loads recalculate from unrounded inputs. Hold and drag the grip handle on the left, or click Up / Down, to reorder layers."
                  />
                  <span className="text-slate-600">Pavement type</span>
                  <select
                    value={inputData.pavement.pavementType}
                    onChange={(e) => updateSection('pavement', { pavementType: e.target.value })}
                    className="px-2.5 py-1 text-sm rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                  >
                    <option value="Flexible">Flexible</option>
                    <option value="Rigid">Rigid</option>
                    <option value="Composite">Composite</option>
                  </select>
                  <span className="text-slate-300 mx-1">|</span>
                  <span className="text-slate-500">Presets:</span>
                  <button
                    type="button"
                    onClick={() => applyPreset('Flexible', [['BC', 0.05, 24], ['DBM', 0.12, 24], ['WMM', 0.25, 23], ['GSB', 0.20, 22], ['SUBGRADE', 0.50, 22]])}
                    className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    Flexible (Std)
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('Flexible', [['BC', 0.05, 24], ['DBM', 0.15, 24], ['WMM', 0.25, 23], ['GSB', 0.25, 22], ['SUBGRADE', 0.50, 22]])}
                    className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    Heavy highway
                  </button>
                  <button
                    type="button"
                    onClick={() => applyPreset('Rigid', [['PQC', 0.30, 25], ['DLC', 0.15, 24], ['GSB', 0.15, 22], ['SUBGRADE', 0.50, 22]])}
                    className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                  >
                    Rigid (PQC)
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const existing = inputData.pavement.layers || [];
                    const newColor = pickNextPavColor(existing, 'NEW');
                    updateSection('pavement', {
                      layers: [...existing, { id: `lyr-${Date.now()}`, name: 'NEW', thicknessM: 0.10, unitWeight: 22, color: newColor }],
                    });
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1 text-xs rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" /> Add layer
                </button>
              </div>

              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                {/* Left Column: Layer table + Surcharge & strip load sheet */}
                <div className="xl:col-span-7 space-y-5">
                  {/* Pavement Layers Table */}
                  <div className="border border-slate-200 rounded bg-white overflow-x-auto">
                    <table className={`w-full text-sm text-left ${dragIdx !== null ? 'select-none' : ''}`}>
                      <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                        <tr>
                          <th className="px-2.5 py-2 font-normal w-32">
                            <span className="inline-flex items-center gap-1">
                              <span>Move</span>
                              <InfoTip text="Hold and drag the grip handle, or click Up / Down buttons, to reorder layers." />
                            </span>
                          </th>
                          <th className="px-3 py-2 font-normal">Layer</th>
                          <th className="px-3 py-2 font-normal">Thickness (m)</th>
                          <th className="px-3 py-2 font-normal">Unit wt (kN/m³)</th>
                          <th className="px-3 py-2 font-normal text-right">
                            <span className="inline-flex items-center justify-end gap-1">
                              <span>Load (kPa)</span>
                              <MathTip title="Layer load" formula="q_i = t_i × γ_i" result="kPa (kN/m²)" note="Recalculated from unrounded inputs; rounded only for display." />
                            </span>
                          </th>
                          <th className="px-3 py-2 font-normal text-right w-20">Share</th>
                          <th className="px-3 py-2 font-normal text-right">Edit</th>
                        </tr>
                      </thead>
                      <tbody ref={pavTbodyRef} className="divide-y divide-slate-100">
                        {pavPreview.rows.map((l, idx) => {
                          const sharePct = pavPreview.totalLoad > 0 ? (l.loadKPa / pavPreview.totalLoad) * 100 : 0;
                          const negErr = Number(l.thicknessM) < 0 || Number(l.unitWeight) < 0;
                          const isFirst = idx === 0;
                          const isLast = idx === pavPreview.rows.length - 1;
                          const rowKey = String(l.id ?? idx);
                          const isDragging = dragIdx === idx;
                          const isRecentlyMoved = !isDragging && movedRowId === rowKey;
                          const rowClasses = [
                            'transition-colors duration-500',
                            isDragging
                              ? 'bg-slate-100'
                              : isRecentlyMoved
                                ? 'bg-slate-100'
                                : negErr
                                  ? 'bg-red-50/40'
                                  : 'bg-white',
                          ].join(' ');
                          return (
                            <tr key={rowKey} data-pav-id={rowKey} data-pav-row={idx} className={rowClasses}>
                              <td className="px-2.5 py-2 whitespace-nowrap">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onPointerDown={(e) => startPavRowDrag(e, idx)}
                                    title="Hold and drag to move up or down"
                                    aria-label={`Drag ${l.name} to reorder`}
                                    className="inline-flex items-center gap-0.5 px-1 py-1 rounded border border-transparent hover:border-slate-200 hover:bg-slate-100 text-slate-500 hover:text-slate-800 cursor-grab active:cursor-grabbing touch-none select-none"
                                  >
                                    <GripVertical className="w-3.5 h-3.5" />
                                    <span className="w-3.5 text-center text-xs tabular-nums">{idx + 1}</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isFirst}
                                    onClick={() => movePavLayer(idx, -1)}
                                    title="Move up"
                                    aria-label={`Move ${l.name} up`}
                                    className="p-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-white"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isLast}
                                    onClick={() => movePavLayer(idx, 1)}
                                    title="Move down"
                                    aria-label={`Move ${l.name} down`}
                                    className="p-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-white"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                              <td className="px-3 py-2">
                                <div className="inline-flex items-center gap-1.5">
                                  <input
                                    type="color"
                                    value={layerColors[idx]}
                                    onChange={(e) => updatePavLayer(idx, 'color', e.target.value)}
                                    title={`Layer color (${layerColors[idx]}) — click to change`}
                                    aria-label={`Color for ${l.name}`}
                                    className="w-5 h-5 p-0 border border-slate-300 rounded cursor-pointer bg-white shrink-0"
                                  />
                                  <input
                                    value={l.name}
                                    onChange={(e) => updatePavLayer(idx, 'name', e.target.value)}
                                    className="w-24 px-2 py-1 text-sm rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                                  />
                                </div>
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={l.thicknessM}
                                  onChange={(e) => updatePavLayer(idx, 'thicknessM', e.target.value)}
                                  className="w-20 px-2 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                                />
                              </td>
                              <td className="px-3 py-2">
                                <input
                                  type="number"
                                  step="0.5"
                                  min="0"
                                  value={l.unitWeight}
                                  onChange={(e) => updatePavLayer(idx, 'unitWeight', e.target.value)}
                                  className="w-20 px-2 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                                />
                              </td>
                              <td className="px-3 py-2 text-right tabular-nums text-slate-900">{l.loadKPa.toFixed(2)}</td>
                              <td className="px-3 py-2 text-right">
                                <div className="text-[11px] text-slate-500 tabular-nums">{sharePct.toFixed(0)}%</div>
                                <div className="w-full h-1 bg-slate-100 rounded overflow-hidden mt-0.5">
                                  <div className="h-full" style={{ width: `${Math.min(100, sharePct)}%`, backgroundColor: layerColors[idx] }} />
                                </div>
                              </td>
                              <td className="px-3 py-2 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    title="Duplicate layer"
                                    onClick={() => {
                                      const next = [...inputData.pavement.layers];
                                      const dupColor = pickNextPavColor(next, inputData.pavement.layers[idx]?.name);
                                      next.splice(idx + 1, 0, {
                                        ...inputData.pavement.layers[idx],
                                        id: `lyr-${Date.now()}`,
                                        color: dupColor,
                                      });
                                      updateSection('pavement', { layers: next });
                                    }}
                                    className="p-1 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Remove layer"
                                    onClick={() => updateSection('pavement', { layers: inputData.pavement.layers.filter((_, i) => i !== idx) })}
                                    className="p-1 rounded text-red-600 hover:bg-red-50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        <tr className="bg-slate-50 border-t border-slate-200 text-slate-900">
                          <td className="px-2.5 py-2" />
                          <td className="px-3 py-2">Total</td>
                          <td className="px-3 py-2 text-right tabular-nums">{pavPreview.totalT.toFixed(2)} m</td>
                          <td className="px-3 py-2 text-center text-slate-400">—</td>
                          <td className="px-3 py-2 text-right tabular-nums">{pavPreview.totalLoad.toFixed(2)} kPa</td>
                          <td className="px-3 py-2 text-right text-xs text-slate-500">100%</td>
                          <td />
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* External & Surcharge Loads Sheet */}
                  <div className="border-t border-slate-200 pt-3 space-y-2">
                    <div className="text-sm text-slate-900 pb-1">External &amp; strip loads</div>
                    <div className="divide-y divide-slate-100 border border-slate-200 rounded bg-white">
                      {/* Dead load DL */}
                      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-sm text-slate-800">Dead load (DL)</span>
                          <MathTip
                            title="Computed dead load (DL)"
                            formula="DL = Σ q_i − q_SUBGRADE"
                            substitution={`${pavPreview.totalLoad.toFixed(2)} − ${(pavPreview.totalLoad - pavPreview.computedDl).toFixed(2)}`}
                            result={`${pavPreview.computedDl.toFixed(2)} kPa`}
                            note={inputData.pavement.deadLoadOverrideEnabled ? 'Manual override is currently active.' : 'Using computed baseline automatically.'}
                          />
                          {inputData.pavement.deadLoadOverrideEnabled && <InfoTip title="Override active" text="Computed value is stored separately from your manual override." />}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {inputData.pavement.deadLoadOverrideEnabled && (
                            <button
                              type="button"
                              onClick={() => updateSection('pavement', { deadLoadOverrideEnabled: false, deadLoadOverrideValue: Number(pavPreview.computedDl.toFixed(2)) })}
                              className="text-xs underline text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              Use auto
                            </button>
                          )}
                          <input
                            type="number"
                            step="0.01"
                            value={inputData.pavement.deadLoadOverrideEnabled ? inputData.pavement.deadLoadOverrideValue : Number(pavPreview.computedDl.toFixed(2))}
                            onChange={(e) => updateSection('pavement', { deadLoadOverrideValue: Number(e.target.value), deadLoadOverrideEnabled: true })}
                            className="w-28 px-2.5 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                          />
                          <span className="w-10 text-xs text-slate-500">kPa</span>
                        </div>
                      </div>

                      {inputData.pavement.deadLoadOverrideEnabled && (
                        <div className="px-3 py-2 bg-slate-50/60 flex items-center justify-between gap-3">
                          <label className="text-xs text-slate-600 shrink-0">DL override reason</label>
                          <input
                            value={inputData.pavement.deadLoadOverrideReason || ''}
                            onChange={(e) => updateSection('pavement', { deadLoadOverrideReason: e.target.value })}
                            placeholder="Document reason for overriding computed DL..."
                            className="flex-1 max-w-sm px-2.5 py-1 text-xs rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                          />
                        </div>
                      )}

                      {/* Live load LL */}
                      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-sm text-slate-800">Live load (LL)</span>
                          <MathTip
                            title="Live load surcharge (LL)"
                            formula="LL = max(24, 1.2 × γ_infill)"
                            substitution={`max(24, 1.2 × ${Number(inputData.soils?.infill?.unitWeight) || 20})`}
                            result={`${pavPreview.ll.toFixed(2)} kPa`}
                            note="Verify live load basis against the applicable licensed standard."
                          />
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {inputData.pavement.liveLoadOverrideEnabled && (
                            <button
                              type="button"
                              onClick={() => updateSection('pavement', { liveLoadOverrideEnabled: false, liveLoadOverrideValue: Number(pavPreview.ll.toFixed(2)) })}
                              className="text-xs underline text-slate-600 hover:text-slate-900 cursor-pointer"
                            >
                              Use auto
                            </button>
                          )}
                          <input
                            type="number"
                            step="0.5"
                            value={inputData.pavement.liveLoadOverrideEnabled ? inputData.pavement.liveLoadOverrideValue : Number(pavPreview.ll.toFixed(2))}
                            onChange={(e) => updateSection('pavement', { liveLoadOverrideValue: Number(e.target.value), liveLoadOverrideEnabled: true })}
                            className="w-28 px-2.5 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                          />
                          <span className="w-10 text-xs text-slate-500">kPa</span>
                        </div>
                      </div>

                      {/* Crash barrier & friction slab area */}
                      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-3">
                        <label className="text-sm text-slate-800">Crash barrier &amp; friction slab area</label>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            step="0.00005"
                            min="0"
                            value={inputData.pavement.stripAreaM2}
                            onChange={(e) => updateSection('pavement', { stripAreaM2: Number(e.target.value) })}
                            className="w-28 px-2.5 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                          />
                          <span className="w-10 text-xs text-slate-500">m²</span>
                        </div>
                      </div>

                      {/* Strip concrete unit weight */}
                      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-1.5 text-sm text-slate-800">
                          <span>Strip concrete unit weight</span>
                          <MathTip
                            title="Vertical strip load (SL)"
                            formula="SL = Area × γ_strip"
                            substitution={`${Number(inputData.pavement.stripAreaM2) || 0} × ${stripUw}`}
                            result={`${pavPreview.sl.toFixed(3)} kN/m`}
                          />
                        </label>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            step="0.5"
                            min="0"
                            value={stripUw}
                            onChange={(e) => updateSection('pavement', { stripUnitWeight: Number(e.target.value) })}
                            className="w-28 px-2.5 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                          />
                          <span className="w-10 text-xs text-slate-500">kN/m³</span>
                        </div>
                      </div>

                      {/* Horizontal strip load Sh */}
                      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-3">
                        <label className="text-sm text-slate-800">Horizontal strip load (Sh)</label>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            step="0.5"
                            value={inputData.pavement.horizontalStripLoadSh}
                            onChange={(e) => updateSection('pavement', { horizontalStripLoadSh: Number(e.target.value) })}
                            className="w-28 px-2.5 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                          />
                          <span className="w-10 text-xs text-slate-500">kN/m</span>
                        </div>
                      </div>

                      {/* Width of strip load b */}
                      <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-1.5 text-sm text-slate-800">
                          <span>Width of strip load (b)</span>
                          <MathTip
                            title="Strip load offset (d)"
                            formula="d = b / 2"
                            substitution={`${Number(inputData.pavement.stripWidthB) || 1.7} / 2`}
                            result={`${pavPreview.d.toFixed(3)} m`}
                            note="Distance from wall edge to centre of strip load."
                          />
                        </label>
                        <div className="flex items-center gap-2 shrink-0">
                          <input
                            type="number"
                            step="0.05"
                            min="0.05"
                            value={inputData.pavement.stripWidthB}
                            onChange={(e) => updateSection('pavement', { stripWidthB: Number(e.target.value) })}
                            className="w-28 px-2.5 py-1 text-sm text-right rounded border border-slate-300 bg-white focus:outline-none focus:border-slate-500"
                          />
                          <span className="w-10 text-xs text-slate-500">m</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Live Scaled Pavement Stack Preview + Summary */}
                <div className="xl:col-span-5 xl:sticky xl:top-4 space-y-3">
                  <div className="border border-slate-200 rounded bg-white overflow-hidden">
                    <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 text-xs text-slate-600 flex items-center justify-between">
                      <span>Pavement stack preview</span>
                      <span className="text-slate-500">{inputData.pavement.pavementType} · {pavPreview.rows.length} layers</span>
                    </div>
                    <div className="p-2 bg-[#fcfcfd]">
                      <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto">
                        <defs>
                          <pattern id="pavCadGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e2e8f0" strokeWidth="0.55" />
                          </pattern>
                        </defs>
                        <rect x="0" y="0" width={svgW} height={svgH} fill="#ffffff" />
                        <rect x="0" y="0" width={svgW} height={svgH} fill="url(#pavCadGrid)" />
                        <rect x="4" y="4" width={svgW - 8} height={svgH - 8} fill="none" stroke="#e2e8f0" strokeWidth="0.9" />

                        {pavPreview.rows.map((pl, idx) => {
                          const hPx = layerHeights[idx];
                          const y0 = curY;
                          curY += hPx;
                          const shade = layerColors[idx];
                          const isDark = isHexColorDark(shade);
                          const plKey = String(pl.id ?? idx);
                          const isActive = dragIdx === idx || movedRowId === plKey;
                          return (
                            <g
                              key={plKey}
                              style={{
                                transform: `translateY(${y0}px)`,
                                transition: 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
                              }}
                            >
                              <rect
                                x={stackX}
                                y={0}
                                width={stackW}
                                height={hPx}
                                fill={shade}
                                stroke={isActive ? '#0f172a' : '#1f2937'}
                                strokeWidth={isActive ? 1.5 : 0.6}
                              />
                              <text
                                x={stackX + stackW / 2}
                                y={hPx / 2 + 3.5}
                                fontSize="9.5"
                                fill={isDark ? '#ffffff' : '#111827'}
                                textAnchor="middle"
                              >
                                {pl.name} · {Number(pl.thicknessM).toFixed(2)} m
                              </text>
                              <line x1={stackX + stackW} y1={hPx / 2} x2={stackX + stackW + 14} y2={hPx / 2} stroke="#94a3b8" strokeWidth="0.7" />
                              <text x={stackX + stackW + 18} y={hPx / 2 + 3} fontSize="8.8" fill="#334155">
                                {pl.loadKPa.toFixed(2)} kPa ({pl.unitWeight} kN/m³)
                              </text>
                            </g>
                          );
                        })}

                        {/* Total vertical dimension on left */}
                        <line x1={38} y1={topY} x2={38} y2={curY} stroke="#1f2937" strokeWidth="0.9" />
                        <line x1={33} y1={topY} x2={43} y2={topY} stroke="#1f2937" strokeWidth="0.9" />
                        <line x1={33} y1={curY} x2={43} y2={curY} stroke="#1f2937" strokeWidth="0.9" />
                        <text x={30} y={(topY + curY) / 2 + 3} fontSize="8.8" fill="#0f172a" textAnchor="end">
                          {pavPreview.totalT.toFixed(2)}m
                        </text>
                      </svg>
                    </div>
                  </div>

                  {/* Plain summary table */}
                  <div className="border border-slate-200 rounded bg-white divide-y divide-slate-100 text-xs">
                    {[
                      ['Total pavement thickness', `${pavPreview.totalT.toFixed(2)} m`],
                      ['Total pavement load', `${pavPreview.totalLoad.toFixed(2)} kPa`],
                      ['Dead load used (DL)', `${dlUsed.toFixed(2)} kPa`],
                      ['Live load used (LL)', `${llUsed.toFixed(2)} kPa`],
                      ['Uniform surcharge (DL + LL)', `${(dlUsed + llUsed).toFixed(2)} kPa`],
                      ['Vertical strip load (SL)', `${pavPreview.sl.toFixed(3)} kN/m`],
                      ['Horizontal strip load (Sh)', `${Number(inputData.pavement.horizontalStripLoadSh || 0).toFixed(2)} kN/m`],
                      ['Strip offset (d = b/2)', `${pavPreview.d.toFixed(3)} m`],
                    ].map(([k, v]) => (
                      <div key={k} className="px-3 py-1.5 flex items-center justify-between">
                        <span className="text-slate-600">{k}</span>
                        <span className="text-slate-900 tabular-nums">{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* STAGE 5 — Reinforcement (simple plain-text worksheet, no decorative styling) */}
        {stage === 5 && (() => {
          const r = inputData.reinforcement || {};
          const Hval = Math.max(1, Number(inputData.geometry?.totalHeightH) || 7.9);
          const panelWM = Math.max(0.2, (Number(inputData.geometry?.facingPanelWidthMm) || 2000) / 1000);
          const rfId = Number(r.rfId) || 1;
          const rfD = Number(r.rfD) || 1;
          const rfC = Number(r.rfC) || 1;
          const svVal = Math.max(0.2, Number(r.verticalSpacingSv) || 0.8);
          const estLayers = Math.max(1, Math.ceil(Hval / svVal));
          const cipTopVal = Number.isFinite(Number(r.cipTop)) ? Number(r.cipTop) : 1.5;
          const cip6mVal = Number.isFinite(Number(r.cip6m)) ? Number(r.cip6m) : 0.9;
          const cipAtH = Hval <= 6 ? cipTopVal + ((cip6mVal - cipTopVal) * Hval) / 6 : cip6mVal;
          const selectedCodes = Array.isArray(r.selectedProductCodes) ? r.selectedProductCodes : [];

          const stdFactors = activeStd?.factors || {};
          const resetToStandardDefaults = () => {
            updateSection('reinforcement', {
              rfId: stdFactors.rfDefaultId ?? 1.03,
              rfD: stdFactors.rfDefaultD ?? 1.2,
              rfC: stdFactors.rfDefaultC ?? 1.42,
            });
            flash('success', `Reset reduction factors to ${activeStd?.name || standardProfileId} defaults.`);
          };

          const regenerateLayersFromSv = () => {
            const count = Math.max(1, Math.ceil(Hval / svVal));
            const existing = inputData.sizing?.layers || [];
            const lockedCount = existing.filter((l) => l.locked).length;
            if (lockedCount > 0 && !window.confirm(`${lockedCount} layer(s) are locked in Stage 7. Regenerate all ${count} layers using Sv = ${svVal.toFixed(2)} m?`)) return;
            const nextLayers = Array.from({ length: count }, (_, i) => {
              const prev = existing[i];
              if (prev?.locked) return prev;
              const spacing = i === count - 1 ? Number((Hval - i * svVal).toFixed(2)) : Number(svVal.toFixed(2));
              return {
                layerNo: i + 1,
                spacingM: Math.max(0.1, spacing),
                grade: prev?.grade || r.defaultGrade || 'Techstrap 75-3',
                trialLengthM: prev?.trialLengthM || Number(Math.max(2.4, 0.75 * Hval).toFixed(2)),
                locked: false,
              };
            });
            updateSection('sizing', { layers: nextLayers });
            flash('success', `Updated Stage 7 to ${nextLayers.length} layers using Sv = ${svVal.toFixed(2)} m.`);
          };

          const applyDefaultGradeToStage7 = () => {
            const grade = r.defaultGrade;
            if (!grade) return;
            const existing = inputData.sizing?.layers || [];
            let changed = 0;
            const nextLayers = existing.map((l) => {
              if (l.locked || l.grade === grade) return l;
              changed += 1;
              return { ...l, grade };
            });
            updateSection('sizing', { layers: nextLayers });
            flash('success', changed > 0 ? `Applied ${grade} to ${changed} unlocked layer(s) in Stage 7.` : `All unlocked Stage 7 layers already use ${grade}.`);
          };

          const toggleShortlist = (code) => {
            const exists = selectedCodes.includes(code);
            const next = exists ? selectedCodes.filter((c) => c !== code) : [...selectedCodes, code];
            updateSection('reinforcement', { selectedProductCodes: next });
          };

          const enrichedCat = catalogue.map((p, idx) => {
            const pr = p.properties || {};
            const tUltPrimeKN = Number(pr.tUltPrimeKN) || 0;
            const nConnections = Math.max(1, Number(pr.nConnections) || 1);
            const strapsPerConn = pr.strapsPerConnection ?? nConnections;
            const widthMm = Number(pr.widthMm) || 50;
            const rc = Number(pr.rc) || 0.9;
            const tUltM = (tUltPrimeKN * nConnections) / panelWM;
            const tdM = rfTotalPreview > 0 ? (tUltM * rc) / rfTotalPreview : 0;
            return { no: idx + 1, productCode: p.productCode, tUltPrimeKN, nConnections, strapsPerConn, widthMm, rc, tUltM, tdM };
          });

          const defaultProd = enrichedCat.find((c) => c.productCode === r.defaultGrade) || enrichedCat[0] || null;
          const connOptions = Array.from(new Set(enrichedCat.map((c) => c.nConnections))).sort((a, b) => b - a);

          const filteredCat = enrichedCat
            .filter((c) => {
              if (reinfOnlySelected && !selectedCodes.includes(c.productCode)) return false;
              if (reinfConnFilter !== 'ALL' && String(c.nConnections) !== reinfConnFilter) return false;
              if (reinfSearch.trim()) {
                const q = reinfSearch.trim().toLowerCase();
                return c.productCode.toLowerCase().includes(q) || String(c.tUltPrimeKN).includes(q);
              }
              return true;
            })
            .sort((a, b) => {
              if (reinfSort === 'td_desc') return b.tdM - a.tdM;
              if (reinfSort === 'td_asc') return a.tdM - b.tdM;
              if (reinfSort === 'tult_desc') return b.tUltPrimeKN - a.tUltPrimeKN;
              return a.no - b.no;
            });

          return (
            <div className="space-y-4 text-sm text-[#111827]">
              {/* Top summary & reset bar */}
              <div className="border border-[#dfe3e8] rounded-md bg-[#f7f8fa] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#4b5563]">
                  <span>Default: <span className="text-[#111827]">{defaultProd ? defaultProd.productCode : '—'}</span></span>
                  <span>Td: <span className="text-[#111827]">{defaultProd ? `${defaultProd.tdM.toFixed(2)} kN/m` : '—'}</span></span>
                  <span>RFtotal: <span className="text-[#111827]">{rfTotalPreview.toFixed(3)}</span></span>
                  <span>Sv: <span className="text-[#111827]">{svVal.toFixed(2)} m (~{estLayers} layers)</span></span>
                  <span>Panel width: <span className="text-[#111827]">{panelWM.toFixed(2)} m</span></span>
                </div>
                <button
                  type="button"
                  onClick={resetToStandardDefaults}
                  className="px-3 py-1.5 text-xs rounded border border-[#cfd5dc] bg-white hover:bg-[#f0f2f5] text-[#111827] cursor-pointer"
                >
                  Reset defaults ({activeStd?.name || standardProfileId})
                </button>
              </div>

              {/* 2-Column workspace: left parameter cards + right sticky CAD preview */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                {/* Left Column: stacked parameter cards */}
                <div className="xl:col-span-7 space-y-4">
                  {/* Card 1: Reduction factors and spacing */}
                  <div className="border border-[#dfe3e8] rounded-md bg-white overflow-hidden">
                    <div className="px-4 py-2.5 bg-[#f7f8fa] border-b border-[#e5e7eb] flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[#111827]">
                        <span>Reduction factors and spacing</span>
                        <InfoTip text="Long-term design tensile resistance is derived by dividing nominal capacity by RFtotal and applying connection factor Rc." />
                      </span>
                      <MathTip
                        title="Total reduction factor"
                        formula="RFtotal = RFid × RFd × RFc"
                        substitution={`${rfId.toFixed(3)} × ${rfD.toFixed(3)} × ${rfC.toFixed(3)}`}
                        result={rfTotalPreview.toFixed(3)}
                      />
                    </div>
                    <div className="divide-y divide-[#eef0f3]">
                      {[
                        { key: 'rfId', label: 'RFid — installation damage', note: 'Reduction factor accounting for mechanical damage during placement and compaction.' },
                        { key: 'rfD', label: 'RFd — durability', note: 'Reduction factor for long-term chemical, hydrolysis, or biological degradation.' },
                        { key: 'rfC', label: 'RFc — creep', note: 'Long-term tensile creep reduction factor for the required design service life.' },
                      ].map((f) => {
                        const invalid = Number(r[f.key]) < 1;
                        return (
                          <div key={f.key} className={`px-4 py-2.5 flex items-center justify-between gap-3 ${invalid ? 'bg-[#fef2f2]' : ''}`}>
                            <label className="inline-flex items-center gap-1.5 text-[#374151]">
                              <span>{f.label}</span>
                              <InfoTip text={invalid ? 'Must be ≥ 1.00. ' + f.note : f.note} />
                              {invalid && <span className="text-xs text-[#b91c1c]">(≥ 1.00)</span>}
                            </label>
                            <div className="flex items-center gap-2 shrink-0">
                              <input
                                type="number"
                                step="0.01"
                                min="1"
                                value={r[f.key]}
                                onChange={(e) => updateSection('reinforcement', { [f.key]: Number(e.target.value) })}
                                className="w-24 px-2.5 py-1.5 text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                              />
                              <span className="w-6 text-xs text-[#9ca3af]">—</span>
                            </div>
                          </div>
                        );
                      })}
                      <div className="px-4 py-2.5 flex items-center justify-between gap-3 bg-[#f7f8fa]">
                        <span className="inline-flex items-center gap-1.5 text-[#111827]">
                          <span>Total reduction factor (RFtotal)</span>
                          <MathTip
                            title="RFtotal"
                            formula="RFtotal = RFid × RFd × RFc"
                            substitution={`${rfId.toFixed(3)} × ${rfD.toFixed(3)} × ${rfC.toFixed(3)}`}
                            result={rfTotalPreview.toFixed(3)}
                          />
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="w-24 px-2.5 py-1 text-right text-[#111827]">{rfTotalPreview.toFixed(3)}</span>
                          <span className="w-6 text-xs text-[#9ca3af]">—</span>
                        </div>
                      </div>
                      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="inline-flex items-center gap-1.5 text-[#374151]">
                          <span>Vertical spacing (Sv)</span>
                          <MathTip
                            title="Estimated layer count"
                            formula="N = ceil(H / Sv)"
                            substitution={`ceil(${Hval.toFixed(2)} / ${svVal.toFixed(2)})`}
                            result={`${estLayers} layers`}
                            note="Click Sync Stage 7 to regenerate unlocked trial sizing layers."
                          />
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={regenerateLayersFromSv}
                            className="px-2.5 py-1.5 text-xs rounded border border-[#cfd5dc] bg-white hover:bg-[#f0f2f5] text-[#374151] cursor-pointer"
                          >
                            Sync Stage 7
                          </button>
                          <input
                            type="number"
                            step="0.05"
                            min="0.2"
                            value={r.verticalSpacingSv}
                            onChange={(e) => updateSection('reinforcement', { verticalSpacingSv: Number(e.target.value) })}
                            className="w-24 px-2.5 py-1.5 text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                          />
                          <span className="w-6 text-xs text-[#6b7280]">m</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card 2: Soil–reinforcement interaction */}
                  <div className="border border-[#dfe3e8] rounded-md bg-white overflow-hidden">
                    <div className="px-4 py-2 bg-[#f7f8fa] border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#111827]">Soil–reinforcement interaction</span>
                      <select
                        value={r.interactionSource || 'DEFAULT'}
                        onChange={(e) => updateSection('reinforcement', { interactionSource: e.target.value })}
                        className="px-2 py-1 text-xs rounded border border-[#cfd5dc] bg-white text-[#374151] focus:outline-none focus:border-[#4b5563]"
                      >
                        <option value="DEFAULT">Source: Default / example</option>
                        <option value="LAB_TEST">Source: Lab pullout test</option>
                        <option value="CERTIFIED">Source: Manufacturer cert</option>
                        <option value="SITE_INVESTIGATION">Source: Site investigation</option>
                      </select>
                    </div>
                    <div className="divide-y divide-[#eef0f3]">
                      {[
                        { key: 'cipTop', label: 'Ci,p,top — pullout at top', tip: 'Coefficient of pullout interaction at top of wall (z = 0.0 m).' },
                        {
                          key: 'cip6m',
                          label: 'Ci,p,6m — pullout at 6 m depth',
                          math: {
                            title: 'Interpolated Ci,p at depth H',
                            formula: 'Ci,p(z) = Ci,p,top + (Ci,p,6m − Ci,p,top) × min(z, 6) / 6',
                            substitution: `${cipTopVal.toFixed(2)} + (${cip6mVal.toFixed(2)} − ${cipTopVal.toFixed(2)}) × ${Math.min(Hval, 6).toFixed(2)} / 6`,
                            result: cipAtH.toFixed(2),
                          },
                        },
                        { key: 'css', label: 'Css — soil–soil interaction', tip: 'Direct shear interaction coefficient along soil–soil plane.' },
                        { key: 'crs', label: 'Crs — reinforcement–soil interaction', tip: 'Direct sliding interaction coefficient between reinforcement and infill soil.' },
                      ].map((f) => (
                        <div key={f.key} className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <label className="inline-flex items-center gap-1.5 text-[#374151]">
                            <span>{f.label}</span>
                            {f.tip && <InfoTip text={f.tip} />}
                            {f.math && <MathTip {...f.math} />}
                          </label>
                          <div className="flex items-center gap-2 shrink-0">
                            <input
                              type="number"
                              step="0.01"
                              min="0.1"
                              value={r[f.key]}
                              onChange={(e) => updateSection('reinforcement', { [f.key]: Number(e.target.value) })}
                              className="w-24 px-2.5 py-1.5 text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                            />
                            <span className="w-6 text-xs text-[#9ca3af]">—</span>
                          </div>
                        </div>
                      ))}
                      <div className="px-4 py-2.5 flex items-center justify-between gap-3 bg-[#f7f8fa] text-xs text-[#4b5563]">
                        <span className="inline-flex items-center gap-1.5">
                          <span>Default capacity (Tult / Td)</span>
                          {defaultProd && (
                            <MathTip
                              title="Tensile capacity per meter width"
                              formula="Tult = (T′ult × N) / W_panel ; Td = (Tult × Rc) / RFtotal"
                              substitution={`(${defaultProd.tUltPrimeKN} × ${defaultProd.nConnections}) / ${panelWM.toFixed(2)} = ${defaultProd.tUltM.toFixed(2)} ; (${defaultProd.tUltM.toFixed(2)} × ${defaultProd.rc}) / ${rfTotalPreview.toFixed(3)}`}
                              result={`Td = ${defaultProd.tdM.toFixed(2)} kN/m`}
                            />
                          )}
                        </span>
                        <span className="text-[#111827]">{defaultProd ? `${defaultProd.tUltM.toFixed(2)} / ${defaultProd.tdM.toFixed(2)} kN/m` : '—'}</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Live CAD Reinforcement Preview */}
                <div className="xl:col-span-5 xl:sticky xl:top-4 space-y-3">
                  {(() => {
                    const dmVal = Math.max(0, Math.min(Hval - 0.1, Number(inputData.geometry?.embedmentDepthDm) || 0));
                    const svgW = 420;
                    const svgH = 290;
                    const topY = 30;
                    const botY = 236;
                    const wallPxH = botY - topY;
                    const yGround = botY - (dmVal / Hval) * wallPxH;

                    const layerDepths = Array.from({ length: estLayers }, (_, i) => Math.min(Hval - 0.08, (i + 0.5) * svVal));
                    const yOfZ = (z) => topY + (Math.min(Hval, Math.max(0, z)) / Hval) * wallPxH;
                    const labelStep = estLayers > 14 ? 3 : estLayers > 9 ? 2 : 1;

                    // Mini Ci,p(z) profile along right edge
                    const cipLeft = 304;
                    const cipRight = 394;
                    const cipMax = Math.max(1.8, cipTopVal + 0.2, cip6mVal + 0.2);
                    const xOfCip = (c) => cipLeft + (Math.max(0, c) / cipMax) * (cipRight - cipLeft);
                    const y6m = yOfZ(Math.min(Hval, 6));

                    // Panel front view coordinates
                    const panelWMm = Math.round(panelWM * 1000);
                    const panelHMm = Math.round(svVal * 1000);
                    const maxBoxW = 260;
                    const maxBoxH = 152;
                    const scale = Math.min(maxBoxW / Math.max(400, panelWMm), maxBoxH / Math.max(300, panelHMm));
                    const pW = Math.max(140, Math.min(maxBoxW, panelWMm * scale));
                    const pH = Math.max(72, Math.min(maxBoxH, panelHMm * scale));
                    const pX = (svgW - pW) / 2;
                    const pY = 66 + (maxBoxH - pH) / 2;
                    const nConn = Math.max(1, defaultProd?.nConnections || 3);
                    const nStraps = Math.max(1, Number(defaultProd?.strapsPerConn) || 1);
                    const strapWmm = defaultProd?.widthMm || 50;

                    return (
                      <div className="border border-[#dfe3e8] rounded-md bg-white overflow-hidden">
                        <div className="px-3.5 py-2 bg-[#f7f8fa] border-b border-[#e5e7eb] flex items-center justify-between gap-2">
                          <span className="text-[#111827] text-xs">Reinforcement preview</span>
                          <div className="inline-flex border border-[#cfd5dc] rounded overflow-hidden bg-white text-xs">
                            <button
                              type="button"
                              onClick={() => setReinfPreviewMode('elevation')}
                              className={`px-2.5 py-0.5 cursor-pointer ${reinfPreviewMode === 'elevation' ? 'bg-[#334155] text-white' : 'text-[#4b5563] hover:bg-[#f0f2f5]'}`}
                            >
                              Elevation
                            </button>
                            <button
                              type="button"
                              onClick={() => setReinfPreviewMode('panel')}
                              className={`px-2.5 py-0.5 border-l border-[#cfd5dc] cursor-pointer ${reinfPreviewMode === 'panel' ? 'bg-[#334155] text-white' : 'text-[#4b5563] hover:bg-[#f0f2f5]'}`}
                            >
                              Panel front
                            </button>
                          </div>
                        </div>

                        <div className="p-2 bg-[#fcfcfd]">
                          <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto">
                            <defs>
                              <pattern id="reinfCadGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                                <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e5e7eb" strokeWidth="0.55" />
                              </pattern>
                            </defs>
                            <rect x="0" y="0" width={svgW} height={svgH} fill="#ffffff" />
                            <rect x="0" y="0" width={svgW} height={svgH} fill="url(#reinfCadGrid)" />
                            <rect x="4" y="4" width={svgW - 8} height={svgH - 8} fill="none" stroke="#e5e7eb" strokeWidth="0.9" />

                            {reinfPreviewMode === 'elevation' ? (
                              <g>
                                {/* Backfill zone */}
                                <rect x={95} y={topY} width={150} height={wallPxH} fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="0.6" />
                                {/* Ground level line (embedment Dm) */}
                                <line x1={48} y1={yGround} x2={84} y2={yGround} stroke="#475569" strokeWidth="0.9" strokeDasharray="3 2" />
                                <text x={45} y={yGround - 3} fontSize="8" fill="#475569" textAnchor="end">GL</text>
                                <text x={45} y={yGround + 10} fontSize="7.5" fill="#6b7280" textAnchor="end">Dm {dmVal.toFixed(1)}m</text>

                                {/* Precast facing panel */}
                                <rect x={84} y={topY} width={11} height={wallPxH} fill="#cbd5e1" stroke="#334155" strokeWidth="1" />

                                {/* Horizontal reinforcement layers */}
                                {layerDepths.map((z, i) => {
                                  const y = yOfZ(z);
                                  return (
                                    <g key={i}>
                                      <line x1={95} y1={y} x2={243} y2={y} stroke="#334155" strokeWidth="1.5" />
                                      <rect x={93.5} y={y - 2} width={3.5} height={4} fill="#1f2937" />
                                      {i % labelStep === 0 && (
                                        <text x={80} y={y + 2.8} fontSize="7.2" fill="#475569" textAnchor="end">
                                          {z.toFixed(1)}m
                                        </text>
                                      )}
                                    </g>
                                  );
                                })}

                                {/* H dimension on far left */}
                                <line x1={26} y1={topY} x2={26} y2={botY} stroke="#1f2937" strokeWidth="0.9" />
                                <line x1={21} y1={topY} x2={31} y2={topY} stroke="#1f2937" strokeWidth="0.9" />
                                <line x1={21} y1={botY} x2={31} y2={botY} stroke="#1f2937" strokeWidth="0.9" />
                                <text x={22} y={(topY + botY) / 2 + 3} fontSize="8.5" fill="#111827" textAnchor="end" transform={`rotate(-90 22 ${(topY + botY) / 2})`}>
                                  H = {Hval.toFixed(1)} m
                                </text>

                                {/* Sv spacing dimension between first two layers */}
                                {layerDepths.length >= 2 && (
                                  <g>
                                    <line x1={254} y1={yOfZ(layerDepths[0])} x2={254} y2={yOfZ(layerDepths[1])} stroke="#334155" strokeWidth="0.85" />
                                    <line x1={249} y1={yOfZ(layerDepths[0])} x2={259} y2={yOfZ(layerDepths[0])} stroke="#334155" strokeWidth="0.85" />
                                    <line x1={249} y1={yOfZ(layerDepths[1])} x2={259} y2={yOfZ(layerDepths[1])} stroke="#334155" strokeWidth="0.85" />
                                    <text x={262} y={(yOfZ(layerDepths[0]) + yOfZ(layerDepths[1])) / 2 + 3} fontSize="8" fill="#334155">
                                      Sv {svVal.toFixed(2)}m
                                    </text>
                                  </g>
                                )}

                                {/* Top label */}
                                <text x={170} y={20} fontSize="8.5" fill="#374151" textAnchor="middle">
                                  Reinforcement layers ({estLayers} × Sv {svVal.toFixed(2)} m)
                                </text>

                                {/* Right mini Ci,p(z) pullout profile */}
                                <text x={(cipLeft + cipRight) / 2} y={20} fontSize="8.5" fill="#374151" textAnchor="middle">
                                  Ci,p(z) profile
                                </text>
                                <line x1={cipLeft} y1={topY} x2={cipLeft} y2={botY} stroke="#64748b" strokeWidth="0.85" />
                                <line x1={cipLeft} y1={botY} x2={cipRight} y2={botY} stroke="#64748b" strokeWidth="0.85" />
                                {Hval >= 6 && (
                                  <line x1={cipLeft} y1={y6m} x2={cipRight} y2={y6m} stroke="#cbd5e1" strokeWidth="0.8" strokeDasharray="3 2" />
                                )}
                                <polyline
                                  fill="none"
                                  stroke="#334155"
                                  strokeWidth="1.6"
                                  points={`${xOfCip(cipTopVal)},${topY} ${xOfCip(cip6mVal)},${y6m} ${xOfCip(cipAtH)},${botY}`}
                                />
                                <circle cx={xOfCip(cipTopVal)} cy={topY} r="2.8" fill="#334155" />
                                <circle cx={xOfCip(cip6mVal)} cy={y6m} r="2.8" fill="#334155" />
                                <text x={xOfCip(cipTopVal)} y={topY - 3} fontSize="7.5" fill="#111827" textAnchor="middle">{cipTopVal.toFixed(2)}</text>
                                <text x={cipRight} y={y6m - 3} fontSize="7.5" fill="#475569" textAnchor="end">{cip6mVal.toFixed(2)} @6m</text>
                                <text x={cipLeft} y={botY + 12} fontSize="7.5" fill="#6b7280">0</text>
                                <text x={cipRight} y={botY + 12} fontSize="7.5" fill="#6b7280" textAnchor="end">{cipMax.toFixed(1)}</text>

                                {/* Bottom caption */}
                                <text x={svgW / 2} y={272} fontSize="8.3" fill="#4b5563" textAnchor="middle">
                                  Css = {Number(r.css || 0).toFixed(2)} · Crs = {Number(r.crs || 0).toFixed(2)} · RFtotal = {rfTotalPreview.toFixed(3)} · Td = {defaultProd ? `${defaultProd.tdM.toFixed(2)} kN/m` : '—'}
                                </text>
                              </g>
                            ) : (
                              <g>
                                {/* Title */}
                                <text x={svgW / 2} y={22} fontSize="8.8" fill="#374151" textAnchor="middle">
                                  Facing panel connection layout — {defaultProd ? defaultProd.productCode : '—'}
                                </text>

                                {/* Width dimension above panel */}
                                <line x1={pX} y1={pY - 14} x2={pX + pW} y2={pY - 14} stroke="#1f2937" strokeWidth="0.9" />
                                <line x1={pX} y1={pY - 19} x2={pX} y2={pY - 9} stroke="#1f2937" strokeWidth="0.9" />
                                <line x1={pX + pW} y1={pY - 19} x2={pX + pW} y2={pY - 9} stroke="#1f2937" strokeWidth="0.9" />
                                <text x={pX + pW / 2} y={pY - 18} fontSize="8.5" fill="#111827" textAnchor="middle">
                                  W = {panelWMm} mm
                                </text>

                                {/* Height dimension left of panel */}
                                <line x1={pX - 14} y1={pY} x2={pX - 14} y2={pY + pH} stroke="#1f2937" strokeWidth="0.9" />
                                <line x1={pX - 19} y1={pY} x2={pX - 9} y2={pY} stroke="#1f2937" strokeWidth="0.9" />
                                <line x1={pX - 19} y1={pY + pH} x2={pX - 9} y2={pY + pH} stroke="#1f2937" strokeWidth="0.9" />
                                <text x={pX - 22} y={pY + pH / 2 + 3} fontSize="8.5" fill="#111827" textAnchor="end">
                                  Sv {panelHMm}mm
                                </text>

                                {/* Concrete facing panel rectangle */}
                                <rect x={pX} y={pY} width={pW} height={pH} fill="#e5e7eb" stroke="#334155" strokeWidth="1.2" />
                                <line x1={pX} y1={pY + pH / 2} x2={pX + pW} y2={pY + pH / 2} stroke="#94a3b8" strokeWidth="0.7" strokeDasharray="4 3" />

                                {/* Connection points and strap loops */}
                                {Array.from({ length: nConn }, (_, i) => {
                                  const cx = pX + ((i + 0.5) / nConn) * pW;
                                  const cy = pY + pH / 2;
                                  const shownStraps = Math.min(4, nStraps);
                                  const span = (shownStraps - 1) * 5;
                                  return (
                                    <g key={i}>
                                      {Array.from({ length: shownStraps }, (_, sIdx) => {
                                        const sx = cx - span / 2 + sIdx * 5;
                                        return (
                                          <line
                                            key={sIdx}
                                            x1={sx}
                                            y1={cy}
                                            x2={sx + (sIdx - (shownStraps - 1) / 2) * 3}
                                            y2={pY + pH + 18}
                                            stroke="#334155"
                                            strokeWidth="2.2"
                                          />
                                        );
                                      })}
                                      <rect x={cx - 8} y={cy - 6} width={16} height={12} rx="1.5" fill="#ffffff" stroke="#1f2937" strokeWidth="1.1" />
                                      <circle cx={cx} cy={cy} r="2.2" fill="#334155" />
                                      <text x={cx} y={cy - 10} fontSize="7.5" fill="#4b5563" textAnchor="middle">
                                        C{i + 1}
                                      </text>
                                    </g>
                                  );
                                })}

                                {/* Summary note below straps */}
                                <text x={svgW / 2} y={260} fontSize="8.3" fill="#111827" textAnchor="middle">
                                  {nConn} connections × {nStraps} straps/conn · width {strapWmm} mm
                                </text>
                                <text x={svgW / 2} y={274} fontSize="8" fill="#4b5563" textAnchor="middle">
                                  Tult = {defaultProd ? `${defaultProd.tUltM.toFixed(2)} kN/m` : '—'} · Rc = {defaultProd ? defaultProd.rc : '—'} · Td = {defaultProd ? `${defaultProd.tdM.toFixed(2)} kN/m` : '—'}
                                </text>
                              </g>
                            )}
                          </svg>
                        </div>

                        <div className="px-3.5 py-2 border-t border-[#e5e7eb] bg-[#f7f8fa] text-xs text-[#4b5563] flex items-center justify-between gap-2">
                          <span>{defaultProd ? `${defaultProd.productCode} (${defaultProd.nConnections} conn)` : '—'}</span>
                          <span className="text-[#111827]">Td = {defaultProd ? `${defaultProd.tdM.toFixed(2)} kN/m` : '—'}</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Card 3: Test evidence & certification */}
              <div className="border border-[#dfe3e8] rounded-md bg-white overflow-hidden">
                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-[#111827]">
                    <input
                      type="checkbox"
                      checked={Boolean(r.testEvidenceConfirmed)}
                      onChange={(e) => updateSection('reinforcement', { testEvidenceConfirmed: e.target.checked })}
                    />
                    <span>Laboratory test evidence and manufacturer certification verified</span>
                    <InfoTip
                      title="Certification requirement"
                      text="If test evidence is not confirmed, Stage 8 final analysis remains marked Engineering Review Required."
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={r.testCertificateRef || ''}
                      onChange={(e) => updateSection('reinforcement', { testCertificateRef: e.target.value })}
                      placeholder="Certificate reference"
                      className="px-2.5 py-1.5 text-sm rounded border border-[#cfd5dc] bg-white w-48 focus:outline-none focus:border-[#4b5563]"
                    />
                    <input
                      type="date"
                      value={r.testReportDate || ''}
                      onChange={(e) => updateSection('reinforcement', { testReportDate: e.target.value })}
                      className="px-2.5 py-1.5 text-sm rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                    />
                    <span className="text-xs text-[#6b7280] pl-1">
                      {r.testEvidenceConfirmed ? 'Verified' : 'Pending'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Card 4: Product catalogue */}
              <div className="border border-[#dfe3e8] rounded-md bg-white overflow-hidden">
                <div className="px-4 py-2.5 bg-[#f7f8fa] border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="text-[#111827]">Product catalogue</span>
                    <span className="text-xs text-[#6b7280]">
                      {filteredCat.length} of {catalogue.length} shown · {selectedCodes.length} shortlisted
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <input
                      value={reinfSearch}
                      onChange={(e) => setReinfSearch(e.target.value)}
                      placeholder="Search grade..."
                      className="px-2.5 py-1 rounded border border-[#cfd5dc] bg-white w-36 focus:outline-none focus:border-[#4b5563]"
                    />
                    <select
                      value={reinfConnFilter}
                      onChange={(e) => setReinfConnFilter(e.target.value)}
                      className="px-2 py-1 rounded border border-[#cfd5dc] bg-white text-[#374151] focus:outline-none focus:border-[#4b5563]"
                    >
                      <option value="ALL">All connections</option>
                      {connOptions.map((cn) => (
                        <option key={cn} value={String(cn)}>{cn} conn</option>
                      ))}
                    </select>
                    <select
                      value={reinfSort}
                      onChange={(e) => setReinfSort(e.target.value)}
                      className="px-2 py-1 rounded border border-[#cfd5dc] bg-white text-[#374151] focus:outline-none focus:border-[#4b5563]"
                    >
                      <option value="default">Order: Catalogue</option>
                      <option value="td_desc">Order: Td high → low</option>
                      <option value="td_asc">Order: Td low → high</option>
                      <option value="tult_desc">Order: T′ult high → low</option>
                    </select>
                    <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-[#dfe3e8] bg-white text-[#374151] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={reinfOnlySelected}
                        onChange={(e) => setReinfOnlySelected(e.target.checked)}
                      />
                      <span>Shortlist only</span>
                    </label>
                    <button
                      type="button"
                      onClick={applyDefaultGradeToStage7}
                      className="px-2.5 py-1 rounded border border-[#cfd5dc] bg-white hover:bg-[#f0f2f5] text-[#111827] cursor-pointer"
                    >
                      Apply default to Stage 7
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto max-h-96 overflow-y-auto">
                  <table className="w-full text-sm text-left border-collapse">
                    <thead className="bg-[#f3f4f6] sticky top-0 z-10 text-xs text-[#374151]">
                      <tr>
                        <th className="px-2.5 py-2.5 font-normal border-b border-r border-[#e5e7eb] text-center w-12">Use</th>
                        <th className="px-2.5 py-2.5 font-normal border-b border-r border-[#e5e7eb] text-center w-12">
                          <input
                            type="checkbox"
                            title="Toggle shortlist for visible rows"
                            checked={filteredCat.length > 0 && filteredCat.every((c) => selectedCodes.includes(c.productCode))}
                            onChange={(e) => {
                              const visCodes = filteredCat.map((c) => c.productCode);
                              const next = e.target.checked
                                ? Array.from(new Set([...selectedCodes, ...visCodes]))
                                : selectedCodes.filter((code) => !visCodes.includes(code));
                              updateSection('reinforcement', { selectedProductCodes: next });
                            }}
                          />
                        </th>
                        <th className="px-2.5 py-2.5 font-normal border-b border-r border-[#e5e7eb] w-10">No.</th>
                        <th className="px-3 py-2.5 font-normal border-b border-r border-[#e5e7eb]">Product</th>
                        <th className="px-3 py-2.5 font-normal border-b border-r border-[#e5e7eb] text-right">T′ult (kN)</th>
                        <th className="px-3 py-2.5 font-normal border-b border-r border-[#e5e7eb] text-right">Conn.</th>
                        <th className="px-3 py-2.5 font-normal border-b border-r border-[#e5e7eb] text-right">Straps/conn</th>
                        <th className="px-3 py-2.5 font-normal border-b border-r border-[#e5e7eb] text-right">Width (mm)</th>
                        <th className="px-3 py-2.5 font-normal border-b border-r border-[#e5e7eb] text-right">
                          <span className="inline-flex items-center justify-end gap-1">
                            <span>Tult (kN/m)</span>
                            <MathTip title="Nominal capacity per m" formula="Tult = (T′ult × N) / W_panel" result={`W = ${panelWM.toFixed(2)} m`} />
                          </span>
                        </th>
                        <th className="px-3 py-2.5 font-normal border-b border-r border-[#e5e7eb] text-right">Rc</th>
                        <th className="px-3 py-2.5 font-normal border-b border-[#e5e7eb] text-right">
                          <span className="inline-flex items-center justify-end gap-1">
                            <span>Td (kN/m)</span>
                            <MathTip title="Design tensile resistance" formula="Td = (Tult × Rc) / RFtotal" result={`RFtotal = ${rfTotalPreview.toFixed(3)}`} />
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCat.length === 0 ? (
                        <tr>
                          <td colSpan={11} className="px-4 py-8 text-center text-xs text-[#6b7280]">
                            No reinforcement grades match the current filter.
                          </td>
                        </tr>
                      ) : filteredCat.map((c) => {
                        const isDefault = r.defaultGrade === c.productCode;
                        const isShortlisted = selectedCodes.includes(c.productCode);
                        return (
                          <tr key={c.productCode} className={isDefault ? 'bg-[#eef1f5]' : 'bg-white hover:bg-[#f8fafc]'}>
                            <td className="px-2.5 py-2 border-b border-r border-[#eef0f3] text-center">
                              <input
                                type="radio"
                                name="defaultReinfGrade"
                                checked={isDefault}
                                onChange={() => {
                                  const nextShort = selectedCodes.includes(c.productCode)
                                    ? selectedCodes
                                    : [...selectedCodes, c.productCode];
                                  updateSection('reinforcement', { defaultGrade: c.productCode, selectedProductCodes: nextShort });
                                }}
                                aria-label={`Set ${c.productCode} as default`}
                              />
                            </td>
                            <td className="px-2.5 py-2 border-b border-r border-[#eef0f3] text-center">
                              <input
                                type="checkbox"
                                checked={isShortlisted}
                                onChange={() => toggleShortlist(c.productCode)}
                                aria-label={`Shortlist ${c.productCode}`}
                              />
                            </td>
                            <td className="px-2.5 py-2 border-b border-r border-[#eef0f3] text-[#6b7280]">{c.no}</td>
                            <td className="px-3 py-2 border-b border-r border-[#eef0f3] whitespace-nowrap text-[#111827]">
                              {c.productCode}
                            </td>
                            <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{c.tUltPrimeKN}</td>
                            <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{c.nConnections}</td>
                            <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{c.strapsPerConn}</td>
                            <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{c.widthMm}</td>
                            <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{c.tUltM.toFixed(2)}</td>
                            <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{c.rc}</td>
                            <td className="px-3 py-1.5 border-b border-[#e5e7eb] text-right">{c.tdM.toFixed(2)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          );
        })()}

        {/* STAGE 6 — Seismic analysis (clean framed cards + live CAD preview, matching Stage 5) */}
        {stage === 6 && (() => {
          const s = inputData.seismic || {};
          const Hval = Math.max(1, Number(inputData.geometry?.totalHeightH) || 7.9);
          const dmVal = Math.max(0, Math.min(Hval - 0.1, Number(inputData.geometry?.embedmentDepthDm) || 0));
          const phiDeg = Number(inputData.soils?.retained?.frictionAngleDeg) || 32;
          const infillG = Number(inputData.soils?.infill?.unitWeight) || 20;

          const zVal = Math.max(0, Number(s.zoneFactorZ) || 0);
          const iVal = Math.max(0.1, Number(s.importanceFactorI) || 1);
          const saGVal = Math.max(0.1, Number(s.saOverG) || 1);
          const rVal = Math.max(0.1, Number(s.responseReductionR) || 1);

          const pgaVal = Math.max(0, Number(s.aashtoPga) || 0);
          const fpgaVal = Math.max(0.1, Number(s.aashtoFpga) || 1);
          const khFactorVal = Math.max(0.1, Math.min(1, Number(s.aashtoKhFactor) || 0.5));
          const asVal = pgaVal * fpgaVal;

          const khVal = seismicPreviewAh;
          const kvVal = isLRFD ? 0 : seismicPreviewAh * 0.5;
          const denom = Math.max(0.05, 1 - kvVal);
          const thetaRad = Math.atan(khVal / denom);
          const thetaDeg = (thetaRad * 180) / Math.PI;
          const phiRad = (phiDeg * Math.PI) / 180;
          const kaStatic = Math.pow(Math.tan(Math.PI / 4 - phiRad / 2), 2);
          let kaePreview = null;
          if (phiRad > thetaRad) {
            const numTerm = Math.pow(Math.cos(phiRad - thetaRad), 2);
            const sqrtTerm = Math.sqrt((Math.sin(phiRad) * Math.sin(phiRad - thetaRad)) / Math.max(0.05, Math.cos(thetaRad)));
            kaePreview = numTerm / (Math.max(0.05, Math.cos(thetaRad)) * Math.pow(1 + sqrtTerm, 2));
          }
          const deltaKae = kaePreview !== null ? Math.max(0, kaePreview - kaStatic) : null;
          const estStaticPa = 0.5 * kaStatic * infillG * Hval * Hval;
          const estDeltaPae = deltaKae !== null ? 0.5 * deltaKae * infillG * Hval * Hval : null;

          const zonesList = metadata.seismicZones.length
            ? metadata.seismicZones
            : [
                { code: 'ZONE II', label: 'Zone II (Low)', zFactor: 0.10 },
                { code: 'ZONE III', label: 'Zone III (Moderate)', zFactor: 0.16 },
                { code: 'ZONE IV', label: 'Zone IV (Severe)', zFactor: 0.24 },
                { code: 'ZONE V', label: 'Zone V (Very Severe)', zFactor: 0.36 },
              ];

          const resetSeismicDefaults = () => {
            if (isLRFD) {
              updateSection('seismic', { aashtoPga: 0.15, aashtoFpga: 1.2, aashtoKhFactor: 0.5, source: 'DEFAULT' });
            } else {
              updateSection('seismic', { zone: 'ZONE III', zoneFactorZ: 0.16, importanceFactorI: 1.5, saOverG: 2.5, responseReductionR: 2.5, source: 'DEFAULT' });
            }
            flash('success', `Reset seismic inputs to ${activeStd?.name || standardProfileId} baseline example.`);
          };

          const lat = inputData.identification?.latitude;
          const lng = inputData.identification?.longitude;
          const hasCoords = lat !== undefined && lng !== undefined && lat !== '' && lng !== '' && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));

          // SVG preview dimensions
          const svgW = 420;
          const svgH = 280;
          const topY = 36;
          const botY = 232;
          const wallPxH = botY - topY;
          const yGround = botY - (dmVal / Hval) * wallPxH;
          const arrowLen = Math.min(110, Math.max(24, (khVal / 0.35) * 100));
          const wedgeTopX = Math.min(378, 250 + Math.min(100, thetaDeg * 4.5));

          // Comparison bars for Zone / Factor scale view
          const scaleRows = isLRFD
            ? [0.35, 0.5, 0.65, 1.0].map((f) => ({
                label: `khF ${f.toFixed(2)}`,
                val: asVal * f,
                active: Math.abs(khFactorVal - f) < 0.01,
              }))
            : zonesList.map((z) => ({
                label: `${z.code} (${z.zFactor.toFixed(2)})`,
                val: ((z.zFactor / 2) * iVal * saGVal) / rVal,
                active: s.zone === z.code,
              }));
          const maxScaleVal = Math.max(0.15, ...scaleRows.map((x) => x.val));

          return (
            <div className="space-y-4 text-sm text-[#111827]">
              {/* Top summary & reset bar */}
              <div className="border border-[#dfe3e8] rounded-md bg-[#f7f8fa] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#4b5563]">
                  <span className="inline-flex items-center gap-1.5">
                    <span>Method: <span className="text-[#111827]">{isLRFD ? `${activeStd?.name || standardProfileId} PGA` : 'IS equivalent static'}</span></span>
                    <InfoTip
                      title="Code verification note"
                      text={`Verify seismic coefficients, vertical acceleration assumptions, and load combinations against licensed ${activeStd?.name || standardProfileId} and project-specific hazard criteria.`}
                    />
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span>{isLRFD ? 'kh' : 'Ah'}: <span className="text-[#111827]">{khVal.toFixed(3)} g</span></span>
                    <MathTip
                      title={isLRFD ? 'Horizontal seismic coeff. (kh)' : 'Horizontal seismic coeff. (Ah)'}
                      formula={isLRFD ? 'As = Fpga × PGA ; kh = khFactor × As' : 'Ah = (Z / 2) × I × (Sa/g) / R'}
                      substitution={isLRFD
                        ? `${fpgaVal.toFixed(2)} × ${pgaVal.toFixed(2)} = ${asVal.toFixed(3)} ; ${khFactorVal.toFixed(2)} × ${asVal.toFixed(3)}`
                        : `(${zVal.toFixed(2)} / 2) × ${iVal.toFixed(2)} × ${saGVal.toFixed(2)} / ${rVal.toFixed(2)}`}
                      result={`${khVal.toFixed(3)} g`}
                    />
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span>kv: <span className="text-[#111827]">{kvVal.toFixed(3)} g</span></span>
                    <MathTip
                      title="Vertical seismic coeff. (kv)"
                      formula={isLRFD ? 'kv = 0 (LRFD baseline)' : 'kv = 0.5 × Ah'}
                      substitution={isLRFD ? '0' : `0.5 × ${khVal.toFixed(3)}`}
                      result={`${kvVal.toFixed(3)} g`}
                    />
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span>θ: <span className="text-[#111827]">{thetaDeg.toFixed(2)}°</span></span>
                    <MathTip
                      title="Seismic inertia angle (θ)"
                      formula="θ = atan(kh / (1 − kv))"
                      substitution={`atan(${khVal.toFixed(3)} / (1 − ${kvVal.toFixed(3)}))`}
                      result={`${thetaDeg.toFixed(2)}°`}
                    />
                  </span>
                  {deltaKae !== null && (
                    <span className="inline-flex items-center gap-1">
                      <span>ΔKae: <span className="text-[#111827]">{deltaKae.toFixed(3)}</span></span>
                      <MathTip
                        title="Mononobe–Okabe seismic increment"
                        formula="ΔKae = Kae(φ′, θ) − Ka(φ′)"
                        substitution={`${(kaStatic + deltaKae).toFixed(3)} − ${kaStatic.toFixed(3)}`}
                        result={`ΔKae = ${deltaKae.toFixed(3)}`}
                        note="Preliminary vertical-wall, level-fill, δ = 0° estimate."
                      />
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={resetSeismicDefaults}
                  className="px-3 py-1.5 text-xs rounded border border-[#cfd5dc] bg-white hover:bg-[#f0f2f5] text-[#111827] cursor-pointer"
                >
                  Reset defaults ({activeStd?.name || standardProfileId})
                </button>
              </div>

              {/* 2-Column workspace: left cards + right sticky CAD preview */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                {/* Left Column */}
                <div className="xl:col-span-7 space-y-4">
                  {/* Card 1: Seismic parameters */}
                  <div className="border border-[#dfe3e8] rounded-md bg-white overflow-hidden">
                    <div className="px-4 py-2.5 bg-[#f7f8fa] border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#111827]">Seismic parameters</span>
                      <MathTip
                        title="Active seismic equation"
                        formula={isLRFD ? 'As = Fpga × PGA ; kh = khFactor × As' : 'Ah = (Z / 2) × I × (Sa/g) / R'}
                        substitution={isLRFD
                          ? `${fpgaVal.toFixed(2)} × ${pgaVal.toFixed(2)} × ${khFactorVal.toFixed(2)}`
                          : `(${zVal.toFixed(2)} / 2) × ${iVal.toFixed(2)} × ${saGVal.toFixed(2)} / ${rVal.toFixed(2)}`}
                        result={`${khVal.toFixed(3)} g`}
                      />
                    </div>

                    {isLRFD ? (
                      <div className="divide-y divide-[#eef0f3]">
                        {[
                          { key: 'aashtoPga', label: 'Peak ground acceleration (PGA)', note: 'Site hazard peak ground acceleration from seismic map or site study.', step: '0.01', min: '0', unit: 'g' },
                          { key: 'aashtoFpga', label: 'Site factor (Fpga)', note: 'Short-period site class amplification factor.', step: '0.05', min: '0.1', unit: '—' },
                          { key: 'aashtoKhFactor', label: 'Horizontal factor (khFactor)', note: 'Reduction applied to As for wall displacement allowance (typical 0.50 – 1.00).', step: '0.05', min: '0.1', max: '1', unit: '—' },
                        ].map((f) => (
                          <div key={f.key} className="px-4 py-2.5 flex items-center justify-between gap-3">
                            <label className="inline-flex items-center gap-1.5 text-[#374151]">
                              <span>{f.label}</span>
                              <InfoTip text={f.note} />
                            </label>
                            <div className="flex items-center gap-2 shrink-0">
                              <input
                                type="number"
                                step={f.step}
                                min={f.min}
                                max={f.max}
                                value={s[f.key]}
                                onChange={(e) => updateSection('seismic', { [f.key]: Number(e.target.value) })}
                                className="w-24 px-2.5 py-1.5 text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                              />
                              <span className="w-6 text-xs text-[#6b7280]">{f.unit}</span>
                            </div>
                          </div>
                        ))}
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3 bg-[#f7f8fa]">
                          <span className="inline-flex items-center gap-1.5 text-[#374151]">
                            <span>Site-modified acceleration (As)</span>
                            <MathTip title="Site-modified acceleration" formula="As = Fpga × PGA" substitution={`${fpgaVal.toFixed(2)} × ${pgaVal.toFixed(2)}`} result={`${asVal.toFixed(3)} g`} />
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="w-24 px-2.5 py-1 text-right text-[#111827]">{asVal.toFixed(3)}</span>
                            <span className="w-6 text-xs text-[#6b7280]">g</span>
                          </div>
                        </div>
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3 bg-[#f7f8fa]">
                          <span className="inline-flex items-center gap-1.5 text-[#111827]">
                            <span>Horizontal seismic coeff. (kh)</span>
                            <MathTip title="Horizontal seismic coefficient" formula="kh = khFactor × As" substitution={`${khFactorVal.toFixed(2)} × ${asVal.toFixed(3)}`} result={`${khVal.toFixed(3)} g`} />
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="w-24 px-2.5 py-1 text-right text-[#111827]">{khVal.toFixed(3)}</span>
                            <span className="w-6 text-xs text-[#6b7280]">g</span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="divide-y divide-[#eef0f3]">
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                          <label className="inline-flex items-center gap-1.5 text-[#374151]">
                            <span>Seismic zone</span>
                            <InfoTip text="Selecting a seismic zone automatically fills the corresponding zone factor Z." />
                          </label>
                          <div className="flex items-center gap-2 shrink-0">
                            <select
                              value={s.zone}
                              onChange={(e) => {
                                const z = zonesList.find((x) => x.code === e.target.value);
                                updateSection('seismic', { zone: e.target.value, ...(z ? { zoneFactorZ: z.zFactor } : {}) });
                              }}
                              className="w-36 px-2.5 py-1.5 rounded border border-[#cfd5dc] bg-white text-[#111827] focus:outline-none focus:border-[#4b5563]"
                            >
                              {zonesList.map((z) => (
                                <option key={z.code} value={z.code}>{z.code}</option>
                              ))}
                            </select>
                            <span className="w-6 text-xs text-[#9ca3af]">—</span>
                          </div>
                        </div>
                        {[
                          { key: 'zoneFactorZ', label: 'Zone factor (Z)', note: 'Auto-derived from seismic zone; override only with documented project basis.', step: '0.01', min: '0' },
                          { key: 'importanceFactorI', label: 'Importance factor (I)', note: 'Depends on structure importance category (verify against active standard).', step: '0.1', min: '0.1' },
                          { key: 'saOverG', label: 'Response acceleration (Sa/g)', note: 'Average spectral acceleration coefficient based on site soil and period.', step: '0.1', min: '0.1' },
                          { key: 'responseReductionR', label: 'Response reduction factor (R)', note: 'Code-specific ductility reduction factor.', step: '0.1', min: '0.1' },
                        ].map((f) => (
                          <div key={f.key} className="px-4 py-2.5 flex items-center justify-between gap-3">
                            <label className="inline-flex items-center gap-1.5 text-[#374151]">
                              <span>{f.label}</span>
                              <InfoTip text={f.note} />
                            </label>
                            <div className="flex items-center gap-2 shrink-0">
                              <input
                                type="number"
                                step={f.step}
                                min={f.min}
                                value={s[f.key]}
                                onChange={(e) => updateSection('seismic', { [f.key]: Number(e.target.value) })}
                                className="w-24 px-2.5 py-1.5 text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                              />
                              <span className="w-6 text-xs text-[#9ca3af]">—</span>
                            </div>
                          </div>
                        ))}
                        <div className="px-4 py-2.5 flex items-center justify-between gap-3 bg-[#f7f8fa]">
                          <span className="inline-flex items-center gap-1.5 text-[#111827]">
                            <span>Horizontal seismic coeff. (Ah)</span>
                            <MathTip
                              title="Design horizontal seismic coeff."
                              formula="Ah = (Z / 2) × I × (Sa/g) / R"
                              substitution={`(${zVal.toFixed(2)} / 2) × ${iVal.toFixed(2)} × ${saGVal.toFixed(2)} / ${rVal.toFixed(2)}`}
                              result={`${khVal.toFixed(3)} g`}
                            />
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="w-24 px-2.5 py-1 text-right text-[#111827]">{khVal.toFixed(3)}</span>
                            <span className="w-6 text-xs text-[#6b7280]">g</span>
                          </div>
                        </div>
                        <div className="px-4 py-2 flex items-center justify-between gap-3 bg-[#f7f8fa] text-xs">
                          <span className="inline-flex items-center gap-1.5 text-[#4b5563]">
                            <span>Vertical seismic coeff. (kv)</span>
                            <MathTip title="Vertical seismic coeff." formula="kv = 0.5 × Ah" substitution={`0.5 × ${khVal.toFixed(3)}`} result={`${kvVal.toFixed(3)} g`} />
                          </span>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="w-24 px-2.5 text-right text-[#111827]">{kvVal.toFixed(3)}</span>
                            <span className="w-6 text-[#6b7280]">g</span>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Card 2: Derived pseudostatic demand & basis */}
                  <div className="border border-[#dfe3e8] rounded-md bg-white overflow-hidden">
                    <div className="px-4 py-2 bg-[#f7f8fa] border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[#111827]">Derived demand and basis</span>
                      <select
                        value={s.source || 'DEFAULT'}
                        onChange={(e) => updateSection('seismic', { source: e.target.value })}
                        className="px-2 py-1 text-xs rounded border border-[#cfd5dc] bg-white text-[#374151] focus:outline-none focus:border-[#4b5563]"
                      >
                        <option value="DEFAULT">Source: Default / example</option>
                        <option value="CODE_ZONE_MAP">Source: Code zone map</option>
                        <option value="SITE_SPECIFIC">Source: Site-specific study</option>
                        <option value="PROJECT_SPEC">Source: Project specification</option>
                      </select>
                    </div>
                    <div className="divide-y divide-[#eef0f3] text-xs">
                      <div className="px-4 py-2 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[#4b5563]">
                          <span>Seismic inertia angle (θ)</span>
                          <MathTip title="Seismic inertia angle" formula="θ = atan(kh / (1 − kv))" substitution={`atan(${khVal.toFixed(3)} / (1 − ${kvVal.toFixed(3)}))`} result={`${thetaDeg.toFixed(2)}°`} />
                        </span>
                        <span className="text-[#111827]">{thetaDeg.toFixed(2)}°</span>
                      </div>
                      <div className="px-4 py-2 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[#4b5563]">
                          <span>Static active coeff. (Ka)</span>
                          <MathTip title="Rankine static Ka" formula="Ka = tan²(45° − φ′/2) ; Pa = 0.5 × Ka × γ × H²" substitution={`tan²(45° − ${phiDeg}/2) ; 0.5 × ${kaStatic.toFixed(3)} × ${infillG} × ${Hval.toFixed(1)}²`} result={`Ka = ${kaStatic.toFixed(3)} (~${estStaticPa.toFixed(1)} kN/m)`} />
                        </span>
                        <span className="text-[#111827]">{kaStatic.toFixed(3)} (~{estStaticPa.toFixed(1)} kN/m)</span>
                      </div>
                      <div className="px-4 py-2 flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5 text-[#4b5563]">
                          <span>Seismic increment (ΔKae)</span>
                          <MathTip
                            title="Mononobe–Okabe ΔKae"
                            formula="Kae = cos²(φ′−θ) / [cosθ × (1 + √(sinφ′·sin(φ′−θ)/cosθ))²]"
                            substitution={`φ′ = ${phiDeg}°, θ = ${thetaDeg.toFixed(2)}°, ΔKae = Kae − Ka`}
                            result={deltaKae !== null ? `${deltaKae.toFixed(3)} (~${estDeltaPae.toFixed(1)} kN/m)` : 'Undefined (θ ≥ φ′)'}
                            note="Preliminary level-fill, vertical-wall, δ = 0° preview."
                          />
                        </span>
                        <span className="text-[#111827]">
                          {deltaKae !== null ? `${deltaKae.toFixed(3)} (~${estDeltaPae.toFixed(1)} kN/m)` : 'Check slope / θ ≥ φ′'}
                        </span>
                      </div>
                      <div className="px-4 py-2 flex items-center justify-between">
                        <span className="text-[#4b5563]">Project coordinates (from Stage 2)</span>
                        <span className="text-[#111827]">
                          {hasCoords ? `${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}` : 'Not set'}
                        </span>
                      </div>
                      <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <label className="text-[#4b5563] shrink-0">Hazard / basis note</label>
                        <input
                          value={s.basisNote || ''}
                          onChange={(e) => updateSection('seismic', { basisNote: e.target.value })}
                          placeholder="e.g. IS 1893 zone map / site hazard report ref"
                          className="flex-1 min-w-[200px] max-w-sm px-2.5 py-1 text-xs rounded border border-[#cfd5dc] bg-white text-[#111827] focus:outline-none focus:border-[#4b5563]"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Live CAD Seismic Preview */}
                <div className="xl:col-span-5 xl:sticky xl:top-4 space-y-3">
                  <div className="border border-[#dfe3e8] rounded-md bg-white overflow-hidden">
                    <div className="px-3.5 py-2 bg-[#f7f8fa] border-b border-[#e5e7eb] flex items-center justify-between gap-2">
                      <span className="text-[#111827] text-xs">Seismic preview</span>
                      <div className="inline-flex border border-[#cfd5dc] rounded overflow-hidden bg-white text-xs">
                        <button
                          type="button"
                          onClick={() => setSeismicPreviewMode('forces')}
                          className={`px-2.5 py-0.5 cursor-pointer ${seismicPreviewMode === 'forces' ? 'bg-[#334155] text-white' : 'text-[#4b5563] hover:bg-[#f0f2f5]'}`}
                        >
                          Wall forces
                        </button>
                        <button
                          type="button"
                          onClick={() => setSeismicPreviewMode('zones')}
                          className={`px-2.5 py-0.5 border-l border-[#cfd5dc] cursor-pointer ${seismicPreviewMode === 'zones' ? 'bg-[#334155] text-white' : 'text-[#4b5563] hover:bg-[#f0f2f5]'}`}
                        >
                          {isLRFD ? 'Factor scale' : 'Zone scale'}
                        </button>
                      </div>
                    </div>

                    <div className="p-2 bg-[#fcfcfd]">
                      <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-auto">
                        <defs>
                          <pattern id="seisCadGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e5e7eb" strokeWidth="0.55" />
                          </pattern>
                          <marker id="seisArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#334155" />
                          </marker>
                        </defs>
                        <rect x="0" y="0" width={svgW} height={svgH} fill="#ffffff" />
                        <rect x="0" y="0" width={svgW} height={svgH} fill="url(#seisCadGrid)" />
                        <rect x="4" y="4" width={svgW - 8} height={svgH - 8} fill="none" stroke="#e5e7eb" strokeWidth="0.9" />

                        {seismicPreviewMode === 'forces' ? (
                          <g>
                            <text x={svgW / 2} y={22} fontSize="8.5" fill="#374151" textAnchor="middle">
                              Pseudostatic inertia preview (H = {Hval.toFixed(1)} m, θ = {thetaDeg.toFixed(2)}°)
                            </text>

                            {/* Retained soil & tilted seismic wedge */}
                            <rect x={250} y={topY} width={140} height={wallPxH} fill="#f8fafc" stroke="#cbd5e1" strokeWidth="0.6" />
                            <polygon
                              points={`250,${topY} ${wedgeTopX},${topY} 250,${botY}`}
                              fill="#e2e8f0"
                              fillOpacity="0.65"
                              stroke="#64748b"
                              strokeWidth="0.9"
                              strokeDasharray="3 2"
                            />
                            <text x={Math.min(365, 256 + (wedgeTopX - 250) / 2)} y={topY + 26} fontSize="7.8" fill="#475569">
                              ΔPae
                            </text>
                            <text x={Math.min(365, 256 + (wedgeTopX - 250) / 2)} y={topY + 37} fontSize="7.5" fill="#64748b">
                              θ = {thetaDeg.toFixed(1)}°
                            </text>

                            {/* Reinforced mass */}
                            <rect x={126} y={topY} width={124} height={wallPxH} fill="#f1f5f9" stroke="#64748b" strokeWidth="0.8" />
                            {/* Facing panel */}
                            <rect x={114} y={topY} width={12} height={wallPxH} fill="#cbd5e1" stroke="#334155" strokeWidth="1" />
                            {/* Ground line */}
                            <line x1={46} y1={yGround} x2={114} y2={yGround} stroke="#475569" strokeWidth="0.9" strokeDasharray="3 2" />
                            <text x={43} y={yGround - 3} fontSize="7.8" fill="#475569" textAnchor="end">GL</text>
                            {/* Foundation line */}
                            <line x1={80} y1={botY} x2={390} y2={botY} stroke="#334155" strokeWidth="1.2" />

                            {/* Horizontal seismic inertia arrow */}
                            <line
                              x1={188}
                              y1={topY + wallPxH * 0.5}
                              x2={188 - arrowLen}
                              y2={topY + wallPxH * 0.5}
                              stroke="#334155"
                              strokeWidth="1.9"
                              markerEnd="url(#seisArrow)"
                            />
                            <text x={188 - arrowLen / 2} y={topY + wallPxH * 0.5 - 8} fontSize="8.3" fill="#111827" textAnchor="middle">
                              {isLRFD ? 'kh' : 'Ah'} = {khVal.toFixed(3)}g
                            </text>

                            {/* Vertical seismic arrow (when kv > 0) */}
                            {kvVal > 0 && (
                              <g>
                                <line
                                  x1={188}
                                  y1={topY + wallPxH * 0.5}
                                  x2={188}
                                  y2={topY + wallPxH * 0.5 + Math.min(54, Math.max(22, (kvVal / 0.18) * 48))}
                                  stroke="#64748b"
                                  strokeWidth="1.4"
                                  markerEnd="url(#seisArrow)"
                                />
                                <text x={196} y={topY + wallPxH * 0.5 + 24} fontSize="7.8" fill="#475569">
                                  kv = {kvVal.toFixed(3)}g
                                </text>
                              </g>
                            )}

                            {/* Centre dot */}
                            <circle cx={188} cy={topY + wallPxH * 0.5} r="3" fill="#334155" />

                            {/* Height dimension */}
                            <line x1={26} y1={topY} x2={26} y2={botY} stroke="#1f2937" strokeWidth="0.9" />
                            <line x1={21} y1={topY} x2={31} y2={topY} stroke="#1f2937" strokeWidth="0.9" />
                            <line x1={21} y1={botY} x2={31} y2={botY} stroke="#1f2937" strokeWidth="0.9" />
                            <text x={22} y={(topY + botY) / 2 + 3} fontSize="8" fill="#111827" textAnchor="end" transform={`rotate(-90 22 ${(topY + botY) / 2})`}>
                              H = {Hval.toFixed(1)} m
                            </text>

                            {/* Bottom caption */}
                            <text x={svgW / 2} y={260} fontSize="8" fill="#4b5563" textAnchor="middle">
                              Static Ka = {kaStatic.toFixed(3)} · {deltaKae !== null ? `M–O ΔKae = ${deltaKae.toFixed(3)}` : 'M–O undefined (θ ≥ φ′)'}
                            </text>
                          </g>
                        ) : (
                          <g>
                            <text x={svgW / 2} y={26} fontSize="8.8" fill="#374151" textAnchor="middle">
                              {isLRFD
                                ? `kh sensitivity for As = ${asVal.toFixed(3)} g (PGA ${pgaVal.toFixed(2)} × Fpga ${fpgaVal.toFixed(2)})`
                                : `Ah comparison across zones (I = ${iVal.toFixed(1)}, Sa/g = ${saGVal.toFixed(1)}, R = ${rVal.toFixed(1)})`}
                            </text>
                            {scaleRows.map((row, idx) => {
                              const y = 58 + idx * 44;
                              const barMaxW = 205;
                              const bw = Math.max(6, (row.val / maxScaleVal) * barMaxW);
                              return (
                                <g key={row.label}>
                                  <text x={130} y={y + 13} fontSize="9" fill={row.active ? '#111827' : '#4b5563'} textAnchor="end">
                                    {row.label}{row.active ? ' *' : ''}
                                  </text>
                                  <rect x={140} y={y} width={barMaxW} height={18} fill="#f1f5f9" stroke="#e2e8f0" strokeWidth="0.6" />
                                  <rect
                                    x={140}
                                    y={y}
                                    width={bw}
                                    height={18}
                                    fill={row.active ? '#334155' : '#94a3b8'}
                                    style={{ transition: 'width 200ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                                  />
                                  <text x={354} y={y + 13} fontSize="9" fill="#111827">
                                    {row.val.toFixed(3)} g
                                  </text>
                                </g>
                              );
                            })}
                            <text x={svgW / 2} y={258} fontSize="8" fill="#6b7280" textAnchor="middle">
                              Active selection marked with *
                            </text>
                          </g>
                        )}
                      </svg>
                    </div>

                    <div className="px-3.5 py-2 border-t border-[#e5e7eb] bg-[#f7f8fa] text-xs text-[#4b5563] flex items-center justify-between gap-2">
                      <span>{isLRFD ? `PGA ${pgaVal.toFixed(2)} g · Fpga ${fpgaVal.toFixed(2)}` : `${s.zone || 'ZONE III'} · Z ${zVal.toFixed(2)}`}</span>
                      <span className="text-[#111827]">{isLRFD ? 'kh' : 'Ah'} = {khVal.toFixed(3)} g</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* STAGE 7: Unified 3D / 2D / Table Views + Auto-Size */}
        {stage === 7 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {[
                  { key: 'table', label: 'Table view' },
                  { key: '2d', label: '2D view' },
                  { key: '3d', label: '3D view' },
                ].map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setSizingTab(tab.key)}
                    className={`px-3.5 py-1.5 text-xs rounded-md border cursor-pointer ${sizingTab === tab.key ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#374151] border-[#d1d5db] hover:bg-[#f4f5f7]'}`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 text-slate-600">
                  <span>Bulk length (m):</span>
                  <InfoTip text="Applies this trial reinforcement length to all unlocked rows when you click Apply unlocked." />
                </span>
                <input type="number" step="0.1" value={inputData.sizing.bulkTrialLengthM} onChange={(e) => updateSection('sizing', { bulkTrialLengthM: Number(e.target.value) })} className="w-20 px-2 py-1.5 rounded border border-slate-200" />
                <button
                  type="button"
                  onClick={() => updateSection('sizing', {
                    layers: (inputData.sizing.layers || []).map((l) => l.locked ? l : { ...l, trialLengthM: Number(inputData.sizing.bulkTrialLengthM) }),
                  })}
                  className="px-3 py-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                >
                  Apply unlocked
                </button>
                <button
                  type="button"
                  onClick={handleAutoSize}
                  disabled={saving}
                  className="px-3.5 py-1.5 rounded-md bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer disabled:opacity-60"
                >
                  Auto-size
                </button>
                <InfoTip text="Deterministically recalculates unlocked trial lengths based on active standard checks while preserving manually locked rows." />
              </div>
            </div>

            {sizingPreview.ratioPct < 70 && (
              <div className="p-3 rounded-md bg-[#f9f5ec] border border-[#dfd3b8] text-xs text-[#6e5018]">
                Shortest trial length ({sizingPreview.minL.toFixed(1)} m) is {sizingPreview.ratioPct.toFixed(0)}% of longest ({sizingPreview.maxL.toFixed(1)} m), below the 70% advisory threshold. Layers: {sizingPreview.below70.join(', ')}.
              </div>
            )}

            {sizingTab === 'table' && (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-3.5 py-2.5 font-normal">Layer</th>
                      <th className="px-3.5 py-2.5 font-normal">Spacing (m)</th>
                      <th className="px-3.5 py-2.5 font-normal">
                        <span className="inline-flex items-center gap-1">
                          <span>Elevation (m)</span>
                          <MathTip title="Cumulative elevation" formula="z_j = Σ Sv_i (i = 1…j)" note="Measured cumulatively from top datum using each layer's spacing." />
                        </span>
                      </th>
                      <th className="px-3.5 py-2.5 font-normal">Grade</th>
                      <th className="px-3.5 py-2.5 font-normal">
                        <span className="inline-flex items-center gap-1">
                          <span>Tult (kN/m)</span>
                          <MathTip title="Nominal capacity per m" formula="Tult = (T′ult × N) / W_panel" result={`W = ${((Number(inputData.geometry?.facingPanelWidthMm) || 2000) / 1000).toFixed(2)} m`} />
                        </span>
                      </th>
                      <th className="px-3.5 py-2.5 font-normal">
                        <span className="inline-flex items-center gap-1">
                          <span>Td (kN/m)</span>
                          <MathTip title="Design tensile resistance" formula="Td = (Tult × Rc) / RFtotal" result={`RFtotal = ${rfTotalPreview.toFixed(3)}`} />
                        </span>
                      </th>
                      <th className="px-3.5 py-2.5 font-normal">Trial length (m)</th>
                      <th className="px-3.5 py-2.5 font-normal text-center">Lock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sizingPreview.enriched.map((row, idx) => (
                      <tr key={row.layerNo || idx} className="hover:bg-slate-50">
                        <td className="px-3.5 py-2">J{row.layerNo}</td>
                        <td className="px-3.5 py-2"><input type="number" step="0.05" value={row.spacingM} onChange={(e) => updateSizingRow(idx, { spacingM: Number(e.target.value) })} className="w-20 px-2 py-1 rounded border border-slate-200" /></td>
                        <td className="px-3.5 py-2">{row.elevationM.toFixed(2)}</td>
                        <td className="px-3.5 py-2">
                          <select value={row.grade} onChange={(e) => updateSizingRow(idx, { grade: e.target.value })} className="px-2 py-1 rounded border border-slate-200 bg-white">
                            {catalogue.map((p) => <option key={p.productCode} value={p.productCode}>{p.productCode}</option>)}
                          </select>
                        </td>
                        <td className="px-3.5 py-2">{row.tUltPerMeterKNm}</td>
                        <td className="px-3.5 py-2">{row.tdPerMeterKNm}</td>
                        <td className="px-3.5 py-2"><input type="number" step="0.1" value={row.trialLengthM} onChange={(e) => updateSizingRow(idx, { trialLengthM: Number(e.target.value) })} className="w-20 px-2 py-1 rounded border border-slate-200" /></td>
                        <td className="px-3.5 py-2 text-center">
                          <button type="button" onClick={() => updateSizingRow(idx, { locked: !row.locked })} className={`p-1 rounded cursor-pointer ${row.locked ? 'text-[#1f2937] bg-[#e5e7eb]' : 'text-[#9ca3af] hover:text-[#374151]'}`}>
                            {row.locked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {sizingTab === '2d' && (
              <WallElevationSvg
                totalHeightH={inputData.geometry.totalHeightH}
                embedmentDepthDm={inputData.geometry.embedmentDepthDm}
                dwt={inputData.soils.groundwaterDepthDWT}
                sizingLayers={sizingPreview.enriched}
                below70PctLayers={sizingPreview.below70}
                structureType={inputData.identification?.structureType}
                inputData={inputData}
              />
            )}

            {sizingTab === '3d' && (
              <SmartWall3DViewer
                designType="STRUCTURE"
                structureTypeLabel={inputData.identification?.structureType}
                inputData={inputData}
                calculationResult={calcResult}
                heightClass="h-[460px]"
                title="SmartWall 3D view"
                exportFileName={`${design?.designCode || name}_${standardProfileId}`}
              />
            )}

            {autoSizeDiffs && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-800">Auto-size changes</span>
                  <button type="button" onClick={() => setAutoSizeDiffs(null)} className="text-slate-500 hover:underline cursor-pointer">Dismiss</button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5">
                  {autoSizeDiffs.map((d) => (
                    <div key={d.layerNo} className="px-2.5 py-1.5 rounded bg-white border border-slate-200">
                      Layer J{d.layerNo}: {d.beforeLengthM} m → {d.afterLengthM} m ({d.action.toLowerCase()})
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* STAGE 8 */}
        {stage === 8 && (
          <div className="space-y-4">
            {!calcResult ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm text-slate-600">No server analysis run yet.</p>
                <button type="button" onClick={handleCalculate} className="px-4 py-2 text-xs rounded-md bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer">
                  Run analysis
                </button>
              </div>
            ) : (
              <>
                <div className="p-4 rounded-lg border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-slate-500">Overall result</div>
                    <div className="text-base text-slate-900 mt-0.5">{calcResult.overallLabel}</div>
                    <div className="text-xs text-slate-500 mt-0.5 inline-flex items-center gap-1.5">
                      <span>Engine: {calcResult.engineVersion}</span>
                      <InfoTip
                        title="Calculation provenance"
                        text="Server-verified calculation run bound to this exact input snapshot, standard profile, and catalogue version."
                      />
                    </div>
                  </div>
                  <SmartWallStatusBadge status={calcResult.overallStatus} labelOverride={calcResult.overallLabel} />
                </div>

                {((calcResult.missingEvidence || []).length > 0 || (calcResult.warnings || []).length > 0) && (
                  <div className="rounded-md border border-[#dfd3b8] bg-[#f9f5ec] p-3.5 text-xs text-[#6e5018] space-y-1">
                    <div>Warnings and missing evidence:</div>
                    <ul className="list-disc pl-5 space-y-0.5">
                      {(calcResult.missingEvidence || []).map((m, i) => <li key={`me-${i}`}>{m}</li>)}
                      {(calcResult.warnings || []).map((w, i) => <li key={`w-${i}`}>{w}</li>)}
                    </ul>
                  </div>
                )}

                <SmartWallDataTable
                  designType="STRUCTURE"
                  inputData={inputData}
                  calculationResult={calcResult}
                />

                <div className="rounded-lg border border-slate-200 p-4 flex flex-wrap items-center gap-2">
                  <input
                    value={workflowComment}
                    onChange={(e) => setWorkflowComment(e.target.value)}
                    placeholder="Comment (optional)"
                    className="flex-1 min-w-[200px] px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white"
                  />
                  <button type="button" onClick={() => handleTransition('SUBMIT')} className="px-3.5 py-1.5 text-xs rounded-md bg-[#334155] text-white hover:bg-[#1e293b] cursor-pointer">
                    Submit
                  </button>
                  <button type="button" onClick={() => handleTransition('APPROVE')} className="px-3.5 py-1.5 text-xs rounded-md bg-[#22543d] text-white hover:bg-[#1a402e] cursor-pointer">
                    Approve
                  </button>
                  <button type="button" onClick={() => handleTransition('REJECT')} className="px-3.5 py-1.5 text-xs rounded-md border border-[#dfc5c5] bg-white text-[#7f2b2b] hover:bg-[#f9f1f1] cursor-pointer">
                    Reject
                  </button>
                  <button type="button" onClick={() => handleTransition('REOPEN')} className="px-3.5 py-1.5 text-xs rounded-lg border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer">
                    Reopen
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {/* Navigation Footer */}
        <div className="pt-4 border-t border-slate-100 flex items-center justify-between">
          <button
            type="button"
            disabled={stage === 1}
            onClick={() => setStage((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back
          </button>
          <span className="text-xs text-slate-500">Stage {stage} of 8</span>
          {stage < 8 ? (
            <button
              type="button"
              onClick={handleContinue}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-md bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer"
            >
              Continue <ArrowRight className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCalculate}
              className="px-4 py-2 text-xs rounded-md bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer"
            >
              Recalculate
            </button>
          )}
        </div>
      </div>

      {/* Revisions Drawer */}
      {showRevisions && (
        <div className="fixed inset-0 z-50 bg-black/40 flex justify-end">
          <div className="bg-white w-full max-w-md h-full p-5 overflow-y-auto shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-sm text-slate-900">Revision history</h3>
              <button type="button" onClick={() => setShowRevisions(false)} className="px-2.5 py-1 text-xs rounded border border-slate-200 cursor-pointer">Close</button>
            </div>
            <div className="space-y-2.5 text-xs">
              {(design?.revisions || []).length === 0 ? (
                <p className="text-slate-500">No revisions yet.</p>
              ) : (
                design.revisions.map((rev) => (
                  <div key={rev.id} className="p-3 rounded-lg border border-slate-200 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-slate-900">R{rev.revision} — {rev.eventType}</span>
                      <span className="text-slate-400">{new Date(rev.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="text-slate-600">{rev.standardProfileId} ({rev.standardEdition})</div>
                    {rev.reason && <div className="text-slate-500">{rev.reason}</div>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compare Modal */}
      {compareModal.open && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-4xl w-full max-h-[85vh] flex flex-col shadow-xl">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm text-slate-900">Compare all design standards</h3>
              <button type="button" onClick={() => setCompareModal({ open: false, loading: false, results: [] })} className="px-3 py-1 text-xs rounded border border-slate-200 cursor-pointer">Close</button>
            </div>
            <div className="p-4 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4">
              {compareModal.loading ? (
                <div className="col-span-2 py-10 text-center text-sm text-slate-500">Running calculations...</div>
              ) : (
                compareModal.results.map((r) => (
                  <div key={r.standardProfile?.id} className="rounded-lg border border-slate-200 p-4 space-y-2.5">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="text-sm text-slate-900">{r.standardProfile?.name}</div>
                        <div className="text-xs text-slate-500">{r.standardProfile?.edition}</div>
                      </div>
                      <SmartWallStatusBadge status={r.overallStatus} labelOverride={r.overallLabel} />
                    </div>
                    <div className="text-xs text-slate-600">Seismic Ah: {r.seismicSummary?.ah} · RFtotal: {r.reinforcementSummary?.rfTotal}</div>
                    <div className="space-y-1 text-xs">
                      {(r.checks || []).map((c) => (
                        <div key={c.id} className="flex items-center justify-between py-1 border-t border-slate-100">
                          <span>{c.name}</span>
                          <SmartWallStatusBadge status={c.status} />
                        </div>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick View Modal (Table / 2D / 3D from any stage) */}
      {modalView && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-6xl w-full h-[85vh] flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-sm text-slate-900 mr-2">{name}</span>
                {[
                  { key: '3d', label: '3D view' },
                  { key: '2d', label: '2D view' },
                  { key: 'table', label: 'Table view' },
                ].map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setModalView(t.key)}
                    className={`px-3 py-1 text-xs rounded-md border cursor-pointer ${modalView === t.key ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#374151] border-[#d1d5db] hover:bg-[#f4f5f7]'}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setModalView(null)} className="px-3 py-1 text-xs rounded border border-slate-200 hover:bg-slate-50 cursor-pointer">
                Close
              </button>
            </div>
            <div className="flex-1 p-4 overflow-y-auto min-h-0">
              {modalView === '3d' && (
                <SmartWall3DViewer
                  designType="STRUCTURE"
                  structureTypeLabel={inputData.identification?.structureType}
                  inputData={inputData}
                  calculationResult={calcResult}
                  heightClass="h-full"
                  showFullscreenButton={false}
                  title="SmartWall 3D view"
                  exportFileName={`${design?.designCode || name}_${standardProfileId}`}
                />
              )}
              {modalView === '2d' && (
                <WallElevationSvg
                  totalHeightH={inputData.geometry.totalHeightH}
                  embedmentDepthDm={inputData.geometry.embedmentDepthDm}
                  dwt={inputData.soils.groundwaterDepthDWT}
                  sizingLayers={sizingPreview.enriched}
                  below70PctLayers={sizingPreview.below70}
                  structureType={inputData.identification?.structureType}
                  inputData={inputData}
                />
              )}
              {modalView === 'table' && (
                <SmartWallDataTable
                  designType="STRUCTURE"
                  inputData={inputData}
                  calculationResult={calcResult}
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
