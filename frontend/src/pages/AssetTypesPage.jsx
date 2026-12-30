import React, { useState, useEffect, useMemo } from 'react';
import { Layers, Plus, Edit, Trash2, X, Search, CheckCircle2, AlertTriangle, Shield } from 'lucide-react';
import { getAssetTypes, createAssetType, updateAssetType, deleteAssetType } from '../api/apiClient';

const ASSET_CATEGORIES = [
  'Slope & Landslide',
  'Retaining & Earth Structures',
  'Hydro & Dam Infrastructure',
  'Hydro & Flood',
  'Transport & Bridges',
  'Underground & Tunnels',
  'Mining & Industrial',
  'Coastal & Storm Surge',
  'Lifeline Corridors',
  'Critical Infrastructure',
  'Energy & Grid',
  'Geohazard & Seismic',
  'Disaster Management',
];

const ICON_OPTIONS = [
  'Mountain',
  'Shield',
  'Waves',
  'Layers',
  'Box',
  'Activity',
  'AlertTriangle',
  'Building2',
  'Zap',
];

export default function AssetTypesPage() {
  const [assetTypes, setAssetTypes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const [formData, setFormData] = useState({
    type: '',
    assetCategory: 'Slope & Landslide',
    hazardType: '',
    color: '#0284c7',
    icon: 'Mountain',
    description: '',
    isActive: true,
  });

  const inputCls =
    'w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:border-blue-500 transition-colors';

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await getAssetTypes();
      setAssetTypes(res?.assetTypes || []);
    } catch (err) {
      setAssetTypes([]);
      setMsg({ type: 'error', text: err.message || 'Failed to load asset types' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const categories = useMemo(() => {
    const set = new Set(ASSET_CATEGORIES);
    assetTypes.forEach((a) => {
      if (a.assetCategory) set.add(a.assetCategory);
    });
    return Array.from(set);
  }, [assetTypes]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assetTypes.filter((item) => {
      const catOk = categoryFilter === 'ALL' || item.assetCategory === categoryFilter;
      if (!catOk) return false;
      if (!q) return true;
      return (
        String(item.type || '').toLowerCase().includes(q) ||
        String(item.assetCategory || '').toLowerCase().includes(q) ||
        String(item.hazardType || '').toLowerCase().includes(q) ||
        String(item.description || '').toLowerCase().includes(q)
      );
    });
  }, [assetTypes, search, categoryFilter]);

  const handleOpenAdd = () => {
    setEditingItem(null);
    setFormData({
      type: '',
      assetCategory: 'Slope & Landslide',
      hazardType: '',
      color: '#0284c7',
      icon: 'Mountain',
      description: '',
      isActive: true,
    });
    setModalOpen(true);
  };

  const handleOpenEdit = (item) => {
    setEditingItem(item);
    setFormData({
      type: item.type || '',
      assetCategory: item.assetCategory || 'Disaster Management',
      hazardType: item.hazardType || '',
      color: item.color || '#0284c7',
      icon: item.icon || 'Mountain',
      description: item.description || '',
      isActive: item.isActive !== false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      if (editingItem?.id) {
        const res = await updateAssetType(editingItem.id, formData);
        const updated = res?.assetType || { ...editingItem, ...formData };
        setAssetTypes((prev) => prev.map((a) => (a.id === editingItem.id ? updated : a)));
        setMsg({ type: 'success', text: `Asset Type "${formData.type}" updated.` });
      } else {
        const res = await createAssetType(formData);
        if (res?.assetType) {
          setAssetTypes((prev) => [...prev, res.assetType]);
        } else {
          loadData();
        }
        setMsg({ type: 'success', text: `Asset Type "${formData.type}" created.` });
      }
      setModalOpen(false);
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Error saving asset type' });
    } finally {
      setTimeout(() => setMsg({ type: '', text: '' }), 3500);
    }
  };

  const handleDelete = async (item) => {
    if (!item?.id) return;
    if (!window.confirm(`Delete asset type "${item.type}"?`)) return;
    try {
      await deleteAssetType(item.id);
      setAssetTypes((prev) => prev.filter((a) => a.id !== item.id));
      setMsg({ type: 'success', text: `Asset Type "${item.type}" deleted.` });
    } catch (err) {
      setMsg({ type: 'error', text: err.message || 'Failed to delete asset type' });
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
            <span>Master &bull; Asset Type Catalog</span>
          </div>
          <h2 className="text-xl font-bold text-slate-900">Asset Types</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {assetTypes.length} disaster-management &amp; structural asset types &bull; {assetTypes.filter((a) => a.isActive !== false).length} active
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          className="flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs rounded-lg shadow-xs transition-all cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Asset Type</span>
        </button>
      </div>

      {/* Table Card */}
      <div className="rounded-2xl border border-slate-200 bg-white text-slate-900 shadow-xs overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-blue-600">
              Master Asset Types Directory
            </span>
            <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-100">
              {filtered.length} showing
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700 focus:outline-none focus:border-blue-500"
            >
              <option value="ALL">All Categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search asset type, category, hazard..."
                className="w-full sm:w-64 rounded-full border border-slate-200 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-blue-50/60 border-b border-blue-100 text-blue-700 font-semibold text-[12px]">
                <th className="py-3.5 px-4 w-12 text-center">#</th>
                <th className="py-3.5 px-4">Asset Type</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4">Default Hazard</th>
                <th className="py-3.5 px-4">Color</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                <th className="py-3.5 px-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-800">
              {loading && assetTypes.length === 0 ? (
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
                    No asset types found.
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
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                        {item.assetCategory}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-600">{item.hazardType || '—'}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2 font-mono text-[11px] text-slate-600">
                        <span
                          className="w-4 h-4 rounded border border-slate-200 inline-block"
                          style={{ backgroundColor: item.color || '#0284c7' }}
                        />
                        <span>{item.color || '#0284c7'}</span>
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
                          title="Edit Asset Type"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(item)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          title="Delete Asset Type"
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
                <Layers className="w-4 h-4 text-blue-600" />
                <span>{editingItem ? 'Edit Asset Type' : 'Create Asset Type'}</span>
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
                  <label className="block text-slate-700 font-semibold mb-1">Asset Type Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                    placeholder="e.g. Slope, RS Wall, Dam & Reservoir"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Category *</label>
                  <select
                    value={formData.assetCategory}
                    onChange={(e) => setFormData({ ...formData, assetCategory: e.target.value })}
                    className={inputCls}
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Default Hazard Type</label>
                  <input
                    type="text"
                    value={formData.hazardType}
                    onChange={(e) => setFormData({ ...formData, hazardType: e.target.value })}
                    placeholder="e.g. Slope Failure / Landslide"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Icon</label>
                  <select
                    value={formData.icon}
                    onChange={(e) => setFormData({ ...formData, icon: e.target.value })}
                    className={inputCls}
                  >
                    {ICON_OPTIONS.map((ic) => (
                      <option key={ic} value={ic}>
                        {ic}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Map / Badge Color</label>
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
                    <span className="font-semibold text-slate-700">Active in Zone Dropdowns</span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Describe monitoring scope, failure modes, and typical sensors..."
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
                  Save Asset Type
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

