import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Upload, FileCode2, Save, MapPin } from 'lucide-react';
import {
  getSmartWallCadModel,
  uploadSmartWallCadFile,
  updateSmartWallCadModel,
  getOrganizations,
  getProjects,
  getSites,
  getSmartWallDesigns,
} from '../../api/apiClient';
import HierarchySelector from '../../components/smartwall/HierarchySelector';
import MapPicker from '../../components/MapPicker';

export default function CadFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [orgs, setOrgs] = useState([]);
  const [projects, setProjects] = useState([]);
  const [sites, setSites] = useState([]);
  const [designs, setDesigns] = useState([]);
  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const [selectedFile, setSelectedFile] = useState(null);
  const [dragActive, setDragActive] = useState(false);
  const [existingMeta, setExistingMeta] = useState(null);

  const [form, setForm] = useState({
    name: '',
    organizationId: null,
    projectId: null,
    siteId: null,
    designId: '',
    projectionMode: 'ELEVATION_WALL',
    latitude: '',
    longitude: '',
    bearingDeg: '0',
  });

  useEffect(() => {
    let mounted = true;
    const tasks = [
      getOrganizations().catch(() => ({ organizations: [] })),
      getProjects().catch(() => ({ projects: [] })),
      getSites().catch(() => ({ sites: [] })),
      getSmartWallDesigns().catch(() => ({ designs: [] })),
    ];
    if (isEdit) {
      tasks.push(getSmartWallCadModel(id));
    }

    Promise.all(tasks)
      .then(([orgRes, projRes, siteRes, desRes, cadRes]) => {
        if (!mounted) return;
        setOrgs(Array.isArray(orgRes?.organizations) ? orgRes.organizations : []);
        setProjects(Array.isArray(projRes?.projects) ? projRes.projects : []);
        setSites(Array.isArray(siteRes?.sites) ? siteRes.sites : []);
        setDesigns(Array.isArray(desRes?.designs) ? desRes.designs : []);

        if (isEdit && cadRes?.model) {
          const m = cadRes.model;
          setExistingMeta(m);
          setForm({
            name: m.name || '',
            organizationId: m.organizationId ?? null,
            projectId: m.projectId ?? null,
            siteId: m.siteId ?? null,
            designId: m.designId ? String(m.designId) : '',
            projectionMode: m.projectionMode || 'ELEVATION_WALL',
            latitude: m.latitude !== null && m.latitude !== undefined ? String(m.latitude) : '',
            longitude: m.longitude !== null && m.longitude !== undefined ? String(m.longitude) : '',
            bearingDeg: m.bearingDeg !== null && m.bearingDeg !== undefined ? String(m.bearingDeg) : '0',
          });
        } else if (isEdit) {
          setError('CAD model not found');
        }
      })
      .catch((err) => {
        if (mounted) setError(err?.message || 'Failed to load CAD details');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [id, isEdit]);

  const handleFilePick = (file) => {
    if (!file) return;
    const ext = file.name?.split('.').pop()?.toLowerCase();
    if (ext !== 'dwg' && ext !== 'dxf') {
      setError('Only AutoCAD .dwg and .dxf files are supported.');
      return;
    }
    setError('');
    setSelectedFile(file);
  };

  const formatBytes = (bytes) => {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!isEdit && !selectedFile) {
      setError('Please select a .dwg or .dxf CAD file to upload.');
      return;
    }

    setSubmitting(true);
    try {
      if (isEdit) {
        const res = await updateSmartWallCadModel(id, {
          name: form.name.trim() || existingMeta?.name,
          organizationId: form.organizationId || null,
          projectId: form.projectId || null,
          siteId: form.siteId || null,
          designId: form.designId ? Number(form.designId) : null,
          projectionMode: form.projectionMode,
          latitude: form.latitude !== '' ? parseFloat(form.latitude) : null,
          longitude: form.longitude !== '' ? parseFloat(form.longitude) : null,
          bearingDeg: form.bearingDeg !== '' ? parseFloat(form.bearingDeg) : 0,
        });
        if (res?.ok === false || !res?.model) {
          throw new Error(res?.error || res?.message || 'Failed to update CAD model');
        }
        navigate('/smartwall/cad-3d');
      } else {
        const res = await uploadSmartWallCadFile(selectedFile, {
          name: form.name.trim() || undefined,
          organizationId: form.organizationId || undefined,
          projectId: form.projectId || undefined,
          siteId: form.siteId || undefined,
          designId: form.designId || undefined,
          projectionMode: form.projectionMode || undefined,
          latitude: form.latitude !== '' ? parseFloat(form.latitude) : undefined,
          longitude: form.longitude !== '' ? parseFloat(form.longitude) : undefined,
          bearingDeg: form.bearingDeg !== '' ? parseFloat(form.bearingDeg) : 0,
        });
        if (res?.ok === false || !res?.model) {
          throw new Error(res?.error || res?.message || 'Upload failed');
        }
        navigate(`/smartwall/cad-3d/${res.model.id}?tab=3d`);
      }
    } catch (err) {
      setError(err?.message || (isEdit ? 'Failed to update CAD model' : 'CAD upload failed'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="p-12 text-center text-sm text-slate-500">Loading CAD details...</div>;
  }

  return (
    <div className="w-full space-y-4">
      {/* Header Card */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/smartwall/cad-3d')}
            className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
            title="Back to CAD to 3D Models"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg text-slate-900">
              {isEdit ? 'Edit CAD Model' : 'Upload CAD Drawing'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {isEdit
                ? `${existingMeta?.cadCode || ''} · ${existingMeta?.originalFileName || ''}`
                : 'Upload an AutoCAD .dwg or .dxf file to store on server, extract geometry into PostgreSQL, and generate a 3D model'}
            </p>
          </div>
        </div>
      </div>

      {/* Form Card */}
      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-lg p-5 space-y-5">
        {error && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* File Dropzone (Upload page) or Current CAD Summary (Edit page) */}
        {isEdit ? (
          <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <FileCode2 className="w-5 h-5 text-slate-600 shrink-0" />
              <div className="min-w-0">
                <div className="font-medium text-slate-900 truncate">{existingMeta?.originalFileName}</div>
                <div className="text-slate-500">
                  {existingMeta?.fileFormat} ({existingMeta?.dwgVersion || 'CAD'}) · {formatBytes(existingMeta?.fileSizeBytes)} · {existingMeta?.layerCount || 0} layers
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate(`/smartwall/cad-3d/${id}?tab=3d`)}
              className="px-3 py-1.5 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Open 3D view
            </button>
          </div>
        ) : (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              CAD File (.dwg / .dxf) <span className="text-red-500">*</span>
            </label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".dwg,.dxf"
              className="hidden"
              onChange={(e) => handleFilePick(e.target.files?.[0])}
            />
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleFilePick(f);
              }}
              onClick={() => !submitting && fileInputRef.current?.click()}
              className={`rounded-lg border-2 border-dashed p-8 text-center cursor-pointer transition-colors ${
                dragActive
                  ? 'border-blue-500 bg-blue-50/70'
                  : 'border-slate-200 bg-slate-50/70 hover:border-slate-300'
              }`}
            >
              <Upload className="w-7 h-7 text-slate-500 mx-auto mb-2" />
              {selectedFile ? (
                <div className="space-y-1">
                  <div className="text-sm font-medium text-slate-900">{selectedFile.name}</div>
                  <div className="text-xs text-slate-500">{formatBytes(selectedFile.size)} · Ready to parse &amp; generate 3D</div>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="text-sm text-slate-700">Drop AutoCAD .dwg or .dxf file here, or click to select</div>
                  <div className="text-xs text-slate-500">Supports AutoCAD R13–2024 binary DWG &amp; ASCII DXF up to 50 MB</div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Organization / Project / Site Hierarchy */}
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Project &amp; Location Assignment
          </label>
          <HierarchySelector
            organizations={orgs}
            projects={projects}
            sites={sites}
            organizationId={form.organizationId}
            projectId={form.projectId}
            siteId={form.siteId}
            onChange={(h) =>
              setForm((prev) => ({
                ...prev,
                organizationId: h.organizationId,
                projectId: h.projectId,
                siteId: h.siteId,
              }))
            }
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              CAD Model Title {isEdit ? <span className="text-red-500">*</span> : '(optional)'}
            </label>
            <input
              type="text"
              required={isEdit}
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              placeholder="Auto from filename"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">3D Projection Mode</label>
            <select
              value={form.projectionMode}
              onChange={(e) => setForm((prev) => ({ ...prev, projectionMode: e.target.value }))}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
            >
              <option value="ELEVATION_WALL">3D Wall Extrusion (Elevation Profile)</option>
              <option value="PLAN_3D">CAD Plan / Z-Up</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">Link SmartWall Design (optional)</label>
          <select
            value={form.designId}
            onChange={(e) => setForm((prev) => ({ ...prev, designId: e.target.value }))}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
          >
            <option value="">Standalone CAD model</option>
            {designs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.designCode} — {d.name}
              </option>
            ))}
          </select>
        </div>

        {/* Geolocation for Dashboard 3D Map Placement */}
        <div className="pt-2 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800">
                <MapPin className="w-3.5 h-3.5 text-blue-600" />
                <span>Geolocation Coordinates (Dashboard 3D Wall Placement)</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Set Latitude &amp; Longitude or click/drag the pin on the satellite map to place this 3D wall on the Dashboard
              </p>
            </div>
            {(() => {
              const siteObj = sites.find((s) => String(s.siteId || s.id) === String(form.siteId));
              const sLat = parseFloat(siteObj?.latitude);
              const sLng = parseFloat(siteObj?.longitude);
              if (!Number.isFinite(sLat) || !Number.isFinite(sLng)) return null;
              return (
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      latitude: String(sLat.toFixed(6)),
                      longitude: String(sLng.toFixed(6)),
                    }))
                  }
                  className="px-2.5 py-1 text-xs rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 cursor-pointer"
                >
                  Use site coordinates ({sLat.toFixed(4)}, {sLng.toFixed(4)})
                </button>
              );
            })()}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Latitude</label>
              <input
                type="number"
                step="any"
                min="-90"
                max="90"
                value={form.latitude}
                onChange={(e) => setForm((prev) => ({ ...prev, latitude: e.target.value }))}
                placeholder="e.g. 22.572600"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Longitude</label>
              <input
                type="number"
                step="any"
                min="-180"
                max="180"
                value={form.longitude}
                onChange={(e) => setForm((prev) => ({ ...prev, longitude: e.target.value }))}
                placeholder="e.g. 88.363900"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Wall Bearing / Angle (°)</label>
              <input
                type="number"
                step="any"
                min="-360"
                max="360"
                value={form.bearingDeg}
                onChange={(e) => setForm((prev) => ({ ...prev, bearingDeg: e.target.value }))}
                placeholder="0 (East-West)"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <div className="rounded-lg overflow-hidden border border-slate-200">
            <MapPicker
              latitude={Number.isFinite(parseFloat(form.latitude)) ? parseFloat(form.latitude) : 22.5726}
              longitude={Number.isFinite(parseFloat(form.longitude)) ? parseFloat(form.longitude) : 88.3639}
              presetSites={sites}
              height="300px"
              onChange={({ latitude, longitude }) =>
                setForm((prev) => ({
                  ...prev,
                  latitude: String(latitude),
                  longitude: String(longitude),
                }))
              }
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
          <button
            type="button"
            disabled={submitting}
            onClick={() => navigate('/smartwall/cad-3d')}
            className="px-4 py-2 text-xs rounded-md border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || (!isEdit && !selectedFile)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs rounded-md bg-[#1f2937] text-white hover:bg-[#111827] disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            <span>
              {submitting
                ? isEdit
                  ? 'Saving changes...'
                  : 'Uploading & Generating 3D...'
                : isEdit
                  ? 'Save changes'
                  : 'Upload & Generate 3D'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
