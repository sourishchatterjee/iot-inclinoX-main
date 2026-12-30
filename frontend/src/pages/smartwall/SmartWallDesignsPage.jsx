import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Trash2, FileDown } from 'lucide-react';
import {
  getSmartWallDesigns,
  deleteSmartWallDesign,
  compareSmartWallStandards,
  getOrganizations,
  getProjects,
  getSites,
} from '../../api/apiClient';
import HierarchySelector from '../../components/smartwall/HierarchySelector';
import SmartWallStatusBadge from '../../components/smartwall/SmartWallStatusBadge';
import StructureTypeIcon from '../../components/smartwall/StructureTypeIcon';
import { resolveSmartWallTypeKey } from '../../utils/smartwallTypes';
import { exportSmartWallDesignPdf } from '../../utils/smartwallPdfExporter';

export default function SmartWallDesignsPage() {
  const navigate = useNavigate();
  const [designs, setDesigns] = useState([]);
  const [orgs, setOrgs] = useState([]);
  const [projects, setProjects] = useState([]);
  const [sites, setSites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [hierarchy, setHierarchy] = useState({ organizationId: null, projectId: null, siteId: null });
  const [designTypeFilter, setDesignTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');

  const [compareModal, setCompareModal] = useState({ open: false, loading: false, design: null, results: [] });

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [designsRes, orgRes, projRes, siteRes] = await Promise.all([
        getSmartWallDesigns({
          organizationId: hierarchy.organizationId,
          projectId: hierarchy.projectId,
          siteId: hierarchy.siteId,
          designType: designTypeFilter,
          status: statusFilter,
          search,
        }),
        getOrganizations().catch(() => ({ organizations: [] })),
        getProjects().catch(() => ({ projects: [] })),
        getSites().catch(() => ({ sites: [] })),
      ]);
      setDesigns(Array.isArray(designsRes?.designs) ? designsRes.designs : []);
      setOrgs(Array.isArray(orgRes?.organizations) ? orgRes.organizations : []);
      setProjects(Array.isArray(projRes?.projects) ? projRes.projects : []);
      setSites(Array.isArray(siteRes?.sites) ? siteRes.sites : []);
    } catch (err) {
      setError(err?.message || 'Failed to load designs');
    } finally {
      setLoading(false);
    }
  }, [hierarchy, designTypeFilter, statusFilter, search]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDelete = async (design) => {
    if (!window.confirm(`Delete "${design.name}"?`)) return;
    try {
      await deleteSmartWallDesign(design.id);
      setDesigns((prev) => prev.filter((d) => d.id !== design.id));
    } catch (err) {
      setError(err?.message || 'Delete failed');
    }
  };

  const handleCompare = async (design) => {
    setCompareModal({ open: true, loading: true, design, results: [] });
    try {
      const res = await compareSmartWallStandards(design.id);
      setCompareModal({ open: true, loading: false, design, results: res?.comparison?.results || [] });
    } catch (err) {
      setError(err?.message || 'Comparison failed');
      setCompareModal({ open: false, loading: false, design: null, results: [] });
    }
  };

  const getViewPath = (d, tab) => {
    const base = d.designType === 'QUICK_PAVEMENT'
      ? `/smartwall/quick-design/${d.id}/3d`
      : `/smartwall/structure/${d.id}/3d`;
    return `${base}?tab=${tab}`;
  };
  const openEditor = (d) => {
    navigate(d.designType === 'QUICK_PAVEMENT' ? `/smartwall/quick-design/${d.id}` : `/smartwall/structure/${d.id}`);
  };

  return (
    <div className="space-y-4">
      {/* Simple Header */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg text-slate-900">SmartWall Designs</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Structure designs and quick pavement designs organized by organization, project, and location
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => navigate('/smartwall/quick-design')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New quick design
          </button>
          <button
            type="button"
            onClick={() => navigate('/smartwall/structure/new')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New structure design
          </button>
        </div>
      </div>

      {/* Filters */}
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
              placeholder="Search by name, code, or location"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-blue-500"
            />
          </div>
          <select
            value={designTypeFilter}
            onChange={(e) => setDesignTypeFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
          >
            <option value="">All types</option>
            <option value="STRUCTURE">Structure design</option>
            <option value="QUICK_PAVEMENT">Quick design</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
          >
            <option value="">All statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="SUBMITTED">Submitted</option>
            <option value="UNDER_REVIEW">Under review</option>
            <option value="ENGINEERING_REVIEW_REQUIRED">Review required</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* Simple Table with direct Table / 2D / 3D View Buttons */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Design</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Standard</th>
                <th className="px-4 py-3">Rev</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Views</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="8" className="px-4 py-10 text-center text-slate-500">
                    Loading designs...
                  </td>
                </tr>
              ) : designs.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-4 py-10 text-center text-slate-500">
                    No designs found. Create a new structure or quick design to get started.
                  </td>
                </tr>
              ) : (
                designs.map((d) => (
                  <tr key={d.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => openEditor(d)}
                        className="text-left hover:text-blue-600 cursor-pointer"
                      >
                        <div className="text-slate-900">{d.name}</div>
                        <div className="text-xs text-slate-500">{d.designCode}</div>
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="text-slate-700">{d.Organization?.name || '—'}</div>
                      <div className="text-slate-500">{d.Project?.name || '—'} / {d.Site?.name || d.siteId || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="inline-flex items-center gap-2">
                        <div className="shrink-0 w-9 h-7 rounded border border-slate-200 bg-slate-50 flex items-center justify-center">
                          <StructureTypeIcon
                            typeKey={d.designType === 'QUICK_PAVEMENT' ? 'QUICK_PAVEMENT' : resolveSmartWallTypeKey(d.inputData, d.structureType)}
                            className="w-7 h-5"
                          />
                        </div>
                        <span>{d.designType === 'QUICK_PAVEMENT' ? 'Quick pavement' : (d.structureType || 'Structure wall')}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div>{d.standardProfileId}</div>
                      <div className="text-slate-500">{d.standardEdition}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">R{d.revision}</td>
                    <td className="px-4 py-3">
                      <SmartWallStatusBadge status={d.status} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => navigate(getViewPath(d, 'table'))}
                          className="px-2.5 py-1 text-xs rounded border border-slate-200 bg-white hover:bg-slate-100 cursor-pointer"
                        >
                          Table
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(getViewPath(d, '2d'))}
                          className="px-2.5 py-1 text-xs rounded border border-slate-200 bg-white hover:bg-slate-100 cursor-pointer"
                        >
                          2D
                        </button>
                        <button
                          type="button"
                          onClick={() => navigate(getViewPath(d, '3d'))}
                          className="px-2.5 py-1 text-xs rounded border border-[#1f2937] bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer"
                        >
                          3D
                        </button>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditor(d)}
                          className="px-2.5 py-1 text-xs rounded border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCompare(d)}
                          className="px-2.5 py-1 text-xs rounded border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                        >
                          Compare
                        </button>
                        <button
                          type="button"
                          onClick={() => exportSmartWallDesignPdf(d).catch((err) => setError(err?.message || 'PDF export failed'))}
                          title="Export PDF"
                          className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                        >
                          <FileDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(d)}
                          title="Delete"
                          className="p-1.5 rounded border border-slate-200 bg-white hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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

      {/* Standards Comparison Modal */}
      {compareModal.open && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-4xl w-full max-h-[85vh] flex flex-col">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base text-slate-900">Compare standards — {compareModal.design?.name}</h2>
                <p className="text-xs text-slate-500">Each standard runs independently with its own factor tables.</p>
              </div>
              <button
                type="button"
                onClick={() => setCompareModal({ open: false, loading: false, design: null, results: [] })}
                className="px-3 py-1.5 text-xs rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="p-4 overflow-y-auto">
              {compareModal.loading ? (
                <div className="py-10 text-center text-sm text-slate-500">Running calculations...</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {compareModal.results.map((r) => (
                    <div key={r.standardProfile?.id} className="rounded-lg border border-slate-200 p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm text-slate-900">{r.standardProfile?.name}</div>
                          <div className="text-xs text-slate-500">{r.standardProfile?.edition}</div>
                        </div>
                        <SmartWallStatusBadge status={r.overallStatus} labelOverride={r.overallLabel} />
                      </div>
                      {r.summary ? (
                        <div className="space-y-1 text-xs text-slate-700">
                          <div>Total thickness: {r.summary.totalThicknessMm} mm</div>
                          <div>Reinforced utilisation: {r.summary.reinforcedUtilizationPct}%</div>
                          <div>Unreinforced utilisation: {r.summary.unreinforcedUtilizationPct}%</div>
                        </div>
                      ) : (
                        <div className="space-y-1.5 text-xs text-slate-700">
                          <div>Seismic Ah: {r.seismicSummary?.ah} · RFtotal: {r.reinforcementSummary?.rfTotal}</div>
                          {(r.checks || []).slice(0, 6).map((c) => (
                            <div key={c.id} className="flex items-center justify-between py-1 border-t border-slate-100">
                              <span>{c.name}</span>
                              <SmartWallStatusBadge status={c.status} />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
