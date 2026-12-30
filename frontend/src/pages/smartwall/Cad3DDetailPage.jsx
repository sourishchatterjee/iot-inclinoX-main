import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileDown, RefreshCw, Box, Ruler, Table2, FileCode2, Pencil } from 'lucide-react';
import { getSmartWallCadModel, reparseSmartWallCadModel, formatAssetUrl } from '../../api/apiClient';
import Cad3DModelViewer from '../../components/smartwall/Cad3DModelViewer';
import Cad2DSheetViewer from '../../components/smartwall/Cad2DSheetViewer';

export default function Cad3DDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    initialTab === '2d' || initialTab === 'table' || initialTab === '3d' ? initialTab : '3d'
  );
  const [model, setModel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reparsing, setReparsing] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === '2d' || t === 'table' || t === '3d') {
      setActiveTab(t);
    }
  }, [searchParams]);

  const switchTab = (tab) => {
    setActiveTab(tab);
    setSearchParams({ tab }, { replace: true });
  };

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    getSmartWallCadModel(id)
      .then((res) => {
        if (mounted) setModel(res?.model || null);
      })
      .catch((err) => {
        if (mounted) setError(err?.message || 'Failed to load CAD model');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => { mounted = false; };
  }, [id]);

  const handleReparse = async () => {
    if (!model?.id) return;
    setReparsing(true);
    setError('');
    try {
      const res = await reparseSmartWallCadModel(model.id);
      if (res?.model) setModel(res.model);
    } catch (err) {
      setError(err?.message || 'Re-parse failed');
    } finally {
      setReparsing(false);
    }
  };

  if (loading) {
    return <div className="p-12 text-center text-sm text-slate-500">Loading CAD 3D view...</div>;
  }

  if (error || !model) {
    return (
      <div className="p-8 bg-white rounded-lg border border-slate-200 text-center space-y-3">
        <div className="text-sm text-red-700">{error || 'CAD model not found'}</div>
        <button
          type="button"
          onClick={() => navigate('/smartwall/cad-3d')}
          className="px-4 py-2 text-sm rounded-lg border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
        >
          Back to CAD models
        </button>
      </div>
    );
  }

  const params = model.extractedParams || {};
  const metrics = [
    ['Length', `${params.wallLengthM ?? model.bounds?.width ?? 0} m`],
    ['Height', `${params.maxWallHeightM ?? model.bounds?.height ?? 0} m`],
    ['Panels', params.panelCount ?? 0],
    ['Straps', params.reinforcementStripCount ?? 0],
    ['Layers', model.layerCount ?? 0],
    ['Entities', model.entityCount ?? 0],
  ];

  return (
    <div className="space-y-2.5">
      {/* Flat Engineering Header — matches SmartWall3DPage */}
      <header className="bg-white border-b border-[#e2e5ea] -mx-1 px-2 pt-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/smartwall/cad-3d')}
              className="p-1 text-[#475569] hover:text-[#111827] hover:bg-[#f1f5f9] rounded-sm cursor-pointer shrink-0 transition-colors"
              title="Back to CAD models"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="shrink-0 w-10 h-8 rounded-sm border border-[#e2e5ea] bg-[#f8fafc] flex items-center justify-center">
              <FileCode2 className="w-5 h-5 text-[#111827]" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h1 className="text-[15px] font-medium tracking-[-0.01em] text-[#111827] truncate">{model.name}</h1>
                <span className="text-[11px] text-[#64748b] tabular-nums">
                  {model.cadCode} · {model.fileFormat} ({model.dwgVersion || 'CAD'})
                </span>
                <span className={`inline-flex items-center px-2 py-0.5 text-[11px] rounded border ${
                  model.status === 'FAILED'
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}>
                  {model.status === 'FAILED' ? 'Failed' : 'Parsed'}
                </span>
              </div>
              <div className="text-[11px] text-[#64748b] truncate leading-tight mt-0.5">
                {model.originalFileName}
                <span className="mx-1.5 text-[#cbd5e1]">/</span>
                {model.Organization?.name || 'All Organizations'}
                <span className="mx-1 text-[#cbd5e1]">·</span>
                {model.Project?.name || 'All Projects'}
                <span className="mx-1 text-[#cbd5e1]">·</span>
                {model.Site?.name || model.siteId || 'All Locations'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate(`/smartwall/cad-3d/${model.id}/edit`)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-sm border border-[#d1d5db] bg-white text-[#1f2937] hover:bg-[#f8fafc] cursor-pointer transition-colors"
            >
              <Pencil className="w-3 h-3 text-[#475569]" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              disabled={reparsing}
              onClick={handleReparse}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-sm border border-[#d1d5db] bg-white text-[#1f2937] hover:bg-[#f8fafc] disabled:opacity-50 cursor-pointer transition-colors"
            >
              <RefreshCw className={`w-3 h-3 text-[#475569] ${reparsing ? 'animate-spin' : ''}`} />
              <span>{reparsing ? 'Re-parsing...' : 'Re-parse'}</span>
            </button>
            {model.fileUrl && (
              <a
                href={formatAssetUrl(model.fileUrl)}
                download={model.originalFileName}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-sm border border-[#1f2937] bg-[#1f2937] text-white hover:bg-[#111827] transition-colors"
              >
                <FileDown className="w-3 h-3" />
                <span>Download CAD</span>
              </a>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <nav className="flex items-center gap-4" aria-label="View mode">
            {[
              { key: '3d', label: '3D view', icon: Box },
              { key: '2d', label: 'Original view', icon: Ruler },
              { key: 'table', label: 'Table view', icon: Table2 },
            ].map((tab) => {
              const TabIcon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => switchTab(tab.key)}
                  className={`inline-flex items-center gap-1.5 pb-1.5 pt-0.5 text-xs border-b-2 -mb-px cursor-pointer transition-colors ${active
                    ? 'border-[#111827] text-[#111827] font-medium'
                    : 'border-transparent text-[#64748b] hover:text-[#111827]'
                    }`}
                >
                  <TabIcon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 pb-1 text-[11px] tabular-nums">
            {metrics.map(([label, value], idx) => (
              <span key={label} className="inline-flex items-baseline gap-1 whitespace-nowrap">
                {idx > 0 && <span className="text-[#cbd5e1] mr-1.5">·</span>}
                <span className="text-[#64748b]">{label}</span>
                <span className="text-[#111827] font-medium">{value}</span>
              </span>
            ))}
          </div>
        </div>
      </header>

      {/* Maximized Viewport */}
      {activeTab === '3d' && (
        <Cad3DModelViewer
          model={model}
          heightClass="h-[calc(100vh-152px)] min-h-[600px]"
        />
      )}

      {activeTab === '2d' && (
        <Cad2DSheetViewer
          model={model}
          heightClass="h-[calc(100vh-152px)] min-h-[600px]"
        />
      )}

      {activeTab === 'table' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <div className="text-slate-500">Elevation Range</div>
              <div className="text-slate-900 font-medium mt-0.5">
                {params.minElevationM ?? 0} m .. {params.maxElevationM ?? 0} m
              </div>
            </div>
            <div>
              <div className="text-slate-500">Copings / BOL Beams</div>
              <div className="text-slate-900 font-medium mt-0.5">
                {params.copingCount ?? 0} / {params.foundationCount ?? 0}
              </div>
            </div>
            <div>
              <div className="text-slate-500">Culverts</div>
              <div className="text-slate-900 font-medium mt-0.5">{params.culvertCount ?? 0}</div>
            </div>
            <div>
              <div className="text-slate-500">Parser Engine</div>
              <div className="text-slate-900 font-medium mt-0.5">
                {model.metadata?.parserEngine || model.fileFormat} ({model.metadata?.parseTimeMs ?? 0} ms)
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Layer Name</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Entities</th>
                    <th className="px-4 py-3">Closed / 3D Polygons</th>
                    <th className="px-4 py-3">Lines</th>
                    <th className="px-4 py-3">Texts</th>
                    <th className="px-4 py-3">Default in 3D</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {(model.layers || []).map((l) => (
                    <tr key={l.name} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 text-slate-900">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/10"
                            style={{ backgroundColor: l.color || '#64748b' }}
                          />
                          <span>{l.name}</span>
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{l.category}</td>
                      <td className="px-4 py-2.5 tabular-nums">{l.entityCount}</td>
                      <td className="px-4 py-2.5 tabular-nums">{l.closedCount}</td>
                      <td className="px-4 py-2.5 tabular-nums">{l.lineCount}</td>
                      <td className="px-4 py-2.5 tabular-nums">{l.textCount}</td>
                      <td className="px-4 py-2.5">{l.visibleByDefault ? 'Visible' : 'Hidden'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
