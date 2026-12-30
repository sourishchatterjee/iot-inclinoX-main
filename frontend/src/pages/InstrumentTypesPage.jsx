import React, { useState, useEffect, useMemo } from 'react';
import { Gauge, Plus, Edit, Trash2, X, Search, CheckCircle2, AlertTriangle, Shield } from 'lucide-react';
import {
  getInstrumentTypes,
  createInstrumentType,
  updateInstrumentType,
  deleteInstrumentType,
  getSensorTypes,
} from '../api/apiClient';

const DEVICE_CATEGORIES = ['Datalogger', 'Standalone device', 'Gateway'];

const DEFAULT_INTERFACES_BY_CATEGORY = {
  Datalogger: 'Vibrating wire, RS485 / Modbus',
  'Standalone device': 'LoRaWAN, Digital',
  Gateway: 'Ethernet / 4G, MQTT',
};

const getDeviceBadgeCls = (category) => {
  if (category === 'Standalone device') return 'bg-purple-50 text-purple-700 border-purple-200';
  if (category === 'Gateway') return 'bg-amber-50 text-amber-800 border-amber-200';
  return 'bg-blue-50 text-blue-700 border-blue-200';
};

export default function InstrumentTypesPage() {
  const [instrumentTypes, setInstrumentTypes] = useState([]);
  const [sensorTypes, setSensorTypes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [deviceFilter, setDeviceFilter] = useState('ALL');
  const [sensorFilter, setSensorFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const [formData, setFormData] = useState({
    deviceCategory: 'Datalogger',
    sensorType: '',
    type: '',
    label: '',
    engUnit: 'kPa',
    rawUnit: 'Hz',
    compatibleInterfacesText: DEFAULT_INTERFACES_BY_CATEGORY.Datalogger,
    color: '#0ea5e9',
    icon: 'gauge',
    description: '',
    isActive: true,
  });

  const inputCls =
    'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 transition-colors';

  const loadData = async () => {
    setLoading(true);
    try {
      const [itRes, stRes] = await Promise.all([
        getInstrumentTypes(),
        getSensorTypes({ activeOnly: true }).catch(() => getSensorTypes().catch(() => ({ sensorTypes: [] }))),
      ]);
      setInstrumentTypes(itRes?.instrumentTypes || []);
      setSensorTypes(stRes?.sensorTypes || []);
    } catch (err) {
      setInstrumentTypes([]);
      setMsg({ type: 'error', text: err.message || 'Failed to load instrument types' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const getSensorsForDeviceCategory = (category) => {
    if (!category || category === 'ALL') return sensorTypes;
    return sensorTypes.filter(
      (s) => (s.deviceCategory || 'Datalogger').toLowerCase() === String(category).toLowerCase()
    );
  };

  const filterSensorOptions = useMemo(
    () => getSensorsForDeviceCategory(deviceFilter),
    [sensorTypes, deviceFilter]
  );

  const modalSensorOptions = useMemo(() => {
    const base = getSensorsForDeviceCategory(formData.deviceCategory);
    if (
      formData.sensorType &&
      !base.some((s) => String(s.type).toLowerCase() === String(formData.sensorType).toLowerCase())
    ) {
      const existing = sensorTypes.find(
        (s) => String(s.type).toLowerCase() === String(formData.sensorType).toLowerCase()
      );
      return existing ? [existing, ...base] : [{ type: formData.sensorType, unit: formData.engUnit }, ...base];
    }
    return base;
  }, [sensorTypes, formData.deviceCategory, formData.sensorType, formData.engUnit]);

  const handleDeviceFilterChange = (nextDev) => {
    setDeviceFilter(nextDev);
    if (nextDev !== 'ALL' && sensorFilter !== 'ALL') {
      const valid = getSensorsForDeviceCategory(nextDev).some(
        (s) => String(s.type).toLowerCase() === String(sensorFilter).toLowerCase()
      );
      if (!valid) setSensorFilter('ALL');
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return instrumentTypes.filter((item) => {
      const devCat = item.deviceCategory || 'Datalogger';
      if (deviceFilter !== 'ALL' && devCat !== deviceFilter) return false;
      if (
        sensorFilter !== 'ALL' &&
        String(item.sensorType || '').toLowerCase() !== String(sensorFilter).toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        String(item.type || '').toLowerCase().includes(q) ||
        String(item.label || '').toLowerCase().includes(q) ||
        String(item.deviceCategory || '').toLowerCase().includes(q) ||
        String(item.sensorType || '').toLowerCase().includes(q) ||
        String(item.engUnit || '').toLowerCase().includes(q) ||
        String(item.description || '').toLowerCase().includes(q)
      );
    });
  }, [instrumentTypes, search, deviceFilter, sensorFilter]);

  const applySensorDefaults = (prevForm, sensorObj, nextCategory, overwriteIdentity = true) => {
    if (!sensorObj) {
      return {
        ...prevForm,
        deviceCategory: nextCategory,
        sensorType: '',
      };
    }
    const prevMatchedDefault =
      !prevForm.type ||
      prevForm.type === prevForm.sensorType;
    const shouldFillIdentity = overwriteIdentity || prevMatchedDefault;
    return {
      ...prevForm,
      deviceCategory: nextCategory,
      sensorType: sensorObj.type,
      type: shouldFillIdentity ? sensorObj.type : prevForm.type,
      label: shouldFillIdentity ? sensorObj.type : prevForm.label,
      engUnit: sensorObj.unit || prevForm.engUnit || 'unit',
      rawUnit: sensorObj.rawUnit || sensorObj.unit || prevForm.rawUnit || 'Hz',
      color: sensorObj.color || prevForm.color || '#0ea5e9',
      compatibleInterfacesText:
        prevForm.compatibleInterfacesText ||
        DEFAULT_INTERFACES_BY_CATEGORY[nextCategory] ||
        'Vibrating wire, RS485 / Modbus',
      description: sensorObj.description || prevForm.description || '',
    };
  };

  const handleOpenAdd = () => {
    setEditingItem(null);
    const defaultCategory = deviceFilter !== 'ALL' ? deviceFilter : 'Datalogger';
    const matchingSensors = getSensorsForDeviceCategory(defaultCategory);
    const preselectedSensor =
      (sensorFilter !== 'ALL' &&
        matchingSensors.find((s) => String(s.type).toLowerCase() === String(sensorFilter).toLowerCase())) ||
      matchingSensors[0] ||
      null;

    const baseForm = {
      deviceCategory: defaultCategory,
      sensorType: '',
      type: '',
      label: '',
      engUnit: 'kPa',
      rawUnit: 'Hz',
      compatibleInterfacesText:
        DEFAULT_INTERFACES_BY_CATEGORY[defaultCategory] || 'Vibrating wire, RS485 / Modbus',
      color: '#0ea5e9',
      icon: 'gauge',
      description: '',
      isActive: true,
    };

    setFormData(preselectedSensor ? applySensorDefaults(baseForm, preselectedSensor, defaultCategory, true) : baseForm);
    setModalOpen(true);
  };

  const handleOpenEdit = (item) => {
    setEditingItem(item);
    const category = item.deviceCategory || 'Datalogger';
    setFormData({
      deviceCategory: category,
      sensorType: item.sensorType || '',
      type: item.type || '',
      label: item.label || item.type || '',
      engUnit: item.engUnit || 'unit',
      rawUnit: item.rawUnit || 'Hz',
      compatibleInterfacesText: Array.isArray(item.compatibleInterfaces) ? item.compatibleInterfaces.join(', ') : '',
      color: item.color || '#0ea5e9',
      icon: item.icon || 'gauge',
      description: item.description || '',
      isActive: item.isActive !== false,
    });
    setModalOpen(true);
  };

  const handleModalDeviceChange = (nextCategory) => {
    const matching = getSensorsForDeviceCategory(nextCategory);
    const nextInterfaces = DEFAULT_INTERFACES_BY_CATEGORY[nextCategory] || formData.compatibleInterfacesText;
    const currentStillValid = matching.some(
      (s) => String(s.type).toLowerCase() === String(formData.sensorType).toLowerCase()
    );

    if (currentStillValid) {
      setFormData((prev) => ({
        ...prev,
        deviceCategory: nextCategory,
        compatibleInterfacesText: editingItem ? prev.compatibleInterfacesText : nextInterfaces,
      }));
      return;
    }

    const firstSensor = !editingItem ? matching[0] || null : null;
    setFormData((prev) =>
      applySensorDefaults(
        {
          ...prev,
          compatibleInterfacesText: editingItem ? prev.compatibleInterfacesText : nextInterfaces,
        },
        firstSensor,
        nextCategory,
        !editingItem
      )
    );
  };

  const handleModalSensorChange = (selectedType) => {
    const found = sensorTypes.find((s) => s.type === selectedType) || null;
    setFormData((prev) => applySensorDefaults(prev, found, prev.deviceCategory, !editingItem));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    const payload = {
      deviceCategory: formData.deviceCategory || 'Datalogger',
      sensorType: formData.sensorType || null,
      type: formData.type,
      label: formData.label || formData.type,
      engUnit: formData.engUnit,
      rawUnit: formData.rawUnit,
      compatibleInterfaces: formData.compatibleInterfacesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      color: formData.color,
      icon: formData.icon,
      description: formData.description,
      isActive: formData.isActive,
    };
    try {
      if (editingItem?.id) {
        const res = await updateInstrumentType(editingItem.id, payload);
        const updated = res?.instrumentType || { ...editingItem, ...payload };
        setInstrumentTypes((prev) => prev.map((a) => (a.id === editingItem.id ? updated : a)));
        setMsg({ type: 'success', text: `Instrument Type "${payload.type}" updated.` });
      } else {
        const res = await createInstrumentType(payload);
        if (res?.instrumentType) {
          setInstrumentTypes((prev) => [...prev, res.instrumentType]);
        } else {
          loadData();
        }
        setMsg({ type: 'success', text: `Instrument Type "${payload.type}" created.` });
      }
      setModalOpen(false);
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Error saving instrument type' });
    } finally {
      setTimeout(() => setMsg({ type: '', text: '' }), 3500);
    }
  };

  const handleDelete = async (item) => {
    if (!item?.id) return;
    if (!window.confirm(`Delete instrument type "${item.type}"?`)) return;
    try {
      await deleteInstrumentType(item.id);
      setInstrumentTypes((prev) => prev.filter((a) => a.id !== item.id));
      setMsg({ type: 'success', text: `Instrument Type "${item.type}" deleted.` });
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Failed to delete instrument type' });
    } finally {
      setTimeout(() => setMsg({ type: '', text: '' }), 3500);
    }
  };

  return (
    <div className="space-y-4">
      {msg.text && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold border ${
            msg.type === 'error'
              ? 'bg-red-50 text-red-700 border-red-200'
              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
          }`}
        >
          {msg.type === 'error' ? <AlertTriangle className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
          <span>{msg.text}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-blue-600 mb-0.5">
            <Shield className="w-3.5 h-3.5" />
            <span>Master &bull; Instrument Type Catalog</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Instrument Types</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {instrumentTypes.length} registered instrument types &bull; {instrumentTypes.filter((a) => a.isActive !== false).length} active
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg shadow-xs transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Instrument Type</span>
        </button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              Master Instrument Types Directory
            </span>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
              {filtered.length} showing
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={deviceFilter}
              onChange={(e) => handleDeviceFilterChange(e.target.value)}
              aria-label="Filter by Main Device"
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="ALL">All Devices</option>
              {DEVICE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <select
              value={sensorFilter}
              onChange={(e) => setSensorFilter(e.target.value)}
              aria-label="Filter by Sensor"
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 focus:outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="ALL">All Sensors ({filterSensorOptions.length})</option>
              {filterSensorOptions.map((st) => (
                <option key={st.type} value={st.type}>
                  {st.type} ({st.unit})
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search instrument type, unit..."
                className="w-full sm:w-56 rounded-full border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-blue-50/60 border-b border-blue-100 text-blue-700 font-semibold text-[12px]">
                <th className="py-3.5 px-4 w-12 text-center">#</th>
                <th className="py-3.5 px-4">Instrument Type</th>
                <th className="py-3.5 px-4">Main Device &amp; Sensor</th>
                <th className="py-3.5 px-4">Engineering / Raw Unit</th>
                <th className="py-3.5 px-4">Compatible Interfaces</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                <th className="py-3.5 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {loading && instrumentTypes.length === 0 ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={`skel-${idx}`}>
                    <td colSpan={7} className="py-3 px-4">
                      <div className="h-8 rounded-xl bg-slate-100 animate-pulse" />
                    </td>
                  </tr>
                ))
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400 text-xs">
                    No instrument types found.
                  </td>
                </tr>
              ) : (
                filtered.map((item, idx) => {
                  const devCat = item.deviceCategory || 'Datalogger';
                  return (
                    <tr key={item.id || item.type} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3 px-4 text-center text-slate-400 font-mono">{idx + 1}</td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="w-3 h-3 rounded-full shrink-0 border border-black/10"
                            style={{ backgroundColor: item.color || '#0ea5e9' }}
                          />
                          <div>
                            <div className="font-bold text-slate-900">{item.label || item.type}</div>
                            {item.description && (
                              <div className="text-[11px] text-slate-500 line-clamp-1 max-w-md">{item.description}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${getDeviceBadgeCls(devCat)}`}>
                            {devCat}
                          </span>
                          {item.sensorType && (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                              {item.sensorType}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-700">
                        {item.engUnit} ({item.rawUnit})
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {(Array.isArray(item.compatibleInterfaces) ? item.compatibleInterfaces : []).map((iface) => (
                            <span key={iface} className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700">
                              {iface}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            item.isActive !== false
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-slate-100 text-slate-500 border border-slate-200'
                          }`}
                        >
                          {item.isActive !== false ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => handleOpenEdit(item)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-blue-600 hover:bg-blue-50 transition-colors cursor-pointer"
                            title="Edit Instrument Type"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(item)}
                            className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title="Delete Instrument Type"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Gauge className="w-4 h-4 text-blue-600" />
                <span>{editingItem ? 'Edit Instrument Type' : 'Create Instrument Type'}</span>
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-1 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3 text-xs text-slate-700">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Main Device *</label>
                  <select
                    required
                    value={formData.deviceCategory}
                    onChange={(e) => handleModalDeviceChange(e.target.value)}
                    className={inputCls}
                  >
                    {DEVICE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Sensor *</label>
                  <select
                    required
                    value={formData.sensorType}
                    onChange={(e) => handleModalSensorChange(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">Select sensor for {formData.deviceCategory}...</option>
                    {modalSensorOptions.map((st) => (
                      <option key={st.type} value={st.type}>
                        {st.type} ({st.unit})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Type Key *</label>
                  <input
                    type="text"
                    required
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                    placeholder="e.g. Piezometer, Tiltmeter"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Display Label *</label>
                  <input
                    type="text"
                    required
                    value={formData.label}
                    onChange={(e) => setFormData({ ...formData, label: e.target.value })}
                    placeholder="e.g. Piezometer"
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Engineering Unit *</label>
                  <input
                    type="text"
                    required
                    value={formData.engUnit}
                    onChange={(e) => setFormData({ ...formData, engUnit: e.target.value })}
                    placeholder="kPa, mm, deg"
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Raw Unit</label>
                  <input
                    type="text"
                    value={formData.rawUnit}
                    onChange={(e) => setFormData({ ...formData, rawUnit: e.target.value })}
                    placeholder="Hz, mV/V"
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Compatible Interfaces (comma-separated)</label>
                <input
                  type="text"
                  value={formData.compatibleInterfacesText}
                  onChange={(e) => setFormData({ ...formData, compatibleInterfacesText: e.target.value })}
                  placeholder="Vibrating wire, 4-20 mA, RS485 / Modbus"
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={formData.color || '#0ea5e9'}
                      onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                      className="h-9 w-12 rounded-lg border border-slate-200 cursor-pointer p-0.5 bg-white"
                    />
                    <input
                      type="text"
                      value={formData.color || '#0ea5e9'}
                      onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                </div>
                <div className="flex items-end pb-1.5">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formData.isActive}
                      onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="font-semibold text-slate-700">Active in Instrument Dropdowns</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Describe measurement principle and deployment..."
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
                  Save Instrument Type
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
