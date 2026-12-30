import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { MapPin, Search, Crosshair, Layers, X, Loader2 } from 'lucide-react';

const DEFAULT_CENTER = [20.5937, 78.9629]; // India center fallback

function makePinIcon(color = '#1f2937', size = 28) {
  return L.divIcon({
    className: 'sw-pin-icon',
    html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${color}" stroke="#ffffff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.28));"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3" fill="#ffffff" stroke="none"/></svg>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size],
  });
}

function makeSiteDotIcon() {
  return L.divIcon({
    className: 'sw-site-dot',
    html: '<div style="width:10px;height:10px;border-radius:9999px;background:#475569;border:2px solid #ffffff;box-shadow:0 1px 3px rgba(0,0,0,0.35);"></div>',
    iconSize: [10, 10],
    iconAnchor: [5, 5],
  });
}

async function geocodeOnline(trimmed) {
  // Primary: Photon (Komoot/OSM) — fast CORS-friendly autocomplete
  try {
    const pRes = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=6`);
    if (pRes.ok) {
      const pJson = await pRes.json();
      const features = Array.isArray(pJson?.features) ? pJson.features : [];
      if (features.length > 0) {
        return features.map((f, idx) => {
          const coords = f?.geometry?.coordinates || [];
          const p = f?.properties || {};
          const parts = [p.name, p.street, p.city || p.town || p.village, p.state, p.country].filter(Boolean);
          return {
            id: `photon-${p.osm_id || idx}`,
            name: parts.filter((v, i, arr) => arr.indexOf(v) === i).join(', ') || trimmed,
            lat: Number(coords[1]),
            lng: Number(coords[0]),
            source: 'Map search',
          };
        }).filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
      }
    }
  } catch {
    // Fall through to Nominatim
  }

  // Fallback: OpenStreetMap Nominatim
  const nRes = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=6&q=${encodeURIComponent(trimmed)}`, {
    headers: { Accept: 'application/json' },
  });
  if (!nRes.ok) throw new Error('Geocoder unavailable');
  const nData = await nRes.json();
  if (!Array.isArray(nData)) return [];
  return nData.map((item) => ({
    id: `nom-${item.place_id}`,
    name: item.display_name || trimmed,
    lat: Number(item.lat),
    lng: Number(item.lon),
    source: 'OpenStreetMap',
  })).filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
}

