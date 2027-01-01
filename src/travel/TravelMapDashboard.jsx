// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1g/8.1h: Mobile-First Reise-Dashboard
// Datei: src/travel/TravelMapDashboard.jsx
// Zweck: Kartenfreies, stressfreies Mobile-Dashboard (optimiert ab 320–360 px
//        Viewport-Breite, z. B. Samsung Galaxy S22) mit Schnellfilter-Pills
//        (Flüge, Züge, Fähren, Hotels, Mietwagen, Ziele), Fokus-Detailkarte
//        mit 1-Klick-Kopieren der Buchungsnummer, Buchungssperre (🔒 Sichern /
//        Sync-Schutz via is_locked), klickbaren Buchungsbelegen vorne (bei
//        DE+JP-Doppelbelegen automatisch nur DE), Flughafen-/QR-Schnellzugriff
//        (Ticket + Ausweise/QR-Codes mit 1 Klick), personalisierten Alex/Jens-
//        Badges, direktem Aufruf über signierte Supabase-Storage-URLs (ohne
//        Google-Drive-Login unterwegs), zentraler Dokumenten- & Ausweis-Liste
//        hinten (inkl. DE & JP), Google-Maps-Direktlink, Offline-Status &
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

const DOC_FILTER_OPTIONS = [
  { value: 'all', label: 'Alle', icon: '📂' },
  { value: 'airport_id', label: 'Ausweis & QR', icon: '🪪' },
  { value: 'flight', label: 'Flug', icon: '✈️' },
  { value: 'train', label: 'Zug', icon: '🚆' },
  { value: 'hotel', label: 'Hotel', icon: '🏨' },
  { value: 'other', label: 'Sonstiges', icon: '📄' },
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

// =============================================================================
// STUFE 8.1f/8.1g: SMARTPHONE-TAUGLICHE DOKUMENT-HELPER (VORNE DE, HINTEN ALLE)
// =============================================================================

function getDocIcon(category) {
  switch (category) {
    case 'qr':
      return '📱';
    case 'identity':
      return '🪪';
    case 'flight':
      return '✈️';
    case 'train':
      return '🚆';
    case 'ferry':
      return '⛴️';
    case 'car_rental':
      return '🚗';
    case 'hotel':
      return '🏨';
    case 'planning':
      return '📊';
    default:
      return '📄';
  }
}

function extractDocPerson(doc) {
  if (doc?.person) {
    const clean = String(doc.person).trim();
    if (clean) return clean;
  }
  const raw = `${doc?.label || ''} ${doc?.file_name || ''}`
    .replace(/\.[a-z0-9]{2,5}$/i, '');
  const tokens = raw
    .split(/[^a-zA-ZäöüÄÖÜß]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  if (tokens.includes('jens')) return 'Jens';
  if (tokens.includes('alex') || tokens.includes('alexander')) return 'Alex';
  return null;
}

function detectDocBadge(doc) {
  const nameLower = String(doc?.file_name || doc?.label || '').toLowerCase();
  const mime = String(doc?.mime_type || '').toLowerCase();
  let type = 'PDF';
  if (mime === 'application/vnd.google-apps.spreadsheet' || nameLower.includes('(tabelle)')) {
    type = 'Sheet';
  } else if (mime.startsWith('image/') || /\.(png|jpe?g|webp|heic)$/i.test(nameLower)) {
    type = 'Bild';
  } else if (mime === 'application/vnd.google-apps.document') {
    type = 'PDF';
  } else if (!nameLower.endsWith('.pdf') && !nameLower.includes('pdf') && mime && mime !== 'application/pdf') {
    type = 'Datei';
  }

  const lang = doc?.language_tag || (
    /(japanisch|_jp\b|\(jp\b)/i.test(nameLower)
      ? 'JP'
      : /(deutsch|_de\b|\(de\b)/i.test(nameLower)
      ? 'DE'
      : null
  );

  const person = extractDocPerson(doc);
  const isMirrored = Boolean(doc?.storage_path) && doc?.storage_status !== 'drive_only';

  return { lang, type, person, isMirrored };
}

// Kürzt Dokumentnamen gezielt für schmale Smartphones (320–360 px) auf den Kern;
// der Personenname (Alex / Jens) wird als eigener unabschneidbarer Pill-Badge rechts gezeigt.
function buildShortMobileDocTitle(doc) {
  let text = String(doc?.label || doc?.file_name || 'Dokument').trim();

  // Technische Suffixe & separaten Personennamen am Ende entfernen (steht als eigenes Badge rechts)
  text = text
    .replace(/\s*\((?:DE|JP|EN)?(?:,\s*)?(?:PDF|Bild|Doc|Tabelle|Datei)\)\s*$/i, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/\s*[•·\-–]\s*(?:Jens|Alex|Alexander)\s*$/i, '')
    .replace(/^Flugticket\s+/i, 'Flug ')
    .replace(/^Zugticket\s+/i, 'Zug ')
    .replace(/^Zug\s+Hinfahrt\s+/i, 'Zug Hin ')
    .replace(/^Zug\s+Rückfahrt\s+/i, 'Zug Rück ')
    .replace(/^Zahlungsbeleg\s+Flug/i, 'Zahlung Flug')
    .replace(/\s+Hbf\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Falls der Titel nach dem Entfernen nur noch leer wäre, Original zurückgeben
  return text || 'Dokument';
}

function getAllLinkedDocsForItem(item, tripDocuments = []) {
  const fromDetails = Array.isArray(item?.details_json?.documents)
    ? item.details_json.documents
    : [];
  const fromTrip = Array.isArray(tripDocuments)
    ? tripDocuments.filter(
        (d) =>
          Array.isArray(d?.linked_item_ids) &&
          item?.id &&
          d.linked_item_ids.includes(item.id)
      )
    : [];

  // Trip-Katalog-Einträge bevorzugen, falls sie frischere storage_path-/person-Daten enthalten
  const byKey = new Map();
  for (const d of fromDetails) {
    if (!d?.url && !d?.storage_path) continue;
    const key = d.id || d.url || d.storage_path;
    byKey.set(key, d);
  }
  for (const d of fromTrip) {
    if (!d?.url && !d?.storage_path) continue;
    const key = d.id || d.url || d.storage_path;
    const prev = byKey.get(key) || {};
    byKey.set(key, { ...prev, ...d });
  }
  return Array.from(byKey.values());
}

// Regel für VORNE (Etappe / Fahrt):
// 1. Gibt es deutsche UND japanische Version -> vorne NUR die deutsche Version verlinken.
// 2. Gibt es E-Ticket UND Zahlungsbeleg -> vorne Zahlungsbeleg ausblenden (bleibt hinten).
function selectPrimaryFrontDocs(rawDocs = []) {
  if (!Array.isArray(rawDocs) || rawDocs.length === 0) return [];

  let list = [...rawDocs];

  const hasGerman = list.some((d) => detectDocBadge(d).lang === 'DE');
  const hasJapanese = list.some((d) => detectDocBadge(d).lang === 'JP');

  if (hasGerman && hasJapanese) {
    list = list.filter((d) => detectDocBadge(d).lang !== 'JP');
  }

  const hasRealFlightTicket = list.some((d) => {
    const n = String(d?.file_name || d?.label || '').toLowerCase();
    return (
      n.includes('e-ticket') ||
      n.includes('eticket') ||
      (d.category === 'flight' && !n.includes('zahlung'))
    );
  });
  if (hasRealFlightTicket) {
    list = list.filter((d) => {
      const n = String(d?.file_name || d?.label || '').toLowerCase();
      return !n.includes('beleg-zahlung') && !n.includes('zahlungsbeleg');
    });
  }

  return list;
}

export default function TravelMapDashboard({
  items = [],
  tripDocuments = [],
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
  onReorderItems = null,
  onResetItemsOrder = null,
  reorderingItems = false,
  onOpenDocument = null,
  openingDocId = null,
  onExplorePoint,
  onOpenExploreSearch,
  isOffline = false,
  offlineCachedAt = null,
  mode = 'stops', // 'stops' | 'tickets'
}) {
  const [copiedRefId, setCopiedRefId] = useState(null);
  const [docCategoryFilter, setDocCategoryFilter] = useState('all');
  const [isReorderMode, setIsReorderMode] = useState(false);

  const canReorder = Boolean(
    canEdit && !isReadOnlyGuest && onReorderItems && mode === 'stops' && (items || []).length > 1
  );
  const reorderActive = Boolean(isReorderMode && canReorder);

  const hasManualOrder = useMemo(
    () => (items || []).some((it) => Number(it.sort_order || 0) > 0),
    [items]
  );

  const handleToggleReorderMode = () => {
    if (!canReorder) return;
    if (!isReorderMode) {
      if (activeCategory !== 'all' && onCategoryChange) {
        onCategoryChange('all');
      }
      if (selectedItemId && onSelectItem) {
        onSelectItem(null);
      }
      setIsReorderMode(true);
    } else {
      setIsReorderMode(false);
    }
  };

  const handleMoveItem = (index, direction) => {
    if (!onReorderItems || reorderingItems || isOffline) return;
    const list = Array.isArray(items) ? items : [];
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= list.length) return;
    const next = [...list];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    onReorderItems(next);
  };

  // Zentrale Dokumentenliste (Fallback: aus item.details_json.documents zusammenbauen, falls tripDocuments leer)
  const allDocuments = useMemo(() => {
    const base = Array.isArray(tripDocuments) ? tripDocuments : [];
    const seen = new Set();
    const out = [];

    for (const d of base) {
      if (!d?.url && !d?.storage_path) continue;
      const key = d.id || d.url || d.storage_path;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(d);
    }

    if (out.length === 0 && Array.isArray(items)) {
      for (const it of items) {
        const docs = Array.isArray(it?.details_json?.documents)
          ? it.details_json.documents
          : [];
        for (const d of docs) {
          if (!d?.url && !d?.storage_path) continue;
          const key = d.id || d.url || d.storage_path;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push(d);
        }
      }
    }

    return out;
  }, [tripDocuments, items]);

  const mirroredDocStats = useMemo(() => {
    let mirrored = 0;
    let mirrorable = 0;
    for (const d of allDocuments) {
      if (d.storage_status === 'drive_only' || d.category === 'planning') continue;
      mirrorable += 1;
      if (d.storage_path && d.storage_status === 'mirrored') {
        mirrored += 1;
      }
    }
    return { mirrored, mirrorable };
  }, [allDocuments]);

  // Ausweise & QR-Codes für den Flughafen-/Gate-Schnellzugriff
  const airportIdentityAndQrDocs = useMemo(
    () =>
      allDocuments.filter(
        (d) => d.category === 'qr' || d.category === 'identity'
      ),
    [allDocuments]
  );

  // Dokumente nach Filter für den zentralen Bereich hinten im Tab "Tickets"
  const filteredCentralDocs = useMemo(() => {
    const docs = allDocuments;
    if (docCategoryFilter === 'all') return docs;
    if (docCategoryFilter === 'airport_id') {
      return docs.filter((d) => d.category === 'qr' || d.category === 'identity');
    }
    if (docCategoryFilter === 'other') {
      return docs.filter(
        (d) => !['qr', 'identity', 'flight', 'train', 'hotel'].includes(d.category)
      );
    }
    return docs.filter((d) => d.category === docCategoryFilter);
  }, [allDocuments, docCategoryFilter]);

  const docFilterCounts = useMemo(() => {
    const counts = {
      all: allDocuments.length,
      airport_id: 0,
      flight: 0,
      train: 0,
      hotel: 0,
      other: 0,
    };
    for (const d of allDocuments) {
      if (d.category === 'qr' || d.category === 'identity') {
        counts.airport_id += 1;
      } else if (d.category === 'flight') {
        counts.flight += 1;
      } else if (d.category === 'train') {
        counts.train += 1;
      } else if (d.category === 'hotel') {
        counts.hotel += 1;
      } else {
        counts.other += 1;
      }
    }
    return counts;
  }, [allDocuments]);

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

  // Vorne am ausgewählten Reiseabschnitt: Bei DE + JP nur die deutsche Version
  const selectedItemFrontDocs = useMemo(() => {
    if (!selectedItem) return [];
    const allLinked = getAllLinkedDocsForItem(selectedItem, allDocuments);
    return selectPrimaryFrontDocs(allLinked);
  }, [selectedItem, allDocuments]);

  const selectedItemHiddenJpCount = useMemo(() => {
    if (!selectedItem) return 0;
    const allLinked = getAllLinkedDocsForItem(selectedItem, allDocuments);
    const hasJp = allLinked.some((d) => detectDocBadge(d).lang === 'JP');
    const frontHasJp = selectedItemFrontDocs.some((d) => detectDocBadge(d).lang === 'JP');
    return hasJp && !frontHasJp ? 1 : 0;
  }, [selectedItem, allDocuments, selectedItemFrontDocs]);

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

  // Einheitlicher Dokument-Button (nutzt Supabase-Signatur-URL, sobald gespiegelt; sonst Google Drive)
  const renderDocumentButton = (doc, variant = 'central') => {
    const badge = detectDocBadge(doc);
    const docKey = doc.id || doc.storage_path || doc.url;
    const isOpening = Boolean(openingDocId && openingDocId === docKey);
    const useSignedSupabase = Boolean(onOpenDocument && doc.storage_path);

    let containerClass =
      'w-full max-w-full min-w-0 px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-xl border transition-colors flex items-center justify-between gap-2 text-left disabled:opacity-60';
    let titleClass = 'text-[11px] sm:text-xs font-bold text-white truncate';
    let typeBadgeClass =
      'text-[9px] font-bold px-1.5 py-0.5 rounded bg-gray-800 text-cyan-200 whitespace-nowrap';

    if (variant === 'front') {
      containerClass +=
        ' bg-emerald-600/20 hover:bg-emerald-600/35 active:bg-emerald-600/45 border-emerald-500/45';
      typeBadgeClass =
        'text-[9px] font-bold px-1.5 py-0.5 rounded bg-black/35 text-emerald-100 whitespace-nowrap';
    } else if (variant === 'airport_id') {
      containerClass +=
        ' bg-amber-500/15 hover:bg-amber-500/25 active:bg-amber-500/35 border-amber-500/45';
      titleClass = 'text-[11px] sm:text-xs font-bold text-amber-100 truncate';
      typeBadgeClass =
        'text-[9px] font-bold px-1.5 py-0.5 rounded bg-black/35 text-amber-200 whitespace-nowrap';
    } else {
      containerClass +=
        ' bg-gray-950/90 hover:bg-gray-800/90 border-gray-800 hover:border-cyan-500/50';
    }

    const personBadgeClass =
      badge.person === 'Alex'
        ? 'text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-violet-500/25 text-violet-100 border border-violet-400/50 whitespace-nowrap'
        : 'text-[9px] font-extrabold px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-100 border border-sky-400/50 whitespace-nowrap';

    const innerContent = (
      <>
        <span className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1">
          <span className="text-sm sm:text-base shrink-0">{getDocIcon(doc.category)}</span>
          <span className={titleClass}>{buildShortMobileDocTitle(doc)}</span>
        </span>
        <span className="shrink-0 flex items-center gap-1">
          {badge.person && (
            <span className={personBadgeClass}>{badge.person}</span>
          )}
          {badge.lang && (
            <span
              className={`text-[9px] font-extrabold px-1.5 py-0.5 rounded border whitespace-nowrap ${
                badge.lang === 'JP'
                  ? 'bg-rose-950/80 text-rose-200 border-rose-700/60'
                  : 'bg-emerald-950/80 text-emerald-200 border-emerald-700/60'
              }`}
            >
              {badge.lang}
            </span>
          )}
          <span
            title={
              badge.isMirrored
                ? 'Sicher in Supabase gespiegelt (direkter Abruf ohne Google-Drive-Login)'
                : 'Direktlink zu Google Drive'
            }
            className={typeBadgeClass}
          >
            {isOpening
              ? 'Lädt...'
              : `${badge.type}${badge.isMirrored ? ' ✓' : ' ↗'}`}
          </span>
        </span>
      </>
    );

    if (useSignedSupabase) {
      return (
        <button
          key={docKey}
          type="button"
          onClick={() => onOpenDocument(doc)}
          disabled={isOpening}
          className={containerClass}
        >
          {innerContent}
        </button>
      );
    }

    return (
      <a
        key={docKey}
        href={doc.url}
        target="_blank"
        rel="noopener noreferrer"
        className={containerClass}
      >
        {innerContent}
      </a>
    );
  };

  const isAirportOrTrainSelected =
    selectedItem && ['flight', 'train'].includes(selectedItem.category);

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
        <div className="w-full max-w-full min-w-0 flex flex-wrap items-center gap-1.5 sm:gap-2">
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

            {/* STUFE 8.1f/8.1g: FLUGHAFEN- / GATE-SCHNELLZUGRIFF ODER KLICKBARER BELEG VORNE */}
            {(selectedItemFrontDocs.length > 0 || isAirportOrTrainSelected) && (
              <div
                className={`p-2.5 sm:p-3.5 rounded-xl sm:rounded-2xl border space-y-2 min-w-0 ${
                  isAirportOrTrainSelected
                    ? 'bg-cyan-950/30 border-cyan-500/40'
                    : 'bg-gray-950/90 border-emerald-500/35'
                }`}
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <p
                    className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider truncate ${
                      isAirportOrTrainSelected ? 'text-cyan-300' : 'text-emerald-300'
                    }`}
                  >
                    {selectedItem.category === 'flight'
                      ? '✈️ Flughafen- & Gate-Schnellzugriff'
                      : selectedItem.category === 'train'
                      ? '🚆 Ticket- & Ausweis-Schnellzugriff'
                      : '📄 Buchungsbeleg öffnen'}
                  </p>
                  {selectedItemHiddenJpCount > 0 && (
                    <span className="shrink-0 text-[9px] sm:text-[10px] text-gray-400 whitespace-nowrap">
                      JP-Version unter Tickets
                    </span>
                  )}
                </div>

                {/* 1. Belege direkt zu dieser Verbindung / Etappe (vorne nur DE bei DE+JP; inkl. Alex/Jens-Badge) */}
                {selectedItemFrontDocs.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
                    {selectedItemFrontDocs.map((doc) =>
                      renderDocumentButton(doc, 'front')
                    )}
                  </div>
                )}

                {/* 2. Bei Flügen/Zügen zusätzlich Ausweise & QR-Codes mit 1 Klick */}
                {isAirportOrTrainSelected && (
                  <div className="pt-1.5 border-t border-cyan-500/20 space-y-1.5">
                    {airportIdentityAndQrDocs.length > 0 ? (
                      <>
                        <p className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-amber-200/90">
                          🪪 Ausweise & QR-Codes (1-Klick am Schalter/Gate)
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
                          {airportIdentityAndQrDocs.map((doc) =>
                            renderDocumentButton(doc, 'airport_id')
                          )}
                        </div>
                      </>
                    ) : (
                      <p className="text-[10px] sm:text-[11px] text-cyan-200/75 leading-snug">
                        💡 Tipp: Reisepass-, Ausweis- oder Visit-Japan-QR-Dateien einfach in den Drive-Ordner legen – erscheinen hier sofort gespiegelt als 1-Klick-Button.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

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
                      ? 'Sync-Schutz aufheben, damit Google Drive diese Station wieder aktualisieren darf'
                      : 'Geprüfte Buchung einfrieren: Google-Drive-Sync überspringt diese Station und ihren Beleg künftig'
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
                      : 'Station löschen'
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

      {/* STUFE 8.1f/8.1g: ZENTRALE TICKET-, BELEG- & AUSWEIS-LISTE HINTEN (INKL. DE & JP + SUPABASE-SPIEGEL) */}
      {mode === 'tickets' && (
        <div className="w-full max-w-full min-w-0 rounded-2xl bg-gray-900/90 border border-gray-800 p-2.5 sm:p-4 space-y-2.5 sm:space-y-3">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <h3 className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider text-cyan-300 truncate">
              📂 Tickets, Belege & Ausweise ({allDocuments.length})
            </h3>
            <span className="shrink-0 text-[9px] sm:text-[10px] text-gray-400 whitespace-nowrap">
              {mirroredDocStats.mirrored > 0
                ? `☁️ ${mirroredDocStats.mirrored}/${mirroredDocStats.mirrorable} gesichert`
                : 'DE & JP komplett'}
            </span>
          </div>

          {/* KOMPAKTE KATEGORIE-PILLS FÜR SCHNELLES FINDEN AM SMARTPHONE */}
          {allDocuments.length > 0 && (
            <div className="w-full max-w-full min-w-0 flex flex-wrap items-center gap-1.5">
              {DOC_FILTER_OPTIONS.map((df) => {
                const cnt = docFilterCounts[df.value] || 0;
                if (df.value !== 'all' && df.value !== 'airport_id' && cnt === 0) {
                  return null;
                }
                const active = docCategoryFilter === df.value;
                return (
                  <button
                    key={df.value}
                    type="button"
                    onClick={() => setDocCategoryFilter(df.value)}
                    className={`shrink-0 px-2 sm:px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-bold border transition-colors flex items-center gap-1 ${
                      active
                        ? 'bg-cyan-600 border-cyan-500 text-white'
                        : 'bg-gray-950 border-gray-800 text-gray-300 hover:border-gray-700'
                    }`}
                  >
                    <span>{df.icon}</span>
                    <span>{df.label}</span>
                    <span
                      className={`text-[9px] px-1 rounded-full ${
                        active ? 'bg-black/25 text-white' : 'bg-gray-800 text-gray-400'
                      }`}
                    >
                      {cnt}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {allDocuments.length === 0 ? (
            <div className="p-3.5 sm:p-4 rounded-xl bg-gray-950/70 border border-dashed border-gray-800 text-center">
              <p className="text-[11px] sm:text-xs text-gray-400">
                Noch keine verknüpften PDFs geladen. Tippe oben auf „Aktualisieren“, um alle Tickets, Hotelbelege & Ausweise aus Google Drive in Supabase zu spiegeln.
              </p>
            </div>
          ) : filteredCentralDocs.length === 0 ? (
            <div className="p-3.5 sm:p-4 rounded-xl bg-gray-950/70 border border-dashed border-gray-800 text-center">
              <p className="text-[11px] sm:text-xs text-gray-400">
                {docCategoryFilter === 'airport_id'
                  ? 'Noch keine Ausweise oder QR-Codes im Drive-Ordner hinterlegt.'
                  : 'Keine Dokumente in dieser Kategorie.'}
              </p>
            </div>
          ) : (
            <div className="w-full max-w-full grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
              {filteredCentralDocs.map((doc) => {
                const isIdOrQr = doc.category === 'qr' || doc.category === 'identity';
                return renderDocumentButton(doc, isIdOrQr ? 'airport_id' : 'central');
              })}
            </div>
          )}
        </div>
      )}

      {/* KOMPAKTE, SCHNELL TIPPBARE STATIONEN- / TICKET-AUSWAHL */}
      <div className="w-full max-w-full min-w-0 space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5 sm:px-1 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <h3 className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-gray-400 truncate">
              {mode === 'tickets'
                ? `Tickets & Nummern (${filteredItems.length})`
                : `Stationen & Ziele (${reorderActive ? items.length : filteredItems.length})`}
            </h3>
            {mode === 'stops' && hasManualOrder && !reorderActive && (
              <span
                title="Manuelle Reihenfolge aktiv"
                className="shrink-0 text-[9px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/35 whitespace-nowrap"
              >
                ↕️ Angepasst
              </span>
            )}
          </div>

          <div className="shrink-0 flex items-center gap-1.5">
            {canReorder && (
              <button
                type="button"
                onClick={handleToggleReorderMode}
                disabled={isOffline && !reorderActive}
                title={
                  reorderActive
                    ? 'Sortieren-Modus beenden'
                    : 'Stationen flexibel umordnen (z. B. bei Taifun oder Umplanung)'
                }
                className={`px-2.5 sm:px-3 py-1 rounded-full text-[10px] sm:text-[11px] font-extrabold border transition-colors whitespace-nowrap disabled:opacity-45 ${
                  reorderActive
                    ? 'bg-emerald-600 hover:bg-emerald-500 border-emerald-400 text-white shadow'
                    : 'bg-gray-900 hover:bg-gray-800 border-amber-500/45 text-amber-200'
                }`}
              >
                {reorderActive ? '✓ Fertig' : '↕️ Sortieren'}
              </button>
            )}

            {selectedItem && !reorderActive && (
              <button
                type="button"
                onClick={() => onSelectItem && onSelectItem(null)}
                className="shrink-0 text-[10px] sm:text-[11px] text-cyan-400 hover:text-cyan-300 font-semibold"
              >
                Schließen
              </button>
            )}
          </div>
        </div>

        {/* STUFE 8.1h: INFO- & RESET-LEISTE IM SORTIEREN-MODUS */}
        {reorderActive && (
          <div className="w-full max-w-full min-w-0 p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-amber-500/10 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-[11px] sm:text-xs text-amber-100 leading-snug min-w-0">
              <strong className="text-amber-300">↕️ Sortier-Modus aktiv:</strong>{' '}
              Tippe <span className="font-bold">↑</span> oder <span className="font-bold">↓</span>, um Stationen flexibel umzuordnen.
              {reorderingItems ? ' Speichert...' : ' Jede Änderung wird sofort gesichert.'}
            </p>
            {hasManualOrder && onResetItemsOrder && (
              <button
                type="button"
                onClick={onResetItemsOrder}
                disabled={reorderingItems || isOffline}
                className="w-full sm:w-auto shrink-0 px-3 py-1.5 rounded-xl bg-gray-900 hover:bg-gray-800 disabled:opacity-45 border border-gray-700 text-[11px] font-bold text-gray-200 whitespace-nowrap"
              >
                ↺ Chronologisch zurücksetzen
              </button>
            )}
          </div>
        )}

        {reorderActive ? (
          <div className="w-full max-w-full grid grid-cols-1 gap-2">
            {items.map((item, idx) => {
              const catMeta = ITEM_CATEGORY_OPTIONS.find((c) => c.value === item.category) || {
                icon: '🧳',
                label: item.category,
              };
              const shortDate = formatShortDate(item.starts_at);
              const isFirst = idx === 0;
              const isLast = idx === items.length - 1;

              return (
                <div
                  key={item.id}
                  className={`w-full max-w-full min-w-0 overflow-hidden p-2.5 sm:p-3 rounded-xl sm:rounded-2xl border transition-all flex items-center justify-between gap-2 ${
                    item.is_locked
                      ? 'bg-gray-900/95 border-amber-500/40'
                      : 'bg-gray-900/90 border-gray-700/80'
                  }`}
                >
                  <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
                    <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-gray-950 border border-gray-800 flex flex-col items-center justify-center shrink-0">
                      <span className="text-sm sm:text-base leading-none">{catMeta.icon}</span>
                      <span className="text-[9px] font-extrabold text-amber-300 leading-none mt-0.5">
                        #{idx + 1}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {shortDate && (
                          <span className="text-[10px] font-semibold text-emerald-300">
                            {shortDate}
                          </span>
                        )}
                        {item.is_locked && (
                          <span className="text-[10px] font-bold text-amber-300">🔒</span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-bold text-white truncate">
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

                  {/* GROSSE DAUMENTAUGLICHE ↑ / ↓ BUTTONS (44×44 PX FÜR 320–360 PX SMARTPHONES) */}
                  <div className="shrink-0 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleMoveItem(idx, -1)}
                      disabled={isFirst || reorderingItems || isOffline}
                      aria-label={`${item.title} nach oben verschieben`}
                      title="Nach oben"
                      className="w-11 h-11 rounded-xl bg-gray-800 hover:bg-emerald-600/35 active:bg-emerald-600/50 disabled:opacity-30 disabled:cursor-not-allowed border border-gray-600 hover:border-emerald-400 text-lg font-extrabold text-white flex items-center justify-center transition-colors"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveItem(idx, 1)}
                      disabled={isLast || reorderingItems || isOffline}
                      aria-label={`${item.title} nach unten verschieben`}
                      title="Nach unten"
                      className="w-11 h-11 rounded-xl bg-gray-800 hover:bg-emerald-600/35 active:bg-emerald-600/50 disabled:opacity-30 disabled:cursor-not-allowed border border-gray-600 hover:border-emerald-400 text-lg font-extrabold text-white flex items-center justify-center transition-colors"
                    >
                      ↓
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-5 sm:p-6 rounded-2xl bg-gray-900/70 border border-dashed border-gray-800 text-center space-y-1.5">
            <p className="text-xs sm:text-sm font-semibold text-gray-300">
              Keine Stationen für diesen Filter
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
              const frontDocsCount = selectPrimaryFrontDocs(
                getAllLinkedDocsForItem(item, allDocuments)
              ).length;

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
                        {frontDocsCount > 0 && (
                          <span
                            title="Buchungsbeleg / Ticket direkt anklickbar"
                            className="text-[10px] font-bold px-1 py-0.2 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-700/50"
                          >
                            📄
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
