// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1e: Interaktives Mobile-Karten-Dashboard
// Datei: src/travel/TravelMapDashboard.jsx
// Zweck: Interaktive Leaflet-/OpenStreetMap-Routenkarte, Schnellfilter-Pills
//        (Flüge, Züge, Fähren, Hotels, Aktivitäten), Stressfrei-Fokus-Ansicht
//        mit 1-Klick-Kopieren der Buchungsnummer sowie Antippen der Karte für
//        neue KI-Zwischenziele (100 % mobile-first & read-only-fähig für Gäste)
// =============================================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ITEM_CATEGORY_OPTIONS, BOOKING_STATUS_OPTIONS } from './travelApi';

const CATEGORY_COLORS = {
  flight: '#38bdf8',     // sky-400
  train: '#34d399',      // emerald-400
  ferry: '#22d3ee',      // cyan-400
  car_rental: '#fbbf24', // amber-400
  hotel: '#a78bfa',      // violet-400
  activity: '#fb7185',   // rose-400
  expense: '#94a3b8',    // slate-400
  note: '#94a3b8',
  other: '#94a3b8',
};

const QUICK_FILTERS = [
  { value: 'all', label: 'Alle', icon: '🧭' },
  { value: 'flight', label: 'Flüge', icon: '✈️' },
  { value: 'train', label: 'Züge', icon: '🚆' },
  { value: 'ferry', label: 'Fähren', icon: '⛴️' },
  { value: 'hotel', label: 'Hotels', icon: '🏨' },
  { value: 'car_rental', label: 'Mietwagen', icon: '🚗' },
  { value: 'activity', label: 'Ziele', icon: '📍' },
];