export default function LocationPickerMap({
  locationName = '',
  latitude = '',
  longitude = '',
  sites = [],
  selectedSiteId = null,
  onChange,
  onSelectSite = null,
}) {
  const mapElRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const siteLayerRef = useRef(null);
  const tileRef = useRef(null);
  const searchWrapRef = useRef(null);
  const locationNameRef = useRef(locationName);
  locationNameRef.current = locationName;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [query, setQuery] = useState(locationName || '');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [onlineResults, setOnlineResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [mapStyle, setMapStyle] = useState('street'); // 'street' | 'satellite'
  const [showMap, setShowMap] = useState(true);
  const [locating, setLocating] = useState(false);

  const latNum = latitude !== '' && latitude !== null && latitude !== undefined ? Number(latitude) : NaN;
  const lngNum = longitude !== '' && longitude !== null && longitude !== undefined ? Number(longitude) : NaN;
  const hasCoords = Number.isFinite(latNum) && Number.isFinite(lngNum) && latNum >= -90 && latNum <= 90 && lngNum >= -180 && lngNum <= 180;

  // Instant offline match against saved project sites
  const localMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return (sites || [])
      .filter((s) => {
        const hay = `${s.name || ''} ${s.location || ''} ${s.address || ''} ${s.code || ''}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 4)
      .map((s) => ({
        id: `site-${s.siteId || s.id}`,
        name: `${s.name}${s.location ? ` — ${s.location}` : ''}`,
        lat: Number(s.latitude),
        lng: Number(s.longitude),
        source: 'Project site',
        siteObj: s,
      }))
      .filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lng));
  }, [query, sites]);

  const combinedResults = useMemo(() => [...localMatches, ...onlineResults], [localMatches, onlineResults]);

  useEffect(() => {
    if (locationName) setQuery(locationName);
  }, [locationName]);

  // Close search dropdown on outside click
  useEffect(() => {
    const onDocDown = (e) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  // Debounced live search when typing 3+ characters
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3 || !dropdownOpen) return;
    if (locationName && trimmed === locationName) return;
    const timer = setTimeout(() => {
      runSearch(trimmed, true);
    }, 420);
    return () => clearTimeout(timer);
  }, [query, dropdownOpen]);

  // Initialize Leaflet map once with explicit container height + ResizeObserver
  useEffect(() => {
    if (!showMap || !mapElRef.current || mapRef.current) return;

    const initialCenter = hasCoords ? [latNum, lngNum] : DEFAULT_CENTER;
    const initialZoom = hasCoords ? 14 : 5;

    const map = L.map(mapElRef.current, {
      center: initialCenter,
      zoom: initialZoom,
      zoomControl: true,
      scrollWheelZoom: true,
    });
    mapRef.current = map;

    const tile = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors',
    }).addTo(map);
    tileRef.current = tile;

    siteLayerRef.current = L.layerGroup().addTo(map);

    map.on('click', (e) => {
      const { lat, lng } = e.latlng;
      const rLat = Number(lat.toFixed(6));
      const rLng = Number(lng.toFixed(6));
      onChangeRef.current?.({
        latitude: rLat,
        longitude: rLng,
        locationName: locationNameRef.current || `${rLat}, ${rLng}`,
      });
    });

    // Fix tile sizing when revealed inside wizard stage
    const raf = requestAnimationFrame(() => map.invalidateSize());
    const t1 = setTimeout(() => map.invalidateSize(), 180);
    const t2 = setTimeout(() => map.invalidateSize(), 450);

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => map.invalidateSize());
      ro.observe(mapElRef.current);
    }

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t1);
      clearTimeout(t2);
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      siteLayerRef.current = null;
      tileRef.current = null;
    };
  }, [showMap]);

  // Switch basemap cleanly between Street & Satellite
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (tileRef.current) {
      map.removeLayer(tileRef.current);
      tileRef.current = null;
    }
    const url = mapStyle === 'satellite'
      ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
      : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
    const attribution = mapStyle === 'satellite'
      ? 'Tiles &copy; Esri'
      : '&copy; OpenStreetMap contributors';
    tileRef.current = L.tileLayer(url, { maxZoom: 19, attribution }).addTo(map);
  }, [mapStyle, showMap]);

  // Sync draggable pin marker with coordinates
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!hasCoords) {
      if (markerRef.current) {
        map.removeLayer(markerRef.current);
        markerRef.current = null;
      }
      return;
    }
    const pos = [latNum, lngNum];
    if (!markerRef.current) {
      const marker = L.marker(pos, {
        draggable: true,
        icon: makePinIcon('#1f2937', 30),
      }).addTo(map);
      marker.on('dragend', () => {
        const ll = marker.getLatLng();
        onChangeRef.current?.({
          latitude: Number(ll.lat.toFixed(6)),
          longitude: Number(ll.lng.toFixed(6)),
          locationName: locationNameRef.current || `${ll.lat.toFixed(6)}, ${ll.lng.toFixed(6)}`,
        });
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng(pos);
    }
    map.setView(pos, Math.max(map.getZoom(), 13), { animate: true });
  }, [hasCoords, latNum, lngNum, showMap]);

  // Render reference pins for existing project sites
  useEffect(() => {
    const group = siteLayerRef.current;
    if (!group) return;
    group.clearLayers();
    (sites || []).forEach((s) => {
      const sLat = Number(s.latitude);
      const sLng = Number(s.longitude);
      if (!Number.isFinite(sLat) || !Number.isFinite(sLng)) return;
      const key = s.siteId || String(s.id);
      const isSelected = selectedSiteId && String(selectedSiteId) === String(key);
      const dot = L.marker([sLat, sLng], {
        icon: isSelected ? makePinIcon('#22543d', 24) : makeSiteDotIcon(),
        title: `${s.name} (${sLat.toFixed(4)}, ${sLng.toFixed(4)})`,
      });
      dot.bindTooltip(s.name, { direction: 'top', offset: [0, -8] });
      dot.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        if (onSelectSite) onSelectSite(s);
        const name = s.location || s.address || s.name;
        onChangeRef.current?.({
          locationName: name,
          latitude: Number(sLat.toFixed(6)),
          longitude: Number(sLng.toFixed(6)),
        });
        setQuery(name);
        setDropdownOpen(false);
      });
      dot.addTo(group);
    });
  }, [sites, selectedSiteId, showMap]);

  const runSearch = async (rawQuery = query, silentIfEmpty = false) => {
    const trimmed = String(rawQuery || '').trim();
    if (!trimmed) return;
    setSearching(true);
    setSearchError('');
    setDropdownOpen(true);
    try {
      const found = await geocodeOnline(trimmed);
      setOnlineResults(found);
      if (found.length === 0 && localMatches.length === 0 && !silentIfEmpty) {
        setSearchError('No matching locations found. Try a broader city, highway, or landmark name.');
      }
    } catch {
      setOnlineResults([]);
      if (localMatches.length === 0) {
        setSearchError('Online location search unreachable. You can pick a project site, click the map, or enter Lat/Long manually.');
      }
    } finally {
      setSearching(false);
    }
  };

  const handlePickResult = (item) => {
    const lat = Number(item.lat.toFixed(6));
    const lng = Number(item.lng.toFixed(6));
    if (item.siteObj && onSelectSite) onSelectSite(item.siteObj);
    setQuery(item.name);
    setOnlineResults([]);
    setDropdownOpen(false);
    setSearchError('');
    onChangeRef.current?.({ locationName: item.name, latitude: lat, longitude: lng });
    if (mapRef.current) {
      mapRef.current.setView([lat, lng], 15, { animate: true });
    }
  };

  const handleUseMyLocation = () => {
    if (!navigator.geolocation) {
      setSearchError('Geolocation is not supported in this browser.');
      return;
    }
    setLocating(true);
    setSearchError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setLocating(false);
        const label = locationName || `GPS (${lat}, ${lng})`;
        setQuery(label);
        onChangeRef.current?.({ locationName: label, latitude: lat, longitude: lng });
      },
      () => {
        setLocating(false);
        setSearchError('Unable to read current GPS location. Click on the map or enter coordinates manually.');
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleClear = () => {
    setQuery('');
    setOnlineResults([]);
    setDropdownOpen(false);
    setSearchError('');
    onChangeRef.current?.({ locationName: '', latitude: '', longitude: '' });
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      {/* Header Bar */}
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 rounded-t-lg flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-800">
          <MapPin className="w-3.5 h-3.5 text-slate-700" />
          <span>Structure Coordinates &amp; Map Location</span>
          {hasCoords && (
            <span className="text-[11px] font-normal text-slate-500 tabular-nums">
              ({latNum.toFixed(6)}, {lngNum.toFixed(6)})
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setMapStyle((s) => (s === 'street' ? 'satellite' : 'street'))}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] text-slate-700 cursor-pointer"
          >
            <Layers className="w-3 h-3" />
            {mapStyle === 'street' ? 'Satellite' : 'Street'}
          </button>
          <button
            type="button"
            onClick={handleUseMyLocation}
            disabled={locating}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] text-slate-700 cursor-pointer disabled:opacity-50"
          >
            {locating ? <Loader2 className="w-3 h-3 animate-spin" /> : <Crosshair className="w-3 h-3" />}
            My GPS
          </button>
          <button
            type="button"
            onClick={() => setShowMap((v) => !v)}
            className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-[11px] text-slate-700 cursor-pointer"
          >
            {showMap ? 'Hide map' : 'Show map'}
          </button>
        </div>
      </div>

      <div className="p-3.5 space-y-3">
        {/* Search by location name + manual Lat/Long inputs */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
          <div ref={searchWrapRef} className="lg:col-span-6 relative">
            <label className="block text-[11px] text-slate-600 mb-1">Search location / highway / city name</label>
            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={query}
                  onFocus={() => setDropdownOpen(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setDropdownOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      runSearch(query, false);
                    }
                  }}
                  placeholder="Type city, highway, or site (e.g. Khalapur, Pune, NH-48)..."
                  className="w-full pl-8 pr-7 py-1.5 text-xs rounded-md border border-slate-200 bg-white focus:outline-none focus:border-[#1f2937]"
                />
                {query && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="p-0.5 text-slate-400 hover:text-slate-700 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                    title="Clear location"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => runSearch(query, false)}
                disabled={searching || !query.trim()}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-[#1f2937] text-white text-xs hover:bg-[#111827] disabled:opacity-50 cursor-pointer shrink-0"
              >
                {searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                Search
              </button>
            </div>

            {/* Search Results Dropdown (floats cleanly above map!) */}
            {dropdownOpen && (combinedResults.length > 0 || searching) && (
              <div className="absolute left-0 right-0 top-full mt-1 rounded-md border border-slate-200 bg-white shadow-xl max-h-60 overflow-y-auto z-[1200] divide-y divide-slate-100">
                {searching && combinedResults.length === 0 && (
                  <div className="px-3 py-2.5 text-xs text-slate-500 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Searching locations...
                  </div>
                )}
                {combinedResults.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handlePickResult(item)}
                    className="w-full text-left px-3 py-2 hover:bg-slate-50 cursor-pointer text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-slate-800 leading-snug">{item.name}</span>
                      <span className="shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{item.source}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                      Lat {item.lat.toFixed(6)}, Lng {item.lng.toFixed(6)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-3">
            <label className="block text-[11px] text-slate-600 mb-1">Latitude (°)</label>
            <input
              type="number"
              step="0.000001"
              min="-90"
              max="90"
              value={latitude ?? ''}
              onChange={(e) => onChangeRef.current?.({ locationName: locationName || query, latitude: e.target.value, longitude })}
              placeholder="18.814200"
              className="w-full px-2.5 py-1.5 text-xs tabular-nums rounded-md border border-slate-200 bg-white focus:outline-none focus:border-[#1f2937]"
            />
          </div>

          <div className="lg:col-span-3">
            <label className="block text-[11px] text-slate-600 mb-1">Longitude (°)</label>
            <input
              type="number"
              step="0.000001"
              min="-180"
              max="180"
              value={longitude ?? ''}
              onChange={(e) => onChangeRef.current?.({ locationName: locationName || query, latitude, longitude: e.target.value })}
              placeholder="73.285600"
              className="w-full px-2.5 py-1.5 text-xs tabular-nums rounded-md border border-slate-200 bg-white focus:outline-none focus:border-[#1f2937]"
            />
          </div>
        </div>

        {searchError && (
          <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
            {searchError}
          </div>
        )}

        {/* Interactive Leaflet Map with explicit pixel height (fixes index.css .leaflet-container { height: 100% } collapse!) */}
        {showMap && (
          <div
            className="relative rounded-md border border-slate-200 overflow-hidden bg-slate-100"
            style={{ height: '300px', width: '100%' }}
          >
            <div ref={mapElRef} style={{ height: '100%', width: '100%' }} />
            <div className="absolute bottom-2 left-2 px-2 py-1 rounded bg-white/95 border border-slate-200 text-[11px] text-slate-600 pointer-events-none z-[400] shadow-xs">
              Click anywhere on map or drag pin to set Lat / Long
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
