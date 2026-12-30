import React, { useState, useEffect, useMemo } from 'react';
import {
  CheckCircle2, Circle, Cpu, MapPin, Search, ShieldCheck,
  CheckCheck, RotateCcw, Save, Loader2, Radio, Activity
} from 'lucide-react';
import { useInstrumentation } from '../../context/InstrumentationContext';
import {
  InstrumentIcon,
  InstrumentationHeader,
  InstrumentationFooterNav,
} from '../../components/InstrumentationShared';

const FRIENDLY_CHECKS = {
  connectivity: {
    title: 'Sensor Connected to Datalogger',
    hint: 'Confirm this sensor is wired to its datalogger box and online.',
  },
  raw_reading: {
    title: 'Hardware Signal Received',
    hint: 'Check that the sensor is sending a valid raw signal (e.g. Hz, mV/V, or mA).',
  },
  eng_reading: {
    title: 'Live Reading Looks Normal',
    hint: 'Verify the measured reading is stable and within normal site limits.',
  },
  baseline: {
    title: 'Starting Zero / Baseline Set',
    hint: 'Make sure the zero reference and calibration unit are saved properly.',
  },
  verified: {
    title: 'Field Location & Installation Checked',
    hint: 'Confirm physical placement, site zone, and coordinates are accurate.',
  },
};

function getCheckDetails(item, activeInst, activeCal, activeInstall) {
  const friendly = FRIENDLY_CHECKS[item.id] || {
    title: item.test,
    hint: 'Verify this item before activating the sensor.',
  };

  let liveBadge = item.sampleResult || '';
  if (activeInst) {
    if (item.id === 'connectivity') {
      liveBadge =
        activeInst.associatedDevice && activeInst.associatedDevice !== 'Unassigned'
          ? `Linked to ${activeInst.associatedDevice}`
          : 'No datalogger linked';
    } else if (item.id === 'raw_reading') {
      liveBadge =
        activeInst.lastRawValue !== null && activeInst.lastRawValue !== undefined
          ? `${activeInst.lastRawValue} ${activeInst.lastRawUnit || activeCal?.rawUnit || ''}`.trim()
          : activeCal?.rawUnit
          ? `Raw unit: ${activeCal.rawUnit}`
          : 'Waiting for signal';
    } else if (item.id === 'eng_reading') {
      const unit = activeInst.lastUnit || activeInst.thresholds?.unit || activeCal?.engineeringUnit || '';
      liveBadge =
        activeInst.lastValue !== null && activeInst.lastValue !== undefined
          ? `${activeInst.lastValue} ${unit}`.trim()
          : activeInst.thresholds?.warning !== undefined
          ? `Limit < ${activeInst.thresholds.warning} ${unit}`.trim()
          : 'Pending reading';
    } else if (item.id === 'baseline') {
      liveBadge = activeCal
        ? `Zero: ${activeCal.zeroReading ?? '0.0'} ${activeCal.rawUnit || ''}`.trim()
        : 'Default baseline';
    } else if (item.id === 'verified') {
      if (activeInstall?.siteZone) {
        liveBadge = activeInstall.siteZone;
      } else if (activeInst.latitude && activeInst.longitude) {
        liveBadge = `${Number(activeInst.latitude).toFixed(4)}, ${Number(activeInst.longitude).toFixed(4)}`;
      } else {
        liveBadge = 'Check site location';
      }
    }
  }

  return { ...friendly, liveBadge };
}