function formatDateTime(isoString) {
  if (!isoString) return null;
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortDate(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
}

function formatMoney(amount, currency = 'EUR') {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '';
  try {
    return new Intl.NumberFormat('de-DE', {
      style: 'currency',
      currency: String(currency || 'EUR').toUpperCase(),
    }).format(num);
  } catch {
    return `${num.toFixed(2)} ${currency || 'EUR'}`;
  }
}

function buildGoogleMapsLink(item) {
  if (Number.isFinite(Number(item?.lat)) && Number.isFinite(Number(item?.lng))) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${item.lat},${item.lng}`
    )}`;
  }
  const q = item?.location_to || item?.geo_label || item?.title || '';
  if (!q) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export default function TravelMapDashboard({
  trip,
  items = [],
  activeCategory = 'all',
  onCategoryChange,
  selectedItemId = null,
  onSelectItem,
  canEdit = false,
  isReadOnlyGuest = false,
  onEditItem,
  onDeleteItem,
  onExplorePoint,
  onOpenExploreSearch,
  onGeocodeMissing,
  geocodingBusy = false,
  isOffline = false,
  offlineCachedAt = null,
  mode = 'map', // 'map' | 'stops' | 'tickets'
}) {
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const layerGroupRef = useRef(null);
  const [mapTapExploreMode, setMapTapExploreMode] = useState(false);
  const [copiedRefId, setCopiedRefId] = useState(null);

  const mapTapModeRef = useRef(mapTapExploreMode);
  useEffect(() => {
    mapTapModeRef.current = mapTapExploreMode;
  }, [mapTapExploreMode]);

  const onExplorePointRef = useRef(onExplorePoint);
  useEffect(() => {
    onExplorePointRef.current = onExplorePoint;
  }, [onExplorePoint]);

  const filteredItems = useMemo(() => {
    let base = Array.isArray(items) ? items : [];
    if (mode === 'tickets') {
      base = base.filter(
        (it) =>
          Boolean(it.booking_ref) ||
          ['flight', 'train', 'ferry', 'hotel', 'car_rental'].includes(it.category)
      );
    }
    if (activeCategory && activeCategory !== 'all') {
      base = base.filter((it) => it.category === activeCategory);
    }
    return base;
  }, [items, activeCategory, mode]);

  const selectedItem = useMemo(
    () => (items || []).find((it) => it.id === selectedItemId) || null,
    [items, selectedItemId]
  );

  const missingCoordsCount = useMemo(
    () =>
      (items || []).filter(
        (it) =>
          it.booking_status !== 'cancelled' &&
          (it.lat === null || it.lat === undefined || it.lng === null || it.lng === undefined) &&
          (it.location_to || it.location_from || it.title)
      ).length,
    [items]
  );

  const categoryCounts = useMemo(() => {
    const counts = { all: (items || []).length };
    for (const it of items || []) {
      const cat = it.category || 'other';
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [items]);

  // Leaflet-Karte initialisieren (nur wenn Karten-Modus aktiv)
  useEffect(() => {
    if (mode !== 'map' || !mapContainerRef.current) return undefined;
    if (mapInstanceRef.current) return undefined;

    const map = L.map(mapContainerRef.current, {
      center: [35.6762, 139.6503], // Fallback Tokio / wird sofort per fitBounds angepasst
      zoom: 5,
      zoomControl: false,
      attributionControl: true,
    });

    L.control.zoom({ position: 'bottomright' }).addTo(map);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapInstanceRef.current = map;
    layerGroupRef.current = group;

    map.on('click', (e) => {
      if (!mapTapModeRef.current || !onExplorePointRef.current) return;
      const { lat, lng } = e.latlng || {};
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        setMapTapExploreMode(false);
        onExplorePointRef.current({ lat, lng });
      }
    });

    // Resize-Absicherung auf Mobilgeräten
    const timer = setTimeout(() => {
      try {
        map.invalidateSize();
      } catch {
        // ignorieren
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      try {
        map.remove();
      } catch {
        // ignorieren
      }
      mapInstanceRef.current = null;
      layerGroupRef.current = null;
    };
  }, [mode]);

  // Marker & Routenlinien auf der Karte aktualisieren
  useEffect(() => {
    const map = mapInstanceRef.current;
    const group = layerGroupRef.current;
    if (!map || !group || mode !== 'map') return;

    group.clearLayers();

    const geoItems = filteredItems.filter(
      (it) =>
        it.lat !== null &&
        it.lat !== undefined &&
        it.lng !== null &&
        it.lng !== undefined &&
        Number.isFinite(Number(it.lat)) &&
        Number.isFinite(Number(it.lng))
    );

    const boundsPoints = [];
    const sequentialCoords = [];

    geoItems.forEach((item, index) => {
      const lat = Number(item.lat);
      const lng = Number(item.lng);
      const isSelected = item.id === selectedItemId;
      const color = CATEGORY_COLORS[item.category] || '#34d399';
      const catMeta = ITEM_CATEGORY_OPTIONS.find((c) => c.value === item.category) || {
        icon: '📍',
        label: item.category,
      };

      boundsPoints.push([lat, lng]);
      if (item.booking_status !== 'cancelled') {
        sequentialCoords.push([lat, lng]);
      }

      // Falls Start- und Zielkoordinaten vorhanden sind: eigene Strecke zeichnen
      if (
        item.from_lat !== null &&
        item.from_lat !== undefined &&
        item.from_lng !== null &&
        item.from_lng !== undefined &&
        Number.isFinite(Number(item.from_lat)) &&
        Number.isFinite(Number(item.from_lng))
      ) {
        const fromPt = [Number(item.from_lat), Number(item.from_lng)];
        boundsPoints.push(fromPt);
        const isAirOrSea = item.category === 'flight' || item.category === 'ferry';
        L.polyline([fromPt, [lat, lng]], {
          color,
          weight: isSelected ? 4 : 2.5,
          opacity: isSelected ? 0.95 : 0.7,
          dashArray: isAirOrSea ? '7 7' : undefined,
        }).addTo(group);

        L.circleMarker(fromPt, {
          radius: 4,
          color,
          fillColor: '#0f172a',
          fillOpacity: 1,
          weight: 2,
        }).addTo(group);
      }

      const pinHtml = `
        <div style="
          display:flex;
          align-items:center;
          justify-content:center;
          width:${isSelected ? '36px' : '30px'};
          height:${isSelected ? '36px' : '30px'};
          border-radius:9999px;
          background:${isSelected ? '#10b981' : '#0f172a'};
          border:${isSelected ? '3px solid #ffffff' : `2.5px solid ${color}`};
          color:#ffffff;
          font-weight:800;
          font-size:${isSelected ? '13px' : '11px'};
          box-shadow:0 4px 12px rgba(0,0,0,0.45);
          cursor:pointer;
        ">${index + 1}</div>
      `;

      const icon = L.divIcon({
        html: pinHtml,
        className: 'sonar-travel-pin',
        iconSize: isSelected ? [36, 36] : [30, 30],
        iconAnchor: isSelected ? [18, 18] : [15, 15],
      });

      const marker = L.marker([lat, lng], { icon }).addTo(group);
      marker.bindTooltip(
        `${catMeta.icon} ${escapeHtml(item.title)}${
          item.booking_ref ? ` (${escapeHtml(item.booking_ref)})` : ''
        }`,
        { direction: 'top', offset: [0, -14] }
      );
      marker.on('click', () => {
        if (onSelectItem) onSelectItem(item);
      });
    });

    // Verbindende Gesamt-Routenlinie zwischen den chronologischen Etappen
    if (sequentialCoords.length >= 2) {
      L.polyline(sequentialCoords, {
        color: '#10b981',
        weight: 2,
        opacity: 0.45,
        dashArray: '4 6',
      }).addTo(group);
    }

    if (selectedItem && Number.isFinite(Number(selectedItem.lat)) && Number.isFinite(Number(selectedItem.lng))) {
      map.flyTo([Number(selectedItem.lat), Number(selectedItem.lng)], Math.max(map.getZoom(), 9), {
        duration: 0.6,
      });
    } else if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 10);
    } else if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 12 });
    }
  }, [filteredItems, selectedItemId, selectedItem, mode, onSelectItem]);

  const handleCopyBookingRef = async (item) => {
    if (!item?.booking_ref) return;
    try {
      await navigator.clipboard.writeText(item.booking_ref);
      setCopiedRefId(item.id);
      setTimeout(() => {
        setCopiedRefId((prev) => (prev === item.id ? null : prev));
      }, 2200);
    } catch {
      // Clipboard-Fallback ignorieren
    }
  };

  return (
    <div className="space-y-4">
      {/* OFFLINE-HINWEIS (WENN UNTERWEGS KEIN NETZ) */}
      {(isOffline || offlineCachedAt) && (
        <div
          className={`px-3.5 py-2 rounded-2xl border text-[11px] flex items-center justify-between gap-2 ${
            isOffline
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
              : 'bg-gray-900/70 border-gray-800 text-gray-400'
          }`}
        >
          <span>
            {isOffline
              ? '📡 Offline-Modus: Gespeicherte Buchungsnummern & Reisedaten bleiben lesbar.'
              : '💾 Offline-Sicherung aktiv (Buchungsnummern auch ohne Netz abrufbar)'}
          </span>
          {offlineCachedAt && (
            <span className="shrink-0 text-[10px] text-gray-500">
              {formatDateTime(offlineCachedAt)}
            </span>
          )}
        </div>
      )}

      {/* SCHNELLFILTER-PILLS (DAUMENFREUNDLICH) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1 no-scrollbar">
        {QUICK_FILTERS.map((f) => {
          const count = categoryCounts[f.value] || 0;
          const isActive = activeCategory === f.value;
          return (
            <button
              key={f.value}
              type="button"
              onClick={() => onCategoryChange && onCategoryChange(f.value)}
              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold border transition-all flex items-center gap-1.5 ${
                isActive
                  ? 'bg-emerald-600 border-emerald-500 text-white shadow'
                  : 'bg-gray-900 border-gray-800 text-gray-300 hover:border-gray-700'
              }`}
            >
              <span>{f.icon}</span>
              <span>{f.label}</span>
              {count > 0 && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    isActive ? 'bg-black/25 text-white' : 'bg-gray-800 text-gray-400'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* INTERAKTIVE ROUTENKARTE (NUR IM KARTEN-MODUS) */}
      {mode === 'map' && (
        <div className="relative rounded-3xl overflow-hidden border border-gray-800 bg-gray-900 shadow-xl">
          <div
            ref={mapContainerRef}
            className={`w-full h-[300px] sm:h-[390px] z-0 ${
              mapTapExploreMode ? 'cursor-crosshair' : ''
            }`}
          />

          {/* OVERLAY-AKTIONEN OBEN AUF DER KARTE */}
          <div className="absolute top-3 left-3 right-3 z-[400] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
            <div className="flex items-center gap-1.5 flex-wrap pointer-events-auto">
              {!isReadOnlyGuest && canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => setMapTapExploreMode((v) => !v)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold shadow-lg border backdrop-blur transition-all ${
                      mapTapExploreMode
                        ? 'bg-amber-500 text-gray-950 border-amber-300 animate-pulse'
                        : 'bg-gray-950/90 text-emerald-200 border-emerald-500/40 hover:bg-gray-900'
                    }`}
                  >
                    {mapTapExploreMode
                      ? '👆 Jetzt auf Ziel tippen (Abbrechen)'
                      : '📍 Auf Karte tippen'}
                  </button>

                  {onOpenExploreSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setMapTapExploreMode(false);
                        onOpenExploreSearch();
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold shadow-lg bg-cyan-600/95 hover:bg-cyan-500 text-white border border-cyan-400/40 backdrop-blur transition-all"
                    >
                      ✨ Ziel & Anreise erkunden
                    </button>
                  )}
                </>
              )}
            </div>

            {!isReadOnlyGuest && canEdit && missingCoordsCount > 0 && onGeocodeMissing && (
              <button
                type="button"
                onClick={onGeocodeMissing}
                disabled={geocodingBusy}
                className="pointer-events-auto px-3 py-1.5 rounded-xl text-[11px] font-bold shadow-lg bg-gray-950/90 hover:bg-gray-900 disabled:opacity-60 text-amber-200 border border-amber-500/40 backdrop-blur"
              >
                {geocodingBusy
                  ? 'Verorte Ziele...'
                  : `🗺️ ${missingCoordsCount} Orte auf Karte setzen`}
              </button>
            )}
          </div>

          {mapTapExploreMode && (
            <div className="absolute bottom-3 left-3 right-14 z-[400] px-3 py-2 rounded-xl bg-amber-500/95 text-gray-950 text-xs font-bold shadow-lg">
              Tippe irgendwo auf die Karte – die KI prüft sofort Zug, Flug, Fähre & Highlights.
            </div>
          )}
        </div>
      )}

      {/* STRESSFREI-FOKUS-DETAIL-ANSICHT (NUR FÜR DAS EINE AUSGEWÄHLTE ZIEL / VERKEHRSMITTEL) */}
      {selectedItem && (
        <div className="rounded-3xl bg-gray-900 border-2 border-emerald-500/60 shadow-2xl overflow-hidden">
          <div className="p-4 sm:p-5 bg-gradient-to-r from-emerald-950/60 via-gray-900 to-gray-900 border-b border-gray-800 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gray-950 border border-emerald-500/40 flex items-center justify-center text-2xl shrink-0">
                {(ITEM_CATEGORY_OPTIONS.find((c) => c.value === selectedItem.category) || { icon: '🧳' }).icon}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[11px] font-bold uppercase text-emerald-300">
                    {(ITEM_CATEGORY_OPTIONS.find((c) => c.value === selectedItem.category) || { label: selectedItem.category }).label}
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-800 text-gray-200 border border-gray-700">
                    {(BOOKING_STATUS_OPTIONS.find((s) => s.value === selectedItem.booking_status) || { label: selectedItem.booking_status }).label}
                  </span>
                </div>
                <h3 className="text-base sm:text-lg font-extrabold text-white mt-0.5 leading-snug">
                  {selectedItem.title}
                </h3>
                {selectedItem.provider && (
                  <p className="text-xs text-gray-300 mt-0.5">{selectedItem.provider}</p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectItem && onSelectItem(null)}
              aria-label="Fokus-Ansicht schließen"
              className="px-2.5 py-1 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-bold text-gray-300"
            >
              ✕
            </button>
          </div>

          <div className="p-4 sm:p-5 space-y-4">
            {/* PROMINENTE BUCHUNGSNUMMER + PREIS (FÜR SCHNELLEN ZUGRIFF AM GATE / BAHNHOF) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-gray-950 border border-cyan-500/40 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-cyan-300 font-bold">
                    Buchungsnummer / Referenz
                  </p>
                  <p className="text-base font-mono font-extrabold text-white truncate mt-0.5">
                    {selectedItem.booking_ref || 'Keine Nummer hinterlegt'}
                  </p>
                </div>
                {selectedItem.booking_ref && (
                  <button
                    type="button"
                    onClick={() => handleCopyBookingRef(selectedItem)}
                    className="shrink-0 px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white"
                  >
                    {copiedRefId === selectedItem.id ? 'Kopiert ✓' : 'Kopieren'}
                  </button>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-gray-950 border border-gray-800 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-gray-400 font-bold">
                    Preis / Kosten
                  </p>
                  <p className="text-base font-extrabold text-emerald-300 mt-0.5">
                    {selectedItem.cost_amount !== null && selectedItem.cost_amount !== undefined
                      ? formatMoney(selectedItem.cost_amount, selectedItem.cost_currency)
                      : 'Kein Betrag hinterlegt'}
                  </p>
                </div>
              </div>
            </div>

            {/* ROUTE & ZEITEN */}
            <div className="p-3.5 rounded-2xl bg-gray-950/80 border border-gray-800 space-y-2 text-xs">
              {(selectedItem.location_from || selectedItem.location_to) && (
                <div className="flex items-start gap-2">
                  <span className="text-gray-500 shrink-0">Route:</span>
                  <span className="text-gray-100 font-semibold">
                    {selectedItem.location_from || '—'} → {selectedItem.location_to || '—'}
                  </span>
                </div>
              )}
              {(selectedItem.starts_at || selectedItem.ends_at) && (
                <div className="flex items-start gap-2">
                  <span className="text-gray-500 shrink-0">Zeit:</span>
                  <span className="text-gray-100 font-semibold">
                    {formatDateTime(selectedItem.starts_at) || '—'}
                    {selectedItem.ends_at ? ` bis ${formatDateTime(selectedItem.ends_at)}` : ''}
                  </span>
                </div>
              )}
              {selectedItem.notes && (
                <div className="pt-1 border-t border-gray-800/80 text-gray-300 whitespace-pre-line leading-relaxed">
                  {selectedItem.notes}
                </div>
              )}
            </div>

            {/* GESPEICHERTE KI-HIGHLIGHTS & ANREISE-INFOS (FALLS VORHANDEN) */}
            {selectedItem.ai_insights && (
              <div className="p-3.5 rounded-2xl bg-emerald-950/25 border border-emerald-500/30 space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  ✨ Ziel-Kurzinfo & Highlights
                </p>
                {selectedItem.ai_insights.short_description && (
                  <p className="text-xs text-gray-200 leading-relaxed">
                    {selectedItem.ai_insights.short_description}
                  </p>
                )}
                {Array.isArray(selectedItem.ai_insights.highlights) &&
                  selectedItem.ai_insights.highlights.length > 0 && (
                    <ul className="space-y-1.5">
                      {selectedItem.ai_insights.highlights.map((hl, idx) => (
                        <li
                          key={idx}
                          className="text-xs text-gray-300 bg-gray-950/70 rounded-xl px-3 py-2 border border-gray-800"
                        >
                          <strong className="text-white">{hl.title}:</strong> {hl.description}
                        </li>
                      ))}
                    </ul>
                  )}
              </div>
            )}

            {/* AKTIONS-LEISTE FÜR DIESES ZIEL */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {buildGoogleMapsLink(selectedItem) && (
                <a
                  href={buildGoogleMapsLink(selectedItem)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-xs font-bold text-gray-100"
                >
                  🗺️ Google Maps
                </a>
              )}

              {!isReadOnlyGuest && onExplorePoint && (
                <button
                  type="button"
                  onClick={() =>
                    onExplorePoint({
                      destination:
                        selectedItem.location_to || selectedItem.geo_label || selectedItem.title,
                      origin: selectedItem.location_from || '',
                      lat: selectedItem.lat,
                      lng: selectedItem.lng,
                      itemToAttach: selectedItem,
                    })
                  }
                  className="px-3 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/40 text-xs font-bold text-cyan-200"
                >
                  ✨ Anreise, Links & Highlights
                </button>
              )}

              {!isReadOnlyGuest && canEdit && onEditItem && (
                <button
                  type="button"
                  onClick={() => onEditItem(selectedItem)}
                  className="px-3 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-semibold text-gray-200"
                >
                  ✏️ Bearbeiten
                </button>
              )}

              {!isReadOnlyGuest && canEdit && onDeleteItem && (
                <button
                  type="button"
                  onClick={() => onDeleteItem(selectedItem)}
                  className="px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-xs font-semibold text-red-300"
                >
                  🗑️ Löschen
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KOMPAKTE, SCHNELL TIPPBARE ETAPPEN- / TICKET-AUSWAHL */}
      <div className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h3 className="text-xs font-bold uppercase tracking-wider text-gray-400">
            {mode === 'tickets'
              ? `Gebuchte Tickets & Nummern (${filteredItems.length})`
              : `Etappen & Ziele antippen (${filteredItems.length})`}
          </h3>
          {selectedItem && (
            <button
              type="button"
              onClick={() => onSelectItem && onSelectItem(null)}
              className="text-[11px] text-cyan-400 hover:text-cyan-300 font-semibold"
            >
              Auswahl aufheben
            </button>
          )}
        </div>

        {filteredItems.length === 0 ? (
          <div className="p-6 rounded-2xl bg-gray-900/70 border border-dashed border-gray-800 text-center space-y-2">
            <p className="text-sm font-semibold text-gray-300">
              Keine Einträge für diesen Filter
            </p>
            <p className="text-xs text-gray-500">
              Wähle „Alle“ oder tippe auf „Ziel & Anreise erkunden“, um ein neues Zwischenziel anzulegen.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {filteredItems.map((item, idx) => {
              const isSelected = item.id === selectedItemId;
              const catMeta = ITEM_CATEGORY_OPTIONS.find((c) => c.value === item.category) || {
                icon: '🧳',
                label: item.category,
              };
              const shortDate = formatShortDate(item.starts_at);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectItem && onSelectItem(isSelected ? null : item)}
                  className={`w-full text-left p-3.5 rounded-2xl border transition-all flex items-center justify-between gap-3 ${
                    isSelected
                      ? 'bg-emerald-950/40 border-emerald-500 shadow-lg'
                      : item.booking_status === 'cancelled'
                      ? 'bg-gray-900/40 border-red-900/40 opacity-60'
                      : 'bg-gray-900/80 border-gray-800 hover:border-gray-700'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-gray-950 border border-gray-800 flex items-center justify-center text-lg shrink-0">
                      {catMeta.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-bold text-gray-500">#{idx + 1}</span>
                        {shortDate && (
                          <span className="text-[10px] font-semibold text-emerald-300">
                            {shortDate}
                          </span>
                        )}
                        {item.booking_ref && (
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-800/60 truncate max-w-[110px]">
                            {item.booking_ref}
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-bold text-white truncate mt-0.5">
                        {item.title}
                      </p>
                      {(item.location_from || item.location_to) && (
                        <p className="text-[11px] text-gray-400 truncate">
                          {item.location_from ? `${item.location_from} → ` : ''}
                          {item.location_to || ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    {item.cost_amount !== null && item.cost_amount !== undefined && (
                      <p className="text-xs font-extrabold text-emerald-300">
                        {formatMoney(item.cost_amount, item.cost_currency)}
                      </p>
                    )}
                    <span className="text-[10px] text-gray-500">
                      {isSelected ? 'Aktiv ●' : 'Details ›'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
