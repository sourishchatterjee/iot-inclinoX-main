import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  RotateCcw,
  Maximize2,
  Minimize2,
  Play,
  Pause,
  SlidersHorizontal,
  X,
  Download,
  ArrowLeft,
  ArrowRight,
  Crosshair,
  Camera,
  Wrench,
  Ruler,
  Trash2,
  MousePointer2,
  Eye,
  Activity,
  ArrowDownToLine,
  Grid3X3,
  ZoomIn,
  ZoomOut,
  Focus,
  Layers,
  Droplets,
  Triangle,
  SquareStack,
  Tag,
  Scissors,
  Gauge,
  Calculator,
  FileSpreadsheet,
  Keyboard,
  Expand,
  MoveHorizontal,
  ArrowUpDown,
  Palette,
  Box,
  Bookmark,
  BookmarkPlus,
  Aperture,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Check,
  PanelLeft,
  PanelRight,
} from 'lucide-react';

function ToolIconDropdown({ icon: TriggerIcon, label, options, activeKey, onSelect, header = null, footer = null }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [open]);

  return (
    <div ref={wrapRef} className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-md border text-[11px] cursor-pointer transition-colors whitespace-nowrap ${open ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#1f2937] border-[#d1d5db] hover:bg-[#f4f5f7]'}`}
      >
        {TriggerIcon && <TriggerIcon className="w-3.5 h-3.5 shrink-0" />}
        <span>{label}</span>
        <ChevronDown className={`w-3 h-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute top-full left-0 mt-1.5 min-w-[196px] rounded-lg bg-white border border-[#e2e5ea] shadow-lg py-1 z-50 text-xs">
          {header && <div className="px-2.5 py-1 text-[10px] uppercase tracking-wide text-[#64748b] border-b border-[#f1f5f9]">{header}</div>}
          {options.length === 0 ? (
            <div className="px-2.5 py-2 text-[11px] text-[#94a3b8]">No saved viewpoints</div>
          ) : (
            options.map((opt) => {
              const OptIcon = opt.icon;
              const isActive = activeKey === opt.key;
              return (
                <div
                  key={opt.key}
                  className={`flex items-center justify-between gap-1 px-1.5 ${isActive ? 'bg-[#f1f5f9]' : 'hover:bg-[#f8fafc]'}`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(opt.key);
                      setOpen(false);
                    }}
                    className="flex-1 flex items-center gap-2 px-1.5 py-1.5 text-left text-[#1f2937] cursor-pointer whitespace-nowrap"
                  >
                    {OptIcon && <OptIcon className="w-3.5 h-3.5 text-[#475569] shrink-0" />}
                    <span className="flex-1">{opt.label}</span>
                    {isActive && <Check className="w-3 h-3 text-[#1f2937] shrink-0" />}
                  </button>
                  {opt.onRemove && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        opt.onRemove();
                      }}
                      title="Delete viewpoint"
                      className="p-1 text-[#94a3b8] hover:text-[#7f1d1d] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })
          )}
          {footer && (
            <div className="border-t border-[#f1f5f9] mt-1 pt-1 px-1.5">
              <button
                type="button"
                onClick={() => {
                  footer.onClick();
                  setOpen(false);
                }}
                className="w-full flex items-center gap-2 px-1.5 py-1.5 rounded-md text-left text-[#1f2937] hover:bg-[#f1f5f9] cursor-pointer whitespace-nowrap"
              >
                {footer.icon && <footer.icon className="w-3.5 h-3.5 text-[#1f2937] shrink-0" />}
                <span className="font-medium">{footer.label}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function ShadowIcon({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <ellipse cx="14" cy="19" rx="6.5" ry="2.4" fill="currentColor" stroke="none" opacity="0.45" />
      <rect x="5.5" y="4" width="9" height="12" rx="1.5" />
    </svg>
  );
}

function PanJoystick({ onPan, onCenter }) {
  const baseRef = useRef(null);
  const rafRef = useRef(null);
  const vecRef = useRef({ nx: 0, ny: 0 });
  const movedRef = useRef(false);
  const onPanRef = useRef(onPan);
  onPanRef.current = onPan;

  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  const MAX_R = 23;

  const stopLoop = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    vecRef.current = { nx: 0, ny: 0 };
  };

  useEffect(() => () => stopLoop(), []);

  const updateFromClient = (clientX, clientY) => {
    const el = baseRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > 3) movedRef.current = true;
    const clamped = Math.min(MAX_R, dist);
    const angle = Math.atan2(dy, dx);
    const ox = Math.cos(angle) * clamped;
    const oy = Math.sin(angle) * clamped;
    setOffset({ x: ox, y: oy });
    vecRef.current = { nx: ox / MAX_R, ny: oy / MAX_R };
  };

  const handlePointerDown = (e) => {
    e.preventDefault();
    e.stopPropagation();
    movedRef.current = false;
    setDragging(true);
    baseRef.current?.setPointerCapture?.(e.pointerId);
    updateFromClient(e.clientX, e.clientY);

    let lastT = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, (now - lastT) / 1000);
      lastT = now;
      const { nx, ny } = vecRef.current;
      const mag = Math.hypot(nx, ny);
      if (mag > 0.08) {
        // Proportional curved speed for gentle fine control near center & fast sweep at rim
        const speed = mag * dt * 2.2;
        onPanRef.current?.(-nx, ny, speed);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    stopLoop();
    rafRef.current = requestAnimationFrame(tick);
  };

  const handlePointerMove = (e) => {
    if (!dragging) return;
    e.preventDefault();
    updateFromClient(e.clientX, e.clientY);
  };

  const handlePointerUp = (e) => {
    if (!dragging) return;
    e.preventDefault();
    try { baseRef.current?.releasePointerCapture?.(e.pointerId); } catch {}
    const wasTap = !movedRef.current;
    setDragging(false);
    setOffset({ x: 0, y: 0 });
    stopLoop();
    if (wasTap) onCenter?.();
  };

  const normX = offset.x / MAX_R;
  const normY = offset.y / MAX_R;

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="3D model pan joystick"
      title="Drag joystick to move 3D model in any direction · Tap center to recenter"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="hidden sm:flex items-center justify-center absolute bottom-3 right-3 w-[88px] h-[88px] rounded-full bg-white/90 backdrop-blur-md border border-[#cbd5e1] shadow-md select-none touch-none cursor-grab active:cursor-grabbing z-10"
      style={{
        boxShadow: 'inset 0 2px 6px rgba(15,23,42,0.08), 0 4px 12px rgba(15,23,42,0.10)',
      }}
    >
      {/* Subtle concentric hardware guide rings & directional ticks */}
      <svg viewBox="0 0 88 88" className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
        <circle cx="44" cy="44" r="35" fill="none" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="2 3" />
        <circle cx="44" cy="44" r="20" fill="none" stroke="#e2e8f0" strokeWidth="1" />
        {/* Stem shadow line connecting center to thumbstick when pulled */}
        {dragging && (Math.abs(offset.x) > 1 || Math.abs(offset.y) > 1) && (
          <line
            x1="44"
            y1="44"
            x2={44 + offset.x}
            y2={44 + offset.y}
            stroke="#94a3b8"
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.45"
          />
        )}
      </svg>

      {/* Subtle directional chevron indicators */}
      <ChevronUp className={`w-3 h-3 absolute top-1.5 left-1/2 -translate-x-1/2 pointer-events-none transition-colors ${normY < -0.25 ? 'text-[#111827]' : 'text-[#94a3b8]'}`} />
      <ChevronDown className={`w-3 h-3 absolute bottom-1.5 left-1/2 -translate-x-1/2 pointer-events-none transition-colors ${normY > 0.25 ? 'text-[#111827]' : 'text-[#94a3b8]'}`} />
      <ChevronLeft className={`w-3 h-3 absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${normX < -0.25 ? 'text-[#111827]' : 'text-[#94a3b8]'}`} />
      <ChevronRight className={`w-3 h-3 absolute right-1.5 top-1/2 -translate-y-1/2 pointer-events-none transition-colors ${normX > 0.25 ? 'text-[#111827]' : 'text-[#94a3b8]'}`} />

      {/* Center spring-loaded 3D thumbstick knob */}
      <div
        className="relative w-9 h-9 rounded-full flex items-center justify-center pointer-events-none"
        style={{
          transform: `translate(${offset.x}px, ${offset.y}px)`,
          transition: dragging ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
          background: dragging
            ? 'radial-gradient(circle at 35% 32%, #475569 0%, #1f2937 62%, #0f172a 100%)'
            : 'radial-gradient(circle at 35% 32%, #334155 0%, #1f2937 68%, #111827 100%)',
          boxShadow: dragging
            ? '0 6px 14px rgba(15,23,42,0.34), inset 0 1px 1px rgba(255,255,255,0.28)'
            : '0 3px 8px rgba(15,23,42,0.26), inset 0 1px 1px rgba(255,255,255,0.24)',
        }}
      >
        <div className="w-6 h-6 rounded-full border border-white/15 flex items-center justify-center">
          <Focus className="w-3 h-3 text-white/90" />
        </div>
      </div>
    </div>
  );
}
import { resolveSmartWallTypeKey, getSmartWallTypeMeta } from '../../utils/smartwallTypes';
import { exportSmartWall3D } from '../../utils/smartwall3dExporter';

function createTextSprite(text, { color = '#1f2937', bg = 'rgba(255,255,255,0.95)', border = '#cbd5e1', fontSize = 24, worldH = 0.44 } = {}) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const font = `600 ${fontSize}px Inter, Roboto, Segoe UI, sans-serif`;
  ctx.font = font;
  const metrics = ctx.measureText(text);
  const padX = 16;
  const padY = 9;
  canvas.width = Math.ceil(metrics.width + padX * 2);
  canvas.height = Math.ceil(fontSize + padY * 2);
  ctx.fillStyle = bg;
  ctx.strokeStyle = border;
  ctx.lineWidth = 2.5;
  const w = canvas.width;
  const h = canvas.height;
  ctx.beginPath();
  ctx.roundRect(2, 2, w - 4, h - 4, 8);
  ctx.fill();
  ctx.stroke();
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, h / 2 + 1);
  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(worldH * (w / h), worldH, 1);
  sprite.renderOrder = 25;
  return sprite;
}

function addLeaderLine(parent, from, to, color = '#64748b') {
  const geo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(from[0], from[1], from[2]),
    new THREE.Vector3(to[0], to[1], to[2]),
  ]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.65, depthTest: false }));
  line.renderOrder = 20;
  parent.add(line);
}

function addLayerLevelLabels(parent, { layers, below70, xStart, yBase = 0, zFace, batterRad, dir = 1, maxLabelLen = null, explodeY = 0, zOffset = 0 }) {
  if (!Array.isArray(layers) || !layers.length) return;
  const worldH = layers.length > 10 ? 0.28 : 0.34;
  layers.forEach((l, idx) => {
    const isWarn = below70.includes(l.layerNo);
    const isFail = (l.ruptureUtilization || 0) > 1.0 || (l.pulloutUtilization || 0) > 1.0;
    const border = isFail ? '#8b2c2c' : l.locked ? '#374151' : isWarn ? '#9a6b24' : '#2c5282';
    const textColor = isFail ? '#7f1d1d' : isWarn ? '#78350f' : '#1f2937';
    const realElev = yBase + l.elevationM;
    const y = realElev + idx * explodeY;
    const len = maxLabelLen ? Math.min(l.trialLengthM, maxLabelLen) : l.trialLengthM;
    const anchorX = xStart + dir * (l.elevationM * Math.tan(batterRad) + len);
    const labelX = anchorX + dir * 2.2;
    const text = `J${l.layerNo} · EL ${realElev.toFixed(2)} m · ${l.grade} · L=${l.trialLengthM.toFixed(1)} m${l.locked ? ' [L]' : ''}`;
    const sprite = createTextSprite(text, { color: textColor, border, bg: 'rgba(255,255,255,0.96)', fontSize: 22, worldH });
    sprite.position.set(labelX + dir * (sprite.scale.x * 0.48), y, zFace + zOffset + 0.12);
    parent.add(sprite);
    addLeaderLine(parent, [anchorX, y, zFace + zOffset - 0.1], [labelX, y, zFace + zOffset + 0.12], border);
  });
}

function createConcreteTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#dde2e8';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const v = 195 + Math.floor(Math.random() * 35);
    ctx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.3)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  ctx.strokeStyle = 'rgba(71,85,105,0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, 254, 254);
  return new THREE.CanvasTexture(canvas);
}

function createGeogridTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = '#2d6a4f';
  ctx.lineWidth = 7;
  for (let i = 0; i <= 128; i += 32) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, 128); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(128, i); ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

function addCrispEdges(mesh, color = '#475569', opacity = 0.24) {
  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity })
  );
  mesh.add(edges);
}

function disposeScene(group) {
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m.map && !m.map.userData?.cached) m.map.dispose();
        m.dispose();
      });
    }
  });
}

function computePresetPose(preset, bounds) {
  const { center, maxDim } = bounds;
  const dist = Math.max(9.5, maxDim * 1.46);
  const pos = new THREE.Vector3();
  if (preset === 'front') pos.set(center.x - dist * 1.12, center.y + maxDim * 0.06, center.z);
  else if (preset === 'back') pos.set(center.x + dist * 1.12, center.y + maxDim * 0.14, center.z);
  else if (preset === 'left') pos.set(center.x, center.y + maxDim * 0.06, center.z - dist * 1.16);
  else if (preset === 'right' || preset === 'side') pos.set(center.x, center.y + maxDim * 0.06, center.z + dist * 1.16);
  else if (preset === 'top') pos.set(center.x + 0.01, center.y + dist * 1.35, center.z + 0.01);
  else pos.set(center.x - dist * 0.84, center.y + dist * 0.48, center.z + dist * 0.94);
  return { pos, target: center.clone() };
}

function buildPanelWall(parent, { height, widthZ, thickness, panelW, batterRad, xPos, yBase, concreteTex, info, flipX = false }, hits) {
  const grp = new THREE.Group();
  grp.position.set(xPos, yBase, 0);
  grp.rotation.z = flipX ? batterRad : -batterRad;
  const panelH = Math.min(1.5, height / Math.max(3, Math.round(height / 1.45)));
  const rows = Math.ceil(height / panelH);
  const cols = Math.max(2, Math.round(widthZ / panelW));
  const actualPW = widthZ / cols;
  const halfZ = widthZ / 2;

  for (let r = 0; r < rows; r++) {
    const ph = r === rows - 1 ? Math.max(0.3, height - r * panelH) : panelH;
    const py = r * panelH + ph / 2;
    const stagger = r % 2 === 1 ? actualPW * 0.5 : 0;
    for (let c = -1; c <= cols; c++) {
      const z0 = Math.max(-halfZ, -halfZ + c * actualPW + stagger);
      const z1 = Math.min(halfZ, -halfZ + (c + 1) * actualPW + stagger);
      if (z1 - z0 < 0.15) continue;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(thickness, Math.max(0.14, ph - 0.03), Math.max(0.12, z1 - z0 - 0.03)),
        new THREE.MeshStandardMaterial({ map: concreteTex, color: (r + c) % 2 === 0 ? '#e3e7ec' : '#d5dce4', roughness: 0.8 })
      );
      mesh.position.set(0, py, (z0 + z1) / 2);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      addCrispEdges(mesh, '#64748b', 0.22);
      mesh.userData = { info };
      grp.add(mesh);
      hits.push(mesh);
    }
  }
  const coping = new THREE.Mesh(
    new THREE.BoxGeometry(thickness + 0.24, 0.3, widthZ + 0.08),
    new THREE.MeshStandardMaterial({ color: '#525f70', roughness: 0.68 })
  );
  coping.position.set(flipX ? -0.04 : 0.04, height + 0.15, 0);
  coping.castShadow = true;
  addCrispEdges(coping, '#1f2937', 0.3);
  grp.add(coping);
  parent.add(grp);
}

function buildReinforcementStraps(parent, { layers, below70, xStart, yBase = 0, widthZ, panelW, batterRad, dir = 1, explodeY = 0, zOffset = 0 }, hits) {
  const halfZ = widthZ / 2;
  const strapSpacingZ = Math.max(0.85, panelW / 2);
  const countZ = Math.max(2, Math.floor(widthZ / strapSpacingZ));

  layers.forEach((l, idx) => {
    const isWarn = below70.includes(l.layerNo);
    const isFail = (l.ruptureUtilization || 0) > 1.0 || (l.pulloutUtilization || 0) > 1.0;
    const color = isFail ? '#8b2c2c' : l.locked ? '#374151' : isWarn ? '#9a6b24' : '#2c5282';
    const y = yBase + l.elevationM + idx * explodeY;
    const xOffset = xStart + dir * (l.elevationM * Math.tan(batterRad));
    const len = l.trialLengthM;
    const info = {
      title: `Layer J${l.layerNo} — ${l.grade}${l.locked ? ' (locked)' : ''}`,
      meta: [
        ['Elevation', `${(yBase + l.elevationM).toFixed(2)} m`],
        ['Spacing', `${l.spacingM} m`],
        ['Trial length', `${len.toFixed(2)} m`],
        ...(l.tMaxKNm !== undefined ? [['Demand / cap.', `${l.tMaxKNm} / ${l.tAllowKNm} kN/m`]] : []),
      ],
    };

    const sheet = new THREE.Mesh(
      new THREE.PlaneGeometry(len, widthZ - 0.2),
      new THREE.MeshStandardMaterial({
        color,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      })
    );
    sheet.renderOrder = 6;
    sheet.rotation.x = -Math.PI / 2;
    sheet.position.set(xOffset + dir * (len / 2), y, zOffset);
    sheet.userData = { info };
    parent.add(sheet);
    hits.push(sheet);

    const strapGeo = new THREE.BoxGeometry(len, 0.045, 0.14);
    const strapMat = new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness: 0.22 });
    const lugGeo = new THREE.BoxGeometry(0.14, 0.12, 0.22);
    const lugMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.45, metalness: 0.55 });
    for (let i = 0; i < countZ; i++) {
      const z = -halfZ + strapSpacingZ * (i + 0.5) + zOffset;
      if (Math.abs(z - zOffset) > halfZ - 0.25) continue;
      const strap = new THREE.Mesh(strapGeo, strapMat);
      strap.position.set(xOffset + dir * (len / 2), y, z);
      strap.userData = { info };
      parent.add(strap);
      hits.push(strap);

      const lug = new THREE.Mesh(lugGeo, lugMat);
      lug.position.set(xOffset + dir * 0.05, y, z);
      parent.add(lug);
    }
  });
}

const DEFAULT_BG_COLOR = '#f4f5f7';
const BG_PRESETS = [
  { label: 'Studio light', hex: '#f4f5f7' },
  { label: 'White', hex: '#ffffff' },
  { label: 'Blueprint', hex: '#eef2f6' },
  { label: 'Warm paper', hex: '#f5f2eb' },
  { label: 'Slate dark', hex: '#1e293b' },
  { label: 'Charcoal', hex: '#0f172a' },
];

function isDarkHex(hex) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 < 128;
}

export default function SmartWall3DViewer({
  designType = 'STRUCTURE',
  structureTypeLabel = '',
  inputData = {},
  calculationResult = null,
  heightClass = 'h-[500px]',
  showFullscreenButton = true,
  onOpenFullscreen = null,
  exportFileName = '',
}) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const rendererRef = useRef(null);
  const cameraRef = useRef(null);
  const controlsRef = useRef(null);
  const rootGroupRef = useRef(null);
  const keyLightRef = useRef(null);
  const waterMeshRef = useRef(null);
  const gridRef = useRef(null);
  const texCacheRef = useRef({ concrete: null, geogrid: null });
  const clipPlaneRef = useRef(new THREE.Plane(new THREE.Vector3(0, 0, -1), 500));
  const measureGroupRef = useRef(null);
  const measurePtsRef = useRef([]);
  const measureModeRef = useRef(false);
  const probeGroupRef = useRef(null);
  const probeModeRef = useRef(false);
  const boundsRef = useRef({ center: new THREE.Vector3(3, 3.5, 0), maxDim: 16 });
  const hitsRef = useRef([]);
  const camAnimRef = useRef(null); // { pos, target } for buttery camera glide
  const framedModelKeyRef = useRef('');

  const [selectedInfo, setSelectedInfo] = useState(null);
  const [activePreset, setActivePreset] = useState('iso');
  const [showSoil, setShowSoil] = useState(true);
  const [soilOpacity, setSoilOpacity] = useState(0.22);
  const [showWater, setShowWater] = useState(true);
  const [showPavement, setShowPavement] = useState(true);
  const [showFailurePlane, setShowFailurePlane] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showLoads, setShowLoads] = useState(false);
  const [showRuler, setShowRuler] = useState(true);
  const [showShadows, setShowShadows] = useState(true);
  const [wireframeMode, setWireframeMode] = useState(false);
  const [sectionCutPct, setSectionCutPct] = useState(100); // 100% = full wall, lower = slices cleanly
  const [sliceAxis, setSliceAxis] = useState('z'); // 'z' length | 'x' depth | 'y' height
  const [heatmapMode, setHeatmapMode] = useState(false);
  const [measureMode, setMeasureMode] = useState(false);
  const [measureCount, setMeasureCount] = useState(0);
  const [lastMeasure, setLastMeasure] = useState(null);
  const [probeMode, setProbeMode] = useState(false);
  const [lastProbe, setLastProbe] = useState(null);
  const [xRayMode, setXRayMode] = useState(false);
  const [isolateLayerNo, setIsolateLayerNo] = useState(null);
  const [fovDeg, setFovDeg] = useState(40);
  const [savedViews, setSavedViews] = useState([]);
  const [rotateSpeed, setRotateSpeed] = useState(0.65);
  const [activeTool, setActiveTool] = useState(null); // null | 'measure' | 'probe' | 'slice' | 'explode' | 'layers' | 'camera' | 'display' | 'takeoff' | 'export' | 'shortcuts'
  const [autoRotate, setAutoRotate] = useState(false);
  const [wallRunM, setWallRunM] = useState(12);
  const [wallLenInput, setWallLenInput] = useState('12');
  const [explodePct, setExplodePct] = useState(0); // 0% = normal assembled, 100% = fully exploded
  const [bgColor, setBgColor] = useState(DEFAULT_BG_COLOR);
  const [isExpanded, setIsExpanded] = useState(false);
  const [exportingFmt, setExportingFmt] = useState('');
  const [exportMsg, setExportMsg] = useState('');
  const [spacePanActive, setSpacePanActive] = useState(false);

  const isQuick = designType === 'QUICK_PAVEMENT';
  const typeKey = useMemo(
    () => (isQuick ? 'QUICK_PAVEMENT' : resolveSmartWallTypeKey(inputData, structureTypeLabel || calculationResult?.structureTypeLabel)),
    [isQuick, inputData, structureTypeLabel, calculationResult]
  );
  const typeMeta = useMemo(() => getSmartWallTypeMeta(typeKey), [typeKey]);

  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
      controlsRef.current.autoRotateSpeed = rotateSpeed;
    }
  }, [autoRotate, rotateSpeed]);

  useEffect(() => {
    measureModeRef.current = measureMode;
  }, [measureMode]);

  useEffect(() => {
    probeModeRef.current = probeMode;
  }, [probeMode]);

  useEffect(() => {
    const renderer = rendererRef.current;
    const keyLight = keyLightRef.current;
    const scene = sceneRef.current;
    if (!renderer || !keyLight) return;
    renderer.shadowMap.enabled = showShadows;
    keyLight.castShadow = showShadows;
    renderer.shadowMap.needsUpdate = true;
    if (scene) {
      scene.traverse((obj) => {
        if (obj.isMesh && obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => { m.needsUpdate = true; });
        }
      });
    }
  }, [showShadows]);

  useEffect(() => {
    if (cameraRef.current) {
      cameraRef.current.fov = fovDeg;
      cameraRef.current.updateProjectionMatrix();
    }
  }, [fovDeg]);

  const wallParams = useMemo(() => {
    const geo = inputData?.geometry || {};
    const soils = inputData?.soils || {};
    const pav = inputData?.pavement || {};
    const sizing = inputData?.sizing || {};
    const H = Math.max(2, Number(geo.totalHeightH) || 7.9);
    const Dm = Math.max(0, Math.min(H - 0.3, Number(geo.embedmentDepthDm) || 1.0));
    const batterDeg = Number(geo.verticalBatterDeg) || 0;
    const panelThickM = Math.max(0.12, (Number(geo.facingThicknessMm) || 180) / 1000);
    const panelWidthM = Math.max(0.4, (Number(geo.facingPanelWidthMm) || 2000) / 1000);
    const dwt = Math.max(0, Math.min(H + 1, Number(soils.groundwaterDepthDWT) || 1.0));
    const phiDeg = Math.max(15, Math.min(45, Number(soils.infill?.frictionAngleDeg) || 32));
    const typeParams = geo.typeParams || {};

    const rawLayers = Array.isArray(sizing.layers) && sizing.layers.length
      ? sizing.layers
      : Array.from({ length: Math.max(1, Math.ceil(H / 0.8)) }, (_, i) => ({
        layerNo: i + 1, spacingM: 0.8, grade: 'Techstrap 75-3', trialLengthM: Number((0.75 * H).toFixed(1)), locked: false,
      }));
    let elev = 0;
    const layers = rawLayers.map((l, idx) => {
      elev += Number(l.spacingM) || 0.8;
      const calcLayer = calculationResult?.layerChecks?.find((c) => c.layerNo === (l.layerNo || idx + 1));
      return {
        layerNo: l.layerNo || idx + 1,
        spacingM: Number(l.spacingM) || 0.8,
        elevationM: Math.min(H - 0.15, elev),
        grade: l.grade || 'Techstrap 75-3',
        trialLengthM: Math.max(1.2, Number(l.trialLengthM) || 5.8),
        locked: Boolean(l.locked),
        tMaxKNm: calcLayer?.tMaxKNm,
        tAllowKNm: calcLayer?.tAllowKNm,
        ruptureUtilization: calcLayer?.ruptureUtilization,
        pulloutUtilization: calcLayer?.pulloutUtilization,
      };
    });
    const maxL = Math.max(...layers.map((l) => l.trialLengthM), H * 0.72);
    const below70 = layers.filter((l) => l.trialLengthM / maxL < 0.7).map((l) => l.layerNo);
    const pavLayers = Array.isArray(pav.layers) ? pav.layers : [];
    return { H, Dm, batterDeg, panelThickM, panelWidthM, dwt, phiDeg, layers, maxL, below70, pavLayers, typeParams };
  }, [inputData, calculationResult]);

  // Live 3D Engineering Quantity Takeoff (computed directly from active model dimensions)
  const quantityStats = useMemo(() => {
    const H = wallParams.H;
    const L = wallRunM;
    const facingArea = H * L;
    const panelArea = Math.max(0.5, (H / Math.max(3, Math.round(H / 1.45))) * wallParams.panelWidthM);
    const panelCount = Math.ceil(facingArea / panelArea);
    const strapSpacingZ = Math.max(0.85, wallParams.panelWidthM / 2);
    const strapsPerRow = Math.max(2, Math.floor(L / strapSpacingZ));
    const totalStrapRunM = wallParams.layers.reduce((sum, l) => sum + l.trialLengthM * strapsPerRow, 0);
    const reinfSoilVolM3 = H * Math.max(1, wallParams.maxL - 0.45) * L;
    const drainVolM3 = H * 0.45 * L;
    const pavAreaM2 = Math.max(1, wallParams.maxL) * L;
    return { facingArea, panelCount, totalStrapRunM, reinfSoilVolM3, drainVolM3, pavAreaM2 };
  }, [wallParams, wallRunM]);

  const pavementParams = useMemo(() => {
    const layers = Array.isArray(calculationResult?.layers) && calculationResult.layers.length
      ? calculationResult.layers
      : Array.isArray(inputData?.layers) && inputData.layers.length
        ? inputData.layers
        : [
          { name: 'BC', label: 'Bituminous Concrete', thicknessMm: 50, color: '#374151' },
          { name: 'DBM', label: 'Dense Bituminous Macadam', thicknessMm: 75, color: '#4b5563' },
          { name: 'WMM', label: 'Wet Mix Macadam', thicknessMm: 200, color: '#9ca3af' },
          { name: 'GSB', label: 'Granular Sub-Base', thicknessMm: 200, color: '#d1d5db' },
        ];
    return {
      layers,
      totalThicknessMm: layers.reduce((acc, l) => acc + (Number(l.thicknessMm) || 0), 0),
      reinforcementAfter: inputData?.reinforcementLayerAfter || 'WMM',
      geosynthetic: inputData?.geotechnical?.geosyntheticType || 'TW1RX',
      mif: inputData?.geotechnical?.mif ?? 10,
      unreinfUtil: calculationResult?.summary?.unreinforcedUtilizationPct ?? 34.7,
      reinfUtil: calculationResult?.summary?.reinforcedUtilizationPct ?? 21.7,
    };
  }, [inputData, calculationResult]);

  // Initialize Three.js Studio Viewport (once)
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return undefined;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(DEFAULT_BG_COLOR);
    scene.fog = new THREE.Fog(DEFAULT_BG_COLOR, 110, 400);
    sceneRef.current = scene;

    // Create cached procedural textures once so slider drags never flash/rebuild GPU textures
    const cTex = createConcreteTexture();
    cTex.userData = { cached: true };
    const gTex = createGeogridTexture();
    gTex.userData = { cached: true };
    texCacheRef.current = { concrete: cTex, geogrid: gTex };

    const width = Math.max(300, mount.clientWidth);
    const height = Math.max(240, mount.clientHeight);
    // Higher near plane dramatically improves depth buffer precision and eliminates Z-fighting
    const camera = new THREE.PerspectiveCamera(40, width / height, 0.8, 900);
    camera.position.set(-18, 12, 20);
    camera.lookAt(0, 2, 0);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.localClippingEnabled = true;
    rendererRef.current = renderer;
    mount.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = true;
    controls.screenSpacePanning = true; // True left / right / up / down screen-space panning
    controls.panSpeed = 1.0;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.minDistance = 3;
    controls.maxDistance = 520;
    controls.autoRotateSpeed = 0.65;
    controls.addEventListener('start', () => { camAnimRef.current = null; });
    controlsRef.current = controls;

    // Soft studio lighting
    scene.add(new THREE.HemisphereLight('#ffffff', '#cbd5e1', 1.05));
    const keyLight = new THREE.DirectionalLight('#fffdf8', 1.25);
    keyLight.position.set(-18, 28, 20);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.bias = -0.0005;
    const sc = 24;
    keyLight.shadow.camera.left = -sc;
    keyLight.shadow.camera.right = sc;
    keyLight.shadow.camera.top = sc;
    keyLight.shadow.camera.bottom = -sc;
    scene.add(keyLight);
    keyLightRef.current = keyLight;

    const rimLight = new THREE.DirectionalLight('#dbe4ee', 0.55);
    rimLight.position.set(18, 12, -16);
    scene.add(rimLight);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);
    rootGroupRef.current = rootGroup;

    // Dedicated group for 3D point-to-point measurements & elevation probe pins
    const measureGroup = new THREE.Group();
    scene.add(measureGroup);
    measureGroupRef.current = measureGroup;

    const probeGroup = new THREE.Group();
    scene.add(probeGroup);
    probeGroupRef.current = probeGroup;

    // Click & hover cursor raycasting (supports Inspector, 2-Point Measure & Coordinate Probe)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const cast = (e) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      return raycaster.intersectObjects(hitsRef.current, false);
    };
    const onPointerDown = (e) => {
      const hits = cast(e);
      if (hits.length === 0) return;

      if (probeModeRef.current) {
        const pt = hits[0].point.clone();
        disposeScene(probeGroup);
        probeGroup.clear();
        const pin = new THREE.Mesh(
          new THREE.ConeGeometry(0.16, 0.42, 12),
          new THREE.MeshBasicMaterial({ color: '#1f2937', depthTest: false })
        );
        pin.rotation.x = Math.PI;
        pin.position.set(pt.x, pt.y + 0.21, pt.z);
        pin.renderOrder = 30;
        probeGroup.add(pin);
        const pLbl = createTextSprite(`EL ${pt.y.toFixed(2)} m (X ${pt.x.toFixed(1)}, Z ${pt.z.toFixed(1)})`, {
          color: '#111827',
          bg: 'rgba(255,255,255,0.97)',
          border: '#1f2937',
          fontSize: 21,
          worldH: 0.31,
        });
        pLbl.position.set(pt.x, pt.y + 0.72, pt.z);
        probeGroup.add(pLbl);
        setLastProbe({ x: pt.x, y: pt.y, z: pt.z, target: hits[0].object?.userData?.info?.title || 'Surface' });
        return;
      }

      if (measureModeRef.current) {
        const pt = hits[0].point.clone();
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.14, 14, 14),
          new THREE.MeshBasicMaterial({ color: '#c81e1e', depthTest: false })
        );
        dot.position.copy(pt);
        dot.renderOrder = 30;
        measureGroup.add(dot);
        measurePtsRef.current.push(pt);

        if (measurePtsRef.current.length === 2) {
          const [p1, p2] = measurePtsRef.current;
          measurePtsRef.current = [];
          const dist = p1.distanceTo(p2);
          const dx = Math.abs(p2.x - p1.x);
          const dy = Math.abs(p2.y - p1.y);
          const dz = Math.abs(p2.z - p1.z);

          const lineGeo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
          const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#c81e1e', depthTest: false }));
          line.renderOrder = 29;
          measureGroup.add(line);

          const mid = p1.clone().add(p2).multiplyScalar(0.5);
          const lbl = createTextSprite(`${dist.toFixed(2)} m`, {
            color: '#7f1d1d',
            bg: 'rgba(254,242,242,0.97)',
            border: '#c81e1e',
            fontSize: 22,
            worldH: 0.34,
          });
          lbl.position.set(mid.x, mid.y + 0.35, mid.z);
          measureGroup.add(lbl);

          setLastMeasure({ dist, dx, dy, dz });
          setMeasureCount((c) => c + 1);
        }
        return;
      }

      if (hits[0].object?.userData?.info) {
        setSelectedInfo(hits[0].object.userData.info);
      }
    };
    const onPointerMove = (e) => {
      if (measureModeRef.current || probeModeRef.current) {
        renderer.domElement.style.cursor = 'crosshair';
        return;
      }
      const hits = cast(e);
      renderer.domElement.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);

    const ro = new ResizeObserver(() => {
      const w = Math.max(200, mount.clientWidth);
      const h = Math.max(200, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(mount);

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      if (camAnimRef.current) {
        camera.position.lerp(camAnimRef.current.pos, 0.1);
        controls.target.lerp(camAnimRef.current.target, 0.1);
        if (camera.position.distanceTo(camAnimRef.current.pos) < 0.08) {
          camAnimRef.current = null;
        }
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      controls.dispose();
      framedModelKeyRef.current = '';
      camAnimRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
      if (rootGroupRef.current) disposeScene(rootGroupRef.current);
      if (measureGroupRef.current) disposeScene(measureGroupRef.current);
      if (probeGroupRef.current) disposeScene(probeGroupRef.current);
      if (texCacheRef.current.concrete) texCacheRef.current.concrete.dispose();
      if (texCacheRef.current.geogrid) texCacheRef.current.geogrid.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) mount.removeChild(renderer.domElement);
    };
  }, []);

  // Build scene geometry
  useEffect(() => {
    const root = rootGroupRef.current;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!root || !camera || !controls) return;

    disposeScene(root);
    root.clear();
    hitsRef.current = [];
    waterMeshRef.current = null;

    const ex = Math.max(0, Math.min(1, explodePct / 100)); // 0 = normal, 1 = 100% max exploded
    const explodeGap = ex * 4.2;
    const frameOnce = (key) => {
      if (framedModelKeyRef.current !== key) {
        framedModelKeyRef.current = key;
        const pose = computePresetPose('iso', boundsRef.current);
        camera.position.copy(pose.pos);
        controls.target.copy(pose.target);
        controls.update();
      }
    };

    // Grounded subtle studio floor & grid separated by 0.12m to eliminate Z-fighting flicker
    const floorSize = Math.max(160, wallRunM + 80);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(floorSize, floorSize),
      new THREE.ShadowMaterial({ opacity: 0.08 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -1.32 - ex * 8.5;
    floor.receiveShadow = true;
    root.add(floor);

    gridRef.current = null;
    if (showGrid) {
      const darkBg = isDarkHex(bgColor);
      const gridSize = Math.max(56, Math.ceil((wallRunM + 24) / 8) * 8);
      const gridDivs = Math.min(120, gridSize);
      const grid = new THREE.GridHelper(gridSize, gridDivs, darkBg ? '#475569' : '#cbd5e1', darkBg ? '#293548' : '#e2e8f0');
      grid.position.y = -1.2 - ex * 8.5;
      gridRef.current = grid;
      root.add(grid);
    }

    if (isQuick) {
      const scaleMmToM = 0.009;
      const slabW = 5.4;
      const slabD = 5.4;
      const geogridTex = texCacheRef.current.geogrid || createGeogridTexture();

      const buildSlab = (offsetX, reinforced) => {
        const g = new THREE.Group();
        g.position.x = offsetX;
        const subY = -0.6 - ex * 4.8;
        const sub = new THREE.Mesh(
          new THREE.BoxGeometry(slabW, 1.1, slabD),
          new THREE.MeshStandardMaterial({ color: '#c8b291', roughness: 0.92 })
        );
        sub.position.y = subY;
        sub.receiveShadow = true;
        addCrispEdges(sub, '#8f754d', 0.25);
        sub.userData = { info: { title: 'Compacted subgrade', meta: [['Section', reinforced ? 'Reinforced' : 'Unreinforced']] } };
        g.add(sub);
        hitsRef.current.push(sub);

        let yCursor = 0;
        [...pavementParams.layers].reverse().forEach((layer, idx) => {
          const h = Math.max(0.32, Number(layer.thicknessMm) * scaleMmToM);
          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(slabW, h, slabD),
            new THREE.MeshStandardMaterial({ color: layer.color || '#64748b', roughness: 0.75 })
          );
          mesh.position.y = yCursor + h / 2 + (idx + 1) * explodeGap * 0.9;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          addCrispEdges(mesh, '#1f2937', 0.22);
          mesh.userData = {
            info: {
              title: `${layer.name} — ${layer.label || layer.name}`,
              meta: [['Thickness', `${layer.thicknessMm} mm`], ['Section', reinforced ? 'Reinforced' : 'Unreinforced']],
            },
          };
          g.add(mesh);
          hitsRef.current.push(mesh);

          if (reinforced && String(layer.name).toUpperCase() === String(pavementParams.reinforcementAfter).toUpperCase()) {
            const gy = yCursor + (idx + 0.55) * explodeGap * 0.9;
            const plane = new THREE.Mesh(
              new THREE.PlaneGeometry(slabW + 0.35, slabD + 0.35),
              new THREE.MeshBasicMaterial({ map: geogridTex, transparent: true, side: THREE.DoubleSide })
            );
            plane.rotation.x = -Math.PI / 2;
            plane.position.y = gy;
            plane.userData = {
              info: { title: `${pavementParams.geosynthetic} geosynthetic`, meta: [['MIF', `${pavementParams.mif}`], ['Strain util.', `${pavementParams.reinfUtil}%`]] },
            };
            g.add(plane);
            hitsRef.current.push(plane);

            if (showLabels) {
              const gLbl = createTextSprite(`${pavementParams.geosynthetic} (MIF ${pavementParams.mif})`, {
                fontSize: 22, worldH: 0.34, color: '#14532d', bg: 'rgba(232,243,236,0.96)', border: '#2d6a4f',
              });
              gLbl.position.set(slabW / 2 + 1.4 + gLbl.scale.x * 0.4, gy, -slabD * 0.15);
              g.add(gLbl);
              addLeaderLine(g, [slabW / 2 + 0.15, gy, -slabD * 0.15], [slabW / 2 + 1.4, gy, -slabD * 0.15], '#2d6a4f');
            }
          }

          if (showLabels) {
            const lbl = createTextSprite(`${layer.name} · ${layer.thicknessMm} mm`, { fontSize: 22, worldH: 0.36 });
            const dir = reinforced ? 1 : -1;
            const lx = dir * (slabW / 2 + 1.1);
            lbl.position.set(lx + dir * (lbl.scale.x * 0.45), mesh.position.y, slabD / 2);
            g.add(lbl);
            addLeaderLine(g, [dir * (slabW / 2), mesh.position.y, slabD / 2], [lx, mesh.position.y, slabD / 2], '#64748b');
          }
          yCursor += h;
        });

        if (showLabels) {
          const subLbl = createTextSprite('Subgrade', { fontSize: 21, worldH: 0.32, border: '#8f754d' });
          subLbl.position.set(0, subY, slabD / 2 + 0.65);
          g.add(subLbl);

          const topBadge = createTextSprite(
            reinforced
              ? `Reinforced · ${pavementParams.totalThicknessMm} mm (${pavementParams.reinfUtil}%)`
              : `Unreinforced · ${pavementParams.totalThicknessMm} mm (${pavementParams.unreinfUtil}%)`,
            { fontSize: 24, worldH: 0.42, bg: reinforced ? '#2d6a4f' : '#374151', color: '#ffffff', border: '#1f2937' }
          );
          topBadge.position.set(0, yCursor + (pavementParams.layers.length + 1) * explodeGap * 0.9 + 0.95, 0);
          g.add(topBadge);
        }
        root.add(g);
      };

      buildSlab(-4.2 - ex * 5.4, false);
      buildSlab(4.2 + ex * 5.4, true);
      boundsRef.current = { center: new THREE.Vector3(0, 1.8 + ex * 6.8, 0), maxDim: 18 + ex * 22 };
      frameOnce('QUICK_PAVEMENT');
      return;
    }

    const { H, Dm, batterDeg, panelThickM, panelWidthM, dwt, phiDeg, layers, maxL, below70, pavLayers, typeParams } = wallParams;
    const batterRad = (batterDeg * Math.PI) / 180;
    const concreteTex = texCacheRef.current.concrete || createConcreteTexture();
    const geogridTex = texCacheRef.current.geogrid || createGeogridTexture();
    const halfZ = wallRunM / 2;

    if (typeKey === 'BASAL_EMBANKMENT') {
      const crestW = Math.max(6, Number(typeParams.crestWidthM) || 12);
      const slopeRatio = Math.max(1, Number(typeParams.sideSlopeRatio) || 1.5);
      const baseW = crestW + 2 * H * slopeRatio;
      const softD = Math.max(2, Number(typeParams.softSoilDepthM) || 4);
      const matCount = Math.max(1, Math.round(Number(typeParams.basalLayerCount) || 2));

      const softMesh = new THREE.Mesh(
        new THREE.BoxGeometry(baseW + 8, softD, wallRunM + 4),
        new THREE.MeshStandardMaterial({ color: '#9a948b', roughness: 0.95 })
      );
      softMesh.position.set(0, -softD / 2 - ex * 8.5, 0);
      softMesh.receiveShadow = true;
      addCrispEdges(softMesh, '#57534e', 0.2);
      softMesh.userData = { info: { title: 'Soft foundation soil', meta: [['Depth', `${softD} m`]] } };
      root.add(softMesh);
      hitsRef.current.push(softMesh);

      const embLift = ex * (5.0 + matCount * 3.8);
      const shape = new THREE.Shape();
      shape.moveTo(-baseW / 2, 0);
      shape.lineTo(baseW / 2, 0);
      shape.lineTo(crestW / 2, H);
      shape.lineTo(-crestW / 2, H);
      shape.closePath();

      const embGeo = new THREE.ExtrudeGeometry(shape, { depth: wallRunM, bevelEnabled: false });
      embGeo.translate(0, 0, -halfZ);
      const embMesh = new THREE.Mesh(
        embGeo,
        new THREE.MeshStandardMaterial({ color: '#c8a97e', transparent: true, opacity: showSoil ? Math.max(0.35, soilOpacity + 0.25) : 0.15, roughness: 0.92 })
      );
      embMesh.position.y = embLift;
      embMesh.castShadow = true;
      addCrispEdges(embMesh, '#8f754d', 0.28);
      embMesh.userData = { info: { title: 'Embankment fill', meta: [['Height', `${H} m`], ['Crest width', `${crestW} m`], ['Side slope', `1:${slopeRatio}`]] } };
      root.add(embMesh);
      hitsRef.current.push(embMesh);

      if (showPavement) {
        const road = new THREE.Mesh(
          new THREE.BoxGeometry(crestW - 0.8, 0.35, wallRunM),
          new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.82 })
        );
        road.position.set(0, H + 0.18 + embLift + ex * 6.2, 0);
        addCrispEdges(road, '#1f2937', 0.3);
        root.add(road);
      }

      for (let i = 0; i < matCount; i++) {
        const my = 0.1 + i * 0.35 + i * ex * 4.0;
        const mat = new THREE.Mesh(
          new THREE.PlaneGeometry(baseW + 1.2, wallRunM + 0.4),
          new THREE.MeshBasicMaterial({ map: geogridTex, transparent: true, side: THREE.DoubleSide })
        );
        mat.rotation.x = -Math.PI / 2;
        mat.position.set(0, my, 0);
        mat.userData = { info: { title: `Basal mat ${i + 1}`, meta: [['Span', `${(baseW + 1.2).toFixed(1)} m`]] } };
        root.add(mat);
        hitsRef.current.push(mat);
      }

      if (showLabels) {
        const hLbl = createTextSprite(`Basal embankment · H = ${H.toFixed(1)} m · Crest ${crestW} m · 1:${slopeRatio}`, { worldH: 0.44 });
        hLbl.position.set(0, H + 1.35 + embLift + ex * 6.2, 0);
        root.add(hLbl);
        for (let i = 0; i < matCount; i++) {
          const my = 0.1 + i * 0.35 + i * ex * 4.0;
          const mLbl = createTextSprite(`Basal mat ${i + 1} · Span ${(baseW + 1.2).toFixed(1)} m`, { worldH: 0.32, border: '#2d6a4f', color: '#14532d' });
          mLbl.position.set(baseW / 2 + 1.8 + mLbl.scale.x * 0.45, my, halfZ + 0.2);
          root.add(mLbl);
          addLeaderLine(root, [baseW / 2 + 0.6, my, halfZ + 0.2], [baseW / 2 + 1.8, my, halfZ + 0.2], '#2d6a4f');
        }
        const sfLbl = createTextSprite(`Soft foundation · Depth ${softD.toFixed(1)} m`, { worldH: 0.34, border: '#57534e' });
        sfLbl.position.set(0, -softD / 2 - ex * 8.5, halfZ + 2.2);
        root.add(sfLbl);
      }
      boundsRef.current = { center: new THREE.Vector3(0, H * 0.4, 0), maxDim: Math.max(baseW * 0.85, H * 2.2) };
      frameOnce('BASAL_EMBANKMENT');
      return;
    }

    if (typeKey === 'RS_SLOPE') {
      const slopeDeg = Math.max(30, Math.min(72, Number(typeParams.slopeAngleDeg) || 60));
      const runX = H / Math.tan((slopeDeg * Math.PI) / 180);
      const totalX = runX + maxL + 2.5;
      const strapExY = ex * 2.15;

      const found = new THREE.Mesh(
        new THREE.BoxGeometry(totalX + 4, 1.2, wallRunM + 4),
        new THREE.MeshStandardMaterial({ color: '#b4bac2', roughness: 0.94 })
      );
      found.position.set(totalX / 2 - 1, -0.6 - ex * 7.2, 0);
      found.receiveShadow = true;
      addCrispEdges(found, '#64748b', 0.22);
      root.add(found);

      const shape = new THREE.Shape();
      shape.moveTo(0, 0);
      shape.lineTo(totalX, 0);
      shape.lineTo(totalX, H);
      shape.lineTo(runX, H);
      shape.closePath();

      const slopeGeo = new THREE.ExtrudeGeometry(shape, { depth: wallRunM, bevelEnabled: false });
      slopeGeo.translate(0, 0, -halfZ);
      const slopeMesh = new THREE.Mesh(
        slopeGeo,
        new THREE.MeshStandardMaterial({ color: '#789262', transparent: true, opacity: showSoil ? Math.max(0.28, soilOpacity + 0.15) : 0.12, roughness: 0.95 })
      );
      slopeMesh.position.z = -ex * 2.8;
      addCrispEdges(slopeMesh, '#446237', 0.25);
      slopeMesh.userData = { info: { title: 'Reinforced soil slope', meta: [['Face angle', `${slopeDeg}°`], ['Height', `${H} m`]] } };
      root.add(slopeMesh);
      hitsRef.current.push(slopeMesh);

      const faceSkin = new THREE.Mesh(
        new THREE.BoxGeometry(Math.hypot(H, runX), 0.25, wallRunM + 0.05),
        new THREE.MeshStandardMaterial({ color: '#4f7344', roughness: 0.92 })
      );
      faceSkin.position.set(runX / 2 - ex * 2.4, H / 2, 0);
      faceSkin.rotation.z = Math.atan2(H, runX);
      root.add(faceSkin);

      layers.forEach((l, idx) => {
        const y = l.elevationM + idx * strapExY;
        const xFace = (l.elevationM / H) * runX;
        const gridPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(l.trialLengthM, wallRunM - 0.1),
          new THREE.MeshBasicMaterial({ map: geogridTex, transparent: true, side: THREE.DoubleSide })
        );
        gridPlane.rotation.x = -Math.PI / 2;
        gridPlane.position.set(xFace + l.trialLengthM / 2, y, 0);
        gridPlane.userData = { info: { title: `Geogrid layer J${l.layerNo}`, meta: [['Elevation', `${l.elevationM.toFixed(2)} m`], ['Length', `${l.trialLengthM.toFixed(1)} m`]] } };
        root.add(gridPlane);
        hitsRef.current.push(gridPlane);
      });

      if (showLabels) {
        const sLbl = createTextSprite(`Soil slope ${slopeDeg}° · H = ${H.toFixed(1)} m · ${layers.length} geogrid layers`, { worldH: 0.44 });
        sLbl.position.set(runX / 2, H + 1.15 + layers.length * strapExY, 0);
        root.add(sLbl);
        layers.forEach((l, idx) => {
          const y = l.elevationM + idx * strapExY;
          const xFace = (l.elevationM / H) * runX;
          const xEnd = xFace + l.trialLengthM;
          const gLbl = createTextSprite(`J${l.layerNo} · EL ${l.elevationM.toFixed(2)} m · ${l.grade} · L=${l.trialLengthM.toFixed(1)} m`, {
            worldH: layers.length > 10 ? 0.28 : 0.33, border: '#2d6a4f', color: '#14532d',
          });
          gLbl.position.set(xEnd + 1.4 + gLbl.scale.x * 0.48, y, halfZ + 0.15);
          root.add(gLbl);
          addLeaderLine(root, [xEnd, y, halfZ - 0.05], [xEnd + 1.4, y, halfZ + 0.15], '#2d6a4f');
        });
      }
      boundsRef.current = { center: new THREE.Vector3(totalX * 0.42, H * 0.48, 0), maxDim: Math.max(totalX, H, wallRunM) };
      frameOnce('RS_SLOPE');
      return;
    }

    if (typeKey === 'APPROACH_RAMP') {
      const rampW = Math.max(maxL * 1.4, Number(typeParams.rampWidthM) || 14);
      const strapExY = ex * 0.45;
      const wallShiftX = ex * 2.8;
      const deckLiftY = ex * (layers.length * 0.42 + 1.2);

      const found = new THREE.Mesh(
        new THREE.BoxGeometry(rampW + 6, 1.2, wallRunM + 4),
        new THREE.MeshStandardMaterial({ color: '#b4bac2', roughness: 0.94 })
      );
      found.position.set(0, -0.6 - ex * 1.6, 0);
      found.receiveShadow = true;
      addCrispEdges(found, '#64748b', 0.22);
      root.add(found);

      buildPanelWall(root, {
        height: H, widthZ: wallRunM, thickness: panelThickM, panelW: panelWidthM,
        batterRad, xPos: -rampW / 2 - wallShiftX, yBase: 0, concreteTex,
        info: { title: 'Left approach ramp wall', meta: [['Height', `${H} m`], ['Ramp width', `${rampW.toFixed(1)} m`]] },
      }, hitsRef.current);
      buildPanelWall(root, {
        height: H, widthZ: wallRunM, thickness: panelThickM, panelW: panelWidthM,
        batterRad, xPos: rampW / 2 + wallShiftX, yBase: 0, concreteTex, flipX: true,
        info: { title: 'Right approach ramp wall', meta: [['Height', `${H} m`], ['Section', 'Back-to-back']] },
      }, hitsRef.current);

      if (showSoil) {
        const fill = new THREE.Mesh(
          new THREE.BoxGeometry(rampW - panelThickM, H, wallRunM - 0.1),
          new THREE.MeshStandardMaterial({ color: '#cbb18b', transparent: true, opacity: soilOpacity, depthWrite: false })
        );
        fill.position.set(0, H / 2, -ex * 3.0);
        root.add(fill);
      }

      const clampedL = Math.min(maxL, rampW * 0.65);
      const scaledLayers = layers.map((l) => ({ ...l, trialLengthM: Math.min(l.trialLengthM, clampedL) }));
      buildReinforcementStraps(root, { layers: scaledLayers, below70, xStart: -rampW / 2 + panelThickM / 2, widthZ: wallRunM, panelW: panelWidthM, batterRad, dir: 1, explodeY: strapExY }, hitsRef.current);
      buildReinforcementStraps(root, { layers: scaledLayers, below70, xStart: rampW / 2 - panelThickM / 2, widthZ: wallRunM, panelW: panelWidthM, batterRad, dir: -1, explodeY: strapExY }, hitsRef.current);

      if (showPavement) {
        const deck = new THREE.Mesh(
          new THREE.BoxGeometry(rampW, 0.45, wallRunM),
          new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.82 })
        );
        deck.position.set(0, H + 0.22 + deckLiftY, 0);
        addCrispEdges(deck, '#1f2937', 0.3);
        root.add(deck);
      }
      [-rampW / 2 + 0.35 - wallShiftX * 0.3, rampW / 2 - 0.35 + wallShiftX * 0.3].forEach((bx) => {
        const b = new THREE.Mesh(
          new THREE.BoxGeometry(0.42, 0.9, wallRunM),
          new THREE.MeshStandardMaterial({ color: '#dde2e8', roughness: 0.7 })
        );
        b.position.set(bx, H + 0.85 + deckLiftY + ex * 0.9, 0);
        addCrispEdges(b, '#64748b', 0.28);
        root.add(b);
      });

      if (showLabels) {
        const lbl = createTextSprite(`Back-to-back ramp · H = ${H.toFixed(1)} m · Width ${rampW.toFixed(1)} m`, { worldH: 0.44 });
        lbl.position.set(0, H + 2.0 + deckLiftY + ex * 0.9, 0);
        root.add(lbl);
        scaledLayers.forEach((l, idx) => {
          const isWarn = below70.includes(l.layerNo);
          const isFail = (l.ruptureUtilization || 0) > 1.0 || (l.pulloutUtilization || 0) > 1.0;
          const border = isFail ? '#8b2c2c' : l.locked ? '#374151' : isWarn ? '#9a6b24' : '#2c5282';
          const textColor = isFail ? '#7f1d1d' : isWarn ? '#78350f' : '#1f2937';
          const y = l.elevationM + idx * strapExY;
          const anchorX = rampW / 2 + wallShiftX + panelThickM / 2;
          const labelX = anchorX + 1.8;
          const sprite = createTextSprite(`J${l.layerNo} · EL ${l.elevationM.toFixed(2)} m · ${l.grade} · L=${l.trialLengthM.toFixed(1)} m`, {
            color: textColor, border, bg: 'rgba(255,255,255,0.96)', fontSize: 22, worldH: scaledLayers.length > 10 ? 0.28 : 0.34,
          });
          sprite.position.set(labelX + sprite.scale.x * 0.48, y, halfZ + 0.12);
          root.add(sprite);
          addLeaderLine(root, [anchorX, y, halfZ - 0.05], [labelX, y, halfZ + 0.12], border);
        });
        const lSide = createTextSprite(`H = ${H.toFixed(2)} m`, { worldH: 0.38 });
        lSide.position.set(-rampW / 2 - wallShiftX - 1.6, H / 2, halfZ + 0.4);
        root.add(lSide);
      }
      boundsRef.current = { center: new THREE.Vector3(0, H * 0.5, 0), maxDim: Math.max(rampW, H, wallRunM) * 1.15 };
      frameOnce('APPROACH_RAMP');
      return;
    }

    if (typeKey === 'TIERED_WALL') {
      const lowerRatio = Math.max(0.35, Math.min(0.7, Number(typeParams.lowerTierRatio) || 0.55));
      const hLower = H * lowerRatio;
      const hUpper = H - hLower;
      const offsetM = Math.max(1.2, Number(typeParams.tierOffsetM) || 2.2);
      const soilDepth = maxL + offsetM + 3;
      const strapExY = ex * 0.45;
      const upperLift = ex * 2.4;

      const found = new THREE.Mesh(
        new THREE.BoxGeometry(soilDepth + 4, 1.2, wallRunM + 4),
        new THREE.MeshStandardMaterial({ color: '#b4bac2', roughness: 0.94 })
      );
      found.position.set(soilDepth / 2 - 1, -0.6 - ex * 1.6, 0);
      found.receiveShadow = true;
      addCrispEdges(found, '#64748b', 0.22);
      root.add(found);

      buildPanelWall(root, {
        height: hLower, widthZ: wallRunM, thickness: panelThickM, panelW: panelWidthM,
        batterRad, xPos: -ex * 2.6, yBase: 0, concreteTex,
        info: { title: 'Lower wall tier', meta: [['Height', `${hLower.toFixed(2)} m`]] },
      }, hitsRef.current);
      buildPanelWall(root, {
        height: hUpper, widthZ: wallRunM, thickness: panelThickM, panelW: panelWidthM,
        batterRad, xPos: offsetM - ex * 1.8, yBase: hLower + upperLift, concreteTex,
        info: { title: 'Upper wall tier', meta: [['Height', `${hUpper.toFixed(2)} m`], ['Offset bench', `${offsetM.toFixed(1)} m`]] },
      }, hitsRef.current);

      const bench = new THREE.Mesh(
        new THREE.BoxGeometry(offsetM, 0.24, wallRunM),
        new THREE.MeshStandardMaterial({ color: '#6b7e59', roughness: 0.92 })
      );
      bench.position.set(offsetM / 2, hLower + 0.08 + upperLift * 0.5, 0);
      root.add(bench);

      if (showSoil) {
        const lowerFill = new THREE.Mesh(
          new THREE.BoxGeometry(maxL + offsetM, hLower, wallRunM - 0.1),
          new THREE.MeshStandardMaterial({ color: '#cbb18b', transparent: true, opacity: soilOpacity, depthWrite: false })
        );
        lowerFill.position.set((maxL + offsetM) / 2, hLower / 2, -ex * 2.8);
        root.add(lowerFill);

        const upperFill = new THREE.Mesh(
          new THREE.BoxGeometry(maxL, hUpper, wallRunM - 0.1),
          new THREE.MeshStandardMaterial({ color: '#c8a97e', transparent: true, opacity: soilOpacity, depthWrite: false })
        );
        upperFill.position.set(offsetM + maxL / 2, hLower + upperLift + hUpper / 2, -ex * 2.8);
        root.add(upperFill);
      }

      const lowerLayers = layers.filter((l) => l.elevationM <= hLower);
      const upperLayers = layers.filter((l) => l.elevationM > hLower).map((l) => ({ ...l, elevationM: l.elevationM - hLower }));
      buildReinforcementStraps(root, { layers: lowerLayers, below70, xStart: panelThickM / 2, yBase: 0, widthZ: wallRunM, panelW: panelWidthM, batterRad, dir: 1, explodeY: strapExY }, hitsRef.current);
      buildReinforcementStraps(root, { layers: upperLayers, below70, xStart: offsetM + panelThickM / 2, yBase: hLower + upperLift, widthZ: wallRunM, panelW: panelWidthM, batterRad, dir: 1, explodeY: strapExY }, hitsRef.current);

      if (showLabels) {
        const tLbl = createTextSprite(`Tiered wall · Total H = ${H.toFixed(1)} m (Lower ${hLower.toFixed(1)} m + Upper ${hUpper.toFixed(1)} m)`, { worldH: 0.42 });
        tLbl.position.set(offsetM, H + 1.25 + upperLift, 0);
        root.add(tLbl);
        const bLbl = createTextSprite(`Bench offset ${offsetM.toFixed(1)} m`, { worldH: 0.32, border: '#4f6d43' });
        bLbl.position.set(offsetM / 2 - 1.8, hLower + 0.35 + upperLift * 0.5, halfZ + 0.4);
        root.add(bLbl);
        addLayerLevelLabels(root, { layers: lowerLayers, below70, xStart: panelThickM / 2, yBase: 0, zFace: halfZ, batterRad, dir: 1, explodeY: strapExY });
        addLayerLevelLabels(root, { layers: upperLayers, below70, xStart: offsetM + panelThickM / 2, yBase: hLower + upperLift, zFace: halfZ, batterRad, dir: 1, explodeY: strapExY });
      }
      boundsRef.current = { center: new THREE.Vector3(maxL * 0.45 + offsetM * 0.4, H * 0.48, 0), maxDim: Math.max(H, maxL + offsetM, wallRunM) * 1.15 };
      frameOnce('TIERED_WALL');
      return;
    }

    // Standard RS Wall / Bridge Abutment / Shored Wall — with full sub-layers & 0–100% Explode
    const soilDepthX = typeKey === 'SHORED_WALL'
      ? Math.max(3.2, Number(typeParams.shoringOffsetM) || 3.8)
      : Math.max(maxL + 2.2, H + 1.2);
    const strapExY = ex * 2.0;
    const panelShiftX = -ex * 12.5;
    const soilShiftZ = -ex * 13.0;
    const foundDropY = -ex * 8.0;
    const drainThick = 0.45;
    const retainedDepth = typeKey === 'SHORED_WALL' ? 0 : 2.6;
    const totalStratEx = layers.length * strapExY;

    const found = new THREE.Mesh(
      new THREE.BoxGeometry(soilDepthX + retainedDepth + 5.5, 1.2, wallRunM + 4),
      new THREE.MeshStandardMaterial({ color: '#b4bac2', roughness: 0.94 })
    );
    found.position.set((soilDepthX + retainedDepth) / 2 - 1.5, -0.84 + foundDropY, 0);
    found.receiveShadow = true;
    addCrispEdges(found, '#64748b', 0.22);
    found.userData = { info: { title: 'Foundation soil', meta: [['Level', 'EL 0.00 m']] } };
    root.add(found);
    hitsRef.current.push(found);

    // Concrete levelling pad seated cleanly between foundation & facing panels (zero Z-fighting)
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(panelThickM + 0.55, 0.22, wallRunM + 0.4),
      new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.85 })
    );
    pad.position.set(panelShiftX * 0.45, -0.12 + foundDropY * 0.45, 0);
    addCrispEdges(pad, '#334155', 0.28);
    pad.userData = { info: { title: 'Concrete levelling pad', meta: [['Thickness', '220 mm']] } };
    root.add(pad);
    hitsRef.current.push(pad);

    if (Dm > 0) {
      const front = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, Dm, wallRunM + 4),
        new THREE.MeshStandardMaterial({ color: '#7b8c68', transparent: true, opacity: 0.42, depthWrite: false })
      );
      front.renderOrder = 1;
      front.position.set(-1.55 + panelShiftX * 1.15, Dm / 2 + 0.02, 0);
      addCrispEdges(front, '#4f6d43', 0.2);
      front.userData = { info: { title: 'Embedment soil', meta: [['Depth Dm', `${Dm.toFixed(2)} m`]] } };
      root.add(front);
      hitsRef.current.push(front);
    }

    buildPanelWall(root, {
      height: H, widthZ: wallRunM, thickness: panelThickM, panelW: panelWidthM,
      batterRad, xPos: panelShiftX, yBase: 0, concreteTex,
      info: { title: `${typeMeta.label} facing`, meta: [['Height', `${H} m`], ['Panel thickness', `${(panelThickM * 1000).toFixed(0)} mm`], ['Batter', `${batterDeg}°`]] },
    }, hitsRef.current);

    // Granular drainage blanket behind facing panels (strictly separated from infill soil — zero Z-fighting)
    const drain = new THREE.Mesh(
      new THREE.BoxGeometry(drainThick, H - 0.02, wallRunM - 0.14),
      new THREE.MeshStandardMaterial({ color: '#94a3b8', transparent: true, opacity: 0.56, roughness: 0.95, depthWrite: true })
    );
    drain.renderOrder = 1;
    drain.position.set(panelThickM / 2 + drainThick / 2 - ex * 5.2, H / 2, 0);
    addCrispEdges(drain, '#475569', 0.28);
    drain.userData = { info: { title: 'Granular drainage blanket', meta: [['Thickness', '450 mm'], ['Function', 'Filter & drainage']] } };
    root.add(drain);
    hitsRef.current.push(drain);

    // Perforated sub-drainage weep pipe (150 mm Ø) along base of drainage blanket
    const drainPipe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, wallRunM + 0.35, 16),
      new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.48, metalness: 0.35 })
    );
    drainPipe.rotation.x = Math.PI / 2;
    drainPipe.position.set(panelThickM / 2 + 0.22 - ex * 5.2, 0.22, 0);
    drainPipe.userData = { info: { title: 'Perforated sub-drainage pipe', meta: [['Diameter', '150 mm nominal'], ['Placement', 'Base of drainage blanket']] } };
    root.add(drainPipe);
    hitsRef.current.push(drainPipe);

    if (showSoil) {
      const infillStartX = panelThickM / 2 + drainThick + 0.04;
      const infillLen = Math.max(1.2, Math.min(maxL, soilDepthX) - drainThick - 0.04);
      const infill = new THREE.Mesh(
        new THREE.BoxGeometry(infillLen, H - 0.04, wallRunM - 0.1),
        new THREE.MeshStandardMaterial({ color: '#cbb18b', transparent: true, opacity: soilOpacity, depthWrite: false })
      );
      infill.renderOrder = 3;
      infill.position.set(infillStartX + infillLen / 2, H / 2, soilShiftZ);
      addCrispEdges(infill, '#8f754d', 0.2);
      infill.userData = { info: { title: 'Reinforced infill soil', meta: [['Zone length', `${infillLen.toFixed(1)} m`]] } };
      root.add(infill);
      hitsRef.current.push(infill);

      // Subtle compacted soil lift perimeter lines (zero transparent plane Z-fighting!)
      const liftStep = Math.max(0.8, H / 8);
      const liftMat = new THREE.LineBasicMaterial({ color: '#8f754d', transparent: true, opacity: 0.26 });
      for (let ly = liftStep; ly < H - 0.15; ly += liftStep) {
        const hw = infillLen / 2;
        const hd = (wallRunM - 0.12) / 2;
        const cx = infillStartX + hw;
        const pts = [
          new THREE.Vector3(cx - hw, ly, soilShiftZ - hd),
          new THREE.Vector3(cx + hw, ly, soilShiftZ - hd),
          new THREE.Vector3(cx + hw, ly, soilShiftZ + hd),
          new THREE.Vector3(cx - hw, ly, soilShiftZ + hd),
        ];
        root.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), liftMat));
      }

      // Retained soil zone behind reinforced block (0.06m clean gap avoids coplanar flicker)
      if (retainedDepth > 0) {
        const retSoil = new THREE.Mesh(
          new THREE.BoxGeometry(retainedDepth, H - 0.04, wallRunM - 0.12),
          new THREE.MeshStandardMaterial({ color: '#b59c78', transparent: true, opacity: Math.min(0.42, soilOpacity + 0.08), depthWrite: false })
        );
        retSoil.renderOrder = 2;
        retSoil.position.set(infillStartX + infillLen + 0.06 + retainedDepth / 2 + ex * 10.0, H / 2, soilShiftZ * 0.7);
        addCrispEdges(retSoil, '#7c6548', 0.22);
        retSoil.userData = { info: { title: 'Retained backfill soil', meta: [['Zone', 'Behind reinforced fill']] } };
        root.add(retSoil);
        hitsRef.current.push(retSoil);
      }
    }

    const displayLayers = typeKey === 'SHORED_WALL'
      ? layers.map((l) => ({ ...l, trialLengthM: Math.min(l.trialLengthM, soilDepthX - 0.25) }))
      : layers;
    buildReinforcementStraps(root, { layers: displayLayers, below70, xStart: panelThickM / 2, widthZ: wallRunM, panelW: panelWidthM, batterRad, dir: 1, explodeY: strapExY }, hitsRef.current);

    if (typeKey === 'SHORED_WALL') {
      const shoringX = soilDepthX + panelThickM / 2 + ex * 12.0;
      const shoringD = Math.max(1.5, Number(typeParams.shoringDepthM) || 2.5);
      const wallMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, H + shoringD, wallRunM + 0.5),
        new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.72, metalness: 0.2 })
      );
      wallMesh.position.set(shoringX, (H - shoringD) / 2, 0);
      addCrispEdges(wallMesh, '#111827', 0.35);
      wallMesh.userData = { info: { title: 'Rigid shoring wall', meta: [['Offset', `${soilDepthX.toFixed(1)} m`], ['Embed', `${shoringD.toFixed(1)} m`]] } };
      root.add(wallMesh);
      hitsRef.current.push(wallMesh);

      const pileCount = Math.max(3, Math.floor(wallRunM / 2.5));
      for (let i = 0; i <= pileCount; i++) {
        const z = -halfZ + (wallRunM / pileCount) * i;
        const pile = new THREE.Mesh(
          new THREE.BoxGeometry(0.6, H + shoringD + 0.3, 0.28),
          new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.55, roughness: 0.42 })
        );
        pile.position.set(shoringX + 0.15, (H - shoringD) / 2, z);
        root.add(pile);
      }
      if (showLabels) {
        const shLbl = createTextSprite(`Shoring wall · ${soilDepthX.toFixed(1)} m`, { bg: '#374151', color: '#ffffff', border: '#1f2937', worldH: 0.34 });
        shLbl.position.set(shoringX, H + 1.0, 0);
        root.add(shLbl);
      }
    }

    if (typeKey === 'BRIDGE_ABUTMENT') {
      const seatW = Math.max(1.8, Number(typeParams.bridgeSeatWidthM) || 2.2);
      const girderD = Math.max(1.0, Number(typeParams.girderDepthM) || 1.4);
      const seatY = H + 0.4 + totalStratEx + ex * 5.6;
      const seat = new THREE.Mesh(
        new THREE.BoxGeometry(seatW, 0.8, wallRunM + 0.3),
        new THREE.MeshStandardMaterial({ color: '#64748b', roughness: 0.68 })
      );
      seat.position.set(seatW / 2 + 0.2, seatY, 0);
      addCrispEdges(seat, '#1f2937', 0.3);
      seat.userData = { info: { title: 'Bridge abutment seat', meta: [['Width', `${seatW} m`]] } };
      root.add(seat);
      hitsRef.current.push(seat);

      const girderCount = Math.max(2, Math.floor(wallRunM / 3.2));
      for (let i = 0; i < girderCount; i++) {
        const z = -halfZ + (wallRunM / girderCount) * (i + 0.5);
        const padB = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.22, 0.7), new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.9 }));
        padB.position.set(0.85, seatY + 0.5 + ex * 2.6, z);
        root.add(padB);

        const girder = new THREE.Mesh(new THREE.BoxGeometry(6.5, girderD, 0.55), new THREE.MeshStandardMaterial({ color: '#94a3b8', roughness: 0.62 }));
        girder.position.set(-2.1, seatY + 0.6 + girderD / 2 + ex * 6.0, z);
        girder.castShadow = true;
        addCrispEdges(girder, '#334155', 0.28);
        girder.userData = { info: { title: `Bridge girder ${i + 1}`, meta: [['Depth', `${girderD} m`]] } };
        root.add(girder);
        hitsRef.current.push(girder);
      }
      const deck = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.32, wallRunM + 0.8), new THREE.MeshStandardMaterial({ color: '#374151', roughness: 0.78 }));
      deck.position.set(-2.15, seatY + 0.6 + girderD + 0.16 + ex * 10.5, 0);
      deck.castShadow = true;
      addCrispEdges(deck, '#1f2937', 0.3);
      root.add(deck);
    }

    if (showWater && typeKey !== 'SHORED_WALL') {
      const waterY = Math.max(0.15, H - dwt);
      const waterMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(soilDepthX - drainThick - 0.1, wallRunM - 0.06),
        new THREE.MeshStandardMaterial({
          color: '#4e7a96',
          transparent: true,
          opacity: 0.22,
          side: THREE.DoubleSide,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        })
      );
      waterMesh.renderOrder = 4;
      waterMesh.rotation.x = -Math.PI / 2;
      waterMesh.position.set(panelThickM / 2 + drainThick + (soilDepthX - drainThick) / 2, waterY, soilShiftZ * 0.4);
      waterMeshRef.current = waterMesh;
      root.add(waterMesh);
    }

    if (showFailurePlane && typeKey !== 'SHORED_WALL') {
      const thetaRad = ((45 + phiDeg / 2) * Math.PI) / 180;
      const topX = H / Math.tan(thetaRad);
      const failMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(Math.hypot(H, topX), wallRunM - 0.14),
        new THREE.MeshBasicMaterial({ color: '#a24e4e', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })
      );
      failMesh.renderOrder = 5;
      failMesh.position.set(panelThickM / 2 + drainThick + topX / 2, H / 2, soilShiftZ * 0.4);
      failMesh.rotation.z = Math.atan2(H, topX);
      root.add(failMesh);
    }

    // Individual pavement layers lifting cleanly apart when Explode > 0%
    let topPavY = H + totalStratEx;
    const pavLabelAnchors = [];
    if (showPavement && pavLayers.length > 0) {
      let py = H + totalStratEx + ex * 4.2;
      const startX = typeKey === 'BRIDGE_ABUTMENT' ? 2.4 : panelThickM / 2;
      const lenX = Math.max(2, soilDepthX - startX);
      const pal = ['#2d3748', '#4a5568', '#718096', '#a0aec0', '#cbd5e1'];
      [...pavLayers].reverse().forEach((pl, i) => {
        const t = Math.max(0.08, Number(pl.thicknessM) || 0.1);
        const ly = py + t / 2 + i * ex * 2.8;
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(lenX, t, wallRunM - 0.1),
          new THREE.MeshStandardMaterial({ color: pal[i % pal.length], roughness: 0.8 })
        );
        mesh.position.set(startX + lenX / 2, ly, 0);
        addCrispEdges(mesh, '#1f2937', 0.18);
        mesh.userData = { info: { title: `Pavement layer: ${pl.name}`, meta: [['Thickness', `${t.toFixed(2)} m`], ['Unit weight', `${pl.unitWeight ?? '—'} kN/m³`]] } };
        root.add(mesh);
        hitsRef.current.push(mesh);
        pavLabelAnchors.push({ name: pl.name, t, y: ly, xEnd: startX + lenX });
        py += t;
      });
      topPavY = py + pavLayers.length * ex * 2.8;

      // Crash barrier / parapet + Steel W-beam highway guardrail
      if (typeKey !== 'BRIDGE_ABUTMENT') {
        const bxPos = panelThickM / 2 + 0.35 + panelShiftX * 0.35;
        const byPos = topPavY + 0.45 + ex * 3.6;
        const barrier = new THREE.Mesh(
          new THREE.BoxGeometry(0.45, 0.9, wallRunM),
          new THREE.MeshStandardMaterial({ color: '#d5dce4', roughness: 0.72 })
        );
        barrier.position.set(bxPos, byPos, 0);
        barrier.castShadow = true;
        addCrispEdges(barrier, '#475569', 0.3);
        barrier.userData = { info: { title: 'Crash barrier / parapet', meta: [['Height', '0.90 m']] } };
        root.add(barrier);
        hitsRef.current.push(barrier);

        // Guardrail posts & horizontal steel rail
        const postCount = Math.max(3, Math.floor(wallRunM / 2.2));
        const postMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.65, roughness: 0.38 });
        for (let pi = 0; pi <= postCount; pi++) {
          const pz = -halfZ + 0.3 + ((wallRunM - 0.6) / Math.max(1, postCount)) * pi;
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 0.08), postMat);
          post.position.set(bxPos - 0.08, byPos + 0.7, pz);
          root.add(post);
        }
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(0.06, 0.16, wallRunM - 0.2),
          new THREE.MeshStandardMaterial({ color: '#94a3b8', metalness: 0.72, roughness: 0.3 })
        );
        rail.position.set(bxPos - 0.13, byPos + 0.85, 0);
        addCrispEdges(rail, '#334155', 0.25);
        root.add(rail);
      }
    }

    // 3D Elevation Scale Staff / Ruler (0 m .. H)
    if (showRuler) {
      const rx = panelShiftX - 1.05;
      const rz = halfZ + 0.45;
      const staff = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, H, 0.08),
        new THREE.MeshStandardMaterial({ color: '#1f2937', roughness: 0.5 })
      );
      staff.position.set(rx, H / 2, rz);
      root.add(staff);
      for (let m = 0; m <= Math.floor(H); m += 1) {
        const tick = new THREE.Mesh(
          new THREE.BoxGeometry(0.32, 0.04, 0.04),
          new THREE.MeshBasicMaterial({ color: m % 2 === 0 ? '#1f2937' : '#64748b' })
        );
        tick.position.set(rx - 0.15, m, rz);
        root.add(tick);
        if (m % 2 === 0 || m === Math.floor(H)) {
          const ml = createTextSprite(`${m}m`, { fontSize: 18, worldH: 0.24, bg: 'rgba(255,255,255,0.9)', border: '#94a3b8' });
          ml.position.set(rx - 0.65, m, rz);
          root.add(ml);
        }
      }
    }

    // 3D Surcharge Traffic Load Arrows (DL / LL / SL) & Seismic Inertia Arrow (Ah / kh)
    if (showLoads) {
      const pavInfo = calculationResult?.pavementSummary || inputData?.pavement || {};
      const dl = pavInfo.deadLoadKPa ?? pavInfo.deadLoadOverrideValue ?? 9.63;
      const ll = pavInfo.liveLoadKPa ?? 24.0;
      const sl = pavInfo.verticalStripLoadSL ?? (Number(pavInfo.stripAreaM2 || 0) * Number(pavInfo.stripUnitWeight || 25));
      const ah = calculationResult?.seismicSummary?.ah ?? 0.12;
      const loadY = topPavY + 1.85;
      const loadLen = Math.min(soilDepthX - 0.8, 7.2);
      const cols = Math.max(3, Math.floor(loadLen / 1.8));
      const rowsZ = Math.max(2, Math.floor(wallRunM / 4));
      for (let cx = 0; cx < cols; cx++) {
        for (let cz = 0; cz < rowsZ; cz++) {
          const ax = panelThickM / 2 + 0.8 + (loadLen / Math.max(1, cols)) * (cx + 0.5);
          const az = -halfZ + 1.5 + ((wallRunM - 3) / Math.max(1, rowsZ - 1)) * cz;
          const arrow = new THREE.ArrowHelper(
            new THREE.Vector3(0, -1, 0),
            new THREE.Vector3(ax, loadY, az),
            1.45,
            0x9a3412,
            0.34,
            0.22
          );
          root.add(arrow);
        }
      }
      const loadBadge = createTextSprite(`DL ${Number(dl).toFixed(1)} · LL ${Number(ll).toFixed(1)} kPa · SL ${Number(sl).toFixed(1)} kN/m`, {
        worldH: 0.34, border: '#9a3412', color: '#7c2d12', bg: 'rgba(255,247,237,0.96)',
      });
      loadBadge.position.set(panelThickM / 2 + loadLen * 0.5, loadY + 0.5, 0);
      root.add(loadBadge);

      // Horizontal seismic inertia arrow
      const seisArrow = new THREE.ArrowHelper(
        new THREE.Vector3(-1, 0, 0),
        new THREE.Vector3(soilDepthX * 0.55, H * 0.55, halfZ + 0.8),
        2.6,
        0xb91c1c,
        0.48,
        0.3
      );
      root.add(seisArrow);
      const seisLbl = createTextSprite(`Seismic Ah = ${Number(ah).toFixed(3)} g`, {
        worldH: 0.30, border: '#b91c1c', color: '#7f1d1d', bg: 'rgba(254,242,242,0.96)',
      });
      seisLbl.position.set(soilDepthX * 0.55 - 1.3, H * 0.55 + 0.55, halfZ + 0.8);
      root.add(seisLbl);
    }

    if (showLabels) {
      // ALL reinforcement layer labels (follow exploded layers live!)
      addLayerLevelLabels(root, {
        layers: displayLayers,
        below70,
        xStart: panelThickM / 2,
        yBase: 0,
        zFace: halfZ,
        batterRad,
        dir: 1,
        maxLabelLen: typeKey === 'SHORED_WALL' ? soilDepthX - 0.25 : null,
        explodeY: strapExY,
      });

      // Individual pavement layer labels when exploded > 15% (so they don't crowd at 0%)
      if (showPavement && pavLabelAnchors.length > 0) {
        if (ex >= 0.15) {
          pavLabelAnchors.forEach((p) => {
            const plLbl = createTextSprite(`${p.name} · ${p.t.toFixed(2)} m`, { worldH: 0.27, border: '#334155', bg: 'rgba(241,245,249,0.96)' });
            plLbl.position.set(p.xEnd + 1.4 + plLbl.scale.x * 0.48, p.y, halfZ + 0.15);
            root.add(plLbl);
            addLeaderLine(root, [p.xEnd, p.y, halfZ - 0.05], [p.xEnd + 1.4, p.y, halfZ + 0.15], '#475569');
          });
        } else {
          const totalPavM = pavLayers.reduce((acc, pl) => acc + (Number(pl.thicknessM) || 0), 0);
          const pLbl = createTextSprite(`Pavement: ${totalPavM.toFixed(2)} m (${pavLayers.length} layers)`, {
            worldH: 0.33, border: '#334155', bg: 'rgba(241,245,249,0.96)',
          });
          pLbl.position.set(soilDepthX * 0.45, topPavY + 0.55, halfZ + 0.45);
          root.add(pLbl);
        }
      }

      // Drainage blanket label
      const drLbl = createTextSprite('Drainage 0.45 m', { worldH: 0.29, border: '#475569', bg: 'rgba(241,245,249,0.95)' });
      drLbl.position.set(panelThickM / 2 + drainThick / 2 - ex * 1.1, H + 0.6 + ex * 0.4, halfZ + 0.5);
      root.add(drLbl);

      // Left-side geometry level labels (H, Dm, Panel, Foundation RL)
      const hLbl = createTextSprite(`H = ${H.toFixed(2)} m`, { worldH: 0.40 });
      hLbl.position.set(panelShiftX - 2.0, H / 2, halfZ + 0.65);
      root.add(hLbl);
      addLeaderLine(root, [panelShiftX - 0.15, H / 2, halfZ + 0.1], [panelShiftX - 1.1, H / 2, halfZ + 0.65], '#1f2937');

      const panelLbl = createTextSprite(`Panel ${(panelThickM * 1000).toFixed(0)} mm · β=${batterDeg}°`, { worldH: 0.32 });
      panelLbl.position.set(panelShiftX - 2.5, H - 0.35, halfZ + 0.65);
      root.add(panelLbl);

      if (Dm > 0) {
        const dmLbl = createTextSprite(`Embedment Dm = ${Dm.toFixed(2)} m`, { worldH: 0.32, border: '#4f6d43', color: '#22543d' });
        dmLbl.position.set(panelShiftX * 1.15 - 2.5, Dm / 2, halfZ + 0.65);
        root.add(dmLbl);
      }

      const foundLbl = createTextSprite('Foundation EL 0.00 m', { worldH: 0.31, border: '#475569' });
      foundLbl.position.set(-2.5, -0.55 + foundDropY, halfZ + 0.65);
      root.add(foundLbl);

      if (showSoil && retainedDepth > 0) {
        const retLbl = createTextSprite('Retained soil', { worldH: 0.30, border: '#7c6548', color: '#5c462e' });
        retLbl.position.set(panelThickM / 2 + Math.min(maxL, soilDepthX) + retainedDepth / 2 + ex * 2.2, H + 0.4, soilShiftZ * 0.7);
        root.add(retLbl);
      }

      if (showWater && typeKey !== 'SHORED_WALL') {
        const waterY = Math.max(0.15, H - dwt);
        const wLbl = createTextSprite(`DWT = ${dwt.toFixed(2)} m (EL ${waterY.toFixed(2)} m)`, {
          worldH: 0.32, border: '#3b6d8c', color: '#1e425e', bg: 'rgba(235,244,250,0.96)',
        });
        wLbl.position.set(soilDepthX * 0.48, waterY + 0.2, halfZ + 0.85 + soilShiftZ * 0.2);
        root.add(wLbl);
      }

      if (typeKey === 'BRIDGE_ABUTMENT') {
        const seatW = Math.max(1.8, Number(typeParams.bridgeSeatWidthM) || 2.2);
        const girderD = Math.max(1.0, Number(typeParams.girderDepthM) || 1.4);
        const bLbl = createTextSprite(`Abutment seat ${seatW.toFixed(1)} m · Girder ${girderD.toFixed(1)} m`, { worldH: 0.34, border: '#334155' });
        bLbl.position.set(-2.1, H + 1.4 + girderD + totalStratEx + ex * 16.1 + 0.45, 0);
        root.add(bLbl);
      }
    }

    boundsRef.current = {
      center: new THREE.Vector3(soilDepthX * 0.3 - ex * 2.4, H * 0.48 + totalStratEx * 0.5 + ex * 3.0, 0),
      maxDim: Math.max(H + totalStratEx + ex * 16, soilDepthX + retainedDepth + ex * 22, wallRunM + ex * 16) * 1.15,
    };
    frameOnce(typeKey);
  }, [isQuick, typeKey, typeMeta, wallParams, pavementParams, calculationResult, inputData, showSoil, soilOpacity, showWater, showPavement, showFailurePlane, showLabels, showGrid, showLoads, showRuler, wallRunM, explodePct]);

  // Update canvas background, fog & grid colors smoothly WITHOUT rebuilding/flashing the scene
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    try {
      const color = new THREE.Color(bgColor || DEFAULT_BG_COLOR);
      scene.background = color;
      if (scene.fog) scene.fog.color.copy(color);
      if (gridRef.current) {
        const darkBg = isDarkHex(bgColor);
        const mats = Array.isArray(gridRef.current.material) ? gridRef.current.material : [gridRef.current.material];
        if (mats[0]) mats[0].color.set(darkBg ? '#475569' : '#cbd5e1');
        if (mats[1]) mats[1].color.set(darkBg ? '#293548' : '#e2e8f0');
      }
    } catch {
      // ignore invalid partial color input
    }
  }, [bgColor]);

  // Instant Wireframe CAD toggle without rebuilding geometry
  useEffect(() => {
    const root = rootGroupRef.current;
    if (!root) return;
    root.traverse((obj) => {
      if (obj.isMesh && obj.material && !Array.isArray(obj.material) && obj.material.type !== 'ShadowMaterial') {
        obj.material.wireframe = wireframeMode;
        obj.material.needsUpdate = true;
      }
    });
  }, [wireframeMode, isQuick, typeKey, wallRunM, explodePct, showSoil, showWater, showPavement, showFailurePlane, showLoads, showRuler]);

  // Live 3D Section Cut clipping plane along Z (Length), X (Depth), or Y (Height)
  useEffect(() => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    if (sectionCutPct >= 100) {
      renderer.clippingPlanes = [];
      return;
    }
    const frac = Math.max(8, sectionCutPct) / 100;
    if (sliceAxis === 'x') {
      const maxX = isQuick ? 10 : Math.max(wallParams.maxL + 4, 10);
      const minX = isQuick ? -10 : -3;
      const cutX = minX + (maxX - minX) * frac;
      clipPlaneRef.current.set(new THREE.Vector3(-1, 0, 0), cutX);
    } else if (sliceAxis === 'y') {
      const maxY = isQuick ? 5 : wallParams.H + 3.5;
      const cutY = -1 + (maxY + 1) * frac;
      clipPlaneRef.current.set(new THREE.Vector3(0, -1, 0), cutY);
    } else {
      const halfSpan = isQuick ? 6 : wallRunM / 2 + 1.5;
      const cutZ = -halfSpan + halfSpan * 2 * frac;
      clipPlaneRef.current.set(new THREE.Vector3(0, 0, -1), cutZ);
    }
    renderer.clippingPlanes = [clipPlaneRef.current];
  }, [sectionCutPct, sliceAxis, wallRunM, wallParams.H, wallParams.maxL, isQuick]);

  // Instant Engineering Heatmap, X-Ray Ghost Mode & Layer Isolate Coloring
  useEffect(() => {
    const root = rootGroupRef.current;
    if (!root) return;
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material || Array.isArray(obj.material) || obj.material.type === 'ShadowMaterial') return;
      const title = obj.userData?.info?.title || '';
      const isLayer = title.startsWith('Layer J');

      if (isLayer) {
        if (obj.userData.origColor === undefined && obj.material.color) {
          obj.userData.origColor = obj.material.color.getHex();
        }
        if (obj.userData.origOpacity === undefined) {
          obj.userData.origOpacity = obj.material.opacity ?? 1;
        }
        const match = title.match(/Layer J(\d+)/);
        const lNo = match ? Number(match[1]) : 0;
        const dimmed = isolateLayerNo !== null && isolateLayerNo !== lNo;
        if (heatmapMode) {
          const layer = wallParams.layers.find((x) => x.layerNo === lNo);
          const util = Math.max(Number(layer?.ruptureUtilization) || 0, Number(layer?.pulloutUtilization) || 0);
          const hmColor = util > 1.0 ? 0x8b2c2c : util >= 0.85 ? 0x9a6b24 : util >= 0.65 ? 0x6e8537 : util > 0 ? 0x22543d : 0x2c5282;
          obj.material.color.setHex(hmColor);
        } else if (obj.userData.origColor !== undefined) {
          obj.material.color.setHex(obj.userData.origColor);
        }
        obj.material.transparent = dimmed || obj.userData.origOpacity < 1;
        obj.material.opacity = dimmed ? 0.08 : obj.userData.origOpacity;
        obj.material.needsUpdate = true;
      } else {
        if (obj.userData.origOpacity === undefined) {
          obj.userData.origOpacity = obj.material.opacity ?? 1;
          obj.userData.origTransparent = Boolean(obj.material.transparent);
        }
        if (xRayMode) {
          obj.material.transparent = true;
          obj.material.opacity = Math.min(0.16, obj.userData.origOpacity);
          obj.material.depthWrite = false;
        } else {
          obj.material.transparent = obj.userData.origTransparent;
          obj.material.opacity = obj.userData.origOpacity;
          obj.material.depthWrite = !obj.userData.origTransparent;
        }
        obj.material.needsUpdate = true;
      }
    });
  }, [heatmapMode, xRayMode, isolateLayerNo, wallParams, explodePct, wallRunM, showSoil, showWater, showPavement, showFailurePlane, showLoads, showRuler]);

  const clearProbe = () => {
    if (probeGroupRef.current) {
      disposeScene(probeGroupRef.current);
      probeGroupRef.current.clear();
    }
    setLastProbe(null);
  };

  const zoomStep = (factor) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    camAnimRef.current = null;
    const dir = camera.position.clone().sub(controls.target);
    const nextLen = Math.max(controls.minDistance, Math.min(controls.maxDistance, dir.length() * factor));
    dir.setLength(nextLen);
    camera.position.copy(controls.target).add(dir);
    controls.update();
  };

  const exportTakeoffCsv = () => {
    const rows = [
      ['TECHFAB SMARTWALL 3D QUANTITY TAKEOFF'],
      ['Structure Type', typeMeta.label],
      ['Wall Height H (m)', wallParams.H.toFixed(2)],
      ['Embedment Dm (m)', wallParams.Dm.toFixed(2)],
      ['Wall Length (m)', wallRunM],
      ['Facing Area (m2)', quantityStats.facingArea.toFixed(2)],
      ['Estimated Panels (nos)', quantityStats.panelCount],
      ['Total Strap Length (m)', quantityStats.totalStrapRunM.toFixed(1)],
      ['Reinforced Soil Vol (m3)', quantityStats.reinfSoilVolM3.toFixed(1)],
      ['Drainage Gravel Vol (m3)', quantityStats.drainVolM3.toFixed(1)],
      ['Pavement Area (m2)', quantityStats.pavAreaM2.toFixed(1)],
      [],
      ['Layer', 'Elevation (m)', 'Spacing (m)', 'Grade', 'Trial Length (m)', 'Locked'],
      ...wallParams.layers.map((l) => [`J${l.layerNo}`, l.elevationM.toFixed(2), l.spacingM, l.grade, l.trialLengthM.toFixed(2), l.locked ? 'Yes' : 'No']),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(exportFileName || `techfab_${typeKey.toLowerCase()}`).replace(/[^a-zA-Z0-9._-]+/g, '_')}_takeoff.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setExportMsg('Downloaded quantity takeoff CSV');
    setTimeout(() => setExportMsg(''), 3000);
  };

  const clearMeasurements = () => {
    measurePtsRef.current = [];
    if (measureGroupRef.current) {
      disposeScene(measureGroupRef.current);
      measureGroupRef.current.clear();
    }
    setMeasureCount(0);
    setLastMeasure(null);
  };

  const flyToView = (viewName) => {
    const { H, maxL } = wallParams;
    const halfZ = wallRunM / 2;
    if (viewName === 'face') {
      camAnimRef.current = { pos: new THREE.Vector3(-Math.max(9, H * 1.4), H * 0.55, halfZ * 0.9), target: new THREE.Vector3(0, H * 0.45, 0) };
    } else if (viewName === 'straps') {
      camAnimRef.current = { pos: new THREE.Vector3(maxL * 0.85, H * 0.72, halfZ + 7), target: new THREE.Vector3(maxL * 0.45, H * 0.42, 0) };
    } else if (viewName === 'drain') {
      camAnimRef.current = { pos: new THREE.Vector3(-2.5, 2.2, halfZ + 5.5), target: new THREE.Vector3(0.4, 0.8, halfZ * 0.4) };
    } else if (viewName === 'crest') {
      camAnimRef.current = { pos: new THREE.Vector3(maxL * 0.25, H + 5.5, halfZ + 6.5), target: new THREE.Vector3(maxL * 0.45, H + 0.4, 0) };
    } else {
      handlePreset(viewName);
    }
  };

  const toggleOrthoView = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const nextFov = fovDeg <= 16 ? 40 : 12;
    if (camera && controls) {
      const oldTan = Math.tan(THREE.MathUtils.degToRad(fovDeg / 2));
      const newTan = Math.tan(THREE.MathUtils.degToRad(nextFov / 2));
      const dir = camera.position.clone().sub(controls.target);
      const scaledLen = Math.max(controls.minDistance, Math.min(controls.maxDistance, dir.length() * (oldTan / newTan)));
      dir.setLength(scaledLen);
      camAnimRef.current = { pos: controls.target.clone().add(dir), target: controls.target.clone() };
    }
    setFovDeg(nextFov);
  };

  const saveCameraView = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    setSavedViews((prev) => {
      const nextNum = prev.length ? Math.max(...prev.map((v) => v.num)) + 1 : 1;
      const entry = {
        id: `${Date.now()}-${nextNum}`,
        num: nextNum,
        label: `V${nextNum}`,
        pos: [camera.position.x, camera.position.y, camera.position.z],
        target: [controls.target.x, controls.target.y, controls.target.z],
        fov: fovDeg,
      };
      return [...prev.slice(-3), entry];
    });
    setExportMsg('Saved custom camera view');
    setTimeout(() => setExportMsg(''), 2200);
  };

  const recallSavedView = (v) => {
    setFovDeg(v.fov || 40);
    setActivePreset('');
    camAnimRef.current = {
      pos: new THREE.Vector3(v.pos[0], v.pos[1], v.pos[2]),
      target: new THREE.Vector3(v.target[0], v.target[1], v.target[2]),
    };
  };

  const handleCapturePng = () => {
    const renderer = rendererRef.current;
    const scene = sceneRef.current;
    const camera = cameraRef.current;
    if (!renderer || !scene || !camera) return;
    try {
      renderer.render(scene, camera);
      const dataUrl = renderer.domElement.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `${(exportFileName || `techfab_${typeKey.toLowerCase()}`).replace(/[^a-zA-Z0-9._-]+/g, '_')}_3D.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setExportMsg('Downloaded 3D PNG screenshot');
      setTimeout(() => setExportMsg(''), 3000);
    } catch {
      setExportMsg('Screenshot capture failed');
      setTimeout(() => setExportMsg(''), 3500);
    }
  };

  const applyWallLength = (raw) => {
    const num = Math.round(Number(raw));
    if (!Number.isFinite(num)) {
      setWallLenInput(String(wallRunM));
      return;
    }
    const clamped = Math.max(2, Math.min(300, num));
    setWallRunM(clamped);
    setWallLenInput(String(clamped));
  };

  const handleResetAll = () => {
    setBgColor(DEFAULT_BG_COLOR);
    setExplodePct(0);
    setSoilOpacity(0.22);
    setWallRunM(12);
    setWallLenInput('12');
    setShowSoil(true);
    setShowWater(true);
    setShowPavement(true);
    setShowFailurePlane(false);
    setShowLabels(true);
    setShowGrid(true);
    setShowLoads(false);
    setShowRuler(true);
    setShowShadows(true);
    setWireframeMode(false);
    setSectionCutPct(100);
    setSliceAxis('z');
    setHeatmapMode(false);
    setMeasureMode(false);
    setProbeMode(false);
    setXRayMode(false);
    setIsolateLayerNo(null);
    setFovDeg(40);
    setRotateSpeed(0.65);
    clearMeasurements();
    clearProbe();
    setAutoRotate(false);
    setSelectedInfo(null);
    setActiveTool(null);
    setActivePreset('iso');
    camAnimRef.current = computePresetPose('iso', boundsRef.current);
  };

  const handlePreset = (p) => {
    setActivePreset(p);
    camAnimRef.current = computePresetPose(p, boundsRef.current);
  };

  // Screen-space pan helper (moves 3D model smoothly Left / Right / Up / Down)
  const panScreen = (dirX, dirY, mult = 1) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    camAnimRef.current = null;
    const dist = camera.position.distanceTo(controls.target);
    const step = Math.max(0.6, dist * 0.1) * mult;
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0).normalize();
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1).normalize();
    const offset = new THREE.Vector3()
      .addScaledVector(right, dirX * step)
      .addScaledVector(up, dirY * step);
    camera.position.add(offset);
    controls.target.add(offset);
    controls.update();
  };

  // Smoothly recenter the 3D model in the middle of the viewport
  const centerModel = () => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const center = boundsRef.current.center.clone();
    const delta = center.clone().sub(controls.target);
    camAnimRef.current = {
      pos: camera.position.clone().add(delta),
      target: center,
    };
  };

  // Keyboard: Hold Space + drag to Pan, tap Space (or C) to Center, Arrow keys to move Left/Right/Up/Down
  useEffect(() => {
    let spaceDown = false;
    let spaceDragged = false;
    let spaceTimer = null;

    const isEditable = () => {
      const tag = document.activeElement?.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable;
    };

    const onKeyDown = (e) => {
      if (isEditable()) return;
      const controls = controlsRef.current;

      if (e.code === 'Space') {
        e.preventDefault();
        if (!spaceDown) {
          spaceDown = true;
          spaceDragged = false;
          setSpacePanActive(true);
          if (controls) controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
        }
        return;
      }

      if (e.key === 'Escape') {
        setMeasureMode(false);
        setProbeMode(false);
        setActiveTool(null);
        return;
      }

      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        centerModel();
        return;
      }

      const mult = e.shiftKey ? 2 : 1;
      if (e.key === 'ArrowLeft') { e.preventDefault(); panScreen(1, 0, mult); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); panScreen(-1, 0, mult); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); panScreen(0, -1, mult); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); panScreen(0, 1, mult); }
    };

    const onPointerMoveWhileSpace = () => {
      if (spaceDown) spaceDragged = true;
    };

    const onKeyUp = (e) => {
      if (e.code === 'Space') {
        const wasTap = spaceDown && !spaceDragged;
        spaceDown = false;
        setSpacePanActive(false);
        if (controlsRef.current) controlsRef.current.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
        if (wasTap) {
          clearTimeout(spaceTimer);
          spaceTimer = setTimeout(() => centerModel(), 0);
        }
      }
    };

    const onBlur = () => {
      spaceDown = false;
      setSpacePanActive(false);
      if (controlsRef.current) controlsRef.current.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('pointermove', onPointerMoveWhileSpace);
    window.addEventListener('blur', onBlur);
    return () => {
      clearTimeout(spaceTimer);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('pointermove', onPointerMoveWhileSpace);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  const handleDownload3D = async (format) => {
    if (!rootGroupRef.current) return;
    setExportingFmt(format);
    setExportMsg('');
    try {
      const base = exportFileName || `techfab_${typeKey.toLowerCase()}`;
      const filename = await exportSmartWall3D(rootGroupRef.current, format, base);
      setExportMsg(`Downloaded ${filename}`);
      setTimeout(() => setExportMsg(''), 3500);
    } catch (err) {
      setExportMsg(err?.message || '3D export failed');
      setTimeout(() => setExportMsg(''), 4000);
    } finally {
      setExportingFmt('');
    }
  };

  const toggleTool = (tool) => {
    if (tool === 'measure') {
      setActiveTool((cur) => {
        const next = cur === 'measure' ? null : 'measure';
        setMeasureMode(next === 'measure');
        setProbeMode(false);
        measurePtsRef.current = [];
        return next;
      });
      return;
    }
    if (tool === 'probe') {
      setActiveTool((cur) => {
        const next = cur === 'probe' ? null : 'probe';
        setProbeMode(next === 'probe');
        setMeasureMode(false);
        return next;
      });
      return;
    }
    setMeasureMode(false);
    setProbeMode(false);
    setActiveTool((cur) => (cur === tool ? null : tool));
  };

  const toolMetaMap = {
    measure: { label: 'Measure 3D', icon: Ruler },
    probe: { label: 'XYZ Probe', icon: Crosshair },
    slice: { label: 'Section Cut', icon: Scissors },
    explode: { label: 'Explode', icon: Expand },
    layers: { label: 'Layers & Isolate', icon: Layers },
    length: { label: 'Wall Length', icon: MoveHorizontal },
    opacity: { label: 'Soil Opacity', icon: Droplets },
    background: { label: 'Background', icon: Palette },
    camera: { label: 'Viewpoints', icon: Aperture },
    display: { label: 'Display', icon: SlidersHorizontal },
    takeoff: { label: 'Quantity Takeoff', icon: Calculator },
    export: { label: 'Export', icon: Download },
    shortcuts: { label: 'Shortcuts', icon: Keyboard },
  };
  const ActiveToolMeta = activeTool ? toolMetaMap[activeTool] : null;
  const ActiveToolIcon = ActiveToolMeta?.icon || Wrench;

  const containerCls = isExpanded
    ? 'fixed inset-4 z-50 rounded-xl border border-[#d1d5db] bg-[#f4f5f7] shadow-2xl overflow-hidden'
    : `relative rounded-xl border border-[#e2e5ea] bg-[#f4f5f7] overflow-hidden ${heightClass}`;

  return (
    <div className={containerCls}>
      {/* Full-bleed 3D Canvas */}
      <div ref={mountRef} className={`w-full h-full ${spacePanActive ? 'cursor-move' : 'cursor-grab active:cursor-grabbing'}`} />

      {/* Single Top Header Row: Left Name Pill · Center Active Tool Properties · Right Camera Dock */}
      <div className="absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2 pointer-events-none z-30">
        {/* Top-Left Minimal Model Pill */}
        <div className="shrink-0 pointer-events-auto px-2.5 py-1.5 rounded-lg bg-white/92 backdrop-blur-md border border-[#e2e5ea] shadow-xs flex items-center gap-2 text-xs text-[#1f2937]">
          <span className="w-2 h-2 rounded-full bg-[#2d6a4f]" />
          <span className="font-medium">{isQuick ? 'Flexible pavement' : typeMeta.short}</span>
          <span className="text-[#cbd5e1]">|</span>
          <span className="text-[#64748b] whitespace-nowrap">
            {isQuick ? `${pavementParams.totalThicknessMm} mm` : `H ${wallParams.H.toFixed(1)} m · ${wallParams.layers.length} layers`}
          </span>
        </div>

        {/* Middle-Center Selected Tool Property Bar */}
        <div className="flex-1 min-w-0 flex justify-center pointer-events-none">
          {activeTool && (
            <div className="pointer-events-auto max-w-full px-2.5 py-1 rounded-lg bg-white/95 backdrop-blur-md border border-[#d1d5db] shadow-md flex items-center justify-center gap-2 flex-wrap text-xs text-[#1f2937]">
              <div className="inline-flex items-center gap-1.5 pr-2 border-r border-[#e2e5ea] font-medium text-[#111827] shrink-0">
                <ActiveToolIcon className="w-3.5 h-3.5" />
                <span>{ActiveToolMeta.label}</span>
              </div>

              {activeTool === 'measure' && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMeasureMode((v) => !v);
                      measurePtsRef.current = [];
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border cursor-pointer ${measureMode ? 'bg-[#7f1d1d] text-white border-[#7f1d1d]' : 'bg-white text-[#1f2937] border-[#d1d5db] hover:bg-[#f4f5f7]'}`}
                  >
                    <Ruler className="w-3.5 h-3.5" />
                    {measureMode ? 'Measuring (click 2 pts)' : 'Start measure'}
                  </button>
                  <button
                    type="button"
                    onClick={clearMeasurements}
                    disabled={measureCount === 0}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#d1d5db] bg-white text-[#475569] hover:bg-[#f4f5f7] disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear
                  </button>
                  {lastMeasure ? (
                    <div className="inline-flex items-center gap-2.5 px-2.5 py-1 rounded-md bg-[#f8fafc] border border-[#e2e5ea] text-[11px]">
                      <span className="font-medium text-[#111827]">Dist: {lastMeasure.dist.toFixed(2)} m</span>
                      <span className="text-[#64748b]">ΔX {lastMeasure.dx.toFixed(2)}m</span>
                      <span className="text-[#64748b]">ΔY {lastMeasure.dy.toFixed(2)}m</span>
                      <span className="text-[#64748b]">ΔZ {lastMeasure.dz.toFixed(2)}m</span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-[#64748b]">Click two points on the 3D wall to measure exact distance.</span>
                  )}
                </>
              )}

              {activeTool === 'probe' && (
                <>
                  <button
                    type="button"
                    onClick={() => setProbeMode((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border cursor-pointer ${probeMode ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#1f2937] border-[#d1d5db] hover:bg-[#f4f5f7]'}`}
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    {probeMode ? 'Probing (click surface)' : 'Start probe'}
                  </button>
                  <button
                    type="button"
                    onClick={clearProbe}
                    disabled={!lastProbe}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#d1d5db] bg-white text-[#475569] hover:bg-[#f4f5f7] disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Clear
                  </button>
                  {lastProbe ? (
                    <div className="inline-flex items-center gap-2.5 px-2.5 py-1 rounded-md bg-[#f8fafc] border border-[#e2e5ea] text-[11px]">
                      <span className="font-medium text-[#111827] max-w-[180px] truncate">{lastProbe.target}</span>
                      <span className="text-[#64748b]">X {lastProbe.x.toFixed(2)}m</span>
                      <span className="text-[#1f2937]">EL Y {lastProbe.y.toFixed(2)}m</span>
                      <span className="text-[#64748b]">Z {lastProbe.z.toFixed(2)}m</span>
                    </div>
                  ) : (
                    <span className="text-[11px] text-[#64748b]">Click any surface to read exact elevation and XYZ coordinates.</span>
                  )}
                </>
              )}

              {activeTool === 'slice' && (
                <>
                  <div className="inline-flex items-center gap-1">
                    {[
                      { k: 'z', label: 'Z Length' },
                      { k: 'x', label: 'X Depth' },
                      { k: 'y', label: 'Y Height' },
                    ].map((ax) => (
                      <button
                        key={ax.k}
                        type="button"
                        onClick={() => {
                          setSliceAxis(ax.k);
                          if (sectionCutPct === 100) setSectionCutPct(55);
                        }}
                        className={`px-2 py-1 rounded-md border text-[11px] cursor-pointer ${sliceAxis === ax.k && sectionCutPct < 100 ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                      >
                        {ax.label}
                      </button>
                    ))}
                  </div>
                  <div className="inline-flex items-center gap-2">
                    <input
                      type="range"
                      min="10"
                      max="100"
                      step="1"
                      value={sectionCutPct}
                      onChange={(e) => setSectionCutPct(Number(e.target.value))}
                      className="w-32 sm:w-44 accent-[#1f2937] cursor-pointer"
                    />
                    <span className="tabular-nums text-[11px] w-9 text-right">{sectionCutPct}%</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSectionCutPct(100)}
                    className="px-2 py-1 rounded-md border border-[#d1d5db] bg-white hover:bg-[#f4f5f7] text-[11px] cursor-pointer"
                  >
                    Reset 100%
                  </button>
                </>
              )}

              {activeTool === 'explode' && (
                <>
                  <div className="inline-flex items-center gap-2">
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="1"
                      value={explodePct}
                      onChange={(e) => setExplodePct(Number(e.target.value))}
                      className="w-36 sm:w-52 accent-[#1f2937] cursor-pointer"
                    />
                    <span className="tabular-nums text-[11px] w-9 text-right">{explodePct}%</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setExplodePct(0)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] cursor-pointer ${explodePct === 0 ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                  >
                    0% Normal
                  </button>
                  <button
                    type="button"
                    onClick={() => setExplodePct(100)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] cursor-pointer ${explodePct === 100 ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                  >
                    100% Exploded
                  </button>
                </>
              )}

              {activeTool === 'layers' && !isQuick && (
                <>
                  <div className="inline-flex items-center gap-1 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setIsolateLayerNo(null)}
                      className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${isolateLayerNo === null ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                    >
                      All
                    </button>
                    {wallParams.layers.map((l) => (
                      <button
                        key={l.layerNo}
                        type="button"
                        onClick={() => setIsolateLayerNo((cur) => (cur === l.layerNo ? null : l.layerNo))}
                        className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${isolateLayerNo === l.layerNo ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                      >
                        J{l.layerNo}
                      </button>
                    ))}
                  </div>
                  <span className="hidden md:block w-px h-4 bg-[#e2e8f0]" />
                  <div className="inline-flex items-center gap-2 text-[11px] text-[#334155]">
                    <label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showSoil} onChange={(e) => setShowSoil(e.target.checked)} className="accent-[#1f2937]" /> Soil</label>
                    <label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showWater} onChange={(e) => setShowWater(e.target.checked)} className="accent-[#1f2937]" /> Water</label>
                    <label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showFailurePlane} onChange={(e) => setShowFailurePlane(e.target.checked)} className="accent-[#1f2937]" /> Wedge</label>
                    <label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showPavement} onChange={(e) => setShowPavement(e.target.checked)} className="accent-[#1f2937]" /> Pavement</label>
                    <label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showLabels} onChange={(e) => setShowLabels(e.target.checked)} className="accent-[#1f2937]" /> Labels</label>
                    <label className="inline-flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={showRuler} onChange={(e) => setShowRuler(e.target.checked)} className="accent-[#1f2937]" /> Ruler</label>
                  </div>
                </>
              )}

              {activeTool === 'camera' && (
                <>
                  {/* Standard Elevation Dropdown */}
                  <ToolIconDropdown
                    icon={Box}
                    label={({
                      iso: 'Isometric',
                      front: 'Front Elev.',
                      back: 'Rear Elev.',
                      left: 'Left Section',
                      right: 'Right Section',
                      side: 'Right Section',
                      top: 'Plan View',
                    }[activePreset] || 'Standard View')}
                    header="Standard Viewpoints"
                    activeKey={activePreset === 'side' ? 'right' : activePreset}
                    onSelect={(k) => handlePreset(k)}
                    options={[
                      { key: 'iso', label: 'Isometric (3/4 View)', icon: Box },
                      { key: 'front', label: 'Front Elevation', icon: PanelLeft },
                      { key: 'back', label: 'Rear Elevation', icon: PanelRight },
                      { key: 'left', label: 'Left Cross-Section', icon: ArrowLeft },
                      { key: 'right', label: 'Right Cross-Section', icon: ArrowRight },
                      { key: 'top', label: 'Plan View (Top)', icon: Layers },
                    ]}
                  />

                  {/* Inspection Focus Dropdown */}
                  {!isQuick && (
                    <ToolIconDropdown
                      icon={Focus}
                      label="Inspection Focus"
                      header="Structural Zones"
                      onSelect={(k) => flyToView(k)}
                      options={[
                        { key: 'face', label: 'Facing Assembly', icon: SquareStack },
                        { key: 'straps', label: 'Backfill & Reinforcement', icon: Layers },
                        { key: 'drain', label: 'Drainage & Underdrain', icon: Droplets },
                        { key: 'crest', label: 'Crest & Surcharge', icon: ArrowDownToLine },
                      ]}
                    />
                  )}

                  {/* Projection Mode Dropdown */}
                  <ToolIconDropdown
                    icon={fovDeg <= 16 ? Grid3X3 : Aperture}
                    label={fovDeg <= 16 ? 'Orthographic' : 'Perspective'}
                    header="Projection Mode"
                    activeKey={fovDeg <= 16 ? 'ortho' : 'persp'}
                    onSelect={(k) => {
                      if (k === 'ortho' && fovDeg > 16) toggleOrthoView();
                      else if (k === 'persp' && fovDeg <= 16) toggleOrthoView();
                    }}
                    options={[
                      { key: 'persp', label: 'Perspective (40°)', icon: Aperture },
                      { key: 'ortho', label: 'Orthographic Flat (12°)', icon: Grid3X3 },
                    ]}
                  />

                  <span className="hidden md:block w-px h-4 bg-[#e2e8f0]" />

                  {/* Lens FOV */}
                  <div className="inline-flex items-center gap-1 text-[11px] text-[#475569]">
                    <ZoomIn className="w-3.5 h-3.5" />
                    <input type="range" min="12" max="75" step="1" value={fovDeg} onChange={(e) => setFovDeg(Number(e.target.value))} title="Viewport field of view (FOV)" className="w-16 accent-[#1f2937] cursor-pointer" />
                    <span className="tabular-nums w-6">{fovDeg}°</span>
                  </div>

                  {/* Turntable Auto-Orbit */}
                  <div className="inline-flex items-center gap-1 text-[11px] text-[#475569]">
                    <button
                      type="button"
                      onClick={() => setAutoRotate((v) => !v)}
                      title={autoRotate ? 'Pause turntable orbit' : 'Start turntable orbit'}
                      className={`p-1 rounded border cursor-pointer ${autoRotate ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                    >
                      {autoRotate ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    </button>
                    <Gauge className="w-3.5 h-3.5" />
                    <input type="range" min="0.2" max="3" step="0.1" value={rotateSpeed} onChange={(e) => setRotateSpeed(Number(e.target.value))} title="Turntable rotation speed" className="w-14 accent-[#1f2937] cursor-pointer" />
                    <span className="tabular-nums w-6">{rotateSpeed.toFixed(1)}×</span>
                  </div>

                  {/* Saved Bookmarks Dropdown */}
                  <ToolIconDropdown
                    icon={Bookmark}
                    label={`Bookmarks (${savedViews.length})`}
                    header="Saved Viewpoints"
                    onSelect={(k) => {
                      const found = savedViews.find((item) => item.id === k);
                      if (found) recallSavedView(found);
                    }}
                    options={savedViews.map((v) => ({
                      key: v.id,
                      label: `View ${v.num} (${v.fov || 40}°)`,
                      icon: Bookmark,
                      onRemove: () => setSavedViews((prev) => prev.filter((item) => item.id !== v.id)),
                    }))}
                    footer={{
                      icon: BookmarkPlus,
                      label: 'Save Current View',
                      onClick: saveCameraView,
                    }}
                  />

                  <button
                    type="button"
                    onClick={centerModel}
                    title="Fit & center model in viewport"
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#d1d5db] bg-[#f8fafc] hover:bg-[#e5e7eb] text-[#1f2937] text-[11px] cursor-pointer"
                  >
                    <Focus className="w-3 h-3" /> Fit View
                  </button>
                </>
              )}

              {activeTool === 'length' && !isQuick && (
                <>
                  <input
                    type="range"
                    min="4"
                    max="100"
                    step="1"
                    value={Math.min(100, wallRunM)}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setWallRunM(v);
                      setWallLenInput(String(v));
                    }}
                    className="w-28 sm:w-40 accent-[#1f2937] cursor-pointer"
                  />
                  <div className="inline-flex items-center gap-1 text-[11px]">
                    <input
                      type="number"
                      min="2"
                      max="300"
                      step="1"
                      value={wallLenInput}
                      onChange={(e) => {
                        setWallLenInput(e.target.value);
                        const n = Number(e.target.value);
                        if (Number.isFinite(n) && n >= 2 && n <= 300) setWallRunM(Math.round(n));
                      }}
                      onBlur={() => applyWallLength(wallLenInput)}
                      onKeyDown={(e) => { if (e.key === 'Enter') applyWallLength(wallLenInput); }}
                      title="Custom wall length (2–300 m)"
                      className="w-14 px-1.5 py-0.5 text-right tabular-nums rounded border border-[#cbd5e1] bg-white text-[#1f2937]"
                    />
                    <span className="text-[#64748b]">m</span>
                  </div>
                  <div className="inline-flex items-center gap-1 text-[11px]">
                    {[12, 25, 50, 100].map((len) => (
                      <button
                        key={len}
                        type="button"
                        onClick={() => applyWallLength(len)}
                        className={`px-2 py-0.5 rounded border cursor-pointer ${wallRunM === len ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                      >
                        {len}m
                      </button>
                    ))}
                  </div>
                </>
              )}

              {activeTool === 'opacity' && !isQuick && (
                <>
                  <input
                    type="range"
                    min="0.05"
                    max="0.7"
                    step="0.05"
                    value={soilOpacity}
                    onChange={(e) => setSoilOpacity(Number(e.target.value))}
                    className="w-32 sm:w-44 accent-[#1f2937] cursor-pointer"
                  />
                  <span className="tabular-nums text-[11px] w-9 text-right">{Math.round(soilOpacity * 100)}%</span>
                  <div className="inline-flex items-center gap-1 text-[11px]">
                    {[0.1, 0.22, 0.45, 0.65].map((op) => (
                      <button
                        key={op}
                        type="button"
                        onClick={() => setSoilOpacity(op)}
                        className={`px-2 py-0.5 rounded border cursor-pointer ${Math.abs(soilOpacity - op) < 0.02 ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                      >
                        {Math.round(op * 100)}%
                      </button>
                    ))}
                  </div>
                </>
              )}

              {activeTool === 'background' && (
                <>
                  <div className="inline-flex items-center gap-1.5 text-[11px] text-[#475569]">
                    {BG_PRESETS.map((p) => (
                      <button
                        key={p.hex}
                        type="button"
                        title={p.label}
                        onClick={() => setBgColor(p.hex)}
                        style={{ backgroundColor: p.hex }}
                        className={`w-5 h-5 rounded-md border cursor-pointer transition-transform hover:scale-105 ${bgColor.toLowerCase() === p.hex.toLowerCase() ? 'border-[#1f2937] ring-2 ring-[#1f2937]/25' : 'border-[#cbd5e1]'}`}
                      />
                    ))}
                    <label title="Custom background color" className="w-5 h-5 rounded-md border border-[#cbd5e1] overflow-hidden cursor-pointer flex items-center justify-center bg-white relative">
                      <span className="text-[11px] leading-none text-[#475569] pointer-events-none">+</span>
                      <input type="color" value={bgColor} onChange={(e) => setBgColor(e.target.value)} className="opacity-0 absolute inset-0 w-full h-full cursor-pointer" />
                    </label>
                  </div>
                  <span className="tabular-nums text-[11px] text-[#64748b]">{bgColor}</span>
                  <button
                    type="button"
                    onClick={() => setBgColor(DEFAULT_BG_COLOR)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#d1d5db] bg-[#f8fafc] hover:bg-[#e5e7eb] text-[11px] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Default
                  </button>
                </>
              )}

              {activeTool === 'display' && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowGrid((v) => !v)}
                    title="Toggle floor grid"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] cursor-pointer transition-colors ${showGrid ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                  >
                    <Grid3X3 className="w-3 h-3" /> Grid
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowLabels((v) => !v)}
                    title="Toggle labels"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] cursor-pointer transition-colors ${showLabels ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                  >
                    <Tag className="w-3 h-3" /> Labels
                  </button>
                  {!isQuick && (
                    <button
                      type="button"
                      onClick={() => setShowRuler((v) => !v)}
                      title="Toggle elevation scale ruler"
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] cursor-pointer transition-colors ${showRuler ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                    >
                      <ArrowUpDown className="w-3 h-3" /> Ruler
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setWireframeMode((v) => !v)}
                    title="Toggle wireframe CAD view"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] cursor-pointer transition-colors ${wireframeMode ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                  >
                    <Box className="w-3 h-3" /> Wire
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowShadows((v) => !v)}
                    title={showShadows ? 'Turn shadows off' : 'Turn shadows on'}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] cursor-pointer transition-colors ${showShadows ? 'bg-[#1f2937] text-white border-[#1f2937]' : 'bg-white text-[#475569] border-[#e2e5ea] hover:bg-[#f4f5f7]'}`}
                  >
                    <ShadowIcon className="w-3 h-3" /> {showShadows ? 'Shadow On' : 'Shadow Off'}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetAll}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#d1d5db] bg-[#f8fafc] hover:bg-[#e5e7eb] text-[11px] cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" /> Reset all
                  </button>
                </>
              )}

              {activeTool === 'takeoff' && !isQuick && (
                <>
                  <div className="inline-flex items-center gap-2 flex-wrap text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-[#f8fafc] border border-[#e2e5ea]">Facing <strong>{quantityStats.facingArea.toFixed(1)} m²</strong></span>
                    <span className="px-2 py-0.5 rounded bg-[#f8fafc] border border-[#e2e5ea]">Panels <strong>{quantityStats.panelCount}</strong></span>
                    <span className="px-2 py-0.5 rounded bg-[#f8fafc] border border-[#e2e5ea]">Straps <strong>{quantityStats.totalStrapRunM.toFixed(0)} m</strong></span>
                    <span className="px-2 py-0.5 rounded bg-[#f8fafc] border border-[#e2e5ea]">Infill <strong>{quantityStats.reinfSoilVolM3.toFixed(0)} m³</strong></span>
                    <span className="px-2 py-0.5 rounded bg-[#f8fafc] border border-[#e2e5ea]">Drain <strong>{quantityStats.drainVolM3.toFixed(1)} m³</strong></span>
                    <span className="px-2 py-0.5 rounded bg-[#f8fafc] border border-[#e2e5ea]">Pavement <strong>{quantityStats.pavAreaM2.toFixed(0)} m²</strong></span>
                  </div>
                  <button
                    type="button"
                    onClick={exportTakeoffCsv}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#1f2937] bg-[#1f2937] text-white hover:bg-[#111827] text-[11px] cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
                  </button>
                </>
              )}

              {activeTool === 'export' && (
                <>
                  {[
                    { fmt: 'glb', label: 'GLB (.glb)', desc: 'Colors' },
                    { fmt: 'obj', label: 'OBJ (.obj)', desc: 'CAD mesh' },
                    { fmt: 'stl', label: 'STL (.stl)', desc: 'Solid' },
                  ].map((item) => (
                    <button
                      key={item.fmt}
                      type="button"
                      disabled={Boolean(exportingFmt)}
                      onClick={() => handleDownload3D(item.fmt)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#d1d5db] bg-white hover:bg-[#1f2937] hover:text-white hover:border-[#1f2937] transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      <Box className="w-3.5 h-3.5" />
                      <span>{exportingFmt === item.fmt ? 'Exporting...' : item.label}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleCapturePng}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#d1d5db] bg-white hover:bg-[#1f2937] hover:text-white hover:border-[#1f2937] transition-colors cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Screenshot (.png)</span>
                  </button>
                  {!isQuick && (
                    <button
                      type="button"
                      onClick={exportTakeoffCsv}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#d1d5db] bg-white hover:bg-[#1f2937] hover:text-white hover:border-[#1f2937] transition-colors cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Takeoff (.csv)</span>
                    </button>
                  )}
                </>
              )}

              {activeTool === 'shortcuts' && (
                <div className="inline-flex items-center gap-2 flex-wrap text-[11px] text-[#475569]">
                  <span className="px-2 py-0.5 rounded bg-[#f8fafc] border border-[#e2e5ea]">Space + drag: Pan</span>
                  <span className="px-2 py-0.5 rounded bg-[#f8fafc] border border-[#e2e5ea]">Tap Space / C: Center</span>
                  <span className="px-2 py-0.5 rounded bg-[#f8fafc] border border-[#e2e5ea]">Arrows: Move (+Shift fast)</span>
                  <span className="px-2 py-0.5 rounded bg-[#f8fafc] border border-[#e2e5ea]">Esc: Exit tool / close</span>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  if (activeTool === 'measure') setMeasureMode(false);
                  if (activeTool === 'probe') setProbeMode(false);
                  setActiveTool(null);
                }}
                title="Close tool properties (Esc)"
                className="p-1 rounded-md text-[#64748b] hover:text-[#111827] hover:bg-[#f1f5f9] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Top-Right Compact Camera Preset Dock */}
        <div className="shrink-0 pointer-events-auto p-1 rounded-lg bg-white/92 backdrop-blur-md border border-[#e2e5ea] shadow-xs flex items-center gap-0.5 text-xs">
          {['iso', 'front', 'side', 'top'].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => handlePreset(p)}
              className={`px-2 py-1 rounded-md capitalize cursor-pointer transition-colors ${activePreset === p ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
            >
              {p}
            </button>
          ))}
          <span className="w-px h-4 bg-[#e2e8f0] mx-0.5" />
          <button
            type="button"
            onClick={() => setAutoRotate((v) => !v)}
            title="Auto rotate"
            className={`p-1.5 rounded-md cursor-pointer transition-colors ${autoRotate ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
          >
            {autoRotate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={handleResetAll}
            title="Reset all settings & camera"
            className="p-1.5 rounded-md text-[#475569] hover:bg-[#f1f5f9] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
          {showFullscreenButton && (
            <button
              type="button"
              onClick={() => (onOpenFullscreen ? onOpenFullscreen() : setIsExpanded((v) => !v))}
              title={isExpanded ? 'Exit fullscreen' : 'Fullscreen'}
              className="p-1.5 rounded-md text-[#475569] hover:bg-[#f1f5f9] cursor-pointer"
            >
              {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      {/* Active Space+Drag Pan Mode Hint */}
      {spacePanActive && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#1f2937]/92 text-white text-[11px] shadow-md pointer-events-none z-20">
          Pan mode — drag left, right, up, or down (release Space to recenter if tapped)
        </div>
      )}

      {/* Floating Export Toast */}
      {exportMsg && (
        <div className="absolute top-14 right-3 px-3 py-1.5 rounded-lg bg-[#1f2937] text-white text-xs shadow-md z-30">
          {exportMsg}
        </div>
      )}

      {/* Left-Side 2-Column ALL-TOOLS Icon Rail (compact CAD palette incl. Export) */}
      <div className="grid grid-cols-2 gap-1 absolute left-2.5 top-[3.15rem] max-h-[calc(100%-3.9rem)] w-[4.35rem] p-1.5 rounded-xl bg-white/94 backdrop-blur-md border border-[#e2e5ea] shadow-sm overflow-y-auto z-20">
        {/* Core selection / measurement / cut */}
        <button
          type="button"
          onClick={() => { setMeasureMode(false); setProbeMode(false); setActiveTool(null); }}
          title="Select & inspect element"
          className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${!activeTool && !measureMode && !probeMode ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
        >
          <MousePointer2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => toggleTool('measure')}
          title="Measure 3D distance (click 2 points)"
          className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${activeTool === 'measure' || measureMode ? 'bg-[#7f1d1d] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
        >
          <Ruler className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => toggleTool('probe')}
          title="Elevation & XYZ coordinate probe"
          className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${activeTool === 'probe' || probeMode ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
        >
          <Crosshair className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => toggleTool('slice')}
          title="Section cut / 3-axis slice"
          className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${activeTool === 'slice' ? 'bg-[#1f2937] text-white' : sectionCutPct < 100 ? 'bg-[#e2e8f0] text-[#111827]' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
        >
          <Scissors className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => toggleTool('explode')}
          title="Explode assembly (0–100%)"
          className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${activeTool === 'explode' ? 'bg-[#1f2937] text-white' : explodePct > 0 ? 'bg-[#e2e8f0] text-[#111827]' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
        >
          <Expand className="w-3.5 h-3.5" />
        </button>
        {!isQuick ? (
          <button
            type="button"
            onClick={() => toggleTool('layers')}
            title="Layers visibility & isolate (J1–Jn)"
            className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${activeTool === 'layers' ? 'bg-[#1f2937] text-white' : isolateLayerNo !== null ? 'bg-[#e2e8f0] text-[#111827]' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
          >
            <Layers className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setWireframeMode((v) => !v)}
            title="Wireframe CAD view"
            className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${wireframeMode ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Geometry & appearance (promoted from Display settings) */}
        <span className="col-span-2 w-full h-px bg-[#e2e8f0] my-0.5" />
        {!isQuick && (
          <>
            <button
              type="button"
              onClick={() => toggleTool('length')}
              title="Wall length (4–300 m custom)"
              className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${activeTool === 'length' ? 'bg-[#1f2937] text-white' : wallRunM !== 12 ? 'bg-[#e2e8f0] text-[#111827]' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
            >
              <MoveHorizontal className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => toggleTool('opacity')}
              title="Soil opacity"
              className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${activeTool === 'opacity' ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
            >
              <Droplets className="w-3.5 h-3.5" />
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => toggleTool('background')}
          title="Canvas background color"
          className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${activeTool === 'background' ? 'bg-[#1f2937] text-white' : bgColor.toLowerCase() !== DEFAULT_BG_COLOR.toLowerCase() ? 'bg-[#e2e8f0] text-[#111827]' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
        >
          <Palette className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => toggleTool('display')}
          title="Display toggles (Grid, Labels, Ruler, Wire, Shadow, Reset)"
          className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${activeTool === 'display' ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
        >
          <SlidersHorizontal className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setShowShadows((v) => !v)}
          title={showShadows ? 'Shadows ON — click to turn OFF' : 'Shadows OFF — click to turn ON'}
          className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${showShadows ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
        >
          <ShadowIcon className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setShowLabels((v) => !v)}
          title={showLabels ? 'Labels ON — click to hide' : 'Labels OFF — click to show'}
          className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${showLabels ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
        >
          <Tag className="w-3.5 h-3.5" />
        </button>

        {/* Engineering quick overlays */}
        {!isQuick && (
          <>
            <span className="col-span-2 w-full h-px bg-[#e2e8f0] my-0.5" />
            <button
              type="button"
              onClick={() => setXRayMode((v) => !v)}
              title="X-Ray ghost mode (see internal straps & pipe)"
              className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${xRayMode ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
            >
              <Eye className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setHeatmapMode((v) => !v)}
              title="Utilization heatmap colors"
              className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${heatmapMode ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
            >
              <Activity className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowLoads((v) => !v)}
              title="Traffic & seismic load arrows"
              className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${showLoads ? 'bg-[#9a3412] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowRuler((v) => !v)}
              title="Elevation scale ruler"
              className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${showRuler ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
          </>
        )}

        <span className="col-span-2 w-full h-px bg-[#e2e8f0] my-0.5" />

        {/* View, Takeoff & Help */}
        {!isQuick && (
          <button
            type="button"
            onClick={() => setWireframeMode((v) => !v)}
            title="Wireframe CAD view"
            className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${wireframeMode ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
          >
            <Grid3X3 className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => toggleTool('camera')}
          title="Viewpoints & Viewport Controls"
          className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${activeTool === 'camera' ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
        >
          <Aperture className="w-3.5 h-3.5" />
        </button>
        {!isQuick && (
          <button
            type="button"
            onClick={() => toggleTool('takeoff')}
            title="Live quantity takeoff & CSV"
            className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${activeTool === 'takeoff' ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
          >
            <Calculator className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => toggleTool('shortcuts')}
          title="Keyboard shortcuts"
          className={`w-7 h-7 flex items-center justify-center rounded-lg cursor-pointer transition-colors ${activeTool === 'shortcuts' ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}
        >
          <Keyboard className="w-3.5 h-3.5" />
        </button>

        <span className="col-span-2 w-full h-px bg-[#e2e8f0] my-0.5" />

        {/* Quick zoom, center & reset */}
        <button
          type="button"
          onClick={() => zoomStep(0.8)}
          title="Zoom in (+)"
          className="w-7 h-7 flex items-center justify-center rounded-lg text-[#475569] hover:bg-[#f1f5f9] cursor-pointer transition-colors"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => zoomStep(1.25)}
          title="Zoom out (−)"
          className="w-7 h-7 flex items-center justify-center rounded-lg text-[#475569] hover:bg-[#f1f5f9] cursor-pointer transition-colors"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={centerModel}
          title="Center model (Space / C)"
          className="w-7 h-7 flex items-center justify-center rounded-lg text-[#475569] hover:bg-[#f1f5f9] cursor-pointer transition-colors"
        >
          <Focus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleResetAll}
          title="Reset all settings & camera"
          className="w-7 h-7 flex items-center justify-center rounded-lg text-[#475569] hover:bg-[#f1f5f9] cursor-pointer transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        {/* Export full-width button at bottom of 2-column tools rail */}
        <span className="col-span-2 w-full h-px bg-[#e2e8f0] my-0.5" />
        <button
          type="button"
          disabled={Boolean(exportingFmt)}
          onClick={() => toggleTool('export')}
          title="Export 3D model (GLB, OBJ, STL, PNG, CSV)"
          className={`col-span-2 w-full h-7 flex items-center justify-center gap-1 rounded-lg cursor-pointer transition-colors disabled:opacity-50 ${activeTool === 'export' ? 'bg-[#1f2937] text-white' : 'bg-[#f1f5f9] text-[#111827] hover:bg-[#1f2937] hover:text-white'}`}
        >
          <Download className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Floating Clicked Element Inspector (clears 2-col left rail & top bar) */}
      {selectedInfo && (
        <div className="absolute top-14 left-[5.5rem] w-64 rounded-xl bg-white/95 backdrop-blur-md border border-[#e2e5ea] shadow-md p-3 text-xs space-y-2 z-20">
          <div className="flex items-start justify-between gap-2">
            <div className="text-[#111827] leading-snug">{selectedInfo.title}</div>
            <button type="button" onClick={() => setSelectedInfo(null)} className="text-[#94a3b8] hover:text-[#334155] cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1 border-t border-[#f1f5f9] pt-2">
            {(selectedInfo.meta || []).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-2">
                <span className="text-[#64748b]">{k}</span>
                <span className="text-[#1f2937]">{v}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom-Left Subtle Legend (shifted cleanly right of 2-col left icon rail) */}
      {!isQuick && (
        <div className="hidden lg:flex items-center gap-3 absolute bottom-3 left-[5.5rem] px-3 py-1.5 rounded-lg bg-white/92 backdrop-blur-md border border-[#e2e5ea] shadow-xs text-[11px] text-[#475569] z-10">
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-1.5 rounded-xs bg-[#2c5282]" /> Normal</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-1.5 rounded-xs bg-[#9a6b24]" /> Below 70%</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-1.5 rounded-xs bg-[#374151]" /> Locked</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-1.5 rounded-xs bg-[#8b2c2c]" /> Fail</span>
        </div>
      )}

      {/* Bottom-Center Floating Layer Visibility Pill (crisp icons + labels) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 p-1 rounded-xl bg-white/92 backdrop-blur-md border border-[#e2e5ea] shadow-sm flex items-center gap-0.5 text-xs max-w-[72%] sm:max-w-none z-10">
        {isQuick ? (
          <>
            <button type="button" onClick={() => setShowLabels((v) => !v)} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${showLabels ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}>
              <Tag className="w-3.5 h-3.5" /><span>Labels</span>
            </button>
            <button type="button" onClick={() => setShowGrid((v) => !v)} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${showGrid ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}>
              <Grid3X3 className="w-3.5 h-3.5" /><span>Grid</span>
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setShowSoil((v) => !v)} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${showSoil ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}>
              <Layers className="w-3.5 h-3.5" /><span className="hidden md:inline">Soil</span>
            </button>
            <button type="button" onClick={() => setShowWater((v) => !v)} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${showWater ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}>
              <Droplets className="w-3.5 h-3.5" /><span className="hidden md:inline">Water</span>
            </button>
            <button type="button" onClick={() => setShowFailurePlane((v) => !v)} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${showFailurePlane ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}>
              <Triangle className="w-3.5 h-3.5" /><span className="hidden md:inline">Wedge</span>
            </button>
            <button type="button" onClick={() => setShowPavement((v) => !v)} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${showPavement ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}>
              <SquareStack className="w-3.5 h-3.5" /><span className="hidden md:inline">Pavement</span>
            </button>
            <button type="button" onClick={() => setShowLabels((v) => !v)} className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${showLabels ? 'bg-[#1f2937] text-white' : 'text-[#475569] hover:bg-[#f1f5f9]'}`}>
              <Tag className="w-3.5 h-3.5" /><span className="hidden md:inline">Labels</span>
            </button>
          </>
        )}
      </div>

      {/* Bottom-Right Interactive 3D Pan Joystick */}
      <PanJoystick onPan={panScreen} onCenter={centerModel} />
    </div>
  );
}
