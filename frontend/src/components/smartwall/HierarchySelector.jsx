import React, { useMemo } from 'react';

export default function HierarchySelector({
  organizations = [],
  projects = [],
  sites = [],
  organizationId,
  projectId,
  siteId,
  onChange,
  compact = false,
  stacked = false,
  disabled = false,
  allowEmpty = true,
}) {
  const filteredProjects = useMemo(() => {
    if (!organizationId) return projects;
    return projects.filter((p) => String(p.organizationId) === String(organizationId));
  }, [projects, organizationId]);

  const filteredSites = useMemo(() => {
    let list = sites;
    if (organizationId) list = list.filter((s) => String(s.organizationId) === String(organizationId));
    if (projectId) list = list.filter((s) => String(s.projectId) === String(projectId));
    return list;
  }, [sites, organizationId, projectId]);

  const gridCls = stacked
    ? 'grid-cols-1 gap-2.5'
    : compact
      ? 'grid-cols-1 md:grid-cols-3 gap-3'
      : 'grid-cols-1 md:grid-cols-3 gap-4';

  return (
    <div className={`grid ${gridCls}`}>
      <div>
        <label className="block text-xs text-slate-600 mb-1">Organization</label>
        <select
          disabled={disabled}
          value={organizationId || ''}
          onChange={(e) => {
            onChange({
              organizationId: e.target.value ? Number(e.target.value) : null,
              projectId: null,
              siteId: null,
            });
          }}
          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-blue-500 disabled:opacity-60"
        >
          {allowEmpty && <option value="">All organizations</option>}
          {organizations.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs text-slate-600 mb-1">Project</label>
        <select
          disabled={disabled}
          value={projectId || ''}
          onChange={(e) => {
            onChange({
              organizationId: organizationId ? Number(organizationId) : null,
              projectId: e.target.value ? Number(e.target.value) : null,
              siteId: null,
            });
          }}
          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-blue-500 disabled:opacity-60"
        >
          {allowEmpty && <option value="">All projects</option>}
          {filteredProjects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="block text-xs text-slate-600 mb-1">Location / Site</label>
        <select
          disabled={disabled}
          value={siteId || ''}
          onChange={(e) => {
            const val = e.target.value || null;
            onChange({
              organizationId: organizationId ? Number(organizationId) : null,
              projectId: projectId ? Number(projectId) : null,
              siteId: val,
            });
          }}
          className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-blue-500 disabled:opacity-60"
        >
          {allowEmpty && <option value="">All locations</option>}
          {filteredSites.map((s) => {
            const key = s.siteId || String(s.id);
            return (
              <option key={key} value={key}>
                {s.name}
              </option>
            );
          })}
        </select>
      </div>
    </div>
  );
}
