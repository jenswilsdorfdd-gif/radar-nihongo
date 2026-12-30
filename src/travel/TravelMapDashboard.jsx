// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1e: Mobile-First Reise-Dashboard
// Datei: src/travel/TravelMapDashboard.jsx
// Zweck: Kartenfreies, stressfreies Mobile-Dashboard (optimiert ab 320–360 px
//        Viewport-Breite, z. B. Samsung Galaxy S22) mit Schnellfilter-Pills
//        (Flüge, Züge, Fähren, Hotels, Mietwagen, Ziele), Fokus-Detailkarte
//        mit 1-Klick-Kopieren der Buchungsnummer, Buchungssperre (🔒 Sichern /
//        Sync-Schutz via is_locked), Google-Maps-Direktlink, Offline-Status &
//        KI-Ziel-Entdecker (read-only-fähig für Alexanders ?share=-Ansicht)
// =============================================================================

import React, { useMemo, useState } from 'react';
import { ITEM_CATEGORY_OPTIONS, BOOKING_STATUS_OPTIONS } from './travelApi';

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
  if (
    item?.lat !== null &&
    item?.lat !== undefined &&
    item?.lng !== null &&
    item?.lng !== undefined &&
    Number.isFinite(Number(item.lat)) &&
    Number.isFinite(Number(item.lng))
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      `${item.lat},${item.lng}`
    )}`;
  }
  const q = item?.location_to || item?.geo_label || item?.title || '';
  if (!q) return '';
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}

export default function TravelMapDashboard({
  items = [],
  activeCategory = 'all',
  onCategoryChange,
  selectedItemId = null,
  onSelectItem,
  canEdit = false,
  isReadOnlyGuest = false,
  onEditItem,
  onDeleteItem,
  onToggleLockItem,
  lockingItemId = null,
  onExplorePoint,
  onOpenExploreSearch,
  isOffline = false,
  offlineCachedAt = null,
  mode = 'stops', // 'stops' | 'tickets'
}) {
  const [copiedRefId, setCopiedRefId] = useState(null);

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

  const categoryCounts = useMemo(() => {
    const counts = { all: (items || []).length };
    for (const it of items || []) {
      const cat = it.category || 'other';
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [items]);

  const lockedCount = useMemo(
    () => (items || []).filter((it) => Boolean(it.is_locked)).length,
    [items]
  );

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
    <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-3 sm:space-y-4">
      {/* OFFLINE-HINWEIS (KOMPAKT FÜR SCHMALE DISPLAYS AB 320 PX) */}
      {(isOffline || offlineCachedAt) && (
        <div
          className={`w-full max-w-full min-w-0 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl sm:rounded-2xl border text-[10px] sm:text-[11px] flex items-center justify-between gap-2 ${
            isOffline
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
              : 'bg-gray-900/70 border-gray-800 text-gray-400'
          }`}
        >
          <span className="min-w-0 truncate">
            {isOffline
              ? '📡 Offline-Modus: Buchungsnummern lesbar'
              : `💾 Offline-Sicherung aktiv${
                  lockedCount > 0 ? ` • 🔒 ${lockedCount} gesichert` : ''
                }`}
          </span>
          {offlineCachedAt && (
            <span className="shrink-0 text-[9px] sm:text-[10px] text-gray-500 whitespace-nowrap">
              {formatDateTime(offlineCachedAt)}
            </span>
          )}
        </div>
      )}

      {/* SCHNELLFILTER-PILLS + KI-ZIEL-ENTDECKER (OHNE NEGATIVE MARGINS) */}
      <div className="w-full max-w-full min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="w-full max-w-full min-w-0 flex items-center gap-1.5 sm:gap-2 overflow-x-auto pb-1 no-scrollbar">
          {QUICK_FILTERS.map((f) => {
            const count = categoryCounts[f.value] || 0;
            const isActive = activeCategory === f.value;
            return (
              <button
                key={f.value}
                type="button"
                onClick={() => onCategoryChange && onCategoryChange(f.value)}
                className={`shrink-0 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full text-[11px] sm:text-xs font-bold border transition-all flex items-center gap-1 sm:gap-1.5 ${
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

        {!isReadOnlyGuest && canEdit && onOpenExploreSearch && (
          <button
            type="button"
            onClick={onOpenExploreSearch}
            className="w-full sm:w-auto shrink-0 px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/40 text-[11px] sm:text-xs font-bold text-cyan-200 transition-colors text-center"
          >
            ✨ Ziel & Anreise erkunden
          </button>
        )}
      </div>

      {/* STRESSFREI-FOKUS-DETAIL-ANSICHT (AUSBRUCHSSICHER AUF 320–360 PX) */}
      {selectedItem && (
        <div
          className={`w-full max-w-full min-w-0 rounded-2xl sm:rounded-3xl bg-gray-900 border-2 shadow-2xl overflow-hidden ${
            selectedItem.is_locked ? 'border-amber-500/60' : 'border-emerald-500/60'
          }`}
        >
          <div className="p-3 sm:p-5 bg-gradient-to-r from-emerald-950/60 via-gray-900 to-gray-900 border-b border-gray-800 flex items-start justify-between gap-2 sm:gap-3">
            <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-gray-950 border border-emerald-500/40 flex items-center justify-center text-xl sm:text-2xl shrink-0">
                {(ITEM_CATEGORY_OPTIONS.find((c) => c.value === selectedItem.category) || { icon: '🧳' }).icon}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                  <span className="text-[10px] sm:text-[11px] font-bold uppercase text-emerald-300">
                    {(ITEM_CATEGORY_OPTIONS.find((c) => c.value === selectedItem.category) || { label: selectedItem.category }).label}
                  </span>
                  <span className="text-[10px] px-1.5 sm:px-2 py-0.5 rounded-full bg-gray-800 text-gray-200 border border-gray-700">
                    {(BOOKING_STATUS_OPTIONS.find((s) => s.value === selectedItem.booking_status) || { label: selectedItem.booking_status }).label}
                  </span>
                  {selectedItem.is_locked && (
                    <span
                      title="Diese Buchung ist geprüft und beim Google-Drive-Sync vor Überschreiben geschützt."
                      className="text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-200 border border-amber-500/40"
                    >
                      {isReadOnlyGuest ? '🔒 Geprüft' : '🔒 Gesichert'}
                    </span>
                  )}
                </div>
                <h3 className="text-sm sm:text-lg font-extrabold text-white mt-0.5 leading-snug break-words">
                  {selectedItem.title}
                </h3>
                {selectedItem.provider && (
                  <p className="text-[11px] sm:text-xs text-gray-300 mt-0.5 break-words">
                    {selectedItem.provider}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectItem && onSelectItem(null)}
              aria-label="Fokus-Ansicht schließen"
              className="shrink-0 px-2 sm:px-2.5 py-1 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-bold text-gray-300"
            >
              ✕
            </button>
          </div>

          <div className="p-3 sm:p-5 space-y-3 sm:space-y-4">
            {/* PROMINENTE BUCHUNGSNUMMER + PREIS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              <div className="p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl bg-gray-950 border border-cyan-500/40 flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0 flex-1">
                  <p className="text-[9px] sm:text-[10px] uppercase tracking-wider text-cyan-300 font-bold">
                    Buchungsnummer / Ref.
                  </p>
                  <p className="text-sm sm:text-base font-mono font-extrabold text-white break-all sm:truncate mt-0.5">
                    {selectedItem.booking_ref || 'Keine Nummer'}
                  </p>
                </div>
                {selectedItem.booking_ref && (
                  <button
                    type="button"
                    onClick={() => handleCopyBookingRef(selectedItem)}
                    className="shrink-0 px-2.5 sm:px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-[11px] sm:text-xs font-bold text-white"
                  >
                    {copiedRefId === selectedItem.id ? 'Kopiert ✓' : 'Kopieren'}
                  </button>
                )}
              </div>

              <div className="p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl bg-gray-950 border border-gray-800 flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <p className="text-[9px] sm:text-[10px] uppercase tracking-wider text-gray-400 font-bold">
                    Preis / Kosten
                  </p>
                  <p className="text-sm sm:text-base font-extrabold text-emerald-300 mt-0.5">
                    {selectedItem.cost_amount !== null && selectedItem.cost_amount !== undefined
                      ? formatMoney(selectedItem.cost_amount, selectedItem.cost_currency)
                      : 'Kein Betrag hinterlegt'}
                  </p>
                </div>
              </div>
            </div>

            {/* ROUTE & ZEITEN */}
            <div className="p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl bg-gray-950/80 border border-gray-800 space-y-1.5 sm:space-y-2 text-[11px] sm:text-xs min-w-0">
              {(selectedItem.location_from || selectedItem.location_to) && (
                <div className="flex items-start gap-2 min-w-0">
                  <span className="text-gray-500 shrink-0">Route:</span>
                  <span className="text-gray-100 font-semibold min-w-0 break-words">
                    {selectedItem.location_from || '—'} → {selectedItem.location_to || '—'}
                  </span>
                </div>
              )}
              {(selectedItem.starts_at || selectedItem.ends_at) && (
                <div className="flex items-start gap-2 min-w-0">
                  <span className="text-gray-500 shrink-0">Zeit:</span>
                  <span className="text-gray-100 font-semibold min-w-0 break-words">
                    {formatDateTime(selectedItem.starts_at) || '—'}
                    {selectedItem.ends_at ? ` bis ${formatDateTime(selectedItem.ends_at)}` : ''}
                  </span>
                </div>
              )}
              {selectedItem.notes && (
                <div className="pt-1.5 border-t border-gray-800/80 text-gray-300 whitespace-pre-line break-words [overflow-wrap:anywhere] leading-relaxed">
                  {selectedItem.notes}
                </div>
              )}
            </div>

            {/* GESPEICHERTE KI-HIGHLIGHTS & ANREISE-INFOS (FALLS VORHANDEN) */}
            {selectedItem.ai_insights && (
              <div className="p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl bg-emerald-950/25 border border-emerald-500/30 space-y-2 min-w-0">
                <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                  ✨ Ziel-Kurzinfo & Highlights
                </p>
                {selectedItem.ai_insights.short_description && (
                  <p className="text-[11px] sm:text-xs text-gray-200 leading-relaxed break-words">
                    {selectedItem.ai_insights.short_description}
                  </p>
                )}
                {Array.isArray(selectedItem.ai_insights.highlights) &&
                  selectedItem.ai_insights.highlights.length > 0 && (
                    <ul className="space-y-1.5">
                      {selectedItem.ai_insights.highlights.map((hl, idx) => (
                        <li
                          key={idx}
                          className="text-[11px] sm:text-xs text-gray-300 bg-gray-950/70 rounded-xl px-2.5 sm:px-3 py-1.5 sm:py-2 border border-gray-800 break-words"
                        >
                          <strong className="text-white">{hl.title}:</strong> {hl.description}
                        </li>
                      ))}
                    </ul>
                  )}
              </div>
            )}

            {/* AKTIONS-LEISTE FÜR DIESES ZIEL */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-0.5">
              {!isReadOnlyGuest && canEdit && onToggleLockItem && (
                <button
                  type="button"
                  onClick={() => onToggleLockItem(selectedItem)}
                  disabled={lockingItemId === selectedItem.id}
                  title={
                    selectedItem.is_locked
                      ? 'Sync-Schutz aufheben, damit Google Drive diesen Baustein wieder aktualisieren darf'
                      : 'Geprüfte Buchung einfrieren: Google-Drive-Sync überspringt diesen Baustein und seinen Beleg künftig'
                  }
                  className={`px-3 sm:px-3.5 py-1.5 sm:py-2 rounded-xl border text-[11px] sm:text-xs font-extrabold transition-colors disabled:opacity-50 ${
                    selectedItem.is_locked
                      ? 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-500/50 text-amber-200'
                      : 'bg-emerald-600/25 hover:bg-emerald-600/40 border-emerald-500/50 text-emerald-100'
                  }`}
                >
                  {lockingItemId === selectedItem.id
                    ? 'Speichert...'
                    : selectedItem.is_locked
                    ? '🔓 Gesichert (Entsperren)'
                    : '🔒 Buchung sichern'}
                </button>
              )}

              {buildGoogleMapsLink(selectedItem) && (
                <a
                  href={buildGoogleMapsLink(selectedItem)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-[11px] sm:text-xs font-bold text-gray-100"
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
                  className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/40 text-[11px] sm:text-xs font-bold text-cyan-200"
                >
                  ✨ Anreise & Highlights
                </button>
              )}

              {!isReadOnlyGuest && canEdit && onEditItem && (
                <button
                  type="button"
                  onClick={() => onEditItem(selectedItem)}
                  className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-[11px] sm:text-xs font-semibold text-gray-200"
                >
                  ✏️ Bearbeiten
                </button>
              )}

              {!isReadOnlyGuest && canEdit && onDeleteItem && (
                <button
                  type="button"
                  onClick={() => onDeleteItem(selectedItem)}
                  disabled={Boolean(selectedItem.is_locked)}
                  title={
                    selectedItem.is_locked
                      ? 'Gesicherte Buchung zuerst entsperren, um sie zu löschen'
                      : 'Baustein löschen'
                  }
                  className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] sm:text-xs font-semibold text-red-300"
                >
                  🗑️ Löschen
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* KOMPAKTE, SCHNELL TIPPBARE ETAPPEN- / TICKET-AUSWAHL */}
      <div className="w-full max-w-full min-w-0 space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5 sm:px-1 min-w-0">
          <h3 className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-gray-400 truncate">
            {mode === 'tickets'
              ? `Tickets & Nummern (${filteredItems.length})`
              : `Etappen & Ziele (${filteredItems.length})`}
          </h3>
          {selectedItem && (
            <button
              type="button"
              onClick={() => onSelectItem && onSelectItem(null)}
              className="shrink-0 text-[10px] sm:text-[11px] text-cyan-400 hover:text-cyan-300 font-semibold"
            >
              Schließen
            </button>
          )}
        </div>

        {filteredItems.length === 0 ? (
          <div className="p-5 sm:p-6 rounded-2xl bg-gray-900/70 border border-dashed border-gray-800 text-center space-y-1.5">
            <p className="text-xs sm:text-sm font-semibold text-gray-300">
              Keine Einträge für diesen Filter
            </p>
            <p className="text-[11px] sm:text-xs text-gray-500">
              Wähle „Alle“ oder tippe auf „Ziel & Anreise erkunden“, um ein neues Zwischenziel anzulegen.
            </p>
          </div>
        ) : (
          <div className="w-full max-w-full grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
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
                  className={`w-full max-w-full min-w-0 overflow-hidden text-left p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl border transition-all flex items-center justify-between gap-2 sm:gap-3 ${
                    isSelected
                      ? item.is_locked
                        ? 'bg-amber-950/30 border-amber-500 shadow-lg'
                        : 'bg-emerald-950/40 border-emerald-500 shadow-lg'
                      : item.booking_status === 'cancelled'
                      ? 'bg-gray-900/40 border-red-900/40 opacity-60'
                      : item.is_locked
                      ? 'bg-gray-900/90 border-amber-500/30 hover:border-amber-500/60'
                      : 'bg-gray-900/80 border-gray-800 hover:border-gray-700'
                  }`}
                >
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-gray-950 border border-gray-800 flex items-center justify-center text-base sm:text-lg shrink-0">
                      {catMeta.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                        <span className="text-[10px] font-bold text-gray-500">#{idx + 1}</span>
                        {shortDate && (
                          <span className="text-[10px] font-semibold text-emerald-300">
                            {shortDate}
                          </span>
                        )}
                        {item.booking_ref && (
                          <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-cyan-950 text-cyan-300 border border-cyan-800/60 truncate max-w-[88px] sm:max-w-[110px]">
                            {item.booking_ref}
                          </span>
                        )}
                        {item.is_locked && (
                          <span
                            title="Buchung gesichert (Sync-Schutz aktiv)"
                            className="text-[10px] font-bold px-1 py-0.2 rounded bg-amber-950/80 text-amber-300 border border-amber-700/50"
                          >
                            🔒
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-bold text-white truncate mt-0.5">
                        {item.title}
                      </p>
                      {(item.location_from || item.location_to) && (
                        <p className="text-[10px] sm:text-[11px] text-gray-400 truncate">
                          {item.location_from ? `${item.location_from} → ` : ''}
                          {item.location_to || ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-right pl-1">
                    {item.cost_amount !== null && item.cost_amount !== undefined && (
                      <p className="text-[11px] sm:text-xs font-extrabold text-emerald-300 whitespace-nowrap">
                        {formatMoney(item.cost_amount, item.cost_currency)}
                      </p>
                    )}
                    <span className="text-[9px] sm:text-[10px] text-gray-500 whitespace-nowrap">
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