export default function TestingCommissioningPage() {
  const {
    devices,
    dataloggers,
    instruments,
    channels,
    calibrations,
    installations,
    setSelectedDatalogger,
    setSelectedInstrument: setSelectedId,
    refreshInstrumentation,
    getChecklistForInstrument,
    toggleCommissioningCheck,
    setAllCommissioningChecks,
    saveCommissioning,
  } = useInstrumentation();

  useEffect(() => {
    refreshInstrumentation();
  }, [refreshInstrumentation]);

  const [localDevice, setLocalDevice] = useState('');
  const [localInstId, setLocalInstId] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveBanner, setSaveBanner] = useState(null);

  const deviceOptions = useMemo(() => {
    const map = new Map();
    const addDev = (d) => {
      if (!d) return;
      const code = d.deviceCode || String(d.id);
      if (!code || map.has(code.toUpperCase())) return;
      map.set(code.toUpperCase(), d);
    };
    dataloggers.forEach(addDev);
    instruments.forEach((inst) => {
      const assoc = String(inst.associatedDevice || '').trim();
      if (!assoc || assoc === 'Unassigned') return;
      const match = devices.find(
        (d) =>
          String(d.deviceCode || '').toUpperCase() === assoc.toUpperCase() ||
          String(d.id || '').toUpperCase() === assoc.toUpperCase()
      );
      if (match) {
        addDev(match);
      } else if (!map.has(assoc.toUpperCase())) {
        map.set(assoc.toUpperCase(), { id: assoc, deviceCode: assoc, name: assoc, category: 'Device' });
      }
    });
    return Array.from(map.values());
  }, [dataloggers, devices, instruments]);

  const selectedDeviceObj = useMemo(() => {
    if (!localDevice) return null;
    const targetUpper = String(localDevice).toUpperCase();
    return (
      deviceOptions.find(
        (d) =>
          String(d.deviceCode || '').toUpperCase() === targetUpper ||
          String(d.id || '').toUpperCase() === targetUpper
      ) || null
    );
  }, [deviceOptions, localDevice]);

  const deviceKeys = useMemo(() => {
    const keys = new Set();
    if (localDevice) keys.add(String(localDevice).toUpperCase());
    if (selectedDeviceObj?.deviceCode) keys.add(String(selectedDeviceObj.deviceCode).toUpperCase());
    if (selectedDeviceObj?.id !== undefined && selectedDeviceObj?.id !== null) {
      keys.add(String(selectedDeviceObj.id).toUpperCase());
    }
    return keys;
  }, [localDevice, selectedDeviceObj]);

  const channelByInstrumentUpper = useMemo(() => {
    const map = new Map();
    if (!localDevice) return map;
    channels.forEach((ch) => {
      if (ch?.instrumentId && ch.instrumentId !== 'Unassigned') {
        map.set(String(ch.instrumentId).toUpperCase(), ch.channel);
      }
    });
    return map;
  }, [localDevice, channels]);

  const deviceInstruments = useMemo(() => {
    if (!localDevice) return [];
    return instruments.filter((inst) => {
      const assocUpper = String(inst.associatedDevice || '').toUpperCase();
      const idUpper = String(inst.id ?? '').toUpperCase();
      const codeUpper = String(inst.instrumentCode ?? '').toUpperCase();
      return (
        deviceKeys.has(assocUpper) ||
        channelByInstrumentUpper.has(idUpper) ||
        (codeUpper && channelByInstrumentUpper.has(codeUpper))
      );
    });
  }, [instruments, localDevice, deviceKeys, channelByInstrumentUpper]);

  const handleDeviceChange = (val) => {
    setLocalDevice(val);
    setLocalInstId('');
    setSelectedId('');
    setSaveBanner(null);
    if (val) {
      setSelectedDatalogger(val);
    }
  };

  const handleSelectSensor = (instId) => {
    setLocalInstId(instId);
    setSelectedId(instId);
    setSaveBanner(null);
  };

  useEffect(() => {
    if (!localInstId) return;
    const stillValid = deviceInstruments.some(
      (i) =>
        String(i.id) === String(localInstId) ||
        (i.instrumentCode && String(i.instrumentCode) === String(localInstId))
    );
    if (!stillValid) {
      setLocalInstId('');
      setSelectedId('');
    }
  }, [deviceInstruments, localInstId, setSelectedId]);

  const activeInst = useMemo(() => {
    if (!localInstId) return null;
    return (
      deviceInstruments.find(
        (i) =>
          String(i.id) === String(localInstId) ||
          (i.instrumentCode && String(i.instrumentCode) === String(localInstId))
      ) || null
    );
  }, [deviceInstruments, localInstId]);
  const activeId = activeInst?.id || '';

  const activeCal = activeInst
    ? (calibrations[activeInst.id] || (activeInst.instrumentCode ? calibrations[activeInst.instrumentCode] : null))
    : null;
  const activeInstall = activeInst
    ? (installations[activeInst.id] || (activeInst.instrumentCode ? installations[activeInst.instrumentCode] : null))
    : null;

  const checklist = getChecklistForInstrument(activeId);
  const confirmedCount = checklist.filter(c => c.confirmed).length;
  const totalChecks = checklist.length || 5;
  const isAllConfirmed = totalChecks > 0 && confirmedCount === totalChecks;
  const progressPct = Math.round((confirmedCount / totalChecks) * 100);

  const summaryScope = localDevice ? deviceInstruments : instruments;
  const commissionedTotal = useMemo(
    () =>
      summaryScope.filter(inst => {
        const list = getChecklistForInstrument(inst.id);
        return list.length > 0 && list.every(c => c.confirmed);
      }).length,
    [summaryScope, getChecklistForInstrument]
  );

  const filteredInstruments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return deviceInstruments;
    return deviceInstruments.filter(
      inst =>
        String(inst.id).toLowerCase().includes(q) ||
        String(inst.instrumentCode || '').toLowerCase().includes(q) ||
        String(inst.type || '').toLowerCase().includes(q) ||
        String(inst.associatedDevice || '').toLowerCase().includes(q)
    );
  }, [deviceInstruments, searchQuery]);

  const projectContext = localDevice
    ? `Device: ${localDevice} · ${deviceInstruments.length} sensor(s)`
    : `${deviceOptions.length} device(s) · Select a device`;

  const handleSave = async () => {
    if (!activeId) return;
    setSaving(true);
    setSaveBanner(null);
    try {
      const res = await saveCommissioning(activeId);
      setSaveBanner({
        type: 'success',
        text: isAllConfirmed
          ? `${activeId} verified (${confirmedCount}/${totalChecks}) and activated.`
          : res?.message || `Progress saved for ${activeId} (${confirmedCount}/${totalChecks} checked).`,
      });
    } catch (err) {
      setSaveBanner({
        type: 'error',
        text: err?.message || 'Could not save verification status.',
      });
    } finally {
      setSaving(false);
      setTimeout(() => setSaveBanner(null), 4000);
    }
  };

  return (
    <div className="space-y-4 font-sans">
      <InstrumentationHeader
        breadcrumb="Instrumentation / Testing & Commissioning"
        title="Testing & Commissioning"
        subtitle="Verify each sensor step by step so it is ready for live monitoring and reports."
        projectContext={projectContext}
      />

      {/* Simple Top Overview Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 flex items-center justify-between shadow-2xs">
          <div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Total Sensors</div>
            <div className="text-xl font-bold text-slate-900 dark:text-slate-100 tabular-nums mt-0.5">
              {summaryScope.length}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 flex items-center justify-center text-blue-600 dark:text-blue-400">
            <Radio className="w-4.5 h-4.5" />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 flex items-center justify-between shadow-2xs">
          <div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Ready &amp; Active</div>
            <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
              {commissionedTotal}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
            <ShieldCheck className="w-4.5 h-4.5" />
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 flex items-center justify-between shadow-2xs">
          <div>
            <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Needs Verification</div>
            <div className="text-xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5">
              {Math.max(0, summaryScope.length - commissionedTotal)}
            </div>
          </div>
          <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-400">
            <Activity className="w-4.5 h-4.5" />
          </div>
        </div>
      </div>

      {/* Natural Left-to-Right Flow: Step 1 Pick Sensor -> Step 2 Verify 5 Simple Checks */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Step 1: Pick a Device & Sensor */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xs overflow-hidden flex flex-col">
          <div className="px-4 py-3.5 border-b border-slate-100 dark:border-slate-700/70 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Pick Device &amp; Sensor
                </h2>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                {deviceInstruments.length}
              </span>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block">
                Device / Datalogger
              </label>
              <select
                value={localDevice}
                onChange={(e) => handleDeviceChange(e.target.value)}
                className="w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900/60 text-xs font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-500"
              >
                <option value="">-- Select Device / Datalogger --</option>
                {deviceOptions.map((d) => {
                  const code = d.deviceCode || String(d.id);
                  return (
                    <option key={code} value={code}>
                      {code}{d.name && d.name !== code ? ` — ${d.name}` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                disabled={!localDevice}
                placeholder={localDevice ? 'Search sensor ID or type...' : 'Select a device first...'}
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-200 dark:border-slate-600 bg-slate-50/80 dark:bg-slate-900/50 text-xs font-medium text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-blue-500 disabled:opacity-60"
              />
            </div>
          </div>

          <div className="relative flex-1 min-h-[260px]">
            <div className="lg:absolute lg:inset-0 max-h-[380px] lg:max-h-none overflow-y-auto p-3 space-y-2">
            {!localDevice ? (
              <div className="py-10 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
                Select a device / datalogger above to view its sensors.
              </div>
            ) : filteredInstruments.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 dark:text-slate-500">
                {deviceInstruments.length === 0 ? `No sensors linked to ${localDevice}.` : 'No matching sensors found.'}
              </div>
            ) : (
              filteredInstruments.map(inst => {
                const isSelected = String(inst.id) === String(activeId);
                const instChecks = getChecklistForInstrument(inst.id);
                const instDone = instChecks.filter(c => c.confirmed).length;
                const instTotal = instChecks.length || 5;
                const instReady = instTotal > 0 && instDone === instTotal;
                const chLabel =
                  channelByInstrumentUpper.get(String(inst.id).toUpperCase()) ||
                  (inst.instrumentCode ? channelByInstrumentUpper.get(String(inst.instrumentCode).toUpperCase()) : '');
                const code = inst.instrumentCode || inst.id;
                const liveStr =
                  inst.lastValue !== null && inst.lastValue !== undefined
                    ? `${inst.lastValue} ${inst.lastUnit || inst.thresholds?.unit || ''}`.trim()
                    : null;

                return (
                  <button
                    key={inst.id}
                    type="button"
                    onClick={() => handleSelectSensor(inst.id)}
                    className={`w-full flex items-center justify-between gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-400 dark:border-blue-600 ring-1 ring-blue-500/20 shadow-2xs'
                        : 'bg-white dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 hover:border-slate-300 hover:bg-slate-50/70 dark:hover:bg-slate-700/40'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <InstrumentIcon type={inst.type} size="sm" />
                      <div className="min-w-0">
                        <div className={`text-xs font-bold truncate ${
                          isSelected ? 'text-blue-700 dark:text-blue-300' : 'text-slate-900 dark:text-slate-100'
                        }`}>
                          {chLabel ? `${chLabel} · ` : ''}{code}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {inst.type}{liveStr ? ` • ${liveStr}` : ''}
                        </div>
                      </div>
                    </div>

                    <span className={`shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${
                      instReady
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                        : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
                    }`}>
                      {instReady ? 'Ready' : `${instDone}/${instTotal}`}
                    </span>
                  </button>
                );
              })
            )}
            </div>
          </div>
        </div>

        {/* Step 2: 5-Point Verification Checklist */}
        <div className="lg:col-span-8 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 shadow-xs overflow-hidden flex flex-col">
          {!activeInst ? (
            <div className="p-12 text-center text-sm text-slate-400 dark:text-slate-500">
              {!localDevice
                ? 'Select a device / datalogger and pick a sensor from the left to complete verification.'
                : deviceInstruments.length === 0
                ? `No sensors linked to ${localDevice}. Link sensors in Channel Mapping first.`
                : 'Pick a sensor from the left list to complete verification.'}
            </div>
          ) : (
            <div className="p-5 sm:p-6 space-y-5">
              {/* Selected Sensor Header */}
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-700/70">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  {activeInst && <InstrumentIcon type={activeInst.type} size="md" />}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-base font-bold text-slate-950 dark:text-slate-100">
                        {activeInst.id}
                      </h2>
                      <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        ({activeInst.type})
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <Cpu className="w-3.5 h-3.5 text-slate-400" />
                        <span>Datalogger: <strong>{activeInst.associatedDevice || 'Unassigned'}</strong></span>
                      </span>
                      {(activeInstall?.siteZone || activeInst.latitude) && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3.5 h-3.5 text-slate-400" />
                          <span>{activeInstall?.siteZone || `${activeInst.latitude}, ${activeInst.longitude}`}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <span className={`px-3 py-1 rounded-full border text-xs font-bold ${
                  isAllConfirmed
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60'
                    : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60'
                }`}>
                  {isAllConfirmed ? 'Ready for Live Use' : `${confirmedCount} of ${totalChecks} Checked`}
                </span>
              </div>

              {/* Simple Progress Bar + Quick Action */}
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-700 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Verification Progress: <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{progressPct}%</span> ({confirmedCount} of {totalChecks} checks)
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAllCommissioningChecks(activeId, !isAllConfirmed)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-[11px] font-bold cursor-pointer transition-colors"
                    >
                      {isAllConfirmed ? (
                        <>
                          <RotateCcw className="w-3 h-3" />
                          Uncheck All
                        </>
                      ) : (
                        <>
                          <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                          Check All {totalChecks}
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isAllConfirmed ? 'bg-emerald-500' : 'bg-blue-600'
                    }`}
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>

              {/* 5 Simple Clickable Check Cards */}
              <div className="space-y-2.5">
                {checklist.map(item => {
                  const checked = Boolean(item.confirmed);
                  const details = getCheckDetails(item, activeInst, activeCal, activeInstall);

                  return (
                    <label
                      key={item.id}
                      className={`w-full text-left flex items-center justify-between gap-3.5 p-3.5 rounded-xl border transition-all cursor-pointer select-none ${
                        checked
                          ? 'border-emerald-300 dark:border-emerald-700/70 bg-emerald-50/50 dark:bg-emerald-950/25'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/30 hover:border-blue-300 hover:bg-slate-50/70 dark:hover:bg-slate-700/30'
                      }`}
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <span className="mt-0.5 shrink-0">
                          {checked ? (
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <Circle className="w-5 h-5 text-slate-300 dark:text-slate-600" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className={`text-[13px] font-bold ${
                            checked ? 'text-emerald-950 dark:text-emerald-100' : 'text-slate-900 dark:text-slate-100'
                          }`}>
                            {details.title}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                            {details.hint}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        {details.liveBadge && (
                          <span className="hidden sm:inline-flex px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                            {details.liveBadge}
                          </span>
                        )}
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!activeId}
                          onChange={() => toggleCommissioningCheck(activeId, item.id)}
                          aria-label={details.title}
                          className="w-4.5 h-4.5 accent-emerald-600 rounded cursor-pointer shrink-0"
                        />
                      </div>
                    </label>
                  );
                })}
              </div>

              {/* Save Action Row */}
              <div className="pt-3 border-t border-slate-100 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Once all {totalChecks} items are checked and saved, <strong className="text-slate-800 dark:text-slate-200">{activeId}</strong> is marked <strong className="text-emerald-700 dark:text-emerald-400">Active</strong> for dashboards and reports.
                </p>

                <button
                  type="button"
                  disabled={saving || !activeId}
                  onClick={handleSave}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
                >
                  {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{isAllConfirmed ? 'Save & Activate Sensor' : 'Save Progress'}</span>
                </button>
              </div>

              {saveBanner && (
                <div className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                  saveBanner.type === 'error'
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{saveBanner.text}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <InstrumentationFooterNav
        savedMessage={saveBanner?.type === 'success' ? saveBanner.text : ''}
      />
    </div>
  );
}
