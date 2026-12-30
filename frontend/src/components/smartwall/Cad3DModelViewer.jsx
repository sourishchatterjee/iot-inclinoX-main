import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  Camera,
  Download,
  Eye,
  EyeOff,
  Focus,
  Grid3X3,
  Layers,
  Maximize2,
  Minimize2,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
  Box,
  Compass,
  Info,
} from 'lucide-react';

function hexToThreeColor(hex, fallback = '#64748b') {
  try {
    return new THREE.Color(hex || fallback);
  } catch {
    return new THREE.Color(fallback);
  }
}

function getCategoryDepthZ(cat, panelDepth, strapLength) {
  switch (cat) {
    case 'PANEL':
      return { depth: panelDepth, offsetZ: 0 };
    case 'COPING':
      return { depth: Math.max(0.45, panelDepth * 2.4), offsetZ: -Math.max(0.14, panelDepth * 0.65) };
    case 'FOUNDATION':
      return { depth: Math.max(0.6, panelDepth * 3.1), offsetZ: -Math.max(0.22, panelDepth) };
    case 'CULVERT':
      return { depth: Math.max(4.0, strapLength * 0.9), offsetZ: -Math.max(4.0, strapLength * 0.9) + panelDepth };
    case 'CONCRETE':
      return { depth: Math.max(0.35, panelDepth * 1.6), offsetZ: -Math.max(0.1, panelDepth * 0.4) };
    default:
      return { depth: panelDepth, offsetZ: 0 };
  }
}

