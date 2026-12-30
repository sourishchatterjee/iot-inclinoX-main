import React, { useState } from 'react';
import SmartWallStatusBadge from './SmartWallStatusBadge';
import { InfoTip, MathTip } from './InfoTip';

function downloadCsv(filename, headers, rows) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function numFmt(v, digits = 2) {
  return v != null && Number.isFinite(Number(v)) ? Number(v).toFixed(digits) : '—';
}

export default function SmartWallDataTable({
  designType = 'STRUCTURE',
  inputData = {},
  calculationResult = null,
}) {
  const isQuick = designType === 'QUICK_PAVEMENT';
  const calc = calculationResult || {};

  // Shared filter / sort states
  const [layerSearch, setLayerSearch] = useState('');
  const [layerSort, setLayerSort] = useState({ key: 'layerNo', dir: 'asc' });
  const [checkSearch, setCheckSearch] = useState('');
  const [checkFamily, setCheckFamily] = useState('ALL');
  const [checkStatus, setCheckStatus] = useState('ALL');

  const toggleSort = (key) => {
    setLayerSort((prev) => (prev.key === key ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  };
  const sortArrow = (key) => (layerSort.key === key ? (layerSort.dir === 'asc' ? ' ↑' : ' ↓') : '');

  if (isQuick) {
    const layers = calc.layers || inputData?.layers || [];
    const checks = calc.checks || [];
    const totalMm = layers.reduce((acc, l) => acc + (Number(l.thicknessMm) || 0), 0);
    let cumMm = 0;
    const enrichedLayers = layers.map((l, idx) => {
      const t = Number(l.thicknessMm) || 0;
      cumMm += t;
      const pct = totalMm > 0 ? (t / totalMm) * 100 : 0;
      const isTarget = String(l.name).toUpperCase() === String(inputData?.reinforcementLayerAfter || 'WMM').toUpperCase();
      return { ...l, idx: idx + 1, t, cumMm, pct, isTarget };
    });

    const filteredChecks = checks.filter((c) => {
      if (checkStatus !== 'ALL' && String(c.status).toUpperCase() !== checkStatus) return false;
      if (checkSearch.trim()) {
        const q = checkSearch.trim().toLowerCase();
        return String(c.name || '').toLowerCase().includes(q) || String(c.source || '').toLowerCase().includes(q);
      }
      return true;
    });

    const passCount = checks.filter((c) => String(c.status).toUpperCase() === 'PASS').length;
    const warnCount = checks.filter((c) => String(c.status).toUpperCase() === 'WARNING').length;
    const failCount = checks.filter((c) => String(c.status).toUpperCase() === 'FAIL').length;

    return (
      <div className="space-y-4 text-sm text-[#111827]">
        {/* Pavement Layers Card */}
        <div className="rounded-md border border-[#dfe3e8] bg-white overflow-hidden">
          <div className="px-4 py-2.5 bg-[#f7f8fa] border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[#111827]">Pavement layers</span>
              <span className="text-xs text-[#6b7280]">
                {layers.length} layers · {totalMm} mm total · reinforcement below {inputData?.reinforcementLayerAfter || 'WMM'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => downloadCsv(
                'pavement_layers.csv',
                ['No', 'Layer', 'Description', 'Thickness (mm)', 'Share (%)', 'Cumulative Depth (mm)', 'Reinforcement Below'],
                enrichedLayers.map((l) => [
                  l.idx,
                  l.name,
                  l.label || l.name,
                  l.t,
                  l.pct.toFixed(1),
                  l.cumMm,
                  l.isTarget ? (inputData?.geotechnical?.geosyntheticType || 'TW1RX') : '',
                ]),
              )}
              className="px-2.5 py-1 text-xs rounded border border-[#cfd5dc] bg-white hover:bg-[#f0f2f5] text-[#374151] cursor-pointer"
            >
              Export CSV
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-[#f3f4f6] text-[#374151]">
                <tr>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] w-10">#</th>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb]">Layer</th>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb]">Description</th>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right">Thickness (mm)</th>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right">Share (%)</th>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right">
                    <span className="inline-flex items-center justify-end gap-1">
                      <span>Cumul. depth (mm)</span>
                      <MathTip title="Cumulative depth" formula="D_i = Σ t_j (j = 1…i)" note="Depth from finished pavement surface to bottom of layer." />
                    </span>
                  </th>
                  <th className="px-3 py-2 font-normal border-b border-[#e5e7eb]">Reinforcement below</th>
                </tr>
              </thead>
              <tbody>
                {enrichedLayers.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-[#6b7280]">No pavement layers defined.</td>
                  </tr>
                ) : enrichedLayers.map((l) => (
                  <tr key={l.id || `${l.name}-${l.idx}`} className={l.isTarget ? 'bg-[#f7f8fa]' : 'bg-white hover:bg-[#f9fafb]'}>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-[#6b7280]">{l.idx}</td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] whitespace-nowrap">
                      <span className="inline-flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-xs border border-[#cfd5dc] shrink-0" style={{ backgroundColor: l.color || '#64748b' }} />
                        <span>{l.name}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-[#4b5563]">{l.label || l.name}</td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{l.t}</td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right text-[#4b5563]">{l.pct.toFixed(1)}%</td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{l.cumMm}</td>
                    <td className="px-3 py-2 border-b border-[#eef0f3] text-[#374151]">
                      {l.isTarget ? (inputData?.geotechnical?.geosyntheticType || 'TW1RX') : '—'}
                    </td>
                  </tr>
                ))}
                <tr className="bg-[#f7f8fa] text-[#111827]">
                  <td className="px-3 py-2 border-r border-[#e5e7eb]" />
                  <td className="px-3 py-2 border-r border-[#e5e7eb]">Total</td>
                  <td className="px-3 py-2 border-r border-[#e5e7eb] text-[#6b7280]">{layers.length} layers</td>
                  <td className="px-3 py-2 border-r border-[#e5e7eb] text-right">{totalMm}</td>
                  <td className="px-3 py-2 border-r border-[#e5e7eb] text-right">100.0%</td>
                  <td className="px-3 py-2 border-r border-[#e5e7eb] text-right">{totalMm}</td>
                  <td className="px-3 py-2 text-[#6b7280]">{inputData?.geotechnical?.geosyntheticType || '—'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Pavement Checks Card */}
        <div className="rounded-md border border-[#dfe3e8] bg-white overflow-hidden">
          <div className="px-4 py-2.5 bg-[#f7f8fa] border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-[#111827]">Pavement checks</span>
              {checks.length > 0 && (
                <span className="text-xs text-[#6b7280]">
                  {passCount} pass · {warnCount} warning · {failCount} fail
                </span>
              )}
            </div>
            {checks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <input
                  value={checkSearch}
                  onChange={(e) => setCheckSearch(e.target.value)}
                  placeholder="Search check..."
                  className="px-2 py-1 rounded border border-[#cfd5dc] bg-white w-36 focus:outline-none focus:border-[#4b5563]"
                />
                <select
                  value={checkStatus}
                  onChange={(e) => setCheckStatus(e.target.value)}
                  className="px-2 py-1 rounded border border-[#cfd5dc] bg-white text-[#374151] focus:outline-none focus:border-[#4b5563]"
                >
                  <option value="ALL">All status</option>
                  <option value="PASS">Pass</option>
                  <option value="WARNING">Warning</option>
                  <option value="FAIL">Fail</option>
                </select>
                <button
                  type="button"
                  onClick={() => downloadCsv(
                    'pavement_checks.csv',
                    ['Check', 'Criterion', 'Result', 'Status', 'Source'],
                    filteredChecks.map((c) => [c.name, c.criterion, c.computedValue, c.status, c.source]),
                  )}
                  className="px-2.5 py-1 rounded border border-[#cfd5dc] bg-white hover:bg-[#f0f2f5] text-[#374151] cursor-pointer"
                >
                  Export CSV
                </button>
              </div>
            )}
          </div>
          {checks.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-[#6b7280]">
              No server calculation checks yet. Click Calculate to generate official check results.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-[#f3f4f6] text-[#374151]">
                  <tr>
                    <th className="px-3.5 py-2 font-normal border-b border-r border-[#e5e7eb]">Check</th>
                    <th className="px-3.5 py-2 font-normal border-b border-r border-[#e5e7eb]">Criterion</th>
                    <th className="px-3.5 py-2 font-normal border-b border-r border-[#e5e7eb] text-right">Result</th>
                    <th className="px-3.5 py-2 font-normal border-b border-r border-[#e5e7eb]">Status</th>
                    <th className="px-3.5 py-2 font-normal border-b border-[#e5e7eb]">Source</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredChecks.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-5 text-center text-[#6b7280]">No checks match the filter.</td>
                    </tr>
                  ) : filteredChecks.map((c) => {
                    const rowBg = c.status === 'FAIL' ? 'bg-[#fef2f2]' : c.status === 'WARNING' ? 'bg-[#fefce8]' : 'bg-white hover:bg-[#f9fafb]';
                    return (
                      <tr key={c.id} className={rowBg}>
                        <td className="px-3.5 py-2 border-b border-r border-[#eef0f3] text-[#111827]">{c.name}</td>
                        <td className="px-3.5 py-2 border-b border-r border-[#eef0f3] text-[#4b5563]">{c.criterion}</td>
                        <td className="px-3.5 py-2 border-b border-r border-[#eef0f3] text-right">{c.computedValue}</td>
                        <td className="px-3.5 py-2 border-b border-r border-[#eef0f3]"><SmartWallStatusBadge status={c.status} /></td>
                        <td className="px-3.5 py-2 border-b border-[#eef0f3] text-[#6b7280]">
                          <span className="inline-flex items-center gap-1.5">
                            <span>{c.source}</span>
                            <InfoTip text="Verify draft proxy calculations against the licensed pavement standard." />
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Structure Design Table View
  const rawLayers = calc.sizingSummary?.layers || inputData?.sizing?.layers || [];
  let runningElev = 0;
  const rows = rawLayers.map((l, idx) => {
    runningElev += Number(l.spacingM) || 0.8;
    const lc = calc.layerChecks?.find((c) => c.layerNo === (l.layerNo || idx + 1));
    return {
      ...l,
      layerNo: l.layerNo || idx + 1,
      spacingM: Number(l.spacingM || 0),
      elevationM: l.elevationM !== undefined ? Number(l.elevationM) : Number(runningElev.toFixed(2)),
      trialLengthM: Number(l.trialLengthM || 0),
      tUltPerMeterKNm: l.tUltPerMeterKNm ?? lc?.tUltPerMeterKNm,
      tdPerMeterKNm: l.tdPerMeterKNm ?? lc?.tAllowKNm,
      tMaxKNm: lc?.tMaxKNm,
      tAllowKNm: lc?.tAllowKNm,
      pulloutCapKNm: lc?.pulloutCapacityKNm,
      leM: lc?.effectiveLengthLeM,
      ruptureUtil: lc?.ruptureUtilization,
      pulloutUtil: lc?.pulloutUtilization,
    };
  });

  const filteredRows = rows.filter((r) => {
    if (!layerSearch.trim()) return true;
    const q = layerSearch.trim().toLowerCase();
    return (`j${r.layerNo}`).includes(q) || String(r.grade || '').toLowerCase().includes(q);
  });
  const sortMult = layerSort.dir === 'asc' ? 1 : -1;
  const sortedFilteredRows = [...filteredRows].sort((a, b) => {
    const av = a[layerSort.key];
    const bv = b[layerSort.key];
    if (av == null && bv == null) return 0;
    if (av == null) return 1;
    if (bv == null) return -1;
    if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * sortMult;
    return String(av).localeCompare(String(bv)) * sortMult;
  });

  const totalSpacing = rows.reduce((s, r) => s + r.spacingM, 0);
  const totalLen = rows.reduce((s, r) => s + r.trialLengthM, 0);
  const minLen = rows.length ? Math.min(...rows.map((r) => r.trialLengthM)) : 0;
  const maxLen = rows.length ? Math.max(...rows.map((r) => r.trialLengthM)) : 0;
  const lenRatio = maxLen > 0 ? Math.round((minLen / maxLen) * 100) : 100;
  const maxTmax = rows.reduce((m, r) => Math.max(m, Number(r.tMaxKNm) || 0), 0);
  const maxRupUtil = rows.reduce((m, r) => Math.max(m, Number(r.ruptureUtil) || 0), 0);
  const maxPoUtil = rows.reduce((m, r) => Math.max(m, Number(r.pulloutUtil) || 0), 0);
  const hasLayerChecks = rows.some((r) => r.tMaxKNm != null);

  const checks = calc.checks || [];
  const families = Array.from(new Set(checks.map((c) => c.family).filter(Boolean)));
  const filteredChecks = checks.filter((c) => {
    if (checkFamily !== 'ALL' && c.family !== checkFamily) return false;
    if (checkStatus !== 'ALL' && String(c.status).toUpperCase() !== checkStatus) return false;
    if (checkSearch.trim()) {
      const q = checkSearch.trim().toLowerCase();
      return String(c.name || '').toLowerCase().includes(q)
        || String(c.family || '').toLowerCase().includes(q)
        || String(c.clauseRef || '').toLowerCase().includes(q);
    }
    return true;
  });

  const passCount = checks.filter((c) => String(c.status).toUpperCase() === 'PASS').length;
  const warnCount = checks.filter((c) => String(c.status).toUpperCase() === 'WARNING').length;
  const failCount = checks.filter((c) => String(c.status).toUpperCase() === 'FAIL').length;

  return (
    <div className="space-y-4 text-sm text-[#111827]">
      {/* Reinforcement Layer Schedule */}
      <div className="rounded-md border border-[#dfe3e8] bg-white overflow-hidden">
        <div className="px-4 py-2.5 bg-[#f7f8fa] border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-[#111827]">Reinforcement layer schedule</span>
            <span className="inline-flex items-center gap-1 text-xs text-[#6b7280]">
              <span>{rows.length} layers · ΣL {totalLen.toFixed(1)} m · min/max {lenRatio}%</span>
              <InfoTip
                title="Length uniformity advisory"
                text={`Shortest layer (${minLen.toFixed(2)} m) is ${lenRatio}% of longest (${maxLen.toFixed(2)} m). Typical UI advisory recommends ≥ 70%.`}
              />
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <input
              value={layerSearch}
              onChange={(e) => setLayerSearch(e.target.value)}
              placeholder="Search layer / grade"
              className="px-2 py-1 rounded border border-[#cfd5dc] bg-white w-36 focus:outline-none focus:border-[#4b5563]"
            />
            <button
              type="button"
              onClick={() => downloadCsv(
                'reinforcement_layers.csv',
                ['Layer', 'Spacing (m)', 'Elevation (m)', 'Grade', 'Length (m)', 'Tult (kN/m)', 'Td (kN/m)', 'Tmax (kN/m)', 'Pullout (kN/m)', 'Rupture Util.', 'Pullout Util.', 'Locked'],
                sortedFilteredRows.map((r) => [
                  `J${r.layerNo}`,
                  r.spacingM.toFixed(2),
                  r.elevationM.toFixed(2),
                  r.grade,
                  r.trialLengthM.toFixed(2),
                  r.tUltPerMeterKNm ?? '',
                  r.tdPerMeterKNm ?? '',
                  r.tMaxKNm ?? '',
                  r.pulloutCapKNm ?? '',
                  r.ruptureUtil ?? '',
                  r.pulloutUtil ?? '',
                  r.locked ? 'Yes' : 'No',
                ]),
              )}
              className="px-2.5 py-1 rounded border border-[#cfd5dc] bg-white hover:bg-[#f0f2f5] text-[#374151] cursor-pointer"
            >
              Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-[#f3f4f6] sticky top-0 z-10 text-[#374151]">
              <tr>
                <th onClick={() => toggleSort('layerNo')} className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] cursor-pointer whitespace-nowrap select-none hover:bg-[#e9ecef]">
                  Layer{sortArrow('layerNo')}
                </th>
                <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right whitespace-nowrap">Spacing (m)</th>
                <th onClick={() => toggleSort('elevationM')} className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right cursor-pointer whitespace-nowrap select-none hover:bg-[#e9ecef]">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Elev. (m){sortArrow('elevationM')}</span>
                    <MathTip title="Cumulative elevation" formula="z_j = Σ Sv_i" note="Depth measured from top datum." />
                  </span>
                </th>
                <th onClick={() => toggleSort('grade')} className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] cursor-pointer whitespace-nowrap select-none hover:bg-[#e9ecef]">
                  Grade{sortArrow('grade')}
                </th>
                <th onClick={() => toggleSort('trialLengthM')} className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right cursor-pointer whitespace-nowrap select-none hover:bg-[#e9ecef]">
                  Length (m){sortArrow('trialLengthM')}
                </th>
                <th onClick={() => toggleSort('tUltPerMeterKNm')} className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right cursor-pointer whitespace-nowrap select-none hover:bg-[#e9ecef]">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Tult (kN/m){sortArrow('tUltPerMeterKNm')}</span>
                    <MathTip title="Nominal capacity per m" formula="Tult = (T′ult × N) / W_panel" />
                  </span>
                </th>
                <th onClick={() => toggleSort('tdPerMeterKNm')} className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right cursor-pointer whitespace-nowrap select-none hover:bg-[#e9ecef]">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Td (kN/m){sortArrow('tdPerMeterKNm')}</span>
                    <MathTip title="Design tensile resistance" formula="Td = (Tult × Rc) / RFtotal" />
                  </span>
                </th>
                <th onClick={() => toggleSort('tMaxKNm')} className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right cursor-pointer whitespace-nowrap select-none hover:bg-[#e9ecef]">
                  Tmax (kN/m){sortArrow('tMaxKNm')}
                </th>
                <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right whitespace-nowrap">Pullout (kN/m)</th>
                <th onClick={() => toggleSort('ruptureUtil')} className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right cursor-pointer whitespace-nowrap select-none hover:bg-[#e9ecef]">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Rupture Util.{sortArrow('ruptureUtil')}</span>
                    <MathTip title="Rupture utilisation" formula="U_rup = Tmax / Tallow" note="≤ 1.00 indicates passing demand/capacity ratio." />
                  </span>
                </th>
                <th onClick={() => toggleSort('pulloutUtil')} className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right cursor-pointer whitespace-nowrap select-none hover:bg-[#e9ecef]">
                  <span className="inline-flex items-center justify-end gap-1">
                    <span>Pullout Util.{sortArrow('pulloutUtil')}</span>
                    <MathTip title="Pullout utilisation" formula="U_po = Tmax / Pr" note="≤ 1.00 indicates passing pullout ratio." />
                  </span>
                </th>
                <th className="px-3 py-2 font-normal border-b border-[#e5e7eb] text-center whitespace-nowrap">Lock</th>
              </tr>
            </thead>
            <tbody>
              {sortedFilteredRows.length === 0 ? (
                <tr>
                  <td colSpan={12} className="px-4 py-6 text-center text-[#6b7280]">No layers match the search filter.</td>
                </tr>
              ) : sortedFilteredRows.map((r) => {
                const rupFail = Number(r.ruptureUtil) > 1;
                const poFail = Number(r.pulloutUtil) > 1;
                const rowBg = rupFail || poFail ? 'bg-[#fef2f2]' : 'bg-white hover:bg-[#f9fafb]';
                return (
                  <tr key={r.layerNo} className={rowBg}>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] whitespace-nowrap">J{r.layerNo}</td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{r.spacingM.toFixed(2)}</td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{r.elevationM.toFixed(2)}</td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] whitespace-nowrap">{r.grade}</td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{r.trialLengthM.toFixed(2)}</td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{numFmt(r.tUltPerMeterKNm)}</td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{numFmt(r.tdPerMeterKNm)}</td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{numFmt(r.tMaxKNm)}</td>
                    <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right">{numFmt(r.pulloutCapKNm)}</td>
                    <td className={`px-3 py-2 border-b border-r border-[#eef0f3] text-right ${rupFail ? 'text-[#b91c1c]' : ''}`}>
                      {r.ruptureUtil != null ? numFmt(r.ruptureUtil, 3) : '—'}
                    </td>
                    <td className={`px-3 py-2 border-b border-r border-[#eef0f3] text-right ${poFail ? 'text-[#b91c1c]' : ''}`}>
                      {r.pulloutUtil != null ? numFmt(r.pulloutUtil, 3) : '—'}
                    </td>
                    <td className="px-3 py-2 border-b border-[#eef0f3] text-center text-[#6b7280]">{r.locked ? 'Yes' : 'No'}</td>
                  </tr>
                );
              })}
              {rows.length > 0 && (
                <tr className="bg-[#f7f8fa] text-[#111827] sticky bottom-0">
                  <td className="px-3 py-2 border-t border-r border-[#e5e7eb]">Summary</td>
                  <td className="px-3 py-2 border-t border-r border-[#e5e7eb] text-right">Σ {totalSpacing.toFixed(2)}</td>
                  <td className="px-3 py-2 border-t border-r border-[#e5e7eb] text-right">—</td>
                  <td className="px-3 py-2 border-t border-r border-[#e5e7eb] text-[#6b7280]">{rows.length} layers</td>
                  <td className="px-3 py-2 border-t border-r border-[#e5e7eb] text-right">Σ {totalLen.toFixed(1)}</td>
                  <td className="px-3 py-2 border-t border-r border-[#e5e7eb] text-right">—</td>
                  <td className="px-3 py-2 border-t border-r border-[#e5e7eb] text-right">—</td>
                  <td className="px-3 py-2 border-t border-r border-[#e5e7eb] text-right">{hasLayerChecks ? `max ${maxTmax.toFixed(2)}` : '—'}</td>
                  <td className="px-3 py-2 border-t border-r border-[#e5e7eb] text-right">—</td>
                  <td className={`px-3 py-2 border-t border-r border-[#e5e7eb] text-right ${maxRupUtil > 1 ? 'text-[#b91c1c]' : ''}`}>
                    {hasLayerChecks ? `max ${maxRupUtil.toFixed(3)}` : '—'}
                  </td>
                  <td className={`px-3 py-2 border-t border-r border-[#e5e7eb] text-right ${maxPoUtil > 1 ? 'text-[#b91c1c]' : ''}`}>
                    {hasLayerChecks ? `max ${maxPoUtil.toFixed(3)}` : '—'}
                  </td>
                  <td className="px-3 py-2 border-t border-[#e5e7eb] text-center text-[#6b7280]">
                    {rows.filter((r) => r.locked).length} locked
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stability & Engineering Checks */}
      <div className="rounded-md border border-[#dfe3e8] bg-white overflow-hidden">
        <div className="px-4 py-2.5 bg-[#f7f8fa] border-b border-[#e5e7eb] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-[#111827]">Stability and engineering checks</span>
            {checks.length > 0 && (
              <span className="text-xs text-[#6b7280]">
                {passCount} pass · {warnCount} warning · {failCount} fail
              </span>
            )}
          </div>
          {checks.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                value={checkSearch}
                onChange={(e) => setCheckSearch(e.target.value)}
                placeholder="Search check / clause"
                className="px-2 py-1 rounded border border-[#cfd5dc] bg-white w-40 focus:outline-none focus:border-[#4b5563]"
              />
              <select
                value={checkFamily}
                onChange={(e) => setCheckFamily(e.target.value)}
                className="px-2 py-1 rounded border border-[#cfd5dc] bg-white text-[#374151] focus:outline-none focus:border-[#4b5563]"
              >
                <option value="ALL">All families</option>
                {families.map((fam) => (
                  <option key={fam} value={fam}>{fam}</option>
                ))}
              </select>
              <select
                value={checkStatus}
                onChange={(e) => setCheckStatus(e.target.value)}
                className="px-2 py-1 rounded border border-[#cfd5dc] bg-white text-[#374151] focus:outline-none focus:border-[#4b5563]"
              >
                <option value="ALL">All status</option>
                <option value="PASS">Pass</option>
                <option value="WARNING">Warning</option>
                <option value="FAIL">Fail</option>
              </select>
              <button
                type="button"
                onClick={() => downloadCsv(
                  'engineering_checks.csv',
                  ['Family', 'Check', 'Demand', 'Resistance', 'Units', 'Utilisation', 'Margin', 'Status', 'Limit State', 'Clause Ref', 'Explanation'],
                  filteredChecks.map((c) => [
                    c.family,
                    c.name,
                    c.demand,
                    c.resistance,
                    c.units,
                    c.utilization ?? '',
                    c.margin ?? '',
                    c.status,
                    c.limitState ?? '',
                    c.clauseRef ?? '',
                    c.explanation ?? '',
                  ]),
                )}
                className="px-2.5 py-1 rounded border border-[#cfd5dc] bg-white hover:bg-[#f0f2f5] text-[#374151] cursor-pointer"
              >
                Export CSV
              </button>
            </div>
          )}
        </div>

        {checks.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-[#6b7280]">
            No stability checks computed yet. Run analysis to populate check results and utilisation ratios.
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-[#f3f4f6] sticky top-0 z-10 text-[#374151]">
                <tr>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] whitespace-nowrap">Family</th>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb]">Check</th>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right whitespace-nowrap">Demand</th>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right whitespace-nowrap">Resistance / Limit</th>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right whitespace-nowrap">Utilisation</th>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] text-right whitespace-nowrap">Margin</th>
                  <th className="px-3 py-2 font-normal border-b border-r border-[#e5e7eb] whitespace-nowrap">Status</th>
                  <th className="px-3 py-2 font-normal border-b border-[#e5e7eb] text-center w-12">Info</th>
                </tr>
              </thead>
              <tbody>
                {filteredChecks.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-6 text-center text-[#6b7280]">No checks match the selected filters.</td>
                  </tr>
                ) : filteredChecks.map((c) => {
                  const rowBg = c.status === 'FAIL' ? 'bg-[#fef2f2]' : c.status === 'WARNING' ? 'bg-[#fefce8]' : 'bg-white hover:bg-[#f9fafb]';
                  const detailText = [
                    c.limitState ? `Limit state: ${c.limitState}` : '',
                    c.governingLocation ? `Location: ${c.governingLocation}` : '',
                    c.method ? `Method: ${c.method}` : '',
                    c.clauseRef ? `Clause: ${c.clauseRef}` : '',
                    c.explanation || '',
                  ].filter(Boolean).join(' · ');
                  return (
                    <tr key={c.id} className={rowBg}>
                      <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-[#4b5563] whitespace-nowrap">{c.family}</td>
                      <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-[#111827]">{c.name}</td>
                      <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right whitespace-nowrap">{c.demand} {c.units}</td>
                      <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right whitespace-nowrap">{c.resistance} {c.units}</td>
                      <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right whitespace-nowrap">{c.utilization != null ? numFmt(c.utilization, 3) : '—'}</td>
                      <td className="px-3 py-2 border-b border-r border-[#eef0f3] text-right whitespace-nowrap text-[#4b5563]">{c.margin != null ? numFmt(c.margin, 3) : '—'}</td>
                      <td className="px-3 py-2 border-b border-r border-[#eef0f3] whitespace-nowrap"><SmartWallStatusBadge status={c.status} /></td>
                      <td className="px-3 py-2 border-b border-[#eef0f3] text-center">
                        <InfoTip title={c.name} text={detailText || 'No additional detail recorded.'} width={300} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
