import React, { useState } from 'react';
import { getSmartWallTypeMeta, resolveSmartWallTypeKey } from '../../utils/smartwallTypes';

export default function WallElevationSvg({
  totalHeightH = 7.9,
  embedmentDepthDm = 1.0,
  dwt = 1.0,
  sizingLayers = [],
  below70PctLayers = [],
  structureType = '',
  inputData = null,
  compact = false,
}) {
  const [hoveredLayerNo, setHoveredLayerNo] = useState(null);
  const [showGrid, setShowGrid] = useState(true);
  const [showLayerText, setShowLayerText] = useState(!compact);
  const [showHatch, setShowHatch] = useState(true);

  const typeKey = resolveSmartWallTypeKey(inputData || {}, structureType);
  const meta = getSmartWallTypeMeta(typeKey);
  const geo = inputData?.geometry || {};
  const soils = inputData?.soils || {};
  const pav = inputData?.pavement || {};
  const reinf = inputData?.reinforcement || {};
  const seis = inputData?.seismic || {};
  const typeParams = geo.typeParams || {};

  const H = Math.max(1, Number(totalHeightH ?? geo.totalHeightH) || 7.9);
  const Dm = Math.max(0, Math.min(H - 0.1, Number(embedmentDepthDm ?? geo.embedmentDepthDm) || 0));
  const dwtVal = Math.max(0, Number(dwt ?? soils.groundwaterDepthDWT) || 0);
  const batterDeg = Number(geo.verticalBatterDeg) || 0;
  const batterPx = Math.max(-24, Math.min(54, Math.tan((batterDeg * Math.PI) / 180) * 140));
  const panelThickMm = Number(geo.facingThicknessMm) || 180;
  const panelWidthMm = Number(geo.facingPanelWidthMm) || 2000;
  const svDefault = Number(reinf.verticalSpacingSv) || 0.8;

  const rawLayers = Array.isArray(sizingLayers) && sizingLayers.length
    ? sizingLayers
    : Array.isArray(inputData?.sizing?.layers)
      ? inputData.sizing.layers
      : [];

  let runningElev = 0;
  const layers = rawLayers.map((l, idx) => {
    const sp = Number(l.spacingM) || svDefault;
    runningElev += sp;
    const elev = Number(l.elevationM) > 0 ? Number(l.elevationM) : Number(runningElev.toFixed(2));
    return {
      ...l,
      layerNo: l.layerNo || idx + 1,
      spacingM: sp,
      elevationM: Math.min(H, elev),
      grade: l.grade || reinf.defaultGrade || 'Techstrap 75-3',
      trialLengthM: Number(l.trialLengthM) || Number((0.72 * H).toFixed(1)),
      locked: Boolean(l.locked),
    };
  });

  const pavLayers = Array.isArray(pav.layers) ? pav.layers : [];
  const totalPavM = pavLayers.reduce((acc, l) => acc + (Number(l.thicknessM) || 0), 0);
  const totalPavKPa = pavLayers.reduce((acc, l) => acc + (Number(l.thicknessM) || 0) * (Number(l.unitWeight) || 0), 0);

  const maxL = Math.max(H * 0.8, ...layers.map((l) => l.trialLengthM), 6);
  const minL = layers.length ? Math.min(...layers.map((l) => l.trialLengthM)) : 0;
  const hoveredLayer = hoveredLayerNo !== null ? layers.find((l) => l.layerNo === hoveredLayerNo) : null;

  // Responsive canvas dimensions (no horizontal scroll needed in compact sidebar!)
  const svgW = compact ? 520 : 780;
  const svgH = compact ? 330 : 395;
  const padL = compact ? 68 : 96;
  const padR = showLayerText ? (compact ? 92 : 206) : 34;
  const padT = 50;
  const padB = 48;
  const drawW = svgW - padL - padR;
  const drawH = svgH - padT - padB;
  const scaleY = drawH / H;
  const wallX = padL + (compact ? 26 : 36);
  const soilAreaW = Math.max(120, drawW - (compact ? 28 : 38));
  const scaleX = (soilAreaW * 0.85) / maxL;
  const topY = padT;
  const botY = padT + drawH;
  const calloutX = wallX + soilAreaW + 10;

  const faceTopX = wallX + Math.max(0, batterPx * (compact ? 0.55 : 0.8));
  const faceXAtElev = (elev) => {
    const frac = Math.max(0, Math.min(1, elev / H));
    return wallX + (faceTopX - wallX) * frac;
  };

  const layerColor = (l) => {
    if (hoveredLayerNo === l.layerNo) return '#111827';
    if (l.locked) return '#374151';
    if (below70PctLayers.includes(l.layerNo)) return '#9a6b24';
    return '#2c5282';
  };

  const renderLayerCallout = (l, anchorX, y) => {
    if (!showLayerText) return null;
    const isHover = hoveredLayerNo === l.layerNo;
    const color = layerColor(l);
    const label = compact
      ? `J${l.layerNo} · ${l.trialLengthM.toFixed(1)}m`
      : `J${l.layerNo} · EL ${l.elevationM.toFixed(2)} m · ${l.grade} · L=${l.trialLengthM.toFixed(1)} m${l.locked ? ' [L]' : ''}`;
    return (
      <g key={`lbl-${l.layerNo}`} opacity={hoveredLayerNo !== null && !isHover ? 0.35 : 1}>
        <line x1={anchorX} y1={y} x2={calloutX - 4} y2={y} stroke={isHover ? '#111827' : '#94a3b8'} strokeWidth={isHover ? '1' : '0.65'} strokeDasharray="2 2" />
        <text x={calloutX} y={y + 3} fontSize={compact ? '8.5' : '9.2'} fill={color}>
          {label}
        </text>
      </g>
    );
  };

  const renderInteractiveStrap = (l, x0, x1, y, stroke) => {
    const isHover = hoveredLayerNo === l.layerNo;
    const dimmed = hoveredLayerNo !== null && !isHover;
    return (
      <g
        key={l.layerNo}
        onMouseEnter={() => setHoveredLayerNo(l.layerNo)}
        onMouseLeave={() => setHoveredLayerNo(null)}
        style={{ cursor: 'pointer' }}
        opacity={dimmed ? 0.3 : 1}
      >
        {/* Invisible wide hit target for smooth hover */}
        <line x1={x0} y1={y} x2={x1} y2={y} stroke="transparent" strokeWidth="10" />
        {isHover && <line x1={x0} y1={y} x2={x1} y2={y} stroke="#1f2937" strokeWidth="6" opacity="0.14" strokeLinecap="round" />}
        <line x1={x0} y1={y} x2={x1} y2={y} stroke={stroke} strokeWidth={isHover ? '3.1' : l.locked ? '2.6' : '2.0'} />
        <circle cx={x0} cy={y} r={isHover ? '3.2' : '2.1'} fill={stroke} />
        {renderLayerCallout(l, x1, y)}
      </g>
    );
  };

  return (
    <div className="w-full rounded border border-slate-200 bg-white overflow-hidden">
      {/* Clean Drafting Header Toolbar */}
      <div className="px-3 py-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-slate-800">
          {compact ? meta.short : `${meta.label} — 2D cross-section`}
          <span className="text-slate-500 ml-2">
            H {H.toFixed(1)} m · Dm {Dm.toFixed(1)} m · DWT {dwtVal.toFixed(1)} m · β {batterDeg}°
          </span>
        </span>
        <div className="inline-flex items-center gap-1">
          {[
            ['Grid', showGrid, () => setShowGrid((v) => !v)],
            ['Hatch', showHatch, () => setShowHatch((v) => !v)],
            ['Labels', showLayerText, () => setShowLayerText((v) => !v)],
          ].map(([lbl, on, toggle]) => (
            <button
              key={lbl}
              type="button"
              onClick={toggle}
              className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${on ? 'bg-slate-800 text-white border-slate-800' : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-100'}`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {/* Main Drafting SVG Canvas */}
      <div className={compact ? 'p-1.5 bg-[#fcfcfd]' : 'p-2.5 bg-[#fcfcfd] overflow-x-auto'}>
        <svg viewBox={`0 0 ${svgW} ${svgH}`} className={`w-full h-auto ${compact ? '' : 'min-w-[680px] max-h-[480px]'}`}>
          <defs>
            <pattern id="cadGrid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#e2e8f0" strokeWidth="0.55" />
            </pattern>
            <pattern id="soilHatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="9" stroke="#64748b" strokeWidth="0.7" opacity="0.28" />
            </pattern>
            <pattern id="infillStipple" width="14" height="14" patternUnits="userSpaceOnUse">
              <circle cx="3" cy="3" r="0.65" fill="#8f754d" opacity="0.32" />
              <circle cx="10" cy="9" r="0.55" fill="#8f754d" opacity="0.28" />
              <circle cx="6" cy="12" r="0.5" fill="#8f754d" opacity="0.22" />
            </pattern>
          </defs>

          {/* Subtle engineering grid sheet background */}
          <rect x="0" y="0" width={svgW} height={svgH} fill="#ffffff" />
          {showGrid && <rect x="0" y="0" width={svgW} height={svgH} fill="url(#cadGrid)" />}
          <rect x="4" y="4" width={svgW - 8} height={svgH - 8} fill="none" stroke="#e2e8f0" strokeWidth="0.9" />

          {/* Foundation base */}
          <rect x={16} y={botY} width={svgW - 32} height={28} fill="#e2e8f0" stroke="#94a3b8" strokeWidth="0.7" />
          {showHatch && <rect x={16} y={botY} width={svgW - 32} height={28} fill="url(#soilHatch)" />}
          <text x={24} y={botY + 17} fontSize={compact ? '8.5' : '9.3'} fill="#334155">
            {compact
              ? `Foundation (EL 0.00 m) · φ′=${soils.foundation?.frictionAngleDeg ?? 30}° · γ=${soils.foundation?.unitWeight ?? 18}`
              : `Foundation soil (EL 0.00 m) · c′=${soils.foundation?.cohesion ?? 0} kN/m² · φ′=${soils.foundation?.frictionAngleDeg ?? 30}° · γ=${soils.foundation?.unitWeight ?? 18} kN/m³`}
          </text>

          {typeKey === 'BASAL_EMBANKMENT' ? (() => {
            const crestW = Math.max(6, Number(typeParams.crestWidthM) || 12);
            const slopeRatio = Math.max(1, Number(typeParams.sideSlopeRatio) || 1.5);
            const softD = Math.max(2, Number(typeParams.softSoilDepthM) || 4);
            const matCount = Math.max(1, Math.round(Number(typeParams.basalLayerCount) || 2));
            const baseLeft = wallX;
            const baseRight = wallX + soilAreaW;
            const crestLeft = wallX + soilAreaW * 0.25;
            const crestRight = wallX + soilAreaW * 0.75;
            return (
              <>
                <polygon points={`${baseLeft},${botY} ${baseRight},${botY} ${crestRight},${topY + 18} ${crestLeft},${topY + 18}`} fill="#efe7d8" stroke="#8f754d" strokeWidth="1.2" />
                {showHatch && <polygon points={`${baseLeft},${botY} ${baseRight},${botY} ${crestRight},${topY + 18} ${crestLeft},${topY + 18}`} fill="url(#infillStipple)" />}
                <rect x={crestLeft} y={topY + 10} width={crestRight - crestLeft} height="8" fill="#374151" />
                <text x={(crestLeft + crestRight) / 2} y={topY + 5} fontSize="9.2" fill="#0f172a" textAnchor="middle">
                  Crest {crestW.toFixed(1)} m · 1:{slopeRatio}
                </text>
                {Array.from({ length: matCount }).map((_, i) => {
                  const my = botY - 4 - i * 11;
                  return (
                    <g key={i}>
                      <line x1={baseLeft - 6} y1={my} x2={baseRight + 6} y2={my} stroke="#2d6a4f" strokeWidth="2.8" strokeDasharray="8 4" />
                      {showLayerText && (
                        <text x={calloutX} y={my + 3} fontSize="8.8" fill="#14532d">
                          Mat {i + 1} · {(crestW + 2 * H * slopeRatio + 1.2).toFixed(1)} m
                        </text>
                      )}
                    </g>
                  );
                })}
                <text x={wallX + soilAreaW / 2} y={topY + drawH * 0.56} fontSize="9.5" fill="#5c4a2f" textAnchor="middle">
                  Embankment fill (H = {H.toFixed(1)} m)
                </text>
                {!compact && (
                  <text x={svgW - 24} y={botY + 17} fontSize="9" fill="#334155" textAnchor="end">
                    Soft soil: {softD.toFixed(1)} m
                  </text>
                )}
              </>
            );
          })() : typeKey === 'RS_SLOPE' ? (() => {
            const slopeDeg = Math.max(30, Math.min(72, Number(typeParams.slopeAngleDeg) || 60));
            const slopeRunPx = compact ? 74 : 110;
            return (
              <>
                <polygon points={`${wallX},${botY} ${wallX + soilAreaW},${botY} ${wallX + soilAreaW},${topY} ${wallX + slopeRunPx},${topY}`} fill="#e8eee2" stroke="#5c764e" strokeWidth="1.2" />
                {showHatch && <polygon points={`${wallX},${botY} ${wallX + soilAreaW},${botY} ${wallX + soilAreaW},${topY} ${wallX + slopeRunPx},${topY}`} fill="url(#infillStipple)" />}
                <line x1={wallX} y1={botY} x2={wallX + slopeRunPx} y2={topY} stroke="#446237" strokeWidth="3.5" />
                <text x={wallX + slopeRunPx / 2} y={topY - 8} fontSize="9.2" fill="#166534" textAnchor="middle">
                  Slope {slopeDeg}°
                </text>
                {layers.map((l) => {
                  const y = botY - l.elevationM * scaleY;
                  const x0 = wallX + (l.elevationM / H) * slopeRunPx;
                  const lenPx = Math.min(soilAreaW - (x0 - wallX), Math.max(30, l.trialLengthM * scaleX * 0.72));
                  return renderInteractiveStrap(l, x0, x0 + lenPx, y, '#2d6a4f');
                })}
              </>
            );
          })() : typeKey === 'APPROACH_RAMP' ? (() => {
            const rampW = Math.max(maxL * 1.4, Number(typeParams.rampWidthM) || 14);
            const leftW = wallX;
            const rightW = wallX + soilAreaW - 10;
            const midX = (leftW + rightW) / 2;
            return (
              <>
                <rect x={leftW + 10} y={topY} width={rightW - leftW - 10} height={drawH} fill="#efe7d8" fillOpacity="0.65" stroke="#8f754d" strokeWidth="0.8" />
                {showHatch && <rect x={leftW + 10} y={topY} width={rightW - leftW - 10} height={drawH} fill="url(#infillStipple)" />}
                <rect x={leftW} y={topY} width="10" height={drawH} fill="#64748b" stroke="#334155" strokeWidth="0.8" />
                <rect x={rightW} y={topY} width="10" height={drawH} fill="#64748b" stroke="#334155" strokeWidth="0.8" />
                <rect x={leftW} y={topY - 12} width={rightW - leftW + 10} height="12" fill="#374151" />
                <text x={midX} y={topY - 17} fontSize="9.2" fill="#0f172a" textAnchor="middle">
                  Ramp width {rampW.toFixed(1)} m
                </text>
                {layers.map((l) => {
                  const y = botY - l.elevationM * scaleY;
                  const stroke = layerColor(l);
                  return (
                    <g
                      key={l.layerNo}
                      onMouseEnter={() => setHoveredLayerNo(l.layerNo)}
                      onMouseLeave={() => setHoveredLayerNo(null)}
                      style={{ cursor: 'pointer' }}
                      opacity={hoveredLayerNo !== null && hoveredLayerNo !== l.layerNo ? 0.3 : 1}
                    >
                      <line x1={leftW + 10} y1={y} x2={midX} y2={y} stroke={stroke} strokeWidth={hoveredLayerNo === l.layerNo ? '3' : '2'} />
                      <line x1={rightW} y1={y} x2={midX} y2={y} stroke={stroke} strokeWidth={hoveredLayerNo === l.layerNo ? '3' : '2'} strokeDasharray="5 3" />
                      <circle cx={leftW + 10} cy={y} r="2" fill={stroke} />
                      <circle cx={rightW} cy={y} r="2" fill={stroke} />
                      {renderLayerCallout(l, rightW + 10, y)}
                    </g>
                  );
                })}
              </>
            );
          })() : typeKey === 'TIERED_WALL' ? (() => {
            const lowerRatio = Math.max(0.35, Math.min(0.7, Number(typeParams.lowerTierRatio) || 0.55));
            const hLower = H * lowerRatio;
            const hUpper = H - hLower;
            const offsetM = Math.max(1.2, Number(typeParams.tierOffsetM) || 2.2);
            const benchPx = compact ? 48 : 68;
            const midY = botY - drawH * lowerRatio;
            return (
              <>
                <rect x={wallX} y={midY} width={soilAreaW} height={botY - midY} fill="#efe7d8" fillOpacity="0.65" />
                <rect x={wallX + benchPx} y={topY} width={soilAreaW - benchPx} height={midY - topY} fill="#e6dcc8" fillOpacity="0.7" />
                {showHatch && <rect x={wallX} y={midY} width={soilAreaW} height={botY - midY} fill="url(#infillStipple)" />}
                <rect x={wallX - 9} y={midY} width={9} height={botY - midY} fill="#64748b" stroke="#334155" strokeWidth="0.8" />
                <rect x={wallX + benchPx - 9} y={topY} width={9} height={midY - topY} fill="#64748b" stroke="#334155" strokeWidth="0.8" />
                <line x1={wallX} y1={midY} x2={wallX + benchPx} y2={midY} stroke="#4f6d43" strokeWidth="3.2" />
                <text x={wallX + benchPx / 2} y={midY - 6} fontSize="8.4" fill="#166534" textAnchor="middle">
                  {offsetM.toFixed(1)} m
                </text>
                <text x={wallX - 12} y={(midY + botY) / 2} fontSize="8.2" fill="#334155" textAnchor="end">
                  H1 {hLower.toFixed(1)}
                </text>
                <text x={wallX + benchPx - 12} y={(topY + midY) / 2} fontSize="8.2" fill="#334155" textAnchor="end">
                  H2 {hUpper.toFixed(1)}
                </text>
                {layers.map((l) => {
                  const y = botY - l.elevationM * scaleY;
                  const isUpper = l.elevationM > hLower;
                  const x0 = isUpper ? wallX + benchPx : wallX;
                  const lenPx = Math.min(soilAreaW - (x0 - wallX), Math.max(26, l.trialLengthM * scaleX * 0.8));
                  return renderInteractiveStrap(l, x0, x0 + lenPx, y, layerColor(l));
                })}
              </>
            );
          })() : (
            <>
              {/* Reinforced Infill (matches battered facing geometry!) */}
              <polygon
                points={`${wallX},${botY} ${wallX + (typeKey === 'SHORED_WALL' ? Math.min(soilAreaW - 24, soilAreaW * 0.9) : soilAreaW * 0.82)},${botY} ${wallX + (typeKey === 'SHORED_WALL' ? Math.min(soilAreaW - 24, soilAreaW * 0.9) : soilAreaW * 0.82)},${topY} ${faceTopX},${topY}`}
                fill="#efe7d8"
                fillOpacity="0.68"
                stroke="#9c8462"
                strokeWidth="0.65"
                strokeDasharray="3 3"
              />
              {showHatch && (
                <polygon
                  points={`${wallX},${botY} ${wallX + soilAreaW * 0.82},${botY} ${wallX + soilAreaW * 0.82},${topY} ${faceTopX},${topY}`}
                  fill="url(#infillStipple)"
                />
              )}

              {/* Retained soil zone */}
              {typeKey !== 'SHORED_WALL' && (
                <>
                  <rect
                    x={wallX + soilAreaW * 0.82}
                    y={topY}
                    width={soilAreaW * 0.18}
                    height={drawH}
                    fill="#dfd5c3"
                    fillOpacity="0.72"
                    stroke="#9c8462"
                    strokeWidth="0.65"
                  />
                  <text x={wallX + soilAreaW * 0.91} y={topY + 14} fontSize="7.8" fill="#5c4a2f" textAnchor="middle">
                    Retained
                  </text>
                </>
              )}

              {/* Drainage blanket + perforated base drain pipe */}
              <polygon
                points={`${wallX},${botY} ${wallX + 12},${botY} ${faceTopX + 12},${topY} ${faceTopX},${topY}`}
                fill="#cbd5e1"
                fillOpacity="0.88"
                stroke="#64748b"
                strokeWidth="0.55"
              />
              <circle cx={wallX + 6} cy={botY - 6} r="3.2" fill="#334155" stroke="#ffffff" strokeWidth="0.6" />
              <text x={faceTopX + 6} y={topY - 5} fontSize="7.4" fill="#475569" textAnchor="middle">Drain</text>

              {/* Pavement build-up at crest */}
              {pavLayers.length > 0 && typeKey !== 'BRIDGE_ABUTMENT' && (() => {
                const startX = faceTopX;
                const pW = Math.max(40, wallX + soilAreaW * 0.82 - startX);
                let py = topY - Math.min(24, Math.max(11, totalPavM * 16));
                const pavBot = topY;
                const pavH = pavBot - py;
                const shades = ['#334155', '#475569', '#64748b', '#94a3b8', '#cbd5e1'];
                return (
                  <g>
                    {pavLayers.map((pl, idx) => {
                      const lh = Math.max(2, ((Number(pl.thicknessM) || 0.1) / Math.max(0.1, totalPavM)) * pavH);
                      const y0 = py;
                      py += lh;
                      return <rect key={pl.id || idx} x={startX} y={y0} width={pW} height={lh} fill={shades[idx % shades.length]} />;
                    })}
                    <text x={startX + pW / 2} y={pavBot - pavH - 4} fontSize="8.2" fill="#1e293b" textAnchor="middle">
                      Pavement {totalPavM.toFixed(2)} m · {totalPavKPa.toFixed(1)} kPa
                    </text>
                  </g>
                );
              })()}

              {/* Crash barrier */}
              {typeKey !== 'BRIDGE_ABUTMENT' && (
                <rect x={faceTopX - 2} y={topY - 16} width={7} height={16} fill="#94a3b8" stroke="#334155" strokeWidth="0.7" />
              )}

              {/* Front embedment & GL */}
              <rect x={16} y={botY - Dm * scaleY} width={wallX - 25} height={Dm * scaleY} fill="#dce3d5" fillOpacity="0.62" />
              <line x1={16} y1={botY - Dm * scaleY} x2={wallX - 9} y2={botY - Dm * scaleY} stroke="#4f6d43" strokeWidth="1.8" />
              <text x={20} y={botY - Dm * scaleY - 5} fontSize="8" fill="#3a5230">GL (Dm {Dm.toFixed(1)} m)</text>

              {/* Water table with crisp inverted triangle symbol */}
              {typeKey !== 'SHORED_WALL' && (() => {
                const wy = Math.min(botY, topY + dwtVal * scaleY);
                const xStart = faceXAtElev(Math.max(0, H - dwtVal)) + 12;
                const xEnd = wallX + soilAreaW;
                return (
                  <g>
                    <line x1={xStart} y1={wy} x2={xEnd} y2={wy} stroke="#3b6d8c" strokeWidth="1.2" strokeDasharray="5 3" />
                    <polygon points={`${xEnd - 15},${wy - 6} ${xEnd - 7},${wy - 6} ${xEnd - 11},${wy}`} fill="#3b6d8c" />
                    <line x1={xEnd - 15} y1={wy + 2.5} x2={xEnd - 7} y2={wy + 2.5} stroke="#3b6d8c" strokeWidth="0.8" />
                    <text x={xEnd - 19} y={wy - 4} fontSize="8" fill="#2c536d" textAnchor="end">
                      DWT {dwtVal.toFixed(2)} m
                    </text>
                  </g>
                );
              })()}

              {/* Facing panel wall (reflects batter β!) + levelling pad */}
              <polygon
                points={`${wallX - 9},${botY} ${wallX},${botY} ${faceTopX},${topY} ${faceTopX - 9},${topY}`}
                fill="#64748b"
                stroke="#334155"
                strokeWidth="0.9"
              />
              <rect x={wallX - 13} y={botY} width={17} height={6} fill="#475569" />

              {/* Bridge abutment seat + girder deck */}
              {typeKey === 'BRIDGE_ABUTMENT' && (() => {
                const seatW = Math.max(1.8, Number(typeParams.bridgeSeatWidthM) || 2.2);
                const girderD = Math.max(1.0, Number(typeParams.girderDepthM) || 1.4);
                return (
                  <g>
                    <rect x={faceTopX + 2} y={topY - 13} width={60} height={13} fill="#64748b" stroke="#334155" strokeWidth="0.8" />
                    <rect x={faceTopX - 58} y={topY - 27} width={96} height={14} fill="#334155" />
                    <text x={faceTopX - 10} y={topY - 32} fontSize="8.4" fill="#0f172a" textAnchor="middle">
                      Seat {seatW.toFixed(1)} m · Girder {girderD.toFixed(1)} m
                    </text>
                  </g>
                );
              })()}

              {/* Shored wall */}
              {typeKey === 'SHORED_WALL' && (
                <g>
                  <rect x={wallX + soilAreaW - 24} y={topY - 6} width={12} height={drawH + 28} fill="#334155" />
                  <text x={wallX + soilAreaW - 18} y={topY - 11} fontSize="8" fill="#1e293b" textAnchor="middle">
                    Shoring ({Number(typeParams.shoringOffsetM || 3.8).toFixed(1)} m)
                  </text>
                </g>
              )}

              {/* Reinforcement straps + interactive hover callouts */}
              {layers.map((l) => {
                const y = botY - l.elevationM * scaleY;
                const x0 = faceXAtElev(l.elevationM);
                const rawLen = Math.max(24, l.trialLengthM * scaleX);
                const maxLenPx = typeKey === 'SHORED_WALL' ? Math.max(30, wallX + soilAreaW - 30 - x0) : soilAreaW * 0.96;
                const lenPx = Math.min(maxLenPx, rawLen);
                return renderInteractiveStrap(l, x0, x0 + lenPx, y, layerColor(l));
              })}
            </>
          )}

          {/* Height Dimension with architectural ticks */}
          <line x1={wallX - 24} y1={topY} x2={wallX - 24} y2={botY} stroke="#1f2937" strokeWidth="0.95" />
          <line x1={wallX - 29} y1={topY} x2={wallX - 19} y2={topY} stroke="#1f2937" strokeWidth="0.95" />
          <line x1={wallX - 29} y1={botY} x2={wallX - 19} y2={botY} stroke="#1f2937" strokeWidth="0.95" />
          <text x={wallX - 32} y={(topY + botY) / 2 - 2} fontSize={compact ? '8.6' : '9.4'} fill="#0f172a" textAnchor="end">
            H = {H.toFixed(1)} m
          </text>
          <text x={wallX - 32} y={(topY + botY) / 2 + 10} fontSize="7.6" fill="#64748b" textAnchor="end">
            {panelThickMm} mm
          </text>

          {/* Bottom horizontal base-length scale cue */}
          {layers.length > 0 && typeKey !== 'BASAL_EMBANKMENT' && (
            <g>
              <line x1={wallX} y1={botY + 38} x2={wallX + Math.min(soilAreaW * 0.96, maxL * scaleX)} y2={botY + 38} stroke="#475569" strokeWidth="0.85" />
              <line x1={wallX} y1={botY + 34} x2={wallX} y2={botY + 42} stroke="#475569" strokeWidth="0.85" />
              <line x1={wallX + Math.min(soilAreaW * 0.96, maxL * scaleX)} y1={botY + 34} x2={wallX + Math.min(soilAreaW * 0.96, maxL * scaleX)} y2={botY + 42} stroke="#475569" strokeWidth="0.85" />
              <text x={wallX + Math.min(soilAreaW * 0.96, maxL * scaleX) / 2} y={botY + 46} fontSize="8" fill="#475569" textAnchor="middle">
                Max L = {maxL.toFixed(1)} m
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Live Hover Layer Readout Bar (instant engineering inspection!) */}
      <div className="px-3 py-1.5 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 min-h-[30px]">
        {hoveredLayer ? (
          <div className="text-slate-900">
            Layer J{hoveredLayer.layerNo} · EL {hoveredLayer.elevationM.toFixed(2)} m · Spacing {hoveredLayer.spacingM.toFixed(2)} m · {hoveredLayer.grade} · Length {hoveredLayer.trialLengthM.toFixed(2)} m
            {hoveredLayer.locked ? ' · Locked' : ''}
            {below70PctLayers.includes(hoveredLayer.layerNo) ? ' · Below 70% advisory' : ''}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-0.5 bg-[#2c5282] inline-block" /> Normal</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-0.5 bg-[#9a6b24] inline-block" /> Below 70%</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-0.5 bg-[#374151] inline-block" /> Locked</span>
            <span className="inline-flex items-center gap-1"><span className="w-2.5 h-0 border-t border-dashed border-[#3b6d8c] inline-block" /> DWT</span>
            {!compact && <span className="text-slate-400">· Hover any layer line to inspect</span>}
          </div>
        )}
        <span className="text-[11px] text-slate-500">{layers.length} layers</span>
      </div>

      {/* Full Engineering Summary Strip (only in full 2D view) */}
      {!compact && (
        <div className="p-3 border-t border-slate-200 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs bg-white">
          <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2">
            <div className="text-[11px] text-slate-500">Reinforced infill</div>
            <div className="text-slate-900 mt-0.5">
              c&apos;={soils.infill?.cohesion ?? 0} · φ&apos;={soils.infill?.frictionAngleDeg ?? 32}° · γ={soils.infill?.unitWeight ?? 20}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2">
            <div className="text-[11px] text-slate-500">Retained soil</div>
            <div className="text-slate-900 mt-0.5">
              c&apos;={soils.retained?.cohesion ?? 0} · φ&apos;={soils.retained?.frictionAngleDeg ?? 32}° · γ={soils.retained?.unitWeight ?? 20}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2">
            <div className="text-[11px] text-slate-500">Facing panel</div>
            <div className="text-slate-900 mt-0.5">
              {panelThickMm} mm × {panelWidthMm} mm
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2">
            <div className="text-[11px] text-slate-500">Reinforcement len.</div>
            <div className="text-slate-900 mt-0.5">
              {layers.length ? `${minL.toFixed(1)} – ${maxL.toFixed(1)} m` : '—'}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2">
            <div className="text-[11px] text-slate-500">Pavement load</div>
            <div className="text-slate-900 mt-0.5">
              {pavLayers.length ? `${totalPavM.toFixed(2)} m · ${totalPavKPa.toFixed(2)} kPa` : '—'}
            </div>
          </div>
          <div className="rounded border border-slate-200 bg-slate-50 px-2.5 py-2">
            <div className="text-[11px] text-slate-500">Seismic / RFtotal</div>
            <div className="text-slate-900 mt-0.5">
              {seis.zone || '—'} · RF {((Number(reinf.rfId) || 1) * (Number(reinf.rfD) || 1) * (Number(reinf.rfC) || 1)).toFixed(3)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
