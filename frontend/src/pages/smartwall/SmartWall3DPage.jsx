import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileDown, Pencil, Box, Ruler, Table2 } from 'lucide-react';
import { getSmartWallDesign } from '../../api/apiClient';
import SmartWall3DViewer from '../../components/smartwall/SmartWall3DViewer';
import WallElevationSvg from '../../components/smartwall/WallElevationSvg';
import PavementCrossSectionSvg from '../../components/smartwall/PavementCrossSectionSvg';
import SmartWallDataTable from '../../components/smartwall/SmartWallDataTable';
import SmartWallStatusBadge from '../../components/smartwall/SmartWallStatusBadge';
import StructureTypeIcon from '../../components/smartwall/StructureTypeIcon';
import { resolveSmartWallTypeKey } from '../../utils/smartwallTypes';
import { exportSmartWallDesignPdf } from '../../utils/smartwallPdfExporter';

export default function SmartWall3DPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(
    initialTab === '2d' || initialTab === 'table' || initialTab === '3d' ? initialTab : '3d'
  );
  const [design, setDesign] = useState(null);
  const [loading, setLoading] = useState(true);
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
    getSmartWallDesign(id)
      .then((res) => {
        if (mounted) setDesign(res?.design || null);
      })
      .catch((err) => {
        if (mounted) setError(err?.message || 'Failed to load SmartWall design');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => { mounted = false; };
  }, [id]);

  if (loading) {
    return <div className="p-12 text-center text-sm text-slate-500">Loading design view...</div>;
  }

  if (error || !design) {
    return (
      <div className="p-8 bg-white rounded-lg border border-slate-200 text-center space-y-3">
        <div className="text-sm text-red-700">{error || 'Design not found'}</div>
        <button
          type="button"
          onClick={() => navigate('/smartwall/designs')}
          className="px-4 py-2 text-sm rounded-lg border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
        >
          Back to designs
        </button>
      </div>
    );
  }

  const isQuick = design.designType === 'QUICK_PAVEMENT';
  const calc = design.calculationResult || {};
  const sizingLayers = calc.sizingSummary?.layers || design.inputData?.sizing?.layers || [];
  const below70PctLayers = calc.sizingSummary?.below70PctLayers || [];

  const metrics = isQuick
    ? [
      ['Thickness', `${calc.summary?.totalThicknessMm || 0} mm`],
      ['Traffic', `${calc.summary?.designTrafficMsa || 0} msa`],
      ['CBR', `${calc.summary?.subgradeCbrPct || 0}%`],
      ['Geosynthetic', design.inputData?.geotechnical?.geosyntheticType || 'TW1RX'],
      ['Reinf.', `${calc.summary?.reinforcedUtilizationPct ?? '—'}%`],
      ['Unreinf.', `${calc.summary?.unreinforcedUtilizationPct ?? '—'}%`],
    ]
    : [
      ['H', `${design.inputData?.geometry?.totalHeightH} m`],
      ['Dm', `${design.inputData?.geometry?.embedmentDepthDm} m`],
      ['DWT', `${design.inputData?.soils?.groundwaterDepthDWT} m`],
      ['Layers', sizingLayers.length],
      ['RFtotal', calc.reinforcementSummary?.rfTotal ?? '—'],
      ['Ah', calc.seismicSummary?.ah ?? '—'],
    ];

  return (
    <div className="space-y-2.5">
      {/* Flat Engineering Header — hairline border, underline tabs, inline specs */}
      <header className="bg-white border-b border-[#e2e5ea] -mx-1 px-2 pt-1.5">
        {/* Top Row: Identity + Primary Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => navigate('/smartwall/designs')}
              className="p-1 text-[#475569] hover:text-[#111827] hover:bg-[#f1f5f9] rounded-sm cursor-pointer shrink-0 transition-colors"
              title="Back to designs"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="shrink-0 w-10 h-8 rounded-sm border border-[#e2e5ea] bg-[#f8fafc] flex items-center justify-center">
              <StructureTypeIcon
                typeKey={isQuick ? 'QUICK_PAVEMENT' : resolveSmartWallTypeKey(design.inputData, design.structureType)}
                active
                className="w-8 h-6"
              />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <h1 className="text-[15px] font-medium tracking-[-0.01em] text-[#111827] truncate">{design.name}</h1>
                <span className="text-[11px] text-[#64748b] tabular-nums">{design.designCode} · Rev {design.revision}</span>
                <SmartWallStatusBadge status={design.status} />
              </div>
              <div className="text-[11px] text-[#64748b] truncate leading-tight mt-0.5">
                {design.standardProfileId} ({design.standardEdition})
                <span className="mx-1.5 text-[#cbd5e1]">/</span>
                {design.Organization?.name || `Org ${design.organizationId}`}
                <span className="mx-1 text-[#cbd5e1]">·</span>
                {design.Project?.name || `Project ${design.projectId}`}
                <span className="mx-1 text-[#cbd5e1]">·</span>
                {design.Site?.name || design.siteId}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => navigate(isQuick ? `/smartwall/quick-design/${design.id}` : `/smartwall/structure/${design.id}`)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-sm border border-[#d1d5db] bg-white text-[#1f2937] hover:bg-[#f8fafc] cursor-pointer transition-colors"
            >
              <Pencil className="w-3 h-3 text-[#475569]" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              onClick={() => exportSmartWallDesignPdf(design).catch((err) => setError(err?.message || 'PDF export failed'))}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-sm border border-[#1f2937] bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer transition-colors"
            >
              <FileDown className="w-3 h-3" />
              <span>Export PDF</span>
            </button>
          </div>
        </div>

        {/* Bottom Row: Underline View Tabs (left) + Compact Spec Readout (right) */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <nav className="flex items-center gap-4" aria-label="View mode">
            {[
              { key: '3d', label: '3D view', icon: Box },
              { key: '2d', label: '2D view', icon: Ruler },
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

      {/* Maximized Tab Content Viewport */}
      {activeTab === '3d' && (
        <SmartWall3DViewer
          designType={design.designType}
          structureTypeLabel={design.structureType}
          inputData={design.inputData}
          calculationResult={calc}
          heightClass="h-[calc(100vh-152px)] min-h-[600px]"
          title={isQuick ? 'Flexible pavement 3D view' : `${design.structureType || 'SmartWall'} 3D view`}
          exportFileName={`${design.designCode || 'smartwall'}_${design.standardProfileId || 'model'}`}
        />
      )}

      {activeTab === '2d' && (
        isQuick ? (
          <PavementCrossSectionSvg
            layers={calc.layers || design.inputData?.layers || []}
            totalThicknessMm={calc.summary?.totalThicknessMm || 525}
            reinforcementAfter={design.inputData?.reinforcementLayerAfter || 'WMM'}
            geosynthetic={design.inputData?.geotechnical?.geosyntheticType || 'TW1RX'}
            unreinforcedUtil={calc.summary?.unreinforcedUtilizationPct ?? 0}
            reinforcedUtil={calc.summary?.reinforcedUtilizationPct ?? 0}
            inputData={design.inputData}
            calculationResult={calc}
          />
        ) : (
          <WallElevationSvg
            totalHeightH={design.inputData?.geometry?.totalHeightH}
            embedmentDepthDm={design.inputData?.geometry?.embedmentDepthDm}
            dwt={design.inputData?.soils?.groundwaterDepthDWT}
            sizingLayers={sizingLayers}
            below70PctLayers={below70PctLayers}
            structureType={design.structureType}
            inputData={design.inputData}
          />
        )
      )}

      {activeTab === 'table' && (
        <SmartWallDataTable
          designType={design.designType}
          inputData={design.inputData}
          calculationResult={calc}
        />
      )}
    </div>
  );
}
