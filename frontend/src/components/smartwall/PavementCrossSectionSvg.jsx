import React from 'react';

function isLightHex(hex) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 155;
}

function SectionStack({
  title,
  layers,
  totalThicknessMm,
  reinforced = false,
  reinforcementAfter = 'WMM',
  geosynthetic = 'TW1RX',
  utilizationPct = 0,
}) {
  const safeTotal = Math.max(1, Number(totalThicknessMm) || layers.reduce((a, l) => a + (Number(l.thicknessMm) || 0), 0));
  const rawHeights = layers.map((l) => Math.max(24, (Math.max(1, Number(l.thicknessMm) || 0) / safeTotal) * 184));
  const stackH = rawHeights.reduce((a, b) => a + b, 0);
  const reinfExtra = reinforced ? 18 : 0;
  const subgradeH = 30;
  const topY = 26;
  const svgH = topY + stackH + reinfExtra + subgradeH + 18;
  let yCursor = topY;

  return (
    <div className="flex-1 min-w-[260px] rounded-md border border-[#dfe3e8] bg-white overflow-hidden">
      <div className="px-3.5 py-2 bg-[#f7f8fa] border-b border-[#e5e7eb] flex items-center justify-between text-xs">
        <span className="text-[#111827]">{title}</span>
        <span className="text-[#4b5563]">Utilisation {utilizationPct}%</span>
      </div>
      <div className="p-2 bg-[#fcfcfd]">
        <svg viewBox={`0 0 320 ${svgH}`} className="w-full h-auto max-h-[320px]">
          <defs>
            <pattern id={`qdGrid-${reinforced ? 'r' : 'u'}`} width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e5e7eb" strokeWidth="0.5" />
            </pattern>
          </defs>
          <rect x="0" y="0" width="320" height={svgH} fill="#ffffff" />
          <rect x="0" y="0" width="320" height={svgH} fill={`url(#qdGrid-${reinforced ? 'r' : 'u'})`} />
          <rect x="3" y="3" width="314" height={svgH - 6} fill="none" stroke="#e5e7eb" strokeWidth="0.8" />

          <text x="174" y="16" textAnchor="middle" fontSize="9.5" fill="#374151">
            Total thickness: {safeTotal} mm ({layers.length} layers)
          </text>

          {/* Total dimension bracket on left */}
          <line x1="36" y1={topY} x2="36" y2={topY + stackH + reinfExtra} stroke="#334155" strokeWidth="0.9" />
          <line x1="31" y1={topY} x2="41" y2={topY} stroke="#334155" strokeWidth="0.9" />
          <line x1="31" y1={topY + stackH + reinfExtra} x2="41" y2={topY + stackH + reinfExtra} stroke="#334155" strokeWidth="0.9" />
          <text x="29" y={topY + (stackH + reinfExtra) / 2 + 3} textAnchor="end" fontSize="8.5" fill="#1f2937">
            {safeTotal}mm
          </text>

          {layers.map((layer, idx) => {
            const h = rawHeights[idx];
            const y = yCursor;
            yCursor += h;
            const isReinfHere = reinforced && String(layer.name).toUpperCase() === String(reinforcementAfter).toUpperCase();
            const fill = layer.color || '#64748b';
            const textColor = isLightHex(fill) ? '#0f172a' : '#ffffff';
            const label = layer.label && layer.label !== layer.name ? `${layer.name} (${layer.label})` : layer.name;
            return (
              <g key={layer.id || `${layer.name}-${idx}`}>
                <rect x="46" y={y} width="256" height={h} fill={fill} stroke="#334155" strokeWidth="0.65" />
                <text x="54" y={y + h / 2 + 3.2} fontSize="9.2" fill={textColor}>
                  {label.length > 26 ? `${label.slice(0, 24)}…` : label}
                </text>
                <text x="294" y={y + h / 2 + 3.2} textAnchor="end" fontSize="9" fill={textColor}>
                  {layer.thicknessMm} mm
                </text>
                {isReinfHere && (
                  <g>
                    <rect x="40" y={yCursor} width="268" height={reinfExtra} fill="#f0f6f2" stroke="#2d6a4f" strokeWidth="0.6" strokeDasharray="4 2" />
                    <line x1="40" y1={yCursor + reinfExtra / 2 - 4} x2="308" y2={yCursor + reinfExtra / 2 - 4} stroke="#2d6a4f" strokeWidth="2.2" strokeDasharray="6 3" />
                    <text x="174" y={yCursor + reinfExtra - 3.5} textAnchor="middle" fontSize="8.4" fill="#14532d">
                      {geosynthetic} reinforcement
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Compacted Subgrade */}
          <rect
            x="46"
            y={yCursor + (reinforced ? reinfExtra : 0)}
            width="256"
            height={subgradeH}
            fill="#efe7d8"
            stroke="#8f754d"
            strokeWidth="0.65"
          />
          <text x="174" y={yCursor + (reinforced ? reinfExtra : 0) + 18.5} textAnchor="middle" fontSize="9.2" fill="#5c4a2f">
            In-situ compacted subgrade
          </text>
        </svg>
      </div>
    </div>
  );
}

export default function PavementCrossSectionSvg({
  layers = [],
  totalThicknessMm = 525,
  reinforcementAfter = 'WMM',
  geosynthetic = 'TW1RX',
  unreinforcedUtil = 0,
  reinforcedUtil = 0,
  inputData = null,
  calculationResult = null,
}) {
  const benefit = Number((Number(unreinforcedUtil) - Number(reinforcedUtil)).toFixed(1));
  const traffic = calculationResult?.summary?.designTrafficMsa ?? inputData?.traffic?.designTrafficMsa;
  const cbr = calculationResult?.summary?.subgradeCbrPct ?? inputData?.geotechnical?.subgradeCbrPct;
  const mif = calculationResult?.summary?.mif ?? inputData?.geotechnical?.mif;
  const binder = calculationResult?.summary?.binderGrade ?? inputData?.materials?.binderGrade;
  const temp = calculationResult?.summary?.pavementTempC ?? inputData?.materials?.pavementTempC;
  const airVoid = calculationResult?.summary?.airVoidPct ?? inputData?.materials?.airVoidPct;
  const bitumen = calculationResult?.summary?.bitumenContentPct ?? inputData?.materials?.bitumenContentPct;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        <SectionStack
          title="Unreinforced section"
          layers={layers}
          totalThicknessMm={totalThicknessMm}
          reinforced={false}
          utilizationPct={unreinforcedUtil}
        />
        <SectionStack
          title="Reinforced section"
          layers={layers}
          totalThicknessMm={totalThicknessMm}
          reinforced
          reinforcementAfter={reinforcementAfter}
          geosynthetic={geosynthetic}
          utilizationPct={reinforcedUtil}
        />
      </div>

      {/* Design basis strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
        {[
          ['Design traffic', traffic != null ? `${traffic} msa` : '—'],
          ['Subgrade CBR', cbr != null ? `${cbr}%` : '—'],
          ['Geosynthetic / MIF', `${geosynthetic} / ${mif ?? '—'}`],
          ['Binder / Temp', `${binder || '—'} · ${temp != null ? `${temp}°C` : '—'}`],
          ['Air void / Bitumen', `${airVoid != null ? `${airVoid}%` : '—'} / ${bitumen != null ? `${bitumen}%` : '—'}`],
          ['Strain reduction', Number.isFinite(benefit) && benefit !== 0 ? `${benefit > 0 ? '-' : '+'}${Math.abs(benefit)}%` : '—'],
        ].map(([k, v], i) => (
          <div key={k} className={`rounded border px-2.5 py-2 ${i === 5 ? 'border-[#c6d8ce] bg-[#f0f6f2]' : 'border-[#dfe3e8] bg-[#f7f8fa]'}`}>
            <div className={`text-[11px] ${i === 5 ? 'text-[#22543d]' : 'text-[#6b7280]'}`}>{k}</div>
            <div className={`mt-0.5 ${i === 5 ? 'text-[#14532d]' : 'text-[#111827]'}`}>{v}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
