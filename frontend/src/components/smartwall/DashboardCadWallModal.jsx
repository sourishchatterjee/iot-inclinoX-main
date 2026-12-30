import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Box, Ruler, Table2, ExternalLink, Pencil, MapPin, FileDown } from 'lucide-react';
import { getSmartWallCadModel, formatAssetUrl } from '../../api/apiClient';
import Cad3DModelViewer from './Cad3DModelViewer';
import Cad2DSheetViewer from './Cad2DSheetViewer';

export default function DashboardCadWallModal({ summaryModel, onClose }) {
  const navigate = useNavigate();
  const [detailModel, setDetailModel] = useState(summaryModel || null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('3d');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!summaryModel?.id) return;
    let mounted = true;
    setLoading(true);
    setError('');
    setDetailModel(summaryModel);

    getSmartWallCadModel(summaryModel.id)
      .then((res) => {
        if (mounted && res?.model) setDetailModel(res.model);
      })
      .catch((err) => {
        if (mounted) setError(err?.message || 'Failed to load full CAD 3D geometry');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [summaryModel?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!summaryModel) return null;

  const m = detailModel || summaryModel;
  const params = m.extractedParams || {};
  const lat = parseFloat(m.latitude);
  const lng = parseFloat(m.longitude);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white border border-slate-200 rounded-xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-white">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm sm:text-base font-semibold text-slate-900 truncate">{m.name}</h2>
              <span className="text-xs font-mono text-slate-500">{m.cadCode}</span>
              <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-100 text-[11px] font-medium">
                {m.fileFormat} ({m.dwgVersion || 'CAD'})
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1 text-slate-700">
                <MapPin className="w-3 h-3 text-blue-600" />
                {Number.isFinite(lat) && Number.isFinite(lng) ? `${lat.toFixed(6)}°, ${lng.toFixed(6)}°` : 'No coordinates'}
                {Number.isFinite(parseFloat(m.bearingDeg)) ? ` · Bearing ${parseFloat(m.bearingDeg)}°` : ''}
              </span>
              <span>·</span>
              <span>{m.Organization?.name || 'All Organizations'} / {m.Project?.name || 'All Projects'} / {m.Site?.name || m.siteId || 'All Sites'}</span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose?.();
                navigate(`/smartwall/cad-3d/${m.id}/edit`);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            >
              <Pencil className="w-3 h-3" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose?.();
                navigate(`/smartwall/cad-3d/${m.id}?tab=${activeTab}`);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Open Full Page</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
              title="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-bar: Tabs + Metrics */}
        <div className="px-4 py-2 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1 bg-white border border-slate-200 p-0.5 rounded-md text-xs">
            {[
              { key: '3d', label: '3D Wall Model', icon: Box },
              { key: '2d', label: 'Original view', icon: Ruler },
              { key: 'table', label: 'Specs & Layers', icon: Table2 },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setActiveTab(t.key)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded cursor-pointer transition-colors ${
                    active ? 'bg-[#1f2937] text-white font-medium' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 tabular-nums">
            <span>Length: <b className="text-slate-900">{params.wallLengthM ?? m.bounds?.width ?? 0} m</b></span>
            <span>Height: <b className="text-slate-900">{params.maxWallHeightM ?? m.bounds?.height ?? 0} m</b></span>
            <span>Panels: <b className="text-slate-900">{params.panelCount ?? 0}</b></span>
            <span>Straps: <b className="text-slate-900">{params.reinforcementStripCount ?? 0}</b></span>
            <span>Layers: <b className="text-slate-900">{m.layerCount ?? 0}</b></span>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3 bg-slate-100">
          {error && (
            <div className="mb-2 p-2.5 rounded bg-red-50 border border-red-200 text-xs text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="h-[520px] rounded-lg bg-white border border-slate-200 flex items-center justify-center text-xs text-slate-500">
              Loading interactive 3D wall geometry...
            </div>
          ) : (
            <>
              {activeTab === '3d' && <Cad3DModelViewer model={m} heightClass="h-[540px]" />}
              {activeTab === '2d' && <Cad2DSheetViewer model={m} heightClass="h-[540px]" />}
              {activeTab === 'table' && (
                <div className="space-y-3 bg-white p-4 rounded-lg border border-slate-200 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-2.5 rounded border border-slate-100 bg-slate-50">
                      <div className="text-slate-500">Original File</div>
                      <div className="font-medium text-slate-900 mt-0.5 truncate" title={m.originalFileName}>{m.originalFileName}</div>
                    </div>
                    <div className="p-2.5 rounded border border-slate-100 bg-slate-50">
                      <div className="text-slate-500">Elevation Span</div>
                      <div className="font-medium text-slate-900 mt-0.5">
                        {params.minElevationM ?? 0} m .. {params.maxElevationM ?? 0} m
                      </div>
                    </div>
                    <div className="p-2.5 rounded border border-slate-100 bg-slate-50">
                      <div className="text-slate-500">Copings / BOL Beams</div>
                      <div className="font-medium text-slate-900 mt-0.5">
                        {params.copingCount ?? 0} / {params.foundationCount ?? 0}
                      </div>
                    </div>
                    <div className="p-2.5 rounded border border-slate-100 bg-slate-50">
                      <div className="text-slate-500">Culverts / Entities</div>
                      <div className="font-medium text-slate-900 mt-0.5">
                        {params.culvertCount ?? 0} / {m.entityCount ?? 0}
                      </div>
                    </div>
                  </div>

                  {m.fileUrl && (
                    <div className="flex justify-end">
                      <a
                        href={formatAssetUrl(m.fileUrl)}
                        download={m.originalFileName}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                      >
                        <FileDown className="w-3.5 h-3.5" />
                        <span>Download Original CAD</span>
                      </a>
                    </div>
                  )}

                  <div className="overflow-x-auto border border-slate-200 rounded-lg">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <tr>
                          <th className="px-3 py-2">Layer</th>
                          <th className="px-3 py-2">Category</th>
                          <th className="px-3 py-2">Entities</th>
                          <th className="px-3 py-2">3D Solids</th>
                          <th className="px-3 py-2">Lines</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(m.layers || []).map((l) => (
                          <tr key={l.name}>
                            <td className="px-3 py-2 font-medium text-slate-900">
                              <span className="inline-flex items-center gap-2">
                                <span className="w-2.5 h-2.5 rounded-full border border-black/10" style={{ backgroundColor: l.color || '#64748b' }} />
                                {l.name}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-slate-600">{l.category}</td>
                            <td className="px-3 py-2 tabular-nums">{l.entityCount}</td>
                            <td className="px-3 py-2 tabular-nums">{l.closedCount}</td>
                            <td className="px-3 py-2 tabular-nums">{l.lineCount}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
