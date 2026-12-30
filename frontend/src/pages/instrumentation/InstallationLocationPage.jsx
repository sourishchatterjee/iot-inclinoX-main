import React, { useState, useEffect, useMemo } from 'react';
import { useInstrumentation } from '../../context/InstrumentationContext';
import {
  InstrumentIcon,
  InstrumentationHeader,
  InstrumentationFooterNav,
} from '../../components/InstrumentationShared';
import MapPicker from '../../components/MapPicker';
import { getSites } from '../../api/apiClient';

function haversineMeters(lat1, lon1, lat2, lon2) {
  const [a1, o1, a2, o2] = [lat1, lon1, lat2, lon2].map(Number);
  if (![a1, o1, a2, o2].every(Number.isFinite)) return null;
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(a2 - a1);
  const dLon = toRad(o2 - o1);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a1)) * Math.cos(toRad(a2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s)));
}

const DEFAULT_FORM = {
  siteZone: '',
  chainage: 'KM 12+450',
  depthM: '8.0',
  latitude: '',
  longitude: '',
  elevationM: '1740',
  installationDate: new Date().toISOString().slice(0, 10),
};

export default function InstallationLocationPage() {
  const {
    devices,
    dataloggers,
    instruments,
    channels,
    installations,
    setSelectedDatalogger,
    setSelectedInstrument: setSelectedId,
    refreshInstrumentation,
    updateInstallation,
  } = useInstrumentation();

  const [localLogger, setLocalLogger] = useState('');
  const [localInstId, setLocalInstId] = useState('');
  const [sitesList, setSitesList] = useState([]);

  useEffect(() => {
    refreshInstrumentation();
  }, [refreshInstrumentation]);

  useEffect(() => {
    let active = true;
    getSites()
      .then((res) => {
        if (active && Array.isArray(res?.sites)) {
          setSitesList(res.sites);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const selectedLoggerObj = useMemo(() => {
    if (!localLogger) return null;
    const targetUpper = String(localLogger).toUpperCase();
    return (
      dataloggers.find(
        (d) =>
          String(d.deviceCode || '').toUpperCase() === targetUpper ||
          String(d.id || '').toUpperCase() === targetUpper
      ) || null
    );
  }, [dataloggers, localLogger]);

  const loggerKeys = useMemo(() => {
    const keys = new Set();
    if (localLogger) keys.add(String(localLogger).toUpperCase());
    if (selectedLoggerObj?.deviceCode) keys.add(String(selectedLoggerObj.deviceCode).toUpperCase());
    if (selectedLoggerObj?.id !== undefined && selectedLoggerObj?.id !== null) {
      keys.add(String(selectedLoggerObj.id).toUpperCase());
    }
    return keys;
  }, [localLogger, selectedLoggerObj]);

  const channelByInstrumentUpper = useMemo(() => {
    const map = new Map();
    if (!localLogger) return map;
    channels.forEach((ch) => {
      if (ch?.instrumentId && ch.instrumentId !== 'Unassigned') {
        map.set(String(ch.instrumentId).toUpperCase(), ch.channel);
      }
    });
    return map;
  }, [localLogger, channels]);

  const filteredInstruments = useMemo(() => {
    if (!localLogger) return [];
    return instruments.filter((inst) => {
      const assocUpper = String(inst.associatedDevice || '').toUpperCase();
      const idUpper = String(inst.id ?? '').toUpperCase();
      const codeUpper = String(inst.instrumentCode ?? '').toUpperCase();
      return (
        loggerKeys.has(assocUpper) ||
        channelByInstrumentUpper.has(idUpper) ||
        (codeUpper && channelByInstrumentUpper.has(codeUpper))
      );
    });
  }, [instruments, localLogger, loggerKeys, channelByInstrumentUpper]);

  const handleLoggerChange = (val) => {
    setLocalLogger(val);
    setLocalInstId('');
    setSelectedId('');
    if (val) {
      setSelectedDatalogger(val);
    }
  };

  const handleInstrumentChange = (val) => {
    setLocalInstId(val);
    setSelectedId(val);
  };

  // Clear selected sensor if the selected datalogger changes and no longer includes it
  useEffect(() => {
    if (!localInstId) return;
    const stillValid = filteredInstruments.some(
      (i) =>
        String(i.id) === String(localInstId) ||
        (i.instrumentCode && String(i.instrumentCode) === String(localInstId))
    );
    if (!stillValid) {
      setLocalInstId('');
      setSelectedId('');
    }
  }, [filteredInstruments, localInstId, setSelectedId]);

  const activeInst = useMemo(() => {
    if (!localInstId) return null;
    return (
      filteredInstruments.find(
        (i) =>
          String(i.id) === String(localInstId) ||
          (i.instrumentCode && String(i.instrumentCode) === String(localInstId))
      ) || null
    );
  }, [filteredInstruments, localInstId]);

  const [form, setForm] = useState(DEFAULT_FORM);
  const [savedMsg, setSavedMsg] = useState('');

  useEffect(() => {
    if (!activeInst) {
      setForm({
        ...DEFAULT_FORM,
        installationDate: new Date().toISOString().slice(0, 10),
      });
      return;
    }
    const existing =
      installations[activeInst.id] ||
      (activeInst.instrumentCode ? installations[activeInst.instrumentCode] : null);
    if (existing) {
      setForm({
        siteZone: existing.siteZone || '',
        chainage: existing.chainage || 'KM 12+450',
        depthM: existing.depthM || '8.0',
        latitude: existing.latitude || activeInst.latitude || '',
        longitude: existing.longitude || activeInst.longitude || '',
        elevationM: existing.elevationM || '1740',
        installationDate: existing.installationDate || new Date().toISOString().slice(0, 10),
      });
    } else {
      setForm({
        ...DEFAULT_FORM,
        latitude: activeInst.latitude || '',
        longitude: activeInst.longitude || '',
        installationDate: new Date().toISOString().slice(0, 10),
      });
    }
  }, [activeInst, installations]);

  const siteOptions = sitesList.reduce((acc, s) => {
    const labelName = String(s.name || s.id || '').trim();
    if (!labelName || acc.some((item) => item.value === labelName)) return acc;
    acc.push({
      key: String(s.id || s.siteId || labelName),
      value: labelName,
      label: s.location ? `${labelName} (${s.location})` : labelName,
      latitude: s.latitude,
      longitude: s.longitude,
    });
    return acc;
  }, []);

  const associatedLogger = useMemo(() => {
    if (selectedLoggerObj) return selectedLoggerObj;
    const assoc = String(activeInst?.associatedDevice || '').trim();
    if (!assoc || assoc === 'Unassigned') return null;
    const assocUpper = assoc.toUpperCase();
    return (
      devices.find(
        (d) =>
          String(d.deviceCode || '').toUpperCase() === assocUpper ||
          String(d.id || '').toUpperCase() === assocUpper
      ) || null
    );
  }, [selectedLoggerObj, activeInst, devices]);

  const loggerMarkers = (associatedLogger ? [associatedLogger] : dataloggers).filter(
    (d) => d?.latitude != null && d?.longitude != null
  );
  const loggerLabel = associatedLogger?.deviceCode || associatedLogger?.id || localLogger || '';
  const hasLoggerCoords =
    associatedLogger?.latitude != null &&
    associatedLogger?.longitude != null &&
    Number.isFinite(Number(associatedLogger.latitude)) &&
    Number.isFinite(Number(associatedLogger.longitude));
  const mapLat = form.latitude || associatedLogger?.latitude || 27.0680;
  const mapLng = form.longitude || associatedLogger?.longitude || 88.2650;
  const distanceM =
    hasLoggerCoords &&
    form.latitude &&
    form.longitude
      ? haversineMeters(associatedLogger.latitude, associatedLogger.longitude, form.latitude, form.longitude)
      : null;

  const projectContext = localLogger
    ? `Datalogger: ${localLogger} · ${filteredInstruments.length} sensor(s)`
    : `${dataloggers.length} datalogger(s) · Select a datalogger`;

  const handleSavePreview = async () => {
    if (!activeInst?.id) {
      setSavedMsg('Select a datalogger and sensor first.');
      setTimeout(() => setSavedMsg(''), 3000);
      return;
    }
    const targetInstId = activeInst.instrumentCode || activeInst.id;
    try {
      await updateInstallation(targetInstId, {
        ...form,
        associatedDeviceId: loggerLabel || undefined,
      });
      setSavedMsg(`Installation record saved for ${targetInstId}.`);
    } catch (err) {
      setSavedMsg(err.message || 'Error saving installation.');
    }
    setTimeout(() => setSavedMsg(''), 3000);
  };

  const cardCls = 'rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-5 shadow-xs space-y-4';
  const inputCls = 'w-full h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500 transition-colors';

  return (
    <div className="space-y-4 font-sans">
      <InstrumentationHeader
        breadcrumb="Instrumentation / Installation & Location"
        title="Installation & Location"
        subtitle="Record the physical installation and georeferenced position."
        projectContext={projectContext}
      />

      {/* Side-by-Side Workspace: Installation & Coordinates (Left) + Satellite Map Picker (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left Card: Installation Record + Geographical Position */}
        <div className={`${cardCls} lg:col-span-5 flex flex-col justify-between`}>
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-700/70">
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                INSTALLATION RECORD
              </div>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300">
                Step 4 of 5
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {/* Left Dropdown: Datalogger */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 min-h-[18px]">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Datalogger
                  </label>
                  {selectedLoggerObj && hasLoggerCoords && (
                    <span
                      className="text-[10px] font-mono px-1.5 py-0.5 rounded-md border truncate max-w-[175px] bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800"
                      title={`Lat: ${Number(associatedLogger.latitude).toFixed(5)}, Lng: ${Number(associatedLogger.longitude).toFixed(5)}`}
                    >
                      {Number(associatedLogger.latitude).toFixed(4)}, {Number(associatedLogger.longitude).toFixed(4)}
                    </span>
                  )}
                </div>
                <select
                  value={localLogger}
                  onChange={(e) => handleLoggerChange(e.target.value)}
                  className={inputCls}
                >
                  <option value="">-- Select Datalogger --</option>
                  {dataloggers.map((d) => {
                    const code = d.deviceCode || String(d.id);
                    return (
                      <option key={code} value={code}>
                        {code}{d.name && d.name !== code ? ` — ${d.name}` : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              {/* Right Dropdown: Sensor / Instrument (filtered by chosen datalogger) */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2 min-h-[18px]">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Sensor / Instrument
                  </label>
                </div>
                <div className="flex items-center gap-2">
                  {activeInst && <InstrumentIcon type={activeInst.type} size="sm" />}
                  <select
                    value={localInstId}
                    onChange={(e) => handleInstrumentChange(e.target.value)}
                    disabled={!localLogger || filteredInstruments.length === 0}
                    className={`${inputCls} disabled:bg-slate-50 disabled:text-slate-400`}
                  >
                    <option value="">
                      {!localLogger
                        ? '-- Select Sensor --'
                        : filteredInstruments.length === 0
                        ? `No sensors linked to ${localLogger}`
                        : `-- Select Sensor (${filteredInstruments.length}) --`}
                    </option>
                    {filteredInstruments.map((i) => {
                      const chLabel =
                        channelByInstrumentUpper.get(String(i.id).toUpperCase()) ||
                        (i.instrumentCode ? channelByInstrumentUpper.get(String(i.instrumentCode).toUpperCase()) : '');
                      const code = i.instrumentCode || i.id;
                      return (
                        <option key={i.id} value={i.id}>
                          {chLabel ? `${chLabel} · ` : ''}{code} ({i.type})
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              <div className="space-y-1 sm:col-span-2">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">Site / zone</label>
                <select
                  value={form.siteZone}
                  onChange={(e) => {
                    const val = e.target.value;
                    const matched = siteOptions.find((opt) => opt.value === val);
                    setForm((p) => ({
                      ...p,
                      siteZone: val,
                      ...(!p.latitude && !p.longitude && matched?.latitude != null && matched?.longitude != null
                        ? { latitude: String(matched.latitude), longitude: String(matched.longitude) }
                        : {}),
                    }));
                  }}
                  className={inputCls}
                >
                  <option value="">-- Select Site / Zone --</option>
                  {form.siteZone && !siteOptions.some((opt) => opt.value === form.siteZone) && (
                    <option value={form.siteZone}>{form.siteZone}</option>
                  )}
                  {siteOptions.map((opt) => (
                    <option key={opt.key} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">Chainage</label>
                <input
                  type="text"
                  value={form.chainage}
                  onChange={(e) => setForm((p) => ({ ...p, chainage: e.target.value }))}
                  className={inputCls}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">Installation depth (m)</label>
                <input
                  type="text"
                  value={form.depthM}
                  onChange={(e) => setForm((p) => ({ ...p, depthM: e.target.value }))}
                  className={inputCls}
                />
              </div>
            </div>

            {/* Geographical Position Section */}
            <div className="pt-3.5 border-t border-slate-100 dark:border-slate-700/70 space-y-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                GEOGRAPHICAL POSITION
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">Latitude</label>
                  <input
                    type="text"
                    value={form.latitude}
                    onChange={(e) => setForm((p) => ({ ...p, latitude: e.target.value }))}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">Longitude</label>
                  <input
                    type="text"
                    value={form.longitude}
                    onChange={(e) => setForm((p) => ({ ...p, longitude: e.target.value }))}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">Elevation (m)</label>
                  <input
                    type="text"
                    value={form.elevationM}
                    onChange={(e) => setForm((p) => ({ ...p, elevationM: e.target.value }))}
                    className={inputCls}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">Installation date</label>
                  <input
                    type="date"
                    value={form.installationDate}
                    onChange={(e) => setForm((p) => ({ ...p, installationDate: e.target.value }))}
                    className={inputCls}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Card: Interactive Satellite Map Picker */}
        <div className={`${cardCls} lg:col-span-7 flex flex-col justify-between`}>
          <div className="space-y-3 flex-1 flex flex-col">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100 dark:border-slate-700/70">
              <div className="text-[11px] font-bold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                LOCATION MAP PICKER
              </div>
              {associatedLogger && (
                <span className="px-2.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-100 dark:border-blue-800/60 text-blue-700 dark:text-blue-300 text-[11px] font-mono font-medium">
                  {loggerLabel}
                  {distanceM !== null ? ` · Distance: ${distanceM >= 1000 ? `${(distanceM / 1000).toFixed(2)} km` : `${distanceM} m`}` : ''}
                </span>
              )}
            </div>

            <div className="flex-1 min-h-[380px]">
              <MapPicker
                latitude={mapLat}
                longitude={mapLng}
                deployedDevices={loggerMarkers}
                selectedDeviceId={associatedLogger?.id || null}
                onChange={({ latitude, longitude }) =>
                  setForm((p) => ({
                    ...p,
                    latitude: String(latitude),
                    longitude: String(longitude),
                  }))
                }
                height="400px"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1">
              <span>
                Click or drag the target pin to set coordinates. Datalogger pin(s) are fixed reference markers.
              </span>
              {associatedLogger && (
                <span className="font-mono text-slate-700 dark:text-slate-200 font-semibold">
                  {loggerLabel}:{' '}
                  {associatedLogger.latitude != null && associatedLogger.longitude != null
                    ? `${Number(associatedLogger.latitude).toFixed(5)}, ${Number(associatedLogger.longitude).toFixed(5)}`
                    : 'No GPS set'}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <InstrumentationFooterNav
        onSavePreview={handleSavePreview}
        savedMessage={savedMsg}
      />
    </div>
  );
}