export default function Cad3DModelViewer({ model, heightClass = 'h-[calc(100vh-152px)] min-h-[600px]' }) {
  const mountRef = useRef(null);
  const sceneRef = useRef(null);
  const cameraRef = useRef(null);
  const rendererRef = useRef(null);
  const controlsRef = useRef(null);
  const cadGroupRef = useRef(null);
  const gridRef = useRef(null);
  const boxCenterRef = useRef(new THREE.Vector3());
  const boxSizeRef = useRef(new THREE.Vector3(100, 15, 20));
  const clipPlaneRef = useRef(new THREE.Plane(new THREE.Vector3(-1, 0, 0), 99999));

  const layers = useMemo(() => (Array.isArray(model?.layers) ? model.layers : []), [model]);
  const geom = useMemo(() => model?.parsedGeometry || {}, [model]);

  const [projectionMode, setProjectionMode] = useState(
    model?.projectionMode || geom?.projectionMode || 'ELEVATION_WALL'
  );
  const [hiddenLayerNames, setHiddenLayerNames] = useState(() => {
    const s = new Set();
    layers.forEach((l) => {
      if (l.visibleByDefault === false) s.add(l.name);
    });
    return s;
  });

  // Reset defaults when active model changes
  useEffect(() => {
    setProjectionMode(model?.projectionMode || geom?.projectionMode || 'ELEVATION_WALL');
    const s = new Set();
    layers.forEach((l) => {
      if (l.visibleByDefault === false) s.add(l.name);
    });
    setHiddenLayerNames(s);
    setSelectedEntity(null);
  }, [model?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const [panelDepthM, setPanelDepthM] = useState(0.18);
  const [strapLengthM, setStrapLengthM] = useState(6.0);
  const [showWireframe, setShowWireframe] = useState(false);
  const [showEdges, setShowEdges] = useState(true);
  const [showBackfill, setShowBackfill] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [layerDrawerOpen, setLayerDrawerOpen] = useState(true);
  const [controlsDrawerOpen, setControlsDrawerOpen] = useState(false);
  const [clipEnabled, setClipEnabled] = useState(false);
  const [clipRatio, setClipRatio] = useState(0.5);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedEntity, setSelectedEntity] = useState(null);

  const visibleLayerIndexSet = useMemo(() => {
    const set = new Set();
    layers.forEach((l, idx) => {
      if (!hiddenLayerNames.has(l.name)) set.add(idx);
    });
    return set;
  }, [layers, hiddenLayerNames]);

  const toggleLayerVisibility = (name) => {
    setHiddenLayerNames((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  const setAllLayersVisible = (visible) => {
    if (visible) setHiddenLayerNames(new Set());
    else setHiddenLayerNames(new Set(layers.map((l) => l.name)));
  };

  const setStructuralOnly = () => {
    const next = new Set();
    layers.forEach((l) => {
      if (!l.isStructural) next.add(l.name);
    });
    setHiddenLayerNames(next);
  };

  const applyCameraPreset = (preset = 'iso') => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const c = boxCenterRef.current;
    const s = boxSizeRef.current;
    const maxDim = Math.max(s.x, s.y, s.z, 12);
    const dist = Math.max(18, maxDim * 0.95);

    if (preset === 'front') {
      camera.position.set(c.x, c.y + maxDim * 0.04, c.z + dist * 0.85);
    } else if (preset === 'side') {
      camera.position.set(c.x + dist * 0.85, c.y + maxDim * 0.12, c.z);
    } else if (preset === 'top') {
      camera.position.set(c.x, c.y + dist * 0.95, c.z + 0.01);
    } else {
      camera.position.set(c.x + maxDim * 0.35, c.y + maxDim * 0.28, c.z + dist * 0.65);
    }
    controls.target.copy(c);
    controls.update();
  };

  // Initialize Three.js WebGL context once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f1f5f9');
    scene.fog = new THREE.Fog('#f1f5f9', 350, 1400);
    sceneRef.current = scene;

    const width = container.clientWidth || 900;
    const height = container.clientHeight || 580;

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.2, 4000);
    camera.position.set(60, 28, 90);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    rendererRef.current = renderer;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxDistance = 2000;
    controls.minDistance = 2;
    controlsRef.current = controls;

    // CAD Lighting Studio
    const hemiLight = new THREE.HemisphereLight('#ffffff', '#cbd5e1', 0.9);
    hemiLight.position.set(0, 120, 0);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#fffbeb', 1.15);
    keyLight.position.set(90, 140, 120);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight('#e0f2fe', 0.55);
    fillLight.position.set(-110, 60, -90);
    scene.add(fillLight);

    const grid = new THREE.GridHelper(600, 60, '#94a3b8', '#cbd5e1');
    grid.position.y = -0.02;
    scene.add(grid);
    gridRef.current = grid;

    const cadGroup = new THREE.Group();
    cadGroup.name = 'SmartWallCadAssembly';
    scene.add(cadGroup);
    cadGroupRef.current = cadGroup;

    // Click Raycaster for Entity Inspection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(cadGroup.children, true);
      const match = hits.find((h) => h.object?.userData?.cadMeta);
      if (match) {
        setSelectedEntity(match.object.userData.cadMeta);
      } else {
        setSelectedEntity(null);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const ro = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 900;
      const h = container.clientHeight || 580;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    ro.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      renderer.dispose();
    };
  }, []);

  useEffect(() => {
    if (gridRef.current) gridRef.current.visible = showGrid;
  }, [showGrid]);

  // Rebuild 3D CAD geometry whenever model, visible layers, mode, or extrusion sliders change
  useEffect(() => {
    const group = cadGroupRef.current;
    if (!group || !model) return;

    // Dispose previous meshes/geometries cleanly
    while (group.children.length > 0) {
      const child = group.children.pop();
      if (child.geometry) child.geometry.dispose();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else if (child.material) child.material.dispose();
    }

    const activeClip = clipEnabled ? [clipPlaneRef.current] : [];
    const extrusions = Array.isArray(geom.extrusions) ? geom.extrusions : [];
    const reinforcements = Array.isArray(geom.reinforcements) ? geom.reinforcements : [];
    const polylines = Array.isArray(geom.polylines) ? geom.polylines : [];
    const circles = Array.isArray(geom.circles) ? geom.circles : [];
    const faces = Array.isArray(geom.faces) ? geom.faces : [];

    const edgeMaterial = new THREE.LineBasicMaterial({
      color: '#1e293b',
      transparent: true,
      opacity: 0.35,
      clippingPlanes: activeClip,
    });

    // Material cache by color+category so WebGL draw calls stay minimal
    const matCache = new Map();
    const getMeshMat = (colorHex, cat, opacity = 1) => {
      const key = `${colorHex}_${cat}_${showWireframe}_${opacity}`;
      if (!matCache.has(key)) {
        const isGlass = cat === 'CULVERT';
        const isCoping = cat === 'COPING';
        const isFoundation = cat === 'FOUNDATION';
        const baseColor = isCoping
          ? '#cbd5e1'
          : isFoundation
            ? '#64748b'
            : cat === 'PANEL'
              ? '#94a3b8'
              : (colorHex || '#94a3b8');
        matCache.set(
          key,
          new THREE.MeshStandardMaterial({
            color: hexToThreeColor(baseColor),
            roughness: isCoping ? 0.55 : isFoundation ? 0.85 : 0.7,
            metalness: isGlass ? 0.15 : 0.08,
            wireframe: showWireframe,
            transparent: opacity < 1,
            opacity,
            side: THREE.DoubleSide,
            clippingPlanes: activeClip,
          })
        );
      }
      return matCache.get(key);
    };

    const edgeSegmentsPositions = [];
    const appendEdges = (geomObj, worldMatrix) => {
      if (!showEdges) return;
      const eg = new THREE.EdgesGeometry(geomObj, 28);
      const posAttr = eg.getAttribute('position');
      if (posAttr) {
        const v = new THREE.Vector3();
        for (let i = 0; i < posAttr.count; i++) {
          v.fromBufferAttribute(posAttr, i).applyMatrix4(worldMatrix);
          edgeSegmentsPositions.push(v.x, v.y, v.z);
        }
      }
      eg.dispose();
    };

    // Track structural wall envelope for optional compacted earth backfill mesh
    let minWallX = Infinity;
    let maxWallX = -Infinity;
    let minWallY = Infinity;
    let maxWallY = -Infinity;

    // 1. Extrude closed structural polygons (Panels, Coping, BOL, Culverts, Concrete, or Plan shapes)
    for (let idx = 0; idx < extrusions.length; idx++) {
      const ex = extrusions[idx];
      if (!visibleLayerIndexSet.has(ex.l)) continue;
      if (!Array.isArray(ex.pts) || ex.pts.length < 3) continue;

      const shape = new THREE.Shape();
      ex.pts.forEach(([x, y], i) => {
        if (i === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      });
      shape.closePath();

      const cat = ex.cat || 'STRUCTURE';
      const { depth, offsetZ } = projectionMode === 'ELEVATION_WALL'
        ? getCategoryDepthZ(cat, panelDepthM, strapLengthM)
        : { depth: ex.h > 0.01 ? ex.h : 0.35, offsetZ: ex.z || 0 };

      let extGeo;
      try {
        extGeo = new THREE.ExtrudeGeometry(shape, {
          depth,
          bevelEnabled: cat === 'PANEL' && !showWireframe,
          bevelThickness: cat === 'PANEL' ? 0.012 : 0,
          bevelSize: cat === 'PANEL' ? 0.012 : 0,
          bevelSegments: 1,
          curveSegments: 4,
        });
      } catch {
        continue;
      }

      if (projectionMode === 'PLAN_3D') {
        extGeo.rotateX(-Math.PI / 2);
      }

      const mesh = new THREE.Mesh(extGeo, getMeshMat(ex.c, cat, 1));
      if (projectionMode === 'ELEVATION_WALL') {
        mesh.position.set(0, 0, offsetZ);
      } else {
        mesh.position.set(0, offsetZ, 0);
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.updateMatrixWorld();

      const layerObj = layers[ex.l];
      const b = new THREE.Box3().setFromObject(mesh);
      mesh.userData.cadMeta = {
        type: cat,
        layer: layerObj?.name || '0',
        widthM: Number((b.max.x - b.min.x).toFixed(3)),
        heightM: Number((b.max.y - b.min.y).toFixed(3)),
        depthM: Number((b.max.z - b.min.z).toFixed(3)),
        elevationM: Number((b.min.y + (model?.bounds?.origin?.y || 0)).toFixed(3)),
      };
      group.add(mesh);

      if (showEdges && idx < 2000) {
        appendEdges(extGeo, mesh.matrixWorld);
      }

      if (['PANEL', 'COPING', 'FOUNDATION'].includes(cat)) {
        minWallX = Math.min(minWallX, b.min.x);
        maxWallX = Math.max(maxWallX, b.max.x);
        minWallY = Math.min(minWallY, b.min.y);
        maxWallY = Math.max(maxWallY, b.max.y);
      }
    }

    if (edgeSegmentsPositions.length > 0) {
      const edgeGeo = new THREE.BufferGeometry();
      edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(edgeSegmentsPositions, 3));
      const edgeLines = new THREE.LineSegments(edgeGeo, edgeMaterial);
      group.add(edgeLines);
    }

    // 2. Polymeric Straps / Geogrid Reinforcement via high-performance InstancedMesh
    const visibleStraps = reinforcements.filter((r) => visibleLayerIndexSet.has(r.l));
    if (visibleStraps.length > 0) {
      if (projectionMode === 'ELEVATION_WALL') {
        const strapGeo = new THREE.BoxGeometry(0.1, 0.035, strapLengthM);
        const strapMat = new THREE.MeshStandardMaterial({
          color: '#0284c7',
          roughness: 0.45,
          metalness: 0.25,
          wireframe: showWireframe,
          clippingPlanes: activeClip,
        });
        const inst = new THREE.InstancedMesh(strapGeo, strapMat, visibleStraps.length);
        const dummy = new THREE.Object3D();
        visibleStraps.forEach((r, i) => {
          const cx = (r.x1 + r.x2) * 0.5;
          const cy = (r.y1 + r.y2) * 0.5;
          const sx = Math.max(0.08, Math.abs(r.x2 - r.x1));
          dummy.position.set(cx, cy, -strapLengthM * 0.5);
          dummy.scale.set(sx / 0.1, 1, 1);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.userData.cadMeta = {
          type: 'REINFORCEMENT',
          layer: layers[visibleStraps[0]?.l]?.name || 'REINFORCE',
          count: visibleStraps.length,
          strapLengthM,
        };
        group.add(inst);
      } else {
        const pts = [];
        visibleStraps.forEach((r) => {
          pts.push(r.x1, r.z, -r.y1, r.x2, r.z, -r.y2);
        });
        const rGeo = new THREE.BufferGeometry();
        rGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
        group.add(new THREE.LineSegments(rGeo, new THREE.LineBasicMaterial({ color: '#0284c7', clippingPlanes: activeClip })));
      }
    }

    // 3. Retained Backfill Soil Volume in Elevation Wall Mode (generated along Wall Envelope / T.O.W.)
    if (showBackfill && projectionMode === 'ELEVATION_WALL' && Number.isFinite(minWallX) && maxWallX > minWallX) {
      const towPolyline = polylines.find((pl) => {
        const lName = layers[pl.l]?.name?.toLowerCase() || '';
        return visibleLayerIndexSet.has(pl.l) && /t\.o\.w|tow/.test(lName) && pl.pts?.length >= 2;
      });
      const bolPolyline = polylines.find((pl) => {
        const lName = layers[pl.l]?.name?.toLowerCase() || '';
        return visibleLayerIndexSet.has(pl.l) && /^bol\b/.test(lName) && pl.pts?.length >= 2;
      });

      const fillShape = new THREE.Shape();
      if (towPolyline) {
        const topPts = [...towPolyline.pts].sort((a, b) => a[0] - b[0]);
        const baseRight = bolPolyline ? Math.min(...bolPolyline.pts.map((p) => p[1])) : Math.max(0, minWallY);
        const baseLeft = baseRight;
        fillShape.moveTo(topPts[0][0], baseLeft);
        topPts.forEach(([x, y]) => fillShape.lineTo(x, y));
        fillShape.lineTo(topPts[topPts.length - 1][0], baseRight);
        fillShape.closePath();
      } else {
        fillShape.moveTo(minWallX, minWallY);
        fillShape.lineTo(minWallX, maxWallY);
        fillShape.lineTo(maxWallX, maxWallY);
        fillShape.lineTo(maxWallX, minWallY);
        fillShape.closePath();
      }

      try {
        const fillDepth = Math.max(3.5, strapLengthM * 0.92);
        const fillGeo = new THREE.ExtrudeGeometry(fillShape, { depth: fillDepth, bevelEnabled: false });
        const fillMat = new THREE.MeshStandardMaterial({
          color: '#d6c3a5',
          roughness: 0.95,
          metalness: 0.0,
          transparent: true,
          opacity: 0.32,
          side: THREE.DoubleSide,
          depthWrite: false,
          clippingPlanes: activeClip,
        });
        const fillMesh = new THREE.Mesh(fillGeo, fillMat);
        fillMesh.position.set(0, 0, -fillDepth - 0.02);
        fillMesh.receiveShadow = true;
        fillMesh.userData.cadMeta = {
          type: 'BACKFILL_PRISM',
          layer: 'Compacted Select Fill (Derived from CAD Envelope)',
          widthM: Number((maxWallX - minWallX).toFixed(2)),
          heightM: Number((maxWallY - minWallY).toFixed(2)),
          depthM: Number(fillDepth.toFixed(2)),
        };
        group.add(fillMesh);
      } catch {
        // Ignore degenerate backfill polygon
      }
    }

    // 4. Open CAD Polylines, Ground/Roadway Profiles, Center Lines & Circles
    const groupedLines = new Map();
    const addSeg = (color, p1, p2) => {
      if (!groupedLines.has(color)) groupedLines.set(color, []);
      groupedLines.get(color).push(p1[0], p1[1], p1[2], p2[0], p2[1], p2[2]);
    };

    for (const pl of polylines) {
      if (!visibleLayerIndexSet.has(pl.l)) continue;
      if (!Array.isArray(pl.pts) || pl.pts.length < 2) continue;
      const color = pl.c || '#334155';
      const mapped = pl.pts.map(([x, y, z]) =>
        projectionMode === 'ELEVATION_WALL'
          ? [x, y, (z || 0) + panelDepthM + 0.03]
          : [x, z || 0, -y]
      );
      for (let i = 0; i < mapped.length - 1; i++) {
        addSeg(color, mapped[i], mapped[i + 1]);
      }
      if (pl.closed && mapped.length > 2) {
        addSeg(color, mapped[mapped.length - 1], mapped[0]);
      }
    }

    for (const ci of circles) {
      if (!visibleLayerIndexSet.has(ci.l)) continue;
      const segs = 28;
      const span = (ci.a2 - ci.a1) || Math.PI * 2;
      const color = ci.c || '#334155';
      let prev = null;
      for (let s = 0; s <= segs; s++) {
        const ang = ci.a1 + (span * s) / segs;
        const x = ci.cx + Math.cos(ang) * ci.r;
        const y = ci.cy + Math.sin(ang) * ci.r;
        const pt = projectionMode === 'ELEVATION_WALL'
          ? [x, y, (ci.cz || 0) + panelDepthM + 0.03]
          : [x, ci.cz || 0, -y];
        if (prev) addSeg(color, prev, pt);
        prev = pt;
      }
    }

    for (const [color, coords] of groupedLines.entries()) {
      if (!coords.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(coords, 3));
      const lineMat = new THREE.LineBasicMaterial({ color, clippingPlanes: activeClip });
      group.add(new THREE.LineSegments(geo, lineMat));
    }

    // 5. Native 3DFACE / SOLID primitives
    if (faces.length > 0) {
      const facePos = [];
      for (const fc of faces) {
        if (!visibleLayerIndexSet.has(fc.l) || !fc.pts || fc.pts.length < 3) continue;
        const mapPt = ([x, y, z]) =>
          projectionMode === 'ELEVATION_WALL' ? [x, y, z] : [x, z, -y];
        const a = mapPt(fc.pts[0]);
        const b = mapPt(fc.pts[1]);
        const c = mapPt(fc.pts[2]);
        facePos.push(...a, ...b, ...c);
        if (fc.pts.length === 4) {
          const d = mapPt(fc.pts[3]);
          facePos.push(...a, ...c, ...d);
        }
      }
      if (facePos.length > 0) {
        const fGeo = new THREE.BufferGeometry();
        fGeo.setAttribute('position', new THREE.Float32BufferAttribute(facePos, 3));
        fGeo.computeVertexNormals();
        group.add(new THREE.Mesh(fGeo, getMeshMat('#64748b', 'STRUCTURE', 1)));
      }
    }

    // Compute world bounds of the built 3D assembly
    const box = new THREE.Box3().setFromObject(group);
    if (!box.isEmpty()) {
      const center = new THREE.Vector3();
      const size = new THREE.Vector3();
      box.getCenter(center);
      box.getSize(size);
      boxCenterRef.current.copy(center);
      boxSizeRef.current.copy(size);

      // Update section clip plane along X
      clipPlaneRef.current.constant = box.min.x + size.x * clipRatio;
      if (gridRef.current) {
        gridRef.current.position.set(center.x, Math.min(0, box.min.y - 0.05), center.z);
        const span = Math.max(80, Math.ceil(Math.max(size.x, size.z) * 1.4));
        gridRef.current.scale.setScalar(span / 600);
      }
    }
  }, [
    model,
    geom,
    layers,
    visibleLayerIndexSet,
    projectionMode,
    panelDepthM,
    strapLengthM,
    showWireframe,
    showEdges,
    showBackfill,
    clipEnabled,
    clipRatio,
  ]);

  // Frame camera smoothly once when a new model loads
  useEffect(() => {
    if (!model?.id) return;
    const t = setTimeout(() => applyCameraPreset('iso'), 60);
    return () => clearTimeout(t);
  }, [model?.id, projectionMode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Update clip plane constant dynamically
  useEffect(() => {
    const group = cadGroupRef.current;
    if (!group) return;
    const box = new THREE.Box3().setFromObject(group);
    if (!box.isEmpty()) {
      const size = new THREE.Vector3();
      box.getSize(size);
      clipPlaneRef.current.constant = box.min.x + size.x * clipRatio;
    }
  }, [clipRatio, clipEnabled]);

  const handleExportGlb = () => {
    const group = cadGroupRef.current;
    if (!group) return;
    const exporter = new GLTFExporter();
    exporter.parse(
      group,
      (result) => {
        const blob = new Blob([result], { type: 'model/gltf-binary' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${model?.name || 'smartwall_cad'}_3d.glb`;
        a.click();
        URL.revokeObjectURL(url);
      },
      (err) => {
        console.error('[CAD GLB Export Error]', err);
      },
      { binary: true }
    );
  };

  const handleSnapshot = () => {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const url = renderer.domElement.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `${model?.name || 'smartwall_cad'}_view.png`;
    a.click();
  };

  const handleZoom = (factor) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;
    const dir = new THREE.Vector3().subVectors(camera.position, controls.target);
    dir.multiplyScalar(factor);
    camera.position.copy(controls.target).add(dir);
    controls.update();
  };

  return (
    <div
      className={`relative border border-slate-200 bg-slate-100 overflow-hidden select-none ${
        isFullscreen ? 'fixed inset-0 z-50 rounded-none' : `rounded-lg ${heightClass}`
      }`}
    >
      {/* Top Left CAD Info Pill */}
      <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1.5">
        <div className="px-2.5 py-1.5 rounded-lg bg-white/95 backdrop-blur-sm border border-slate-200 shadow-xs text-[11px] flex items-center gap-2">
          <Box className="w-3.5 h-3.5 text-blue-600" />
          <span className="font-semibold text-slate-800">{model?.originalFileName || model?.name}</span>
          <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold text-[10px]">
            {model?.fileFormat || 'DWG'}
          </span>
        </div>

        {/* Projection Mode Switch */}
        <div className="inline-flex rounded-lg bg-white/95 backdrop-blur-sm border border-slate-200 shadow-xs p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setProjectionMode('ELEVATION_WALL')}
            className={`px-2 py-1 rounded-md cursor-pointer transition-colors ${
              projectionMode === 'ELEVATION_WALL'
                ? 'bg-[#1f2937] text-white font-semibold'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            3D Wall Extrusion
          </button>
          <button
            type="button"
            onClick={() => setProjectionMode('PLAN_3D')}
            className={`px-2 py-1 rounded-md cursor-pointer transition-colors ${
              projectionMode === 'PLAN_3D'
                ? 'bg-[#1f2937] text-white font-semibold'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            CAD Plan / Z-Up
          </button>
        </div>
      </div>

      {/* Top Right Camera Presets & Export */}
      <div className="absolute top-3 right-3 z-20 flex flex-wrap items-center gap-1 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-lg p-1 shadow-xs text-[11px]">
        {[
          ['iso', 'Iso'],
          ['front', 'Front'],
          ['side', 'Section'],
          ['top', 'Top'],
        ].map(([k, lbl]) => (
          <button
            key={k}
            type="button"
            onClick={() => applyCameraPreset(k)}
            className="px-2 py-1 rounded hover:bg-slate-100 text-slate-700 font-medium cursor-pointer"
          >
            {lbl}
          </button>
        ))}
        <div className="w-px h-4 bg-slate-200 mx-0.5" />
        <button
          type="button"
          onClick={() => handleZoom(0.75)}
          title="Zoom In"
          className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleZoom(1.3)}
          title="Zoom Out"
          className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => applyCameraPreset('iso')}
          title="Reset Fit"
          className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
        >
          <Focus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleSnapshot}
          title="Download PNG"
          className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
        >
          <Camera className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleExportGlb}
          title="Download 3D GLB Model"
          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#1f2937] text-white hover:bg-[#111827] cursor-pointer"
        >
          <Download className="w-3 h-3" />
          <span>GLB</span>
        </button>
        <button
          type="button"
          onClick={() => setIsFullscreen((v) => !v)}
          title="Fullscreen"
          className="p-1.5 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
        >
          {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
        </button>
      </div>

      {/* Left Vertical CAD Tool Dock */}
      <div className="absolute left-3 top-14 z-20 flex flex-col gap-1 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-xl p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setLayerDrawerOpen((v) => !v)}
          title="CAD Layers"
          className={`p-2 rounded-lg cursor-pointer ${layerDrawerOpen ? 'bg-[#1f2937] text-white' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          <Layers className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setControlsDrawerOpen((v) => !v)}
          title="3D Extrusion Parameters"
          className={`p-2 rounded-lg cursor-pointer ${controlsDrawerOpen ? 'bg-[#1f2937] text-white' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setShowBackfill((v) => !v)}
          title="Toggle Retained Soil Volume"
          className={`p-2 rounded-lg cursor-pointer ${showBackfill ? 'bg-amber-100 text-amber-800' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          <Compass className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setClipEnabled((v) => !v)}
          title="Section Cut Plane"
          className={`p-2 rounded-lg cursor-pointer ${clipEnabled ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          <Scissors className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setShowWireframe((v) => !v)}
          title="Wireframe Mode"
          className={`p-2 rounded-lg cursor-pointer ${showWireframe ? 'bg-blue-600 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          <RotateCcw className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setShowGrid((v) => !v)}
          title="Toggle Reference Grid"
          className={`p-2 rounded-lg cursor-pointer ${showGrid ? 'bg-slate-800 text-white' : 'text-slate-700 hover:bg-slate-100'}`}
        >
          <Grid3X3 className="w-4 h-4" />
        </button>
      </div>

      {/* Collapsible CAD Layer Manager Panel */}
      {layerDrawerOpen && (
        <div className="absolute left-16 top-14 z-20 w-64 max-h-[440px] flex flex-col rounded-xl bg-white/95 backdrop-blur-sm border border-slate-200 shadow-md overflow-hidden">
          <div className="px-3 py-2 border-b border-slate-100 flex items-center justify-between bg-slate-50/80">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
              CAD Layers ({layers.length})
            </span>
            <div className="flex items-center gap-1 text-[10px]">
              <button
                type="button"
                onClick={setStructuralOnly}
                className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 hover:bg-blue-100 cursor-pointer"
              >
                Wall Only
              </button>
              <button
                type="button"
                onClick={() => setAllLayersVisible(true)}
                className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                All
              </button>
            </div>
          </div>
          <div className="overflow-y-auto divide-y divide-slate-100 p-1.5 space-y-0.5 text-[11px]">
            {layers.map((l) => {
              const visible = !hiddenLayerNames.has(l.name);
              return (
                <button
                  key={l.name}
                  type="button"
                  onClick={() => toggleLayerVisibility(l.name)}
                  className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-left transition-colors cursor-pointer ${
                    visible ? 'bg-white hover:bg-slate-50 text-slate-800' : 'bg-slate-50/60 text-slate-400'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10"
                      style={{ backgroundColor: l.color || '#64748b', opacity: visible ? 1 : 0.35 }}
                    />
                    <span className="truncate font-medium">{l.name}</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    <span className="text-[10px] font-mono text-slate-400">{l.entityCount}</span>
                    {visible ? <Eye className="w-3.5 h-3.5 text-blue-600" /> : <EyeOff className="w-3.5 h-3.5 text-slate-400" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Extrusion Controls Popover */}
      {controlsDrawerOpen && (
        <div className="absolute right-3 top-14 z-20 w-64 rounded-xl bg-white/95 backdrop-blur-sm border border-slate-200 shadow-md p-3 space-y-3 text-xs">
          <div className="font-bold text-slate-800 text-[11px] uppercase tracking-wider">
            3D Extrusion Settings
          </div>
          <div>
            <div className="flex justify-between text-[11px] text-slate-600 mb-1">
              <span>Panel Thickness</span>
              <span className="font-mono">{panelDepthM.toFixed(2)} m</span>
            </div>
            <input
              type="range"
              min="0.10"
              max="0.50"
              step="0.02"
              value={panelDepthM}
              onChange={(e) => setPanelDepthM(parseFloat(e.target.value))}
              className="w-full accent-blue-600"
            />
          </div>
          <div>
            <div className="flex justify-between text-[11px] text-slate-600 mb-1">
              <span>Strap Embedment Depth</span>
              <span className="font-mono">{strapLengthM.toFixed(1)} m</span>
            </div>
            <input
              type="range"
              min="2.0"
              max="14.0"
              step="0.5"
              value={strapLengthM}
              onChange={(e) => setStrapLengthM(parseFloat(e.target.value))}
              className="w-full accent-blue-600"
            />
          </div>
          <label className="flex items-center justify-between text-[11px] text-slate-700 cursor-pointer">
            <span>Crisp CAD Edge Lines</span>
            <input type="checkbox" checked={showEdges} onChange={(e) => setShowEdges(e.target.checked)} />
          </label>
          <label className="flex items-center justify-between text-[11px] text-slate-700 cursor-pointer">
            <span>Show Backfill Envelope</span>
            <input type="checkbox" checked={showBackfill} onChange={(e) => setShowBackfill(e.target.checked)} />
          </label>
        </div>
      )}

      {/* Section Cut Slider (Bottom Center) */}
      {clipEnabled && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-3 px-3.5 py-2 rounded-xl bg-white/95 backdrop-blur-sm border border-slate-200 shadow-md text-xs">
          <Scissors className="w-3.5 h-3.5 text-blue-600" />
          <span className="text-[11px] font-medium text-slate-700">Section Cut</span>
          <input
            type="range"
            min="0.02"
            max="0.98"
            step="0.01"
            value={clipRatio}
            onChange={(e) => setClipRatio(parseFloat(e.target.value))}
            className="w-44 accent-blue-600"
          />
          <span className="text-[11px] font-mono text-slate-600">{Math.round(clipRatio * 100)}%</span>
        </div>
      )}

      {/* Clicked CAD Entity Inspector Card */}
      {selectedEntity && (
        <div className="absolute bottom-3 right-3 z-20 w-64 rounded-xl bg-white/95 backdrop-blur-sm border border-slate-200 shadow-md p-3 text-xs space-y-1">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 font-bold text-slate-900">
              <Info className="w-3.5 h-3.5 text-blue-600" />
              {selectedEntity.type}
            </span>
            <button
              type="button"
              onClick={() => setSelectedEntity(null)}
              className="text-[10px] text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="text-[11px] text-slate-600">
            Layer: <span className="font-semibold text-slate-800">{selectedEntity.layer}</span>
          </div>
          {selectedEntity.widthM !== undefined && (
            <div className="grid grid-cols-3 gap-1 pt-1 text-[10px] font-mono text-slate-600 border-t border-slate-100">
              <div>W: {selectedEntity.widthM}m</div>
              <div>H: {selectedEntity.heightM}m</div>
              <div>D: {selectedEntity.depthM}m</div>
            </div>
          )}
          {selectedEntity.count !== undefined && (
            <div className="text-[11px] text-slate-600">
              Total Strips: <span className="font-semibold">{selectedEntity.count}</span> &bull; L={selectedEntity.strapLengthM}m
            </div>
          )}
        </div>
      )}

      {/* Three.js Canvas Mount */}
      <div ref={mountRef} className="w-full h-full" />
    </div>
  );
}
