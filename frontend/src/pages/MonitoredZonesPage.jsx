import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Edit, Trash2, X, CheckCircle2, ChevronRight, Cpu, Layers, Map as MapIcon, List, Shield, Box, MapPin, Activity, Zap, Radio, ExternalLink, Mountain, Search } from 'lucide-react';
import { getStructures, getSites, getProjects, getOrganizations, createStructure, updateStructure, deleteStructure, createDevice, getDevices, updateDevice, updateStructureDeviceLocationsBulk, updateStructurePolygon, getAssetTypes, getInstruments, createInstrument, getSensorTypes } from '../api/apiClient';
import { ASSET_TYPES, getAssetTypeConfig } from '../components/MonitoredZonesMapView';
import LocationMapView from '../components/LocationMapView';
import MapPicker from '../components/MapPicker';

export default function MonitoredZonesPage() {
  const navigate = useNavigate();
  const cardCls = 'rounded-2xl border border-slate-200 bg-white p-5 text-black shadow-xs';

  const [viewMode, setViewMode] = useState('list'); // 'list', 'map', or '3d'
  const [structuresList, setStructuresList] = useState([]);
  const [devicesList, setDevicesList] = useState([]);
  const [sitesList, setSitesList] = useState([]);
  const [projectsList, setProjectsList] = useState([]);
  const [orgsList, setOrgsList] = useState([]);
  const [masterAssetTypes, setMasterAssetTypes] = useState([]);
  const [masterSensorTypes, setMasterSensorTypes] = useState([]);
  const [instrumentsList, setInstrumentsList] = useState([]);

  const matchesZone = (d, z) => {
    if (!d?.structureId || !z) return false;
    const ds = String(d.structureId).toLowerCase();
    return [z.id, z.code, z.structureId].filter(Boolean).some(v => String(v).toLowerCase() === ds);
  };

  const getSensorsForDevices = (devs) => {
    if (!devs || devs.length === 0 || instrumentsList.length === 0) return [];
    const devKeys = new Set();
    devs.forEach((d) => {
      if (d?.deviceCode) devKeys.add(String(d.deviceCode).toLowerCase());
      if (d?.id !== undefined && d?.id !== null) devKeys.add(String(d.id).toLowerCase());
    });
    return instrumentsList.filter((inst) => inst?.associatedDeviceId && devKeys.has(String(inst.associatedDeviceId).toLowerCase()));
  };

  const [modalOpen, setModalOpen] = useState(false);
  const [editingStruct, setEditingStruct] = useState(null);
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [selectedDeviceInAsset, setSelectedDeviceInAsset] = useState(null);
  const [dragLocationEnabled, setDragLocationEnabled] = useState(false);
  const [editingMapDevice, setEditingMapDevice] = useState(null);
  const [deviceModalOpen, setDeviceModalOpen] = useState(false);
  const [sensorModalOpen, setSensorModalOpen] = useState(false);
  const [sensorForm, setSensorForm] = useState({
    id: '',
    instrumentType: 'Tilt Meter',
    associatedDeviceId: '',
    serialNumber: '',
    manufacturer: '',
    engineeringUnit: 'deg',
    warning: 10,
    critical: 20,
  });
  const [isCustomType, setIsCustomType] = useState(false);
  const [loading, setLoading] = useState(false);
  const [assetSearch, setAssetSearch] = useState('');
  const [msg, setMsg] = useState({ type: '', text: '' });

  const [formData, setFormData] = useState({
    name: '',
    organizationId: '',
    projectId: '',
    siteId: '',
    type: 'Slope',
    assetCategory: 'Slope & Landslide',
    hazardType: 'Slope Failure / Landslide',
    heightElevation: '12.5',
    status: 'ACTIVE',
    polygonColor: '#3b82f6',
    latitude: '',
    longitude: '',
    description: '',
  });

  const [deviceForm, setDeviceForm] = useState({
    id: '',
    name: '',
    sensorType: 'Inclinometer',
    macAddress: '',
    latitude: '',
    longitude: '',
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [structRes, devRes, siteRes, projRes, orgRes, atRes, instRes, stRes] = await Promise.all([
        getStructures().catch(() => ({ structures: [] })),
        getDevices().catch(() => ({ devices: [] })),
        getSites().catch(() => ({ sites: [] })),
        getProjects().catch(() => ({ projects: [] })),
        getOrganizations().catch(() => ({ organizations: [] })),
        getAssetTypes({ activeOnly: true }).catch(() => ({ assetTypes: [] })),
        getInstruments().catch(() => ({ instruments: [] })),
        getSensorTypes({ activeOnly: true }).catch(() => ({ sensorTypes: [] })),
      ]);

      if (structRes?.structures) setStructuresList(structRes.structures);
      if (devRes?.devices) setDevicesList(devRes.devices);
      if (siteRes?.sites) setSitesList(siteRes.sites);
      if (projRes?.projects) setProjectsList(projRes.projects);
      if (orgRes?.organizations) setOrgsList(orgRes.organizations);
      if (atRes?.assetTypes) setMasterAssetTypes(atRes.assetTypes);
      if (instRes?.instruments) setInstrumentsList(instRes.instruments);
      if (stRes?.sensorTypes) setMasterSensorTypes(stRes.sensorTypes);
    } catch (e) {
      setStructuresList([]);
    }
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleOpenAdd = () => {
    setEditingStruct(null);
    setIsCustomType(false);
    const defaultSite = sitesList[0] || null;
    const defaultAt = masterAssetTypes[0] || null;
    const defaultType = defaultAt?.type || 'Slope';
    const fallbackCfg = ASSET_TYPES[defaultType] || {};
    setFormData({
      name: '',
      organizationId: defaultSite?.organizationId || orgsList[0]?.id || '',
      projectId: defaultSite?.projectId || projectsList[0]?.id || '',
      siteId: defaultSite?.siteId || defaultSite?.id || '',
      type: defaultType,
      assetCategory: defaultAt?.assetCategory || fallbackCfg.assetCategory || 'Slope & Landslide',
      hazardType: defaultAt?.hazardType || fallbackCfg.hazardType || 'Slope Failure / Landslide',
      heightElevation: '12.5',
      status: 'ACTIVE',
      polygonColor: defaultAt?.color || fallbackCfg.color || '#0284c7',
      latitude: defaultSite?.latitude ? String(defaultSite.latitude) : '26.7271',
      longitude: defaultSite?.longitude ? String(defaultSite.longitude) : '88.4315',
      description: defaultAt?.description || '',
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (st) => {
    setEditingStruct(st);
    const knownKeys = new Set([
      ...Object.keys(ASSET_TYPES),
      ...masterAssetTypes.map((a) => a?.type).filter(Boolean),
    ]);
    const isKnown = Boolean(st.type && knownKeys.has(st.type));
    setIsCustomType(!isKnown);
    const masterMatch = masterAssetTypes.find((a) => String(a?.type || '').toLowerCase() === String(st.type || '').toLowerCase());
    const cfg = ASSET_TYPES[st.type] || {};
    setFormData({
      name: st.name || '',
      organizationId: st.organizationId || st.Site?.organizationId || '',
      projectId: st.projectId || st.Site?.projectId || '',
      siteId: st.siteId || '',
      type: st.type || 'Slope',
      assetCategory: st.assetCategory || masterMatch?.assetCategory || cfg.assetCategory || 'Disaster Management',
      hazardType: st.hazardType || masterMatch?.hazardType || cfg.hazardType || 'Structural / Slope',
      heightElevation: st.heightElevation || '12.5',
      status: st.status || 'ACTIVE',
      polygonColor: st.polygonColor || masterMatch?.color || cfg.color || '#3b82f6',
      latitude: st.latitude || '',
      longitude: st.longitude || '',
      description: st.description || masterMatch?.description || '',
    });
    setModalOpen(true);
  };

  const handleOpenMapForAsset = (st) => {
    setSelectedAsset(st);
    setViewMode('map');
  };

  const handleOpen3DForAsset = (st) => {
    setSelectedAsset(st);
    setViewMode('3d');
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editingStruct) {
        const res = await updateStructure(editingStruct.id, formData);
        const updated = res?.structure || { ...editingStruct, ...formData };
        setStructuresList(prev => prev.map(s => s.id === editingStruct.id ? updated : s));
        setMsg({ type: 'success', text: `Asset ${formData.name} updated.` });
      } else {
        const res = await createStructure(formData);
        if (res?.structure) {
          setStructuresList(prev => [res.structure, ...prev]);
        } else {
          loadData();
        }
        setMsg({ type: 'success', text: `Asset ${formData.name} created.` });
      }
      setModalOpen(false);
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Error saving asset' });
    } finally {
      setTimeout(() => setMsg({ type: '', text: '' }), 3500);
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this asset?')) {
      await deleteStructure(id).catch(() => {});
      setStructuresList(prev => prev.filter(s => s.id !== id));
      if (selectedAsset?.id === id) setSelectedAsset(null);
      setMsg({ type: 'success', text: `Asset deleted.` });
      setTimeout(() => setMsg({ type: '', text: '' }), 3000);
    }
  };

  const handleSaveDevice = async (e) => {
    e.preventDefault();
    try {
      const zoneRef = selectedAsset.code || String(selectedAsset.id);
      const res = await createDevice({
        ...deviceForm,
        structureId: zoneRef,
        siteId: selectedAsset.siteId || null,
        projectId: selectedAsset.projectId || null,
        organizationId: selectedAsset.organizationId || null,
        latitude: deviceForm.latitude !== '' && deviceForm.latitude !== null ? parseFloat(deviceForm.latitude) : null,
        longitude: deviceForm.longitude !== '' && deviceForm.longitude !== null ? parseFloat(deviceForm.longitude) : null,
      });
      const createdDev = res?.device || {
        ...deviceForm,
        structureId: zoneRef,
        siteId: selectedAsset.siteId,
        status: 'ONLINE',
      };
      setDevicesList(prev => [createdDev, ...prev]);
      setSelectedAsset(prev =>
        prev ? { ...prev, Devices: [createdDev, ...(prev.Devices || [])] } : prev
      );
      setMsg({ type: 'success', text: `Device ${deviceForm.id} attached to ${selectedAsset.name}.` });
      setDeviceModalOpen(false);
      loadData();
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Error attaching device' });
    } finally {
      setTimeout(() => setMsg({ type: '', text: '' }), 3500);
    }
  };

  const handleSaveSensor = async (e) => {
    e.preventDefault();
    if (!selectedAsset) return;
    try {
      const res = await createInstrument({
        id: sensorForm.id,
        instrumentType: sensorForm.instrumentType,
        associatedDeviceId: sensorForm.associatedDeviceId || null,
        serialNumber: sensorForm.serialNumber,
        manufacturer: sensorForm.manufacturer,
        engineeringUnit: sensorForm.engineeringUnit,
        siteId: selectedAsset.siteId || null,
        projectId: selectedAsset.projectId || null,
        organizationId: selectedAsset.organizationId || null,
        latitude: selectedAsset.latitude ? parseFloat(selectedAsset.latitude) : null,
        longitude: selectedAsset.longitude ? parseFloat(selectedAsset.longitude) : null,
        thresholds: {
          warning: Number(sensorForm.warning) || 10,
          critical: Number(sensorForm.critical) || 20,
          unit: sensorForm.engineeringUnit || 'unit',
        },
      });
      if (res?.instrument) {
        setInstrumentsList(prev => [res.instrument, ...prev]);
      } else {
        loadData();
      }
      setMsg({ type: 'success', text: `Sensor ${sensorForm.id} added under ${selectedAsset.name}.` });
      setSensorModalOpen(false);
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Error adding sensor' });
    } finally {
      setTimeout(() => setMsg({ type: '', text: '' }), 3500);
    }
  };

  const handleDeviceLocationSaved = (updatedDevice) => {
    setDevicesList(prev =>
      prev.map(d => (String(d.id) === String(updatedDevice.id) ? { ...d, ...updatedDevice } : d))
    );
    setStructuresList(prev =>
      prev.map(st => ({
        ...st,
        Devices: (st.Devices || []).map(d =>
          String(d.id) === String(updatedDevice.id) ? { ...d, ...updatedDevice } : d
        ),
      }))
    );
    setSelectedAsset(prev =>
      prev
        ? {
            ...prev,
            Devices: (prev.Devices || []).map(d =>
              String(d.id) === String(updatedDevice.id) ? { ...d, ...updatedDevice } : d
            ),
          }
        : prev
    );
    if (selectedDeviceInAsset && String(selectedDeviceInAsset.id) === String(updatedDevice.id)) {
      setSelectedDeviceInAsset(prev => ({ ...prev, ...updatedDevice }));
    }
    setMsg({
      type: 'success',
      text: `Updated location for ${updatedDevice.name || updatedDevice.id} (${Number(updatedDevice.latitude).toFixed(4)}°, ${Number(updatedDevice.longitude).toFixed(4)}°).`,
    });
    setTimeout(() => setMsg({ type: '', text: '' }), 4000);
  };

  const handleSaveAllMovedDevices = async (movedItems) => {
    if (!selectedAsset || !Array.isArray(movedItems) || movedItems.length === 0) return;
    try {
      const payload = movedItems.map(m => ({
        id: m.id || m.deviceId,
        deviceId: m.deviceId || m.id,
        latitude: m.latitude,
        longitude: m.longitude,
      }));
      try {
        await updateStructureDeviceLocationsBulk(selectedAsset.id, payload);
      } catch {
        await Promise.all(
          payload.map(item =>
            updateDevice(item.id, {
              latitude: item.latitude,
              longitude: item.longitude,
              structureId: selectedAsset.id,
            }).catch(() => null)
          )
        );
      }

      const moveMap = new Map(payload.map(p => [String(p.id), p]));
      const patchDevice = (d) => {
        const m = moveMap.get(String(d.id));
        return m ? { ...d, latitude: m.latitude, longitude: m.longitude } : d;
      };

      setDevicesList(prev => prev.map(patchDevice));
      setStructuresList(prev =>
        prev.map(st => ({ ...st, Devices: (st.Devices || []).map(patchDevice) }))
      );
      setSelectedAsset(prev =>
        prev ? { ...prev, Devices: (prev.Devices || []).map(patchDevice) } : prev
      );
      if (selectedDeviceInAsset) {
        setSelectedDeviceInAsset(prev => (prev ? patchDevice(prev) : prev));
      }

      setMsg({
        type: 'success',
        text: `Saved GPS locations for ${movedItems.length} moved device(s) under ${selectedAsset.name}.`,
      });
      setTimeout(() => setMsg({ type: '', text: '' }), 4000);
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Failed to save moved device locations.' });
      setTimeout(() => setMsg({ type: '', text: '' }), 4000);
    }
  };

  const inputCls = 'w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500 transition-colors';

  return (
    <div className="space-y-4 font-sans text-slate-900 animate-fadeIn">
      {/* Toast */}
      {msg.text && (
        <div className="p-3.5 rounded-xl border flex items-center gap-2 text-xs font-semibold bg-emerald-50 border-emerald-200 text-emerald-800 shadow-xs animate-fadeIn">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{msg.text}</span>
        </div>
      )}

      {/* Top Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">
            Monitored Zones
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {structuresList.length} zones &bull; {devicesList.filter(d => Boolean(d.structureId)).length} assigned devices &bull; {devicesList.length} total deployed
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleOpenAdd}
            className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg shadow-xs transition-all cursor-pointer"
          >
            <span>Add Zone</span>
          </button>
        </div>
      </div>

      {/* Assets Table */}
      <div className="rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xs overflow-hidden">
        {/* Top Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              Monitored Zones Directory
            </span>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
              {structuresList.length} total
            </span>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={assetSearch}
              onChange={(e) => setAssetSearch(e.target.value)}
              placeholder="Search by monitored zone, type or site..."
              className="w-full sm:w-72 rounded-full border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-center text-xs border-collapse">
            <thead>
              <tr className="bg-blue-50/60 border-b border-blue-100 text-blue-700 font-semibold text-[12px]">
                <th className="py-3.5 px-4 w-14">#</th>
                <th className="py-3.5 px-4">Monitored Zone</th>
                <th className="py-3.5 px-4">Type &amp; Elevation</th>
                <th className="py-3.5 px-4">Site Location</th>
                <th className="py-3.5 px-4">Project</th>
                <th className="py-3.5 px-4">Devices</th>
                <th className="py-3.5 px-4">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {loading && structuresList.length === 0 ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={`skel-${idx}`}>
                    <td colSpan={7} className="py-3 px-4">
                      <div className="h-9 rounded-xl bg-slate-100 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : (() => {
                const q = assetSearch.trim().toLowerCase();
                const filtered = structuresList.filter((st) => {
                  if (!q) return true;
                  const site = sitesList.find(s => s.id === st.siteId || s.siteId === st.siteId);
                  const proj = st.Site?.Project || projectsList.find(p => String(p.id) === String(st.projectId || site?.projectId));
                  return (
                    String(st.name || '').toLowerCase().includes(q) ||
                    String(st.type || '').toLowerCase().includes(q) ||
                    String(proj?.name || '').toLowerCase().includes(q) ||
                    String(site?.name || '').toLowerCase().includes(q)
                  );
                });

                if (filtered.length === 0) {
                  return (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400 text-xs">
                        No monitored zones found.
                      </td>
                    </tr>
                  );
                }

                return filtered.map((st, idx) => {
                  const site = sitesList.find(s => s.id === st.siteId || s.siteId === st.siteId);
                  const proj = st.Site?.Project || projectsList.find(p => String(p.id) === String(st.projectId || site?.projectId));
                  const matchedDevs = devicesList.filter(d => matchesZone(d, st));
                  const attachedDevs = matchedDevs.length > 0 ? matchedDevs : (st.Devices || []);
                  const attachedSensors = getSensorsForDevices(attachedDevs);
                  const typeConfig = getAssetTypeConfig(st.type);

                  return (
                    <tr
                      key={st.id}
                      onClick={() => navigate(`/structures/${st.id}`)}
                      className="hover:bg-blue-50/40 transition-colors cursor-pointer"
                    >
                      <td className="py-3 px-4 text-slate-500">{idx + 1}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900 whitespace-nowrap">
                        {st.name}
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: typeConfig.color }} />
                          <span>{st.type}</span>
                          {st.heightElevation != null && st.heightElevation !== '' && (
                            <span className="text-slate-500">({st.heightElevation}m)</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {site?.name || '--'}
                      </td>
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {proj?.name || '—'}
                      </td>
                      <td className="py-3 px-4" onClick={e => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => {
                            setDragLocationEnabled(false);
                            setEditingMapDevice(null);
                            setSelectedDeviceInAsset(null);
                            setSelectedAsset({ ...st, Devices: attachedDevs });
                          }}
                          className="px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 hover:border-blue-300 text-blue-700 font-semibold text-[11px] transition-colors cursor-pointer"
                          title="Manage attached devices & sensors"
                        >
                          {attachedDevs.length} Dev &bull; {attachedSensors.length} Sen
                        </button>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap" onClick={e => e.stopPropagation()}>
                        <div className="inline-flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => navigate(`/structures/${st.id}`)}
                            className="px-3 py-1 rounded-lg border border-blue-200 bg-blue-50 hover:bg-blue-100 hover:border-blue-300 text-blue-700 font-semibold text-[11px] transition-colors cursor-pointer"
                          >
                            Open Asset
                          </button>
                          <button
                            onClick={() => handleOpenEdit(st)}
                            className="px-3 py-1 rounded-lg border border-blue-200 bg-blue-50/70 hover:bg-blue-100 hover:border-blue-300 text-blue-700 font-semibold text-[11px] transition-colors cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDelete(st.id)}
                            className="px-3 py-1 rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 hover:border-red-300 text-red-700 font-semibold text-[11px] transition-colors cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                });
              })()}
            </tbody>
          </table>
        </div>
      </div>

      {/* Attach Device Modal / Detailed Attached Devices Panel (Scoped to selected Structural Asset) */}
      {selectedAsset && (() => {
        const matchedAssetDevs = devicesList.filter(d => matchesZone(d, selectedAsset));
        const assetDevices = matchedAssetDevs.length > 0
          ? matchedAssetDevs
          : (selectedAsset.Devices || []).map(d => devicesList.find(full => String(full.id) === String(d.id)) || d);
        const assetSensors = getSensorsForDevices(assetDevices);
        const parentSite = sitesList.find(s => String(s.id || s.siteId) === String(selectedAsset.siteId) || String(s.siteId) === String(selectedAsset.siteId));

        return (
          <div className="p-5 rounded-2xl border border-blue-200 bg-blue-50/30 text-slate-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Cpu className="w-4 h-4 text-blue-600" />
                  <span>Devices &amp; Sensors under: {selectedAsset.name} ({selectedAsset.code || selectedAsset.id})</span>
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {assetDevices.length} device(s) &bull; {assetSensors.length} sensor(s) attached to this Monitored Zone
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {/* Top Enable / Disable Device Location Drag Button (Default OFF) */}
                <button
                  type="button"
                  onClick={() => {
                    const next = !dragLocationEnabled;
                    setDragLocationEnabled(next);
                    if (!next) setEditingMapDevice(null);
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-semibold text-xs shadow-2xs transition-all cursor-pointer ${
                    dragLocationEnabled
                      ? 'bg-emerald-600 border-emerald-600 text-white ring-2 ring-emerald-200'
                      : 'bg-white border-slate-200 hover:bg-blue-50 hover:border-blue-200 text-slate-700 hover:text-blue-700'
                  }`}
                  title="Enable or disable dragging device locations on the map"
                >
                  <MapPin className={`w-3.5 h-3.5 ${dragLocationEnabled ? 'text-white' : 'text-blue-600'}`} />
                  <span>{dragLocationEnabled ? 'Disable Drag Location' : 'Enable Drag Location'}</span>
                </button>
                <button
                  onClick={() => {
                    setDeviceForm({
                      id: `TECHA${Date.now().toString().slice(-5)}`,
                      name: `Node on ${selectedAsset.name}`,
                      sensorType: 'Inclinometer',
                      macAddress: 'AA:BB:CC:DD:EE:FF',
                      latitude: selectedAsset.latitude || parentSite?.latitude || 26.7271,
                      longitude: selectedAsset.longitude || parentSite?.longitude || 88.4315,
                    });
                    setDeviceModalOpen(true);
                  }}
                  className="flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Device</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const defaultDev = assetDevices[0];
                    const defaultSt = masterSensorTypes[0] || { type: 'Tilt Meter', unit: 'deg', defaultWarning: 10, defaultCritical: 20 };
                    setSensorForm({
                      id: `SEN-${Date.now().toString().slice(-4)}`,
                      instrumentType: defaultSt.type,
                      associatedDeviceId: defaultDev ? (defaultDev.deviceCode || String(defaultDev.id)) : '',
                      serialNumber: '',
                      manufacturer: '',
                      engineeringUnit: defaultSt.unit || 'deg',
                      warning: defaultSt.defaultWarning ?? 10,
                      critical: defaultSt.defaultCritical ?? 20,
                    });
                    setSensorModalOpen(true);
                  }}
                  className="flex items-center gap-1 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs rounded-xl shadow-xs transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Sensor</span>
                </button>
                <button
                  onClick={() => {
                    setSelectedAsset(null);
                    setSelectedDeviceInAsset(null);
                  }}
                  className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-blue-100/60 rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {selectedDeviceInAsset && (
              <div className="p-3 rounded-xl border border-blue-200 bg-blue-50 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-blue-600 shrink-0" />
                  <div>
                    <span className="font-semibold text-slate-900">Selected: {selectedDeviceInAsset.name || selectedDeviceInAsset.id}</span>
                    <span className="ml-2 font-mono text-slate-600">({selectedDeviceInAsset.id})</span>
                    <span className="ml-3 font-mono text-blue-700">
                      {selectedDeviceInAsset.latitude != null && selectedDeviceInAsset.longitude != null
                        ? `${Number(selectedDeviceInAsset.latitude).toFixed(5)}°, ${Number(selectedDeviceInAsset.longitude).toFixed(5)}°`
                        : 'No GPS set'}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingMapDevice(selectedDeviceInAsset)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Move / Edit on Map</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* Left 7 Cols: Structural Asset Map showing ONLY this asset & its devices */}
              <div className="lg:col-span-7 rounded-xl overflow-hidden border border-slate-200 bg-white">
                <LocationMapView
                  sites={[]}
                  structures={[selectedAsset]}
                  devices={assetDevices}
                  projects={projectsList}
                  organizations={orgsList}
                  initialSelectedSiteId="ALL"
                  onSelectSite={() => {}}
                  enableDeviceDrag={true}
                  dragActive={dragLocationEnabled}
                  onDragActiveChange={setDragLocationEnabled}
                  onSaveAllDeviceLocations={async (items) => {
                    await handleSaveAllMovedDevices(items);
                    setDragLocationEnabled(false);
                  }}
                  editingDevice={editingMapDevice}
                  onClearEditingDevice={() => setEditingMapDevice(null)}
                  enablePolygonDraw={true}
                  onSaveStructurePolygon={async (targetId, points, color) => {
                    const res = await updateStructurePolygon(targetId, points, color);
                    const updated = res?.structure || { ...selectedAsset, polygon: points, polygonColor: color };
                    setSelectedAsset(prev => (prev ? { ...prev, ...updated, polygon: points, polygonColor: color } : prev));
                    setStructuresList(prev =>
                      prev.map(st => (String(st.id) === String(targetId) ? { ...st, polygon: points, polygonColor: color } : st))
                    );
                    setMsg({ type: 'success', text: `Saved ${points.length} polygon point(s) to database.` });
                    setTimeout(() => setMsg({ type: '', text: '' }), 3500);
                  }}
                />
              </div>

              {/* Right 5 Cols: Device Cards with Location & Edit Location button */}
              <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5 max-h-[520px] overflow-y-auto pr-1">
                {assetDevices.length === 0 ? (
                  <div className="col-span-full py-8 text-center text-slate-500 text-xs bg-white rounded-xl border border-slate-200">
                    No sensor nodes attached yet. Click "Add Device to Asset".
                  </div>
                ) : (
                  assetDevices.map(d => {
                    const isOnline = (d.status || 'ONLINE') === 'ONLINE';
                    const disp = 0;
                    const tilt = 0;
                    const isSelected = selectedDeviceInAsset?.id === d.id;
                    const hasGps = d.latitude !== null && d.latitude !== undefined && d.latitude !== '' &&
                                   d.longitude !== null && d.longitude !== undefined && d.longitude !== '';

                    return (
                      <div
                        key={d.id}
                        onClick={() => setSelectedDeviceInAsset(d)}
                        className={`p-3 rounded-xl border font-mono text-xs space-y-2 cursor-pointer transition-all ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50/70 shadow-xs'
                            : 'border-slate-300 bg-white hover:border-blue-300'
                        }`}
                      >
                        <div className="flex justify-between items-center">
                          <div className="font-bold text-slate-900">{d.id}</div>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            NORMAL
                          </span>
                        </div>
                        <div className="text-slate-700 text-[11px] font-sans font-semibold truncate">{d.name}</div>

                        <div className="flex items-center justify-between text-[10.5px] bg-slate-50 px-2 py-1 rounded-lg border border-slate-200">
                          <span className="flex items-center gap-1 text-slate-600 truncate">
                            <MapPin className="w-3 h-3 text-blue-600 shrink-0" />
                            {hasGps ? (
                              <span>{Number(d.latitude).toFixed(4)}°, {Number(d.longitude).toFixed(4)}°</span>
                            ) : (
                              <span className="italic text-slate-400 font-sans">No GPS set</span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDeviceInAsset(d);
                              setEditingMapDevice(d);
                            }}
                            className="text-blue-600 hover:text-blue-800 font-sans font-bold underline cursor-pointer shrink-0 ml-1"
                          >
                            Edit Location
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-1 pt-1 border-t border-slate-100 text-[11px]">
                          <div>
                            <span className="text-slate-500 block text-[10px]">Disp Δ:</span>
                            <span className="font-bold text-blue-700">{disp.toFixed(1)}mm</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-[10px]">Tilt θ:</span>
                            <span className="font-bold text-blue-600">{tilt.toFixed(1)}°</span>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {assetSensors.length > 0 && (
                <div className="pt-3 border-t border-blue-200/70">
                  <h4 className="text-xs font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                    <Activity className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Attached Sensors ({assetSensors.length})</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {assetSensors.map((s) => (
                      <div key={s.id || s.instrumentCode} className="p-2.5 rounded-xl border border-slate-200 bg-white text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 truncate">{s.instrumentCode || s.id}</span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            {s.status || 'ACTIVE'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-600">{s.instrumentType}</div>
                        <div className="flex items-center justify-between text-[11px] font-mono text-slate-700 pt-1 border-t border-slate-100">
                          <span>Dev: {s.associatedDeviceId}</span>
                          <span className="font-bold text-blue-700">
                            {s.lastValue != null ? `${Number(s.lastValue).toFixed(3)} ${s.lastUnit || ''}` : '--'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Modal: Add / Edit Monitored Zone */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl p-6">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Mountain className="w-4 h-4 text-blue-600" />
                <span>{editingStruct ? 'Edit Monitored Zone' : 'Create Monitored Zone'}</span>
              </h3>
              <button onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-1 rounded-lg transition-colors cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3 text-xs text-slate-700">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Organization</label>
                  <select
                    value={formData.organizationId}
                    onChange={e => setFormData({ ...formData, organizationId: e.target.value })}
                    className={inputCls}
                  >
                    <option value="">Auto / Default</option>
                    {orgsList.map(o => (
                      <option key={o.id} value={o.id}>{o.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Project</label>
                  <select
                    value={formData.projectId}
                    onChange={e => {
                      const nextProjId = e.target.value;
                      const projMatch = projectsList.find(p => String(p.id) === String(nextProjId));
                      const matchingSites = nextProjId
                        ? sitesList.filter(s => String(s.projectId) === String(nextProjId))
                        : sitesList;
                      const keepCurrentSite = matchingSites.some(s => String(s.siteId || s.id) === String(formData.siteId));
                      const nextSite = keepCurrentSite ? null : (matchingSites[0] || null);
                      setFormData({
                        ...formData,
                        projectId: nextProjId,
                        organizationId: projMatch?.organizationId || formData.organizationId,
                        siteId: keepCurrentSite ? formData.siteId : (nextSite ? (nextSite.siteId || nextSite.id) : ''),
                      });
                    }}
                    className={inputCls}
                  >
                    <option value="">Auto / Default</option>
                    {projectsList
                      .filter(p => !formData.organizationId || String(p.organizationId) === String(formData.organizationId))
                      .map(p => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Parent Location Site *</label>
                <select
                  required
                  value={formData.siteId}
                  onChange={e => {
                    const selectedSiteId = e.target.value;
                    const siteMatch = sitesList.find(s => String(s.siteId || s.id) === String(selectedSiteId) || String(s.id) === String(selectedSiteId));
                    setFormData({
                      ...formData,
                      siteId: selectedSiteId,
                      organizationId: siteMatch?.organizationId || formData.organizationId,
                      projectId: siteMatch?.projectId || formData.projectId,
                    });
                  }}
                  className={inputCls}
                >
                  <option value="">Select Location</option>
                  {(formData.projectId
                    ? sitesList.filter(s => String(s.projectId) === String(formData.projectId))
                    : sitesList
                  ).map(s => (
                    <option key={s.id || s.siteId} value={s.siteId || s.id}>{s.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Monitored Zone *</label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Retaining Wall Block 1"
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Asset Type (Slope / RS Wall / Disaster Management)</label>
                {(() => {
                  const mergedMap = { ...ASSET_TYPES };
                  masterAssetTypes.forEach((at) => {
                    if (at?.type) {
                      mergedMap[at.type] = {
                        ...(mergedMap[at.type] || {}),
                        assetCategory: at.assetCategory || mergedMap[at.type]?.assetCategory || 'Disaster Management',
                        hazardType: at.hazardType || mergedMap[at.type]?.hazardType || 'Structural / Slope',
                        color: at.color || mergedMap[at.type]?.color || '#0284c7',
                        description: at.description || mergedMap[at.type]?.description || '',
                      };
                    }
                  });
                  const typeKeys = Object.keys(mergedMap);
                  const activeCfg = mergedMap[formData.type] || null;
                  return (
                    <>
                      <select
                        value={typeKeys.includes(formData.type) ? formData.type : '__CUSTOM__'}
                        onChange={e => {
                          const val = e.target.value;
                          if (val === '__CUSTOM__') {
                            setIsCustomType(true);
                            setFormData({ ...formData, type: '' });
                          } else {
                            const cfg = mergedMap[val];
                            setIsCustomType(false);
                            setFormData({
                              ...formData,
                              type: val,
                              assetCategory: cfg?.assetCategory || 'Disaster Management',
                              hazardType: cfg?.hazardType || 'Structural / Slope',
                              polygonColor: cfg?.color || formData.polygonColor || '#3b82f6',
                              description: (!formData.description || Object.values(mergedMap).some(m => m.description === formData.description))
                                ? (cfg?.description || formData.description || '')
                                : formData.description,
                            });
                          }
                        }}
                        className={inputCls}
                      >
                        {typeKeys.map(t => (
                          <option key={t} value={t}>{t} ({mergedMap[t]?.assetCategory || 'Disaster Management'})</option>
                        ))}
                        <option value="__CUSTOM__">+ Enter Custom Disaster / Asset Type...</option>
                      </select>
                      {activeCfg && (
                        <div className="mt-1.5 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: activeCfg.color || '#0284c7' }} />
                            {formData.type}
                          </span>
                          <span>&bull; Category: <strong>{activeCfg.assetCategory}</strong></span>
                          <span>&bull; Hazard: <strong>{activeCfg.hazardType}</strong></span>
                        </div>
                      )}
                      {(isCustomType || (formData.type && !typeKeys.includes(formData.type))) && (
                        <div className="mt-2">
                          <input
                            type="text"
                            required
                      value={formData.type}
                      onChange={e => setFormData({ ...formData, type: e.target.value })}
                      placeholder="e.g. Ridge Crest, North Valley Slope, Scree Slope..."
                      className="w-full px-3 py-2 rounded-xl border border-blue-300 bg-blue-50/30 text-xs text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/15 focus:border-blue-500"
                    />
                      <p className="text-[11px] text-slate-500 mt-1">Enter any geotechnical, mountain, hill, or terrain slope type.</p>
                    </div>
                      )}
                    </>
                  );
                })()}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Zone Category</label>
                  <select
                    value={formData.assetCategory}
                    onChange={e => setFormData({ ...formData, assetCategory: e.target.value })}
                    className={inputCls}
                  >
                    <option value="Slope & Landslide">Slope &amp; Landslide</option>
                    <option value="Retaining Structure">Retaining Structure</option>
                    <option value="Dam & Hydraulic">Dam &amp; Hydraulic</option>
                    <option value="Tunnel & Underground">Tunnel &amp; Underground</option>
                    <option value="Bridge & Viaduct">Bridge &amp; Viaduct</option>
                    <option value="Disaster Management">Disaster Management</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Hazard Type</label>
                  <input
                    type="text"
                    value={formData.hazardType}
                    onChange={e => setFormData({ ...formData, hazardType: e.target.value })}
                    placeholder="e.g. Slope Failure / Landslide"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Height / Elev. (m)</label>
                  <input
                    type="number"
                    step="any"
                    value={formData.heightElevation}
                    onChange={e => setFormData({ ...formData, heightElevation: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Status</label>
                  <select
                    value={formData.status}
                    onChange={e => setFormData({ ...formData, status: e.target.value })}
                    className={inputCls}
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="MONITORING">MONITORING</option>
                    <option value="WARNING">WARNING</option>
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="MAINTENANCE">MAINTENANCE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Polygon Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={formData.polygonColor || '#3b82f6'}
                      onChange={e => setFormData({ ...formData, polygonColor: e.target.value })}
                      className="h-9 w-12 rounded-lg border border-slate-200 cursor-pointer p-0.5 bg-white"
                    />
                    <input
                      type="text"
                      value={formData.polygonColor || '#3b82f6'}
                      onChange={e => setFormData({ ...formData, polygonColor: e.target.value })}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Latitude</label>
                  <input
                    type="number"
                    step="any"
                    value={formData.latitude}
                    onChange={e => setFormData({ ...formData, latitude: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Longitude</label>
                  <input
                    type="number"
                    step="any"
                    value={formData.longitude}
                    onChange={e => setFormData({ ...formData, longitude: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Zone notes, instrumentation scope, or geological context..."
                  className={inputCls}
                />
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  Save Zone
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Device Modal (Add Device with Map Picker) */}
      {deviceModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Attach Device to {selectedAsset?.name || 'Asset'}</h3>
                <p className="text-[11px] text-slate-500">Pick exact GPS location for the new device on the map</p>
              </div>
              <button onClick={() => setDeviceModalOpen(false)} className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-1 rounded-lg transition-colors cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDevice} className="space-y-3 text-xs text-slate-700">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Device ID *</label>
                  <input
                    type="text"
                    required
                    value={deviceForm.id}
                    onChange={e => setDeviceForm({ ...deviceForm, id: e.target.value })}
                    placeholder="e.g. TECHA12346"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Device Name *</label>
                  <input
                    type="text"
                    required
                    value={deviceForm.name}
                    onChange={e => setDeviceForm({ ...deviceForm, name: e.target.value })}
                    placeholder="e.g. Sensor Node A"
                    className={inputCls}
                  />
                </div>
              </div>

              <MapPicker
                latitude={parseFloat(deviceForm.latitude) || parseFloat(selectedAsset?.latitude) || 26.7271}
                longitude={parseFloat(deviceForm.longitude) || parseFloat(selectedAsset?.longitude) || 88.4315}
                deployedDevices={
                  selectedAsset
                    ? devicesList.filter(d => matchesZone(d, selectedAsset))
                    : []
                }
                height="250px"
                onChange={({ latitude, longitude }) =>
                  setDeviceForm(prev => ({ ...prev, latitude, longitude }))
                }
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Latitude</label>
                  <input
                    type="number"
                    step="any"
                    value={deviceForm.latitude}
                    onChange={e => setDeviceForm({ ...deviceForm, latitude: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Longitude</label>
                  <input
                    type="number"
                    step="any"
                    value={deviceForm.longitude}
                    onChange={e => setDeviceForm({ ...deviceForm, longitude: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setDeviceModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-xs transition-colors cursor-pointer"
                >
                  Attach Device
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sensor Modal (Add Sensor under Monitored Zone) */}
      {sensorModalOpen && selectedAsset && (() => {
        const zoneDevices = devicesList.filter(d => matchesZone(d, selectedAsset));
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
            <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl p-6">
              <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-4">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-emerald-600" />
                  <span>Add Sensor to {selectedAsset.name}</span>
                </h3>
                <button onClick={() => setSensorModalOpen(false)} className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-1 rounded-lg transition-colors cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleSaveSensor} className="space-y-3 text-xs text-slate-700">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">Sensor ID *</label>
                    <input
                      type="text"
                      required
                      value={sensorForm.id}
                      onChange={e => setSensorForm({ ...sensorForm, id: e.target.value })}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">Sensor Type *</label>
                    <select
                      value={sensorForm.instrumentType}
                      onChange={e => {
                        const chosen = masterSensorTypes.find(s => s.type === e.target.value);
                        setSensorForm({
                          ...sensorForm,
                          instrumentType: e.target.value,
                          engineeringUnit: chosen?.unit || sensorForm.engineeringUnit,
                          warning: chosen?.defaultWarning ?? sensorForm.warning,
                          critical: chosen?.defaultCritical ?? sensorForm.critical,
                        });
                      }}
                      className={inputCls}
                    >
                      {masterSensorTypes.map(st => (
                        <option key={st.id || st.type} value={st.type}>{st.type} ({st.unit})</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Parent Device (Datalogger / Node)</label>
                  <select
                    value={sensorForm.associatedDeviceId}
                    onChange={e => setSensorForm({ ...sensorForm, associatedDeviceId: e.target.value })}
                    className={inputCls}
                  >
                    <option value="">Select Device in Zone</option>
                    {zoneDevices.map(d => (
                      <option key={d.id} value={d.deviceCode || d.id}>
                        {d.name} ({d.deviceCode || d.id})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">Unit</label>
                    <input
                      type="text"
                      value={sensorForm.engineeringUnit}
                      onChange={e => setSensorForm({ ...sensorForm, engineeringUnit: e.target.value })}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">Warning</label>
                    <input
                      type="number"
                      step="any"
                      value={sensorForm.warning}
                      onChange={e => setSensorForm({ ...sensorForm, warning: e.target.value })}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">Critical</label>
                    <input
                      type="number"
                      step="any"
                      value={sensorForm.critical}
                      onChange={e => setSensorForm({ ...sensorForm, critical: e.target.value })}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">Serial Number</label>
                    <input
                      type="text"
                      value={sensorForm.serialNumber}
                      onChange={e => setSensorForm({ ...sensorForm, serialNumber: e.target.value })}
                      placeholder="e.g. SN-1001"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-slate-700 font-semibold mb-1">Manufacturer</label>
                    <input
                      type="text"
                      value={sensorForm.manufacturer}
                      onChange={e => setSensorForm({ ...sensorForm, manufacturer: e.target.value })}
                      placeholder="e.g. Encardio-Rite"
                      className={inputCls}
                    />
                  </div>
                </div>
                <div className="pt-3 flex justify-end gap-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setSensorModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs transition-colors cursor-pointer"
                  >
                    Save Sensor
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

    </div>
  );
}
