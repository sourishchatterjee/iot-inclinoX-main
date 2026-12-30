import React, { useState, useEffect, useMemo } from 'react';
import { Cpu, Plus, Edit, Trash2, X, Search, CheckCircle2, AlertTriangle, Shield } from 'lucide-react';
import { getSensorTypes, createSensorType, updateSensorType, deleteSensorType } from '../api/apiClient';

export default function SensorTypesPage() {
  const [sensorTypes, setSensorTypes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const [formData, setFormData] = useState({
    type: '',
    parameterName: '',
    unit: 'deg',
    rawUnit: 'deg',
    defaultWarning: 10,
    defaultCritical: 20,
    color: '#0284c7',
    description: '',
    isActive: true,
  });

  const inputCls =
    'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 transition-colors';

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await getSensorTypes();
      setSensorTypes(res?.sensorTypes || []);
    } catch (err) {
      setSensorTypes([]);
      setMsg({ type: 'error', text: err.message || 'Failed to load sensor types' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sensorTypes;
    return sensorTypes.filter((item) =>
      String(item.type || '').toLowerCase().includes(q) ||
      String(item.parameterName || '').toLowerCase().includes(q) ||
      String(item.unit || '').toLowerCase().includes(q) ||
      String(item.description || '').toLowerCase().includes(q)
    );
  }, [sensorTypes, search]);

  const handleOpenAdd = () => {
    setEditingItem(null);
    setFormData({
      type: '',
      parameterName: '',
      unit: 'deg',
      rawUnit: 'deg',
      defaultWarning: 10,
      defaultCritical: 20,
      color: '#0284c7',
      description: '',
      isActive: true,
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (item) => {
    setEditingItem(item);
    setFormData({
      type: item.type || '',
      parameterName: item.parameterName || '',
      unit: item.unit || 'unit',
      rawUnit: item.rawUnit || item.unit || 'unit',
      defaultWarning: item.defaultWarning ?? 10,
      defaultCritical: item.defaultCritical ?? 20,
      color: item.color || '#0284c7',
      description: item.description || '',
      isActive: item.isActive !== false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editingItem?.id) {
        const res = await updateSensorType(editingItem.id, formData);
        const updated = res?.sensorType || { ...editingItem, ...formData };
        setSensorTypes((prev) => prev.map((a) => (a.id === editingItem.id ? updated : a)));
        setMsg({ type: 'success', text: `Sensor Type "${formData.type}" updated.` });
      } else {
        const res = await createSensorType(formData);
        if (res?.sensorType) {
          setSensorTypes((prev) => [...prev, res.sensorType]);
        } else {
          loadData();
        }
        setMsg({ type: 'success', text: `Sensor Type "${formData.type}" created.` });
      }
      setModalOpen(false);
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Error saving sensor type' });
    } finally {
      setTimeout(() => setMsg({ type: '', text: '' }), 3500);
    }
  };

  const handleDelete = async (item) => {
    if (!item?.id) return;
    if (!window.confirm(`Delete sensor type "${item.type}"?`)) return;
    try {
      await deleteSensorType(item.id);
      setSensorTypes((prev) => prev.filter((a) => a.id !== item.id));
      setMsg({ type: 'success', text: `Sensor Type "${item.type}" deleted.` });
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Failed to delete sensor type' });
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

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-blue-600 mb-0.5">
            <Shield className="w-3.5 h-3.5" />
            <span>Master &bull; Sensor Type Catalog</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Sensor Types</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {sensorTypes.length} disaster-management sensor types &bull; {sensorTypes.filter((a) => a.isActive !== false).length} active
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg shadow-xs transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Sensor Type</span>
        </button>
      </div>

      {/* Table Card */}
      <div className="rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              Master Sensor Types Directory
            </span>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
              {filtered.length} showing
            </span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search sensor type, parameter, unit..."
              className="w-full sm:w-64 rounded-full border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-blue-50/60 border-b border-blue-100 text-blue-700 font-semibold text-[12px]">
                <th className="py-3.5 px-4 w-12 text-center">#</th>
                <th className="py-3.5 px-4">Sensor Type</th>
                <th className="py-3.5 px-4">Canonical Parameter</th>
                <th className="py-3.5 px-4">Unit / Raw</th>
                <th className="py-3.5 px-4">Default Thresholds</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                <th className="py-3.5 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {loading && sensorTypes.length === 0 ? (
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
                    No sensor types found.
                  </td>
                </tr>
              ) : (
                filtered.map((item, idx) => (
                  <tr key={item.id || item.type} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3 px-4 text-center text-slate-400 font-mono">{idx + 1}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-3 h-3 rounded-full shrink-0 border border-black/10"
                          style={{ backgroundColor: item.color || '#0284c7' }}
                        />
                        <div>
                          <div className="font-bold text-slate-900">{item.type}</div>
                          {item.description && (
                            <div className="text-[11px] text-slate-500 line-clamp-1 max-w-md">{item.description}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-700">{item.parameterName}</td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-700">
                      {item.unit} {item.rawUnit && item.rawUnit !== item.unit ? `(${item.rawUnit})` : ''}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px]">
                      <span className="text-amber-700 font-semibold">W: {item.defaultWarning ?? 10}</span>
                      <span className="mx-1.5 text-slate-300">|</span>
                      <span className="text-red-700 font-semibold">C: {item.defaultCritical ?? 20}</span>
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
                          title="Edit Sensor Type"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(item)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          title="Delete Sensor Type"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-2xl p-6">
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 mb-4">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Cpu className="w-4 h-4 text-blue-600" />
                <span>{editingItem ? 'Edit Sensor Type' : 'Create Sensor Type'}</span>
              </h3>
              <button
                onClick={() => setModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 hover:bg-slate-100 p-1 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3 text-xs text-slate-700">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Sensor Type Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                    placeholder="e.g. Piezometer, Tilt Meter"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Canonical Parameter *</label>
                  <input
                    type="text"
                    required
                    value={formData.parameterName}
                    onChange={(e) => setFormData({ ...formData, parameterName: e.target.value })}
                    placeholder="e.g. porePressure, angularDisplacement"
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-4 gap-2">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Unit *</label>
                  <input
                    type="text"
                    required
                    value={formData.unit}
                    onChange={(e) => setFormData({ ...formData, unit: e.target.value })}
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
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Warning</label>
                  <input
                    type="number"
                    step="any"
                    value={formData.defaultWarning}
                    onChange={(e) => setFormData({ ...formData, defaultWarning: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Critical</label>
                  <input
                    type="number"
                    step="any"
                    value={formData.defaultCritical}
                    onChange={(e) => setFormData({ ...formData, defaultCritical: e.target.value })}
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={formData.color || '#0284c7'}
                      onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                      className="h-9 w-12 rounded-lg border border-slate-200 cursor-pointer p-0.5 bg-white"
                    />
                    <input
                      type="text"
                      value={formData.color || '#0284c7'}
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
                    <span className="font-semibold text-slate-700">Active in Sensor Dropdowns</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Describe measurement principle and geotechnical usage..."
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
                  Save Sensor Type
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

