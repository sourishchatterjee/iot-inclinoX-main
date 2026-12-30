import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  Focus,
  Download,
  FileDown,
  Sun,
  Moon,
  Sparkles,
  Grid3X3,
} from 'lucide-react';
import { formatAssetUrl } from '../../api/apiClient';

/**
 * Interactive AutoCAD 2D Sheet Viewer ("Original view") for real uploaded .DWG / .DXF drawings.
 * Centered viewport (xMidYMid meet), non-overlapping CAD toolbar, non-passive wheel zoom,
 * crisp AutoCAD text & hairline stroke rendering, Dark/Light CAD paper, and quick section jumps.
 */
export default function Cad2DSheetViewer({ model, heightClass = 'h-[calc(100vh-152px)] min-h-[600px]' }) {
  const containerRef = useRef(null);
  const [darkPaper, setDarkPaper] = useState(true);
  const [hairlineStrokes, setHairlineStrokes] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });

  const panZoomRef = useRef({ zoom: 1, pan: { x: 0, y: 0 } });
  panZoomRef.current = { zoom, pan };

  // Reset view when switching CAD model
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [model?.id]);

  // Self-heal SVG viewBox, preserveAspectRatio, and stroke-width cleanly
  const processedSvg = useMemo(() => {
    let svg = model?.previewSvg;
    if (!svg || typeof svg !== 'string') return '';

    const world = model?.bounds?.world;
    const vbMatch = svg.match(/viewBox="([^"]+)"/i);
    if (vbMatch && world && Number.isFinite(world.minX) && Number.isFinite(world.maxX)) {
      const parts = vbMatch[1].trim().split(/\s+/).map(Number);
      const vbW = parts[2];
      const worldW = Math.max(1, (world.maxX - world.minX) * 1.04);
      const worldH = Math.max(1, (world.maxY - world.minY) * 1.15);

      if (!Number.isFinite(vbW) || vbW > worldW * 2.2 || (vbW > world.minX * 0.9 && world.minX > 1000)) {
        const padX = worldW * 0.02;
        const padY = worldH * 0.08;
        const newX = (world.minX - padX).toFixed(2);
        const newY = (-world.maxY - padY).toFixed(2);
        const newW = (worldW + padX * 2).toFixed(2);
        const newH = (worldH + padY * 2).toFixed(2);
        svg = svg.replace(/viewBox="[^"]+"/i, `viewBox="${newX} ${newY} ${newW} ${newH}"`);
      }
    }

    svg = svg.replace(/stroke-width="0\.1%"/gi, 'stroke-width="0.06"');

    if (!darkPaper) {
      svg = svg
        .replace(/stroke="rgb\(255,255,255\)"/gi, 'stroke="#0f172a"')
        .replace(/fill="rgb\(255,255,255\)"/gi, 'fill="#0f172a"')
        .replace(/stroke="#ffffff"/gi, 'stroke="#0f172a"')
        .replace(/fill="#ffffff"/gi, 'fill="#0f172a"');
    }

    // Center the CAD sheet in viewport (xMidYMid meet instead of xMinYMin meet)
    svg = svg.replace(/<svg\b([^>]*)>/i, (_, attrs) => {
      const cleanAttrs = attrs
        .replace(/\swidth="[^"]*"/gi, '')
        .replace(/\sheight="[^"]*"/gi, '')
        .replace(/\spreserveAspectRatio="[^"]*"/gi, '');
      return `<svg${cleanAttrs} width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style="display:block;max-width:none;">`;
    });

    return svg;
  }, [model?.previewSvg, model?.bounds, darkPaper]);

  // Non-passive wheel listener so scrolling zooms smoothly without scrolling outer page
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const { zoom: curZoom, pan: curPan } = panZoomRef.current;
      const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
      const nextZoom = Math.min(50, Math.max(0.5, curZoom * factor));
      const rect = el.getBoundingClientRect();
      const cx = e.clientX - rect.left;
      const cy = e.clientY - rect.top;
      const ratio = nextZoom / curZoom;
      setPan({
        x: cx - (cx - curPan.x) * ratio,
        y: cy - (cy - curPan.y) * ratio,
      });
      setZoom(nextZoom);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const zoomCentered = useCallback((nextZoomRaw) => {
    const nextZoom = Math.min(50, Math.max(0.5, nextZoomRaw));
    const el = containerRef.current;
    if (!el) {
      setZoom(nextZoom);
      return;
    }
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const ratio = nextZoom / zoom;
    setPan({
      x: cx - (cx - pan.x) * ratio,
      y: cy - (cy - pan.y) * ratio,
    });
    setZoom(nextZoom);
  }, [zoom, pan]);

  // Jump cleanly to X fraction (0..1) of the centered CAD sheet at targetZoom
  const focusSection = useCallback((xFraction = 0.5, targetZoom = 5) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const targetX = rect.width * xFraction;
    const targetY = rect.height * 0.5;
    setZoom(targetZoom);
    setPan({
      x: rect.width / 2 - targetX * targetZoom,
      y: rect.height / 2 - targetY * targetZoom,
    });
  }, []);

  const resetFit = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const handleMouseDown = (e) => {
    if (e.button !== 0) return;
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y };
  };

  const handleMouseMove = (e) => {
    if (!dragging) return;
    setPan({
      x: dragStartRef.current.panX + (e.clientX - dragStartRef.current.x),
      y: dragStartRef.current.panY + (e.clientY - dragStartRef.current.y),
    });
  };

  const handleMouseUp = () => setDragging(false);

  const handleDownloadSvg = () => {
    if (!processedSvg) return;
    const blob = new Blob([processedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${model?.name || 'drawing'}_original_2d.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={`flex flex-col border border-slate-200 rounded-lg overflow-hidden select-none bg-white ${heightClass}`}>
      {/* Non-overlapping Top CAD Controls Bar */}
      <div className="shrink-0 px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-slate-800">{model?.originalFileName}</span>
          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 text-[11px]">
            {model?.fileFormat || 'DWG'} · {model?.dwgVersion || 'Original Sheet'}
          </span>
          <span className="hidden md:inline text-[11px] text-slate-500">
            Scroll to zoom · Drag to pan
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {/* Quick Section Jumps for Wide Civil Profiles */}
          <div className="hidden sm:inline-flex items-center rounded border border-slate-200 bg-white p-0.5 text-[11px]">
            <button
              type="button"
              onClick={resetFit}
              className={`px-2 py-0.5 rounded cursor-pointer ${zoom === 1 ? 'bg-[#1f2937] text-white' : 'text-slate-600 hover:bg-slate-100'}`}
            >
              Fit All
            </button>
            <button
              type="button"
              onClick={() => focusSection(0.15, 5)}
              title="Zoom 5x to Start Chainage"
              className="px-2 py-0.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Start (5x)
            </button>
            <button
              type="button"
              onClick={() => focusSection(0.5, 5)}
              title="Zoom 5x to Center Span"
              className="px-2 py-0.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              Center (5x)
            </button>
            <button
              type="button"
              onClick={() => focusSection(0.85, 5)}
              title="Zoom 5x to End Chainage"
              className="px-2 py-0.5 rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              End (5x)
            </button>
          </div>

          <div className="inline-flex items-center rounded border border-slate-200 bg-white p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => zoomCentered(zoom / 1.4)}
              title="Zoom Out"
              className="p-1 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 font-mono text-slate-700 min-w-[44px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => zoomCentered(zoom * 1.4)}
              title="Zoom In"
              className="p-1 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={resetFit}
              title="Reset Fit"
              className="p-1 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
            >
              <Focus className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setHairlineStrokes((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] cursor-pointer ${
              hairlineStrokes
                ? 'border-blue-200 bg-blue-50 text-blue-700 font-medium'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>Crisp lines</span>
          </button>

          <button
            type="button"
            onClick={() => setShowGrid((v) => !v)}
            title="Toggle CAD Reference Grid"
            className={`p-1.5 rounded border text-[11px] cursor-pointer ${
              showGrid
                ? 'border-slate-300 bg-slate-200/70 text-slate-900'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => setDarkPaper((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-[11px] cursor-pointer"
          >
            {darkPaper ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            <span>{darkPaper ? 'Light Paper' : 'Dark CAD'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSvg}
            title="Export 2D Vector SVG"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-[11px] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>SVG</span>
          </button>

          {model?.fileUrl && (
            <a
              href={formatAssetUrl(model.fileUrl)}
              download={model.originalFileName}
              title="Download Original CAD"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#1f2937] text-white hover:bg-[#111827] text-[11px]"
            >
              <FileDown className="w-3 h-3" />
              <span>.{String(model.fileFormat || 'dwg').toLowerCase()}</span>
            </a>
          )}
        </div>
      </div>

      {/* Centered CAD Canvas */}
      <div
        ref={containerRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        className={`relative flex-1 overflow-hidden ${dragging ? 'cursor-grabbing' : 'cursor-grab'} ${
          darkPaper ? 'bg-[#0b1120]' : 'bg-white'
        }`}
        style={
          showGrid
            ? {
                backgroundImage: darkPaper
                  ? 'linear-gradient(to right, rgba(148,163,184,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.06) 1px, transparent 1px)'
                  : 'linear-gradient(to right, rgba(15,23,42,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.05) 1px, transparent 1px)',
                backgroundSize: '28px 28px',
              }
            : undefined
        }
      >
        {/* Crisp CAD Vector Rules (kept outside <text> so AutoCAD labels stay readable) */}
        <style>{`
          .cad-2d-svg-root svg text {
            stroke: none !important;
            paint-order: fill;
          }
          ${
            hairlineStrokes
              ? `.cad-2d-svg-root svg path,
                 .cad-2d-svg-root svg line,
                 .cad-2d-svg-root svg polyline,
                 .cad-2d-svg-root svg polygon,
                 .cad-2d-svg-root svg circle,
                 .cad-2d-svg-root svg rect {
                   vector-effect: non-scaling-stroke;
                   stroke-width: 1px !important;
                 }`
              : ''
          }
        `}</style>

        {processedSvg ? (
          <div
            className="cad-2d-svg-root w-full h-full"
            style={{
              transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              transformOrigin: '0 0',
            }}
            dangerouslySetInnerHTML={{ __html: processedSvg }}
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
            Original 2D preview is unavailable for this CAD drawing.
          </div>
        )}
      </div>
    </div>
  );
}
