import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Trash2, FileDown, RefreshCw } from 'lucide-react';
import {
  getSmartWallCadModels,
  reparseSmartWallCadModel,
  deleteSmartWallCadModel,
  getOrganizations,
  getProjects,
  getSites,
  formatAssetUrl,
} from '../../api/apiClient';
import HierarchySelector from '../../components/smartwall/HierarchySelector';

function CadStatusBadge({ status }) {
  const s = String(status || 'PARSED').toUpperCase();
  const cls = s === 'FAILED'
    ? 'bg-red-50 text-red-700 border-red-200'
    : 'bg-emerald-50 text-emerald-700 border-emerald-200';
  const label = s === 'FAILED' ? 'Failed' : 'Parsed';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[11px] rounded border ${cls}`}>
      {label}
    </span>
  );
}

export default function CadTo3DPage() {
  const navigate = useNavigate();

  const [models, setModels] = useState([]);
  const [orgs, setOrgs] = useState([]);
  const [projects, setProjects] = useState([]);
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [hierarchy, setHierarchy] = useState({ organizationId: null, projectId: null, siteId: null });
  const [formatFilter, setFormatFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cadRes, orgRes, projRes, siteRes] = await Promise.all([
        getSmartWallCadModels({
          organizationId: hierarchy.organizationId,
          projectId: hierarchy.projectId,
          siteId: hierarchy.siteId,
          fileFormat: formatFilter,
          search,
        }),
        getOrganizations().catch(() => ({ organizations: [] })),
        getProjects().catch(() => ({ projects: [] })),
        getSites().catch(() => ({ sites: [] })),
      ]);
      let list = Array.isArray(cadRes?.models) ? cadRes.models : [];
      if (statusFilter) {
        list = list.filter((m) => String(m.status || '').toUpperCase() === statusFilter);
      }
      setModels(list);
      setOrgs(Array.isArray(orgRes?.organizations) ? orgRes.organizations : []);
      setProjects(Array.isArray(projRes?.projects) ? projRes.projects : []);
      setSites(Array.isArray(siteRes?.sites) ? siteRes.sites : []);
    } catch (err) {
      setError(err?.message || 'Failed to load CAD models');
    } finally {
      setLoading(false);
    }
  }, [hierarchy, formatFilter, statusFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleReparse = async (m) => {
    try {
      const res = await reparseSmartWallCadModel(m.id);
      if (res?.model) {
        setModels((prev) => prev.map((x) => (x.id === m.id ? res.model : x)));
      }
    } catch (err) {
      setError(err?.message || 'Re-parse failed');
    }
  };

  const handleDelete = async (m) => {
    if (!window.confirm(`Delete CAD model "${m.name}"?`)) return;
    try {
      await deleteSmartWallCadModel(m.id);
      setModels((prev) => prev.filter((x) => x.id !== m.id));
    } catch (err) {
      setError(err?.message || 'Delete failed');
    }
  };

  const getViewPath = (m, tab) => `/smartwall/cad-3d/${m.id}?tab=${tab}`;

  const formatBytes = (bytes) => {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="space-y-4">
      {/* Simple Header — matches SmartWallDesignsPage */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg text-slate-900">CAD to 3D Models</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            AutoCAD .dwg and .dxf files organized by organization, project, and location with automated 3D generation
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/smartwall/cad-3d/new')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Upload CAD file
          </button>
        </div>
      </div>

      {/* Filters — matches SmartWallDesignsPage */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <HierarchySelector
          organizations={orgs}
          projects={projects}
          sites={sites}
          organizationId={hierarchy.organizationId}
          projectId={hierarchy.projectId}
          siteId={hierarchy.siteId}
          onChange={setHierarchy}
          compact
        />
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, code, or CAD filename"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-blue-500"
            />
          </div>
          <select
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
          >
            <option value="">All formats</option>
            <option value="DWG">AutoCAD DWG (.dwg)</option>
            <option value="DXF">AutoCAD DXF (.dxf)</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
          >
            <option value="">All statuses</option>
            <option value="PARSED">Parsed</option>
            <option value="FAILED">Failed</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Simple Table with direct Table / Original view / 3D View Buttons */}
      <div className="bg-white border border-slate-200 rounded-lg">
        <div className="overflow-x-auto md:overflow-visible">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">CAD Model</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Format</th>
                <th className="px-4 py-3">Geometry</th>
                <th className="px-4 py-3">Size</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Views</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="8" className="px-4 py-10 text-center text-slate-500">
                    Loading CAD models...
                  </td>
                </tr>
              ) : models.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-4 py-10 text-center text-slate-500">
                    No CAD models found. Click &ldquo;Upload CAD file&rdquo; to upload a .dwg or .dxf drawing and generate a 3D model.
                  </td>
                </tr>
              ) : (
                models.map((m) => {
                  const p = m.extractedParams || {};
                  return (
                    <tr key={m.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 max-w-[200px]">
                        <div className="relative group">
                          <button
                            type="button"
                            onClick={() => navigate(getViewPath(m, '3d'))}
                            title={`${m.name}\n${m.cadCode} · ${m.originalFileName}`}
                            className="text-left hover:text-blue-600 cursor-pointer w-full"
                          >
                            <div className="text-slate-900 truncate">{m.name}</div>
                            <div className="text-xs text-slate-500 truncate">{m.cadCode}</div>
                          </button>
                          <div className="hidden group-hover:block absolute left-0 bottom-full mb-1.5 z-30 w-80 p-2.5 rounded-lg bg-slate-900 text-white text-xs shadow-lg pointer-events-none">
                            <div className="font-medium break-all">{m.name}</div>
                            <div className="text-[11px] text-slate-300 mt-1 break-all">
                              {m.cadCode} · {m.originalFileName}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div className="text-slate-700">{m.Organization?.name || '—'}</div>
                        <div className="text-slate-500">{m.Project?.name || '—'} / {m.Site?.name || m.siteId || '—'}</div>
                        {Number.isFinite(parseFloat(m.latitude)) && Number.isFinite(parseFloat(m.longitude)) && (
                          <div className="text-[11px] font-mono text-blue-600 mt-0.5">
                            {parseFloat(m.latitude).toFixed(4)}°, {parseFloat(m.longitude).toFixed(4)}°
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div>{m.fileFormat}</div>
                        <div className="text-slate-500">{m.dwgVersion || 'CAD Drawing'}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div>
                          {p.wallLengthM ?? m.bounds?.width ?? 0} m × {p.maxWallHeightM ?? m.bounds?.height ?? 0} m
                        </div>
                        <div className="text-slate-500">
                          {m.layerCount} layers · {p.panelCount ?? 0} panels · {p.reinforcementStripCount ?? 0} straps
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs whitespace-nowrap">{formatBytes(m.fileSizeBytes)}</td>
                      <td className="px-4 py-3">
                        <CadStatusBadge status={m.status} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="inline-flex items-center gap-1 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => navigate(getViewPath(m, 'table'))}
                            className="px-2.5 py-1 text-xs rounded border border-slate-200 bg-white hover:bg-slate-100 cursor-pointer"
                          >
                            Table
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(getViewPath(m, '2d'))}
                            className="px-2.5 py-1 text-xs rounded border border-slate-200 bg-white hover:bg-slate-100 cursor-pointer"
                          >
                            Original view
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(getViewPath(m, '3d'))}
                            className="px-2.5 py-1 text-xs rounded border border-[#1f2937] bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer"
                          >
                            3D
                          </button>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => navigate(`/smartwall/cad-3d/${m.id}/edit`)}
                            className="px-2.5 py-1 text-xs rounded border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReparse(m)}
                            title="Re-parse CAD file"
                            className="px-2.5 py-1 text-xs rounded border border-slate-200 bg-white hover:bg-slate-50 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                          >
                            <RefreshCw className="w-3 h-3 shrink-0" />
                            <span>Re-parse</span>
                          </button>
                          {m.fileUrl && (
                            <a
                              href={formatAssetUrl(m.fileUrl)}
                              download={m.originalFileName}
                              title="Download original CAD"
                              className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(m)}
                            title="Delete"
                            className="p-1.5 rounded border border-slate-200 bg-white hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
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
    </div>
  );
}
