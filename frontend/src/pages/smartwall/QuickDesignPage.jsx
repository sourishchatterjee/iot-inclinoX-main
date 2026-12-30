import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowLeft, ArrowUp, Copy, GripVertical, Plus, Save, Trash2 } from 'lucide-react';
import {
  getSmartWallStandards,
  getSmartWallCatalogue,
  getSmartWallDesign,
  createSmartWallDesign,
  updateSmartWallDesign,
  calculateSmartWallDesign,
  transitionSmartWallDesign,
  getOrganizations,
  getProjects,
  getSites,
} from '../../api/apiClient';
import HierarchySelector from '../../components/smartwall/HierarchySelector';
import SmartWallStatusBadge from '../../components/smartwall/SmartWallStatusBadge';
import PavementCrossSectionSvg from '../../components/smartwall/PavementCrossSectionSvg';
import SmartWall3DViewer from '../../components/smartwall/SmartWall3DViewer';
import SmartWallDataTable from '../../components/smartwall/SmartWallDataTable';
import { InfoTip, MathTip } from '../../components/smartwall/InfoTip';
import { exportSmartWallDesignPdf } from '../../utils/smartwallPdfExporter';

const PAV_CANONICAL_COLORS = {
  BC: '#334155',
  PMC: '#3f4f5f',
  DBM: '#4e6378',
  WMM: '#5c7a78',
  WBM: '#687f7c',
  GSB: '#8f7d65',
  SUBBASE: '#7d8a96',
  SUBGRADE: '#b59a72',
  PQC: '#6b7280',
  DLC: '#8e9aab',
};

const PAV_PALETTE = [
  '#334155', '#4e6378', '#5c7a78', '#8f7d65',
  '#b59a72', '#6b7280', '#8e9aab', '#8b6254',
  '#5f7560', '#6d647c', '#a67c52', '#4a6b82',
  '#7c8462', '#966d74', '#758999', '#9c8d5e',
];

function pickUniqueColor(existing = [], name = '') {
  const used = new Set(existing.map((l) => String(l?.color || '').toLowerCase()).filter(Boolean));
  const canonical = PAV_CANONICAL_COLORS[String(name || '').trim().toUpperCase()];
  if (canonical && !used.has(canonical.toLowerCase())) return canonical;
  const unused = PAV_PALETTE.find((hex) => !used.has(hex.toLowerCase()));
  if (unused) return unused;
  const hue = (existing.length * 137.508) % 360;
  return `hsl(${Math.round(hue)}, 24%, 48%)`;
}

const DEFAULT_QUICK_INPUT = {
  traffic: { designTrafficMsa: 10, designPeriodYears: 15, growthRatePct: 5.0, source: 'DEFAULT' },
  geotechnical: {
    subgradeCbrPct: 8,
    geosyntheticType: 'TW1RX',
    improvementApproach: 'Base/Subbase Geosynthetic Stabilization',
    mif: 10,
    testBasis: 'Soaked CBR (Example)',
    source: 'DEFAULT',
  },
  materials: {
    binderGrade: 'VG30',
    pavementTempC: 35,
    airVoidPct: 3.5,
    bitumenContentPct: 11.5,
    source: 'DEFAULT',
  },
  layers: [
    { id: 'qd-bc', name: 'BC', label: 'Bituminous Concrete', thicknessMm: 50, color: '#334155' },
    { id: 'qd-dbm', name: 'DBM', label: 'Dense Bituminous Macadam', thicknessMm: 75, color: '#4e6378' },
    { id: 'qd-wmm', name: 'WMM', label: 'Wet Mix Macadam', thicknessMm: 200, color: '#5c7a78' },
    { id: 'qd-gsb', name: 'GSB', label: 'Granular Sub-Base', thicknessMm: 200, color: '#8f7d65' },
  ],
  reinforcementLayerAfter: 'WMM',
  embodiedEmissionsNote: 'Not set',
};

const QUICK_PRESETS = [
  {
    key: 'std',
    label: 'Flexible (Std)',
    trafficMsa: 10,
    after: 'WMM',
    layers: [
      ['BC', 'Bituminous Concrete', 50],
      ['DBM', 'Dense Bituminous Macadam', 75],
      ['WMM', 'Wet Mix Macadam', 200],
      ['GSB', 'Granular Sub-Base', 200],
    ],
  },
  {
    key: 'heavy',
    label: 'Heavy highway',
    trafficMsa: 30,
    after: 'WMM',
    layers: [
      ['BC', 'Bituminous Concrete', 50],
      ['DBM', 'Dense Bituminous Macadam', 130],
      ['WMM', 'Wet Mix Macadam', 250],
      ['GSB', 'Granular Sub-Base', 250],
    ],
  },
  {
    key: 'rural',
    label: 'Rural road',
    trafficMsa: 2,
    after: 'WBM',
    layers: [
      ['PMC', 'Premix Carpet', 20],
      ['WBM', 'Water Bound Macadam', 150],
      ['GSB', 'Granular Sub-Base', 150],
    ],
  },
];

const FALLBACK_STANDARDS = [
  { id: 'IRC_37', name: 'IRC-37' },
  { id: 'AASHTO_PAVEMENT', name: 'AASHTO' },
  { id: 'AUSTROADS', name: 'AUSTROADS' },
  { id: 'RURAL_ROAD', name: 'Rural Road' },
  { id: 'IRC_58', name: 'IRC-58' },
  { id: 'TRL_RN31', name: 'TRL Road Note 31' },
  { id: 'BS_EN_13108', name: 'BS / EN 13108' },
  { id: 'SHELL_SPDM', name: 'Shell SPDM' },
];

