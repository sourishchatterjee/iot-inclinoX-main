import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js';
import * as THREE from 'three';

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

function sanitizeFilename(name) {
  return String(name || 'smartwall-3d')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'smartwall-3d';
}

// Build a clean mesh-only clone (excludes sprites, grid helpers, shadow floor, and edge lines)
function buildExportableGroup(sourceRoot) {
  const exportGroup = new THREE.Group();
  exportGroup.name = 'Techfab_SmartWall_3D';
  sourceRoot.updateMatrixWorld(true);

  sourceRoot.traverse((obj) => {
    if (!obj.isMesh || !obj.visible) return;
    // Skip shadow-only floor plane
    if (obj.material && obj.material.isShadowMaterial) return;
    if (!obj.geometry) return;

    // Clone geometry baked with world transform so nesting/rotations stay exact
    const geo = obj.geometry.clone();
    geo.applyMatrix4(obj.matrixWorld);

    // Ensure non-indexed normals exist for STL/OBJ compatibility
    if (!geo.attributes.normal) {
      geo.computeVertexNormals();
    }

    const srcMat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    const matColor = srcMat?.color ? srcMat.color.clone() : new THREE.Color('#94a3b8');
    const opacity = typeof srcMat?.opacity === 'number' ? srcMat.opacity : 1;
    const transparent = Boolean(srcMat?.transparent && opacity < 0.99);

    const cleanMat = new THREE.MeshStandardMaterial({
      color: matColor,
      roughness: typeof srcMat?.roughness === 'number' ? srcMat.roughness : 0.72,
      metalness: typeof srcMat?.metalness === 'number' ? srcMat.metalness : 0.08,
      transparent,
      opacity,
      side: srcMat?.side ?? THREE.FrontSide,
    });

    const mesh = new THREE.Mesh(geo, cleanMat);
    mesh.name = obj.userData?.info?.title
      ? String(obj.userData.info.title).replace(/[^a-zA-Z0-9_]+/g, '_').slice(0, 64)
      : 'SmartWall_Part';
    exportGroup.add(mesh);
  });

  return exportGroup;
}

function disposeExportGroup(group) {
  group.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => m.dispose());
    }
  });
}

export async function exportSmartWall3D(sourceRoot, format = 'glb', baseName = 'smartwall-3d') {
  if (!sourceRoot) {
    throw new Error('3D scene is not ready for export.');
  }

  const fmt = String(format || 'glb').toLowerCase();
  const safeBase = sanitizeFilename(baseName);
  const exportGroup = buildExportableGroup(sourceRoot);

  if (exportGroup.children.length === 0) {
    disposeExportGroup(exportGroup);
    throw new Error('No visible 3D meshes found to export.');
  }

  try {
    if (fmt === 'glb') {
      const exporter = new GLTFExporter();
      const buffer = await new Promise((resolve, reject) => {
        exporter.parse(
          exportGroup,
          (result) => {
            if (result instanceof ArrayBuffer) resolve(result);
            else reject(new Error('Expected binary GLB output.'));
          },
          (err) => reject(err),
          { binary: true }
        );
      });
      triggerDownload(new Blob([buffer], { type: 'model/gltf-binary' }), `${safeBase}.glb`);
      return `${safeBase}.glb`;
    }

    if (fmt === 'obj') {
      const exporter = new OBJExporter();
      const text = exporter.parse(exportGroup);
      triggerDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${safeBase}.obj`);
      return `${safeBase}.obj`;
    }

    if (fmt === 'stl') {
      const exporter = new STLExporter();
      const dataView = exporter.parse(exportGroup, { binary: true });
      const blob = new Blob([dataView], { type: 'application/octet-stream' });
      triggerDownload(blob, `${safeBase}.stl`);
      return `${safeBase}.stl`;
    }

    throw new Error(`Unsupported 3D export format: ${fmt}`);
  } finally {
    disposeExportGroup(exportGroup);
  }
}