export default function QuickDesignPage() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [design, setDesign] = useState(null);
  const [standards, setStandards] = useState([]);
  const [catalogue, setCatalogue] = useState([]);
  const [orgs, setOrgs] = useState([]);
  const [projects, setProjects] = useState([]);
  const [sites, setSites] = useState([]);

  const [name, setName] = useState('Quick Pavement Design');
  const [standardProfileId, setStandardProfileId] = useState('IRC_37');
  const [hierarchy, setHierarchy] = useState({ organizationId: null, projectId: null, siteId: null });
  const [sectionCode, setSectionCode] = useState('PAV-01');
  const [reviewerName, setReviewerName] = useState('');
  const [approverName, setApproverName] = useState('');
  const [inputData, setInputData] = useState(DEFAULT_QUICK_INPUT);
  const [calcResult, setCalcResult] = useState(null);
  const [workflowComment, setWorkflowComment] = useState('');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [viewTab, setViewTab] = useState('2d');

  // Drag reorder state for pavement layers
  const [dragIdx, setDragIdx] = useState(null);
  const [movedLayerId, setMovedLayerId] = useState(null);
  const tbodyRef = useRef(null);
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

  const flash = (type, text) => {
    setMsg({ type, text });
    setTimeout(() => setMsg({ type: '', text: '' }), 4500);
  };

  const hydrate = useCallback((d) => {
    setDesign(d);
    setName(d.name || 'Quick Pavement Design');
    setStandardProfileId(d.standardProfileId || 'IRC_37');
    setHierarchy({ organizationId: d.organizationId || null, projectId: d.projectId || null, siteId: d.siteId || null });
    setSectionCode(d.sectionCode || '');
    setReviewerName(d.reviewerName || '');
    setApproverName(d.approverName || '');
    setInputData(d.inputData || DEFAULT_QUICK_INPUT);
    setCalcResult(d.calculationResult || null);
    setDirty(false);
  }, []);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      getSmartWallStandards().catch(() => ({ pavementStandards: [] })),
      getSmartWallCatalogue('GEOSYNTHETIC_PAVEMENT').catch(() => ({ products: [] })),
      getOrganizations().catch(() => ({ organizations: [] })),
      getProjects().catch(() => ({ projects: [] })),
      getSites().catch(() => ({ sites: [] })),
      id ? getSmartWallDesign(id).catch(() => null) : Promise.resolve(null),
    ])
      .then(([stdRes, catRes, orgRes, projRes, siteRes, designRes]) => {
        if (!mounted) return;
        setStandards(stdRes?.pavementStandards || []);
        setCatalogue(catRes?.products || []);
        setOrgs(orgRes?.organizations || []);
        setProjects(projRes?.projects || []);
        setSites(siteRes?.sites || []);
        if (designRes?.design) hydrate(designRes.design);
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, [id, hydrate]);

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

  const updateInput = (patch) => {
    setDirty(true);
    setInputData((prev) => ({ ...prev, ...patch }));
  };

  const updateSub = (section, patch) => {
    setDirty(true);
    setInputData((prev) => ({
      ...prev,
      [section]: { ...(prev[section] || {}), ...patch },
    }));
  };

  // Continuous live preview matching backend calculatePavement exactly
  const liveCalc = useMemo(() => {
    const layers = inputData.layers || [];
    const totalThicknessMm = layers.reduce((acc, l) => acc + (Number(l.thicknessMm) || 0), 0);
    const msa = Math.max(0.1, Number(inputData.traffic?.designTrafficMsa) || 10);
    const cbr = Math.max(1, Number(inputData.geotechnical?.subgradeCbrPct) || 8);
    const mif = Math.max(1, Number(inputData.geotechnical?.mif) || 10);
    const tempC = Number.isFinite(Number(inputData.materials?.pavementTempC)) ? Number(inputData.materials.pavementTempC) : 35;

    const mifGain = 1 + Math.min(2.5, mif * 0.06);
    const rawUnreinf = Math.min(
      180,
      ((msa * 12.5) / Math.max(1, (totalThicknessMm / 100) * Math.sqrt(cbr))) * (1 + (tempC - 25) * 0.015) * 3.5866,
    );
    const unreinfUtil = Number(Math.min(180, rawUnreinf).toFixed(1));
    const reinfUtil = Number(Math.min(150, rawUnreinf / mifGain).toFixed(1));
    const reductionPct = Number(Math.max(0, unreinfUtil - reinfUtil).toFixed(1));
    const hasInvalidLayer = layers.some((l) => (Number(l.thicknessMm) || 0) <= 0);
    const thickOk = totalThicknessMm >= 300;
    const strainOk = reinfUtil <= 100;
    return {
      totalThicknessMm,
      msa,
      cbr,
      mif,
      tempC,
      mifGain,
      unreinfUtil,
      reinfUtil,
      reductionPct,
      hasInvalidLayer,
      thickOk,
      strainOk,
    };
  }, [inputData]);

  // Drag reorder helpers with smooth FLIP glide
  const getNaturalSlots = () => {
    const tbody = tbodyRef.current;
    if (!tbody) return [];
    const tbodyTop = tbody.getBoundingClientRect().top;
    let cursor = tbodyTop;
    return Array.from(tbody.querySelectorAll('tr[data-qd-id]')).map((el) => {
      const height = el.offsetHeight || 40;
      const slot = { el, id: el.getAttribute('data-qd-id'), top: cursor, height };
      cursor += height;
      return slot;
    });
  };

  const snapshotTops = () => {
    const tbody = tbodyRef.current;
    if (!tbody) return;
    const map = new Map();
    tbody.querySelectorAll('tr[data-qd-id]').forEach((el) => {
      map.set(el.getAttribute('data-qd-id'), el.getBoundingClientRect().top);
    });
    flipPrevTopsRef.current = map;
  };

  const flashMoved = (rowId) => {
    if (!rowId) return;
    if (movedTimerRef.current) clearTimeout(movedTimerRef.current);
    setMovedLayerId(String(rowId));
    movedTimerRef.current = setTimeout(() => {
      setMovedLayerId(null);
      movedTimerRef.current = null;
    }, 700);
  };

  useLayoutEffect(() => {
    const prevTops = flipPrevTopsRef.current;
    if (!prevTops) return;
    flipPrevTopsRef.current = null;
    const slots = getNaturalSlots();
    const activeId = dragIdRef.current !== null ? String(dragIdRef.current) : null;

    slots.forEach(({ el, id: sid, top }) => {
      if (activeId && sid === activeId) {
        const ty = dragPointerYRef.current - dragGrabOffsetRef.current - top;
        el.style.transition = 'none';
        el.style.transform = `translateY(${ty}px)`;
        el.style.position = 'relative';
        el.style.zIndex = '20';
        el.style.backgroundColor = '#f1f5f9';
        el.style.boxShadow = '0 6px 18px rgba(15, 23, 42, 0.12)';
        return;
      }
      const prevTop = prevTops.get(sid);
      if (prevTop == null) return;
      const deltaY = prevTop - el.getBoundingClientRect().top;
      if (Math.abs(deltaY) < 0.5) return;

      el.style.transition = 'none';
      el.style.transform = `translateY(${deltaY}px)`;
      void el.offsetHeight;
      el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'translateY(0px)';

      const clear = () => {
        el.style.transition = '';
        el.style.transform = '';
      };
      const onEnd = (ev) => {
        if (ev.propertyName !== 'transform') return;
        el.removeEventListener('transitionend', onEnd);
        clear();
      };
      el.addEventListener('transitionend', onEnd);
      setTimeout(() => {
        el.removeEventListener('transitionend', onEnd);
        if (dragIdRef.current !== sid) clear();
      }, 280);
    });
  }, [inputData.layers]);

  const moveLayer = (idx, dir) => {
    const layers = inputData.layers || [];
    const target = idx + dir;
    if (target < 0 || target >= layers.length) return;
    snapshotTops();
    flashMoved(layers[idx]?.id ?? idx);
    setDirty(true);
    setInputData((prev) => {
      const next = [...(prev.layers || [])];
      if (target < 0 || target >= next.length) return prev;
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, layers: next };
    });
  };

  const reorderLayer = (fromIdx, toIdx) => {
    if (fromIdx === toIdx) return;
    setDirty(true);
    setInputData((prev) => {
      const next = [...(prev.layers || [])];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, layers: next };
    });
  };

  const startRowDrag = (e, startIdx) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    dragCleanupRef.current?.();
    const startSlots = getNaturalSlots();
    const startSlot = startSlots[startIdx];
    if (!startSlot) return;

    dragIdRef.current = startSlot.id;
    dragIdxRef.current = startIdx;
    dragGrabOffsetRef.current = e.clientY - startSlot.top;
    dragPointerYRef.current = e.clientY;
    setDragIdx(startIdx);

    startSlot.el.style.transition = 'box-shadow 140ms ease, background-color 140ms ease';
    startSlot.el.style.position = 'relative';
    startSlot.el.style.zIndex = '20';
    startSlot.el.style.backgroundColor = '#f1f5f9';
    startSlot.el.style.boxShadow = '0 6px 18px rgba(15, 23, 42, 0.12)';
    startSlot.el.style.willChange = 'transform';

    const onMove = (ev) => {
      const curIdx = dragIdxRef.current;
      const activeId = dragIdRef.current;
      if (curIdx === null || activeId === null) return;
      dragPointerYRef.current = ev.clientY;
      const slots = getNaturalSlots();
      const activeSlot = slots.find((s) => s.id === activeId);
      if (activeSlot) {
        activeSlot.el.style.transition = 'none';
        activeSlot.el.style.transform = `translateY(${ev.clientY - dragGrabOffsetRef.current - activeSlot.top}px)`;
      }
      let targetIdx = slots.length - 1;
      for (let i = 0; i < slots.length; i += 1) {
        if (ev.clientY <= slots[i].top + slots[i].height / 2) {
          targetIdx = i;
          break;
        }
      }
      if (targetIdx !== curIdx) {
        snapshotTops();
        dragIdxRef.current = targetIdx;
        setDragIdx(targetIdx);
        reorderLayer(curIdx, targetIdx);
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      dragCleanupRef.current = null;
    };

    const finish = () => {
      const settledId = dragIdRef.current;
      cleanup();
      dragIdRef.current = null;
      dragIdxRef.current = null;
      setDragIdx(null);
      const el = settledId
        ? tbodyRef.current?.querySelector(`tr[data-qd-id="${CSS.escape(settledId)}"]`)
        : null;
      if (el) {
        el.style.transition = 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), box-shadow 180ms ease, background-color 200ms ease';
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
        }, 210);
      }
      if (settledId) flashMoved(settledId);
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };

  const applyPreset = (preset) => {
    const built = [];
    preset.layers.forEach(([lname, llabel, thick], i) => {
      built.push({
        id: `qd-${Date.now()}-${i}`,
        name: lname,
        label: llabel,
        thicknessMm: thick,
        color: pickUniqueColor(built, lname),
      });
    });
    setDirty(true);
    setInputData((prev) => ({
      ...prev,
      traffic: { ...prev.traffic, designTrafficMsa: preset.trafficMsa },
      layers: built,
      reinforcementLayerAfter: preset.after,
    }));
  };

  const saveOrCreate = async () => {
    setSaving(true);
    try {
      const payload = {
        name,
        designType: 'QUICK_PAVEMENT',
        standardProfileId,
        organizationId: hierarchy.organizationId,
        projectId: hierarchy.projectId,
        siteId: hierarchy.siteId,
        sectionCode,
        reviewerName,
        approverName,
        inputData,
      };
      if (design?.id) {
        const res = await updateSmartWallDesign(design.id, payload);
        hydrate(res.design);
        flash('success', `Saved revision R${res.design.revision}`);
        return res.design;
      }
      const res = await createSmartWallDesign(payload);
      hydrate(res.design);
      navigate(`/smartwall/quick-design/${res.design.id}`, { replace: true });
      flash('success', `Created ${res.design.designCode}`);
      return res.design;
    } catch (err) {
      flash('error', err?.message || 'Save failed');
      return null;
    } finally {
      setSaving(false);
    }
  };

  // Ctrl/Cmd + S shortcut
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (!saving) saveOrCreate();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const handleCalculate = async () => {
    setSaving(true);
    try {
      let current = design;
      if (!current?.id) {
        current = await saveOrCreate();
        if (!current) return;
      }
      const res = await calculateSmartWallDesign(current.id, { inputData, standardProfileId });
      hydrate(res.design);
      flash('success', 'Calculation saved.');
    } catch (err) {
      flash('error', err?.message || 'Calculation failed');
    } finally {
      setSaving(false);
    }
  };

  const handleTransition = async (action) => {
    if (!design?.id) {
      flash('error', 'Save and calculate the design first.');
      return;
    }
    try {
      const res = await transitionSmartWallDesign(design.id, action, workflowComment || `Quick design action: ${action}`);
      hydrate(res.design);
      setWorkflowComment('');
      flash('success', `Status updated to ${res.design.status}`);
    } catch (err) {
      flash('error', err?.message || 'Action failed');
    }
  };

  const updateLayer = (idx, field, val) => {
    setDirty(true);
    setInputData((prev) => {
      const nextLayers = [...(prev.layers || [])];
      nextLayers[idx] = { ...nextLayers[idx], [field]: field === 'thicknessMm' ? Number(val) : val };
      return { ...prev, layers: nextLayers };
    });
  };

  if (loading) {
    return <div className="p-10 text-center text-sm text-[#6b7280]">Loading quick design...</div>;
  }

  const stdList = standards.length ? standards : FALLBACK_STANDARDS;
  const activeStd = stdList.find((s) => s.id === standardProfileId);
  const summary = calcResult?.summary;
  const showUnreinf = dirty || !summary ? liveCalc.unreinfUtil : summary.unreinforcedUtilizationPct;
  const showReinf = dirty || !summary ? liveCalc.reinfUtil : summary.reinforcedUtilizationPct;
  const showBenefit = Number(Math.max(0, showUnreinf - showReinf).toFixed(1));
  const showTotal = dirty || !summary ? liveCalc.totalThicknessMm : summary.totalThicknessMm;

  return (
    <div className="space-y-4 text-sm text-[#111827]">
      {/* Header */}
      <div className="bg-white border border-[#dfe3e8] rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/smartwall/designs')}
            className="p-2 rounded border border-[#cfd5dc] bg-white hover:bg-[#f0f2f5] cursor-pointer"
            title="Back to Designs"
          >
            <ArrowLeft className="w-4 h-4 text-[#374151]" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base text-[#111827]">Quick Design</h1>
              {design && <SmartWallStatusBadge status={design.status} />}
              {dirty && <span className="text-xs text-[#6b7280]">· Unsaved changes</span>}
            </div>
            <p className="text-xs text-[#6b7280]">
              {design ? `${design.designCode} · Revision ${design.revision}` : 'New pavement design'}
              {activeStd ? ` · ${activeStd.name}` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (dirty && !window.confirm('Discard unsaved edits and start a new design?')) return;
              setDesign(null);
              setName('Quick Pavement Design');
              setSectionCode('PAV-01');
              setInputData(DEFAULT_QUICK_INPUT);
              setCalcResult(null);
              setDirty(false);
              navigate('/smartwall/quick-design', { replace: true });
            }}
            className="px-3 py-1.5 text-xs rounded border border-[#cfd5dc] bg-white text-[#374151] hover:bg-[#f0f2f5] cursor-pointer"
          >
            New design
          </button>
          <button
            type="button"
            onClick={saveOrCreate}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded border border-[#cfd5dc] bg-white text-[#111827] hover:bg-[#f0f2f5] cursor-pointer disabled:opacity-60"
            title="Save draft (Ctrl/Cmd + S)"
          >
            <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save draft'}
          </button>
          <button
            type="button"
            onClick={handleCalculate}
            disabled={saving}
            className="px-3.5 py-1.5 text-xs rounded bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer disabled:opacity-60"
          >
            Calculate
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
                  sectionCode,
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
              className="px-3 py-1.5 text-xs rounded border border-[#cfd5dc] bg-white text-[#374151] hover:bg-[#f0f2f5] cursor-pointer"
            >
              Export PDF
            </button>
          )}
        </div>
      </div>

      {msg.text && (
        <div className={`px-3.5 py-2 rounded text-xs border ${msg.type === 'error' ? 'bg-[#f9f1f1] border-[#dfc5c5] text-[#7f2b2b]' : 'bg-[#f0f6f2] border-[#c6d8ce] text-[#22543d]'}`}>
          {msg.text}
        </div>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left Inputs Column */}
        <div className="xl:col-span-5 space-y-4">
          {/* Card 1: Design standard & project */}
          <div className="border border-[#dfe3e8] rounded-md bg-white overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f7f8fa] border-b border-[#e5e7eb] flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[#111827]">
                <span>Standard and project</span>
                <InfoTip
                  title={activeStd?.name || 'Pavement standard'}
                  text={activeStd?.note || 'Each pavement standard profile is strictly separated from Structure Design (IS 18591:2024). Verify against the licensed publication.'}
                />
              </span>
              <span className="text-xs text-[#6b7280]">{activeStd?.name || standardProfileId}</span>
            </div>
            <div className="p-3.5 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {stdList.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => { setDirty(true); setStandardProfileId(s.id); }}
                    className={`px-2 py-1.5 rounded text-xs border cursor-pointer truncate ${standardProfileId === s.id ? 'bg-[#334155] text-white border-[#334155]' : 'bg-white text-[#374151] border-[#cfd5dc] hover:bg-[#f0f2f5]'}`}
                    title={s.fullTitle || s.name}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs text-[#6b7280] mb-1">Design name</label>
                  <input
                    value={name}
                    onChange={(e) => { setDirty(true); setName(e.target.value); }}
                    className="w-full px-2.5 py-1.5 text-sm rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6b7280] mb-1">Section</label>
                  <input
                    value={sectionCode}
                    onChange={(e) => { setDirty(true); setSectionCode(e.target.value); }}
                    className="w-full px-2.5 py-1.5 text-sm rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
              </div>
              <HierarchySelector
                organizations={orgs}
                projects={projects}
                sites={sites}
                organizationId={hierarchy.organizationId}
                projectId={hierarchy.projectId}
                siteId={hierarchy.siteId}
                onChange={(next) => { setDirty(true); setHierarchy(next); }}
                compact
              />
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-[#6b7280] mb-1">Reviewer</label>
                  <input
                    value={reviewerName}
                    onChange={(e) => { setDirty(true); setReviewerName(e.target.value); }}
                    placeholder="Engineer name"
                    className="w-full px-2.5 py-1.5 text-sm rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6b7280] mb-1">Approver</label>
                  <input
                    value={approverName}
                    onChange={(e) => { setDirty(true); setApproverName(e.target.value); }}
                    placeholder="Approver name"
                    className="w-full px-2.5 py-1.5 text-sm rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Traffic & geotechnical */}
          <div className="border border-[#dfe3e8] rounded-md bg-white overflow-hidden">
            <div className="px-4 py-2 bg-[#f7f8fa] border-b border-[#e5e7eb] flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[#111827]">
                <span>Traffic and geotechnical</span>
                <InfoTip text="Capture cumulative design traffic (msa), subgrade soaked CBR, geosynthetic product, and Modulus Improvement Factor (MIF)." />
              </span>
              <select
                value={inputData.geotechnical?.source || 'DEFAULT'}
                onChange={(e) => updateSub('geotechnical', { source: e.target.value })}
                className="px-2 py-0.5 text-xs rounded border border-[#cfd5dc] bg-white text-[#374151] focus:outline-none focus:border-[#4b5563]"
              >
                <option value="DEFAULT">Source: Default</option>
                <option value="LAB_TEST">Source: Lab CBR</option>
                <option value="SITE_INVESTIGATION">Source: Site study</option>
                <option value="CERTIFIED">Source: Certified</option>
              </select>
            </div>
            <div className="p-3.5 space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="inline-flex items-center gap-1 text-xs text-[#6b7280] mb-1">
                    <span>Traffic (msa)</span>
                    <InfoTip text="Cumulative standard axles over the design period (million standard axles)." />
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={inputData.traffic.designTrafficMsa}
                    onChange={(e) => updateSub('traffic', { designTrafficMsa: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 text-sm text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
                <div>
                  <label className="inline-flex items-center gap-1 text-xs text-[#6b7280] mb-1">
                    <span>Period (yr)</span>
                    <InfoTip text="Pavement design service life in years." />
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    value={inputData.traffic.designPeriodYears ?? 15}
                    onChange={(e) => updateSub('traffic', { designPeriodYears: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 text-sm text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
                <div>
                  <label className="inline-flex items-center gap-1 text-xs text-[#6b7280] mb-1">
                    <span>Growth (%)</span>
                    <InfoTip text="Annual traffic growth rate assumption (%)." />
                  </label>
                  <input
                    type="number"
                    step="0.25"
                    min="0"
                    value={inputData.traffic.growthRatePct ?? 5}
                    onChange={(e) => updateSub('traffic', { growthRatePct: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 text-sm text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="inline-flex items-center gap-1 text-xs text-[#6b7280] mb-1">
                    <span>CBR (%)</span>
                    <InfoTip text="In-situ soaked subgrade California Bearing Ratio (%)." />
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={inputData.geotechnical.subgradeCbrPct}
                    onChange={(e) => updateSub('geotechnical', { subgradeCbrPct: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 text-sm text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
                <div>
                  <label className="inline-flex items-center gap-1 text-xs text-[#6b7280] mb-1">
                    <span>MIF</span>
                    <InfoTip text="Modulus Improvement Factor supplied with product-specific plate load or trafficking test evidence." />
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={inputData.geotechnical.mif}
                    onChange={(e) => updateSub('geotechnical', { mif: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 text-sm text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs text-[#6b7280] mb-1">Geosynthetic</label>
                  <select
                    value={inputData.geotechnical.geosyntheticType}
                    onChange={(e) => updateSub('geotechnical', { geosyntheticType: e.target.value })}
                    className="w-full px-2 py-1.5 text-sm rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  >
                    {catalogue.length > 0 ? catalogue.map((p) => (
                      <option key={p.productCode} value={p.productCode}>{p.productCode}</option>
                    )) : (
                      <>
                        <option value="TW1RX">TW1RX</option>
                        <option value="TW2RX">TW2RX</option>
                      </>
                    )}
                  </select>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#eef0f3]">
                <label className="inline-flex items-center gap-1 text-xs text-[#4b5563]">
                  <span>Place reinforcement below</span>
                  <InfoTip text="Interface where the geosynthetic stabilization layer sits in both 2D and 3D cross-sections." />
                </label>
                <select
                  value={inputData.reinforcementLayerAfter}
                  onChange={(e) => updateInput({ reinforcementLayerAfter: e.target.value })}
                  className="px-2.5 py-1 text-xs rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                >
                  {(inputData.layers || []).map((l) => <option key={l.id || l.name} value={l.name}>{l.name}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Card 3: Materials & environment */}
          <div className="border border-[#dfe3e8] rounded-md bg-white overflow-hidden">
            <div className="px-4 py-2 bg-[#f7f8fa] border-b border-[#e5e7eb] flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[#111827]">
                <span>Materials and environment</span>
                <InfoTip text="Bituminous mix properties and design pavement temperature used in strain proxy calculations." />
              </span>
              <select
                value={inputData.materials?.source || 'DEFAULT'}
                onChange={(e) => updateSub('materials', { source: e.target.value })}
                className="px-2 py-0.5 text-xs rounded border border-[#cfd5dc] bg-white text-[#374151] focus:outline-none focus:border-[#4b5563]"
              >
                <option value="DEFAULT">Source: Default</option>
                <option value="LAB_TEST">Source: Mix lab test</option>
                <option value="SITE_INVESTIGATION">Source: Project spec</option>
              </select>
            </div>
            <div className="p-3.5 space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div>
                  <label className="block text-xs text-[#6b7280] mb-1">Binder</label>
                  <input
                    value={inputData.materials.binderGrade}
                    onChange={(e) => updateSub('materials', { binderGrade: e.target.value })}
                    className="w-full px-2.5 py-1.5 text-sm rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6b7280] mb-1">Temp (°C)</label>
                  <input
                    type="number"
                    value={inputData.materials.pavementTempC}
                    onChange={(e) => updateSub('materials', { pavementTempC: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 text-sm text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6b7280] mb-1">Air void (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={inputData.materials.airVoidPct}
                    onChange={(e) => updateSub('materials', { airVoidPct: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 text-sm text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[#6b7280] mb-1">Bitumen (%)</label>
                  <input
                    type="number"
                    step="0.1"
                    value={inputData.materials.bitumenContentPct}
                    onChange={(e) => updateSub('materials', { bitumenContentPct: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 text-sm text-right rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#eef0f3]">
                <label className="inline-flex items-center gap-1 text-xs text-[#6b7280]">
                  <span>Embodied emissions</span>
                  <InfoTip text="Optional carbon footprint reference note (e.g. kg CO₂e/m²)." />
                </label>
                <input
                  value={inputData.embodiedEmissionsNote || ''}
                  onChange={(e) => updateInput({ embodiedEmissionsNote: e.target.value })}
                  placeholder="Not set"
                  className="w-40 px-2 py-1 text-xs rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                />
              </div>
            </div>
          </div>

          {/* Card 4: Pavement layer stack (presets, distinct colors, drag & Up/Down) */}
          <div className="border border-[#dfe3e8] rounded-md bg-white overflow-hidden">
            <div className="px-4 py-2 bg-[#f7f8fa] border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[#111827]">
                <span>Layer thickness ({liveCalc.totalThicknessMm} mm)</span>
                <InfoTip text="Hold the grip handle or click Up / Down to reorder layers. Each layer keeps its own distinct color." />
              </span>
              <button
                type="button"
                onClick={() => {
                  const existing = inputData.layers || [];
                  const color = pickUniqueColor(existing, 'SUBBASE');
                  updateInput({
                    layers: [...existing, { id: `qd-${Date.now()}`, name: 'SUBBASE', label: 'Sub-base layer', thicknessMm: 100, color }],
                  });
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded border border-[#cfd5dc] bg-white hover:bg-[#f0f2f5] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add layer
              </button>
            </div>

            {/* Quick presets bar */}
            <div className="px-3.5 py-2 border-b border-[#eef0f3] bg-[#fcfcfd] flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-[#6b7280] mr-1">Presets:</span>
              {QUICK_PRESETS.map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => applyPreset(p)}
                  className="px-2 py-0.5 rounded border border-[#dfe3e8] bg-white hover:bg-[#f0f2f5] text-[#374151] cursor-pointer"
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className={`w-full text-xs text-left border-collapse ${dragIdx !== null ? 'select-none' : ''}`}>
                <thead className="bg-[#f7f8fa] text-[#4b5563]">
                  <tr>
                    <th className="px-2 py-1.5 font-normal border-b border-[#e5e7eb] w-24">Move</th>
                    <th className="px-2 py-1.5 font-normal border-b border-[#e5e7eb]">Layer</th>
                    <th className="px-2 py-1.5 font-normal border-b border-[#e5e7eb] text-right">mm</th>
                    <th className="px-2 py-1.5 font-normal border-b border-[#e5e7eb] text-right w-14">Edit</th>
                  </tr>
                </thead>
                <tbody ref={tbodyRef} className="divide-y divide-[#eef0f3]">
                  {(inputData.layers || []).map((l, idx) => {
                    const rowKey = String(l.id ?? idx);
                    const isDragging = dragIdx === idx;
                    const isMoved = !isDragging && movedLayerId === rowKey;
                    const badT = (Number(l.thicknessMm) || 0) <= 0;
                    const pct = liveCalc.totalThicknessMm > 0 ? Math.round(((Number(l.thicknessMm) || 0) / liveCalc.totalThicknessMm) * 100) : 0;
                    return (
                      <tr
                        key={rowKey}
                        data-qd-id={rowKey}
                        className={`transition-colors duration-500 ${isDragging || isMoved ? 'bg-[#eef1f5]' : badT ? 'bg-[#fef2f2]' : 'bg-white'}`}
                      >
                        <td className="px-2 py-1.5 whitespace-nowrap">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              onPointerDown={(e) => startRowDrag(e, idx)}
                              title="Hold and drag to reorder"
                              className="p-0.5 text-[#6b7280] hover:text-[#111827] cursor-grab active:cursor-grabbing touch-none"
                            >
                              <GripVertical className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveLayer(idx, -1)}
                              className="p-0.5 rounded border border-[#e5e7eb] hover:bg-[#f0f2f5] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === inputData.layers.length - 1}
                              onClick={() => moveLayer(idx, 1)}
                              className="p-0.5 rounded border border-[#e5e7eb] hover:bg-[#f0f2f5] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="px-2 py-1.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              value={l.color || '#64748b'}
                              onChange={(e) => updateLayer(idx, 'color', e.target.value)}
                              className="w-4 h-4 p-0 border border-[#cfd5dc] rounded cursor-pointer bg-white shrink-0"
                            />
                            <input
                              value={l.name}
                              onChange={(e) => updateLayer(idx, 'name', e.target.value)}
                              className="w-16 px-1.5 py-1 rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                            />
                            <input
                              value={l.label || ''}
                              onChange={(e) => updateLayer(idx, 'label', e.target.value)}
                              placeholder="Desc"
                              className="flex-1 min-w-[70px] px-1.5 py-1 rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
                            />
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-right whitespace-nowrap">
                          <div className="inline-flex flex-col items-end">
                            <input
                              type="number"
                              min="1"
                              value={l.thicknessMm}
                              onChange={(e) => updateLayer(idx, 'thicknessMm', e.target.value)}
                              className={`w-16 px-1.5 py-1 text-right rounded border bg-white focus:outline-none focus:border-[#4b5563] ${badT ? 'border-[#dc2626]' : 'border-[#cfd5dc]'}`}
                            />
                            <span className="text-[10px] text-[#9ca3af]">{pct}%</span>
                          </div>
                        </td>
                        <td className="px-2 py-1.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-0.5">
                            <button
                              type="button"
                              title="Duplicate layer"
                              onClick={() => {
                                const next = [...(inputData.layers || [])];
                                const dupColor = pickUniqueColor(next, l.name);
                                next.splice(idx + 1, 0, { ...l, id: `qd-${Date.now()}`, color: dupColor });
                                updateInput({ layers: next });
                              }}
                              className="p-1 text-[#6b7280] hover:text-[#111827] cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Remove layer"
                              onClick={() => updateInput({ layers: inputData.layers.filter((_, i) => i !== idx) })}
                              className="p-1 text-[#6b7280] hover:text-[#b91c1c] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Right Sticky Output Column */}
        <div className="xl:col-span-7 xl:sticky xl:top-4 space-y-4">
          {/* Summary KPI Strip (plain framed cards with MathTips) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-[#dfe3e8] rounded-md px-3.5 py-3">
              <div className="flex items-center justify-between text-xs text-[#6b7280]">
                <span>Total thickness</span>
                <MathTip
                  title="Total thickness"
                  formula="T_total = Σ t_i"
                  substitution={(inputData.layers || []).map((l) => l.thicknessMm).join(' + ')}
                  result={`${showTotal} mm`}
                />
              </div>
              <div className="text-lg text-[#111827] mt-1">{showTotal} mm</div>
              <div className="text-[11px] text-[#6b7280]">{showTotal >= 300 ? '≥ 300 mm min' : 'Below 300 mm min'}</div>
            </div>

            <div className="bg-white border border-[#dfe3e8] rounded-md px-3.5 py-3">
              <div className="flex items-center justify-between text-xs text-[#6b7280]">
                <span>Reinforced strain</span>
                <MathTip
                  title="Reinforced strain utilisation"
                  formula="U_reinf = U_unreinf / (1 + min(2.5, MIF × 0.06))"
                  substitution={`${showUnreinf}% / ${liveCalc.mifGain.toFixed(2)}`}
                  result={`${showReinf}%`}
                  note="Draft continuous proxy — verify against licensed standard."
                />
              </div>
              <div className="text-lg text-[#111827] mt-1">{showReinf}%</div>
              <div className="text-[11px] text-[#6b7280]">{showReinf <= 100 ? 'Within 100% limit' : 'Exceeds 100% limit'}</div>
            </div>

            <div className="bg-white border border-[#dfe3e8] rounded-md px-3.5 py-3">
              <div className="flex items-center justify-between text-xs text-[#6b7280]">
                <span>Unreinforced base</span>
                <MathTip
                  title="Unreinforced strain proxy"
                  formula="U = (msa × 12.5) / ((T/100) × √CBR) × (1 + (Temp−25)×0.015) × 3.5866"
                  substitution={`msa=${liveCalc.msa}, T=${liveCalc.totalThicknessMm}, CBR=${liveCalc.cbr}, Temp=${liveCalc.tempC}°C`}
                  result={`${showUnreinf}%`}
                />
              </div>
              <div className="text-lg text-[#111827] mt-1">{showUnreinf}%</div>
              <div className="text-[11px] text-[#6b7280]">Reduction: −{showBenefit}%</div>
            </div>

            <div className="bg-white border border-[#dfe3e8] rounded-md px-3.5 py-3">
              <div className="flex items-center justify-between text-xs text-[#6b7280]">
                <span>Design traffic</span>
                <InfoTip text={dirty || !summary ? 'Live preview values shown. Click Calculate to save an official server calculation run.' : 'Matches last saved server calculation run.'} />
              </div>
              <div className="text-lg text-[#111827] mt-1">{liveCalc.msa} msa</div>
              <div className="text-[11px] text-[#6b7280]">{dirty || !summary ? 'Live preview' : 'Saved run'}</div>
            </div>
          </div>

          {/* 2D / 3D / Table Viewer Card */}
          <div className="bg-white border border-[#dfe3e8] rounded-md overflow-hidden">
            <div className="px-4 py-2.5 bg-[#f7f8fa] border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex border border-[#cfd5dc] rounded overflow-hidden bg-white text-xs">
                {[
                  { key: '2d', label: '2D compare' },
                  { key: '3d', label: '3D view' },
                  { key: 'table', label: 'Table & checks' },
                ].map((t, i) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setViewTab(t.key)}
                    className={`px-3 py-1 cursor-pointer ${i > 0 ? 'border-l border-[#cfd5dc]' : ''} ${viewTab === t.key ? 'bg-[#334155] text-white' : 'text-[#4b5563] hover:bg-[#f0f2f5]'}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2.5">
                {design?.id && (
                  <button
                    type="button"
                    onClick={() => navigate(`/smartwall/quick-design/${design.id}/3d?tab=${viewTab}`)}
                    className="text-xs underline text-[#374151] hover:text-[#111827] cursor-pointer"
                  >
                    Full view
                  </button>
                )}
                {calcResult && <SmartWallStatusBadge status={calcResult.overallStatus} labelOverride={calcResult.overallLabel} />}
              </div>
            </div>

            <div className="p-4">
              {viewTab === '2d' && (
                <PavementCrossSectionSvg
                  layers={inputData.layers}
                  totalThicknessMm={showTotal}
                  reinforcementAfter={inputData.reinforcementLayerAfter}
                  geosynthetic={inputData.geotechnical.geosyntheticType}
                  unreinforcedUtil={showUnreinf}
                  reinforcedUtil={showReinf}
                  inputData={inputData}
                  calculationResult={calcResult}
                />
              )}

              {viewTab === '3d' && (
                <SmartWall3DViewer
                  designType="QUICK_PAVEMENT"
                  inputData={inputData}
                  calculationResult={calcResult}
                  heightClass="h-[460px]"
                  title="Flexible pavement 3D view"
                  exportFileName={`${design?.designCode || name}_${standardProfileId}`}
                />
              )}

              {viewTab === 'table' && (
                <SmartWallDataTable
                  designType="QUICK_PAVEMENT"
                  inputData={inputData}
                  calculationResult={calcResult}
                />
              )}
            </div>
          </div>

          {/* Workflow Actions Card */}
          <div className="bg-white border border-[#dfe3e8] rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <input
              value={workflowComment}
              onChange={(e) => setWorkflowComment(e.target.value)}
              placeholder="Review / approval comment (optional)"
              className="flex-1 min-w-[200px] px-2.5 py-1.5 text-xs rounded border border-[#cfd5dc] bg-white focus:outline-none focus:border-[#4b5563]"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleTransition('SUBMIT')}
                className="px-3 py-1.5 text-xs rounded border border-[#cfd5dc] bg-white text-[#111827] hover:bg-[#f0f2f5] cursor-pointer"
              >
                Submit for review
              </button>
              <button
                type="button"
                onClick={() => handleTransition('APPROVE')}
                className="px-3 py-1.5 text-xs rounded bg-[#22543d] text-white hover:bg-[#1a402e] cursor-pointer"
              >
                Approve
              </button>
              <button
                type="button"
                onClick={() => handleTransition('REJECT')}
                className="px-3 py-1.5 text-xs rounded border border-[#dfc5c5] bg-white text-[#7f2b2b] hover:bg-[#f9f1f1] cursor-pointer"
              >
                Reject
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
