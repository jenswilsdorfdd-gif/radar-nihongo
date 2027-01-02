// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1j: Mobile-First Reise-Dashboard
// Datei: src/travel/TravelMapDashboard.jsx
// Zweck: Kartenfreies, stressfreies Mobile-Dashboard (optimiert ab 320–360 px
//        Viewport-Breite, z. B. Samsung Galaxy S22) mit:
//        - Reduziertem 4-Farben-System & Hell-/Dunkel-Modus via TravelUiKit
//        - Einfarbigen stilisierten Line-SVG-Icons (0 bunte Emojis)
//        - Einheitlichem 4-Varianten-Button-System
//        - Sauber getrennten Tabs: „Stationen“ (Route + Fokus-Detailkarte mit
//          Auto-Scroll) & „Tickets“ (ausschließlich Dokumenten-/Beleg-Liste)
//        - Echtem Pointer-Events Drag & Drop am Ziehgriff (Maus & Touch)
//          plus ↑/↓-Fallback, Buchungssperre (is_locked), 1-Klick-Kopieren
//          mit Icon-Blur, signierten Supabase-Belegen & Multi-User-Texten
// =============================================================================

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ITEM_CATEGORY_OPTIONS, BOOKING_STATUS_OPTIONS } from './travelApi';
import { TravelIcon, CategoryIcon, DocIcon } from './TravelUiKit';

const QUICK_FILTERS = [
  { value: 'all', label: 'Alle' },
  { value: 'flight', label: 'Flüge' },
  { value: 'train', label: 'Züge' },
  { value: 'ferry', label: 'Fähren' },
  { value: 'hotel', label: 'Hotels' },
  { value: 'car_rental', label: 'Mietwagen' },
  { value: 'activity', label: 'Ziele' },
];

const DOC_FILTER_OPTIONS = [
  { value: 'all', label: 'Alle' },
  { value: 'airport_id', label: 'Ausweis & QR' },
  { value: 'flight', label: 'Flug' },
  { value: 'train', label: 'Zug' },
  { value: 'hotel', label: 'Hotel' },
  { value: 'other', label: 'Sonstiges' },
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

function escapeRegExp(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const NON_FLIGHT_PREFIXES = new Set([
  'DE', 'JP', 'EN', 'EU', 'NR', 'NO', 'ID', 'QR', 'KG', 'KM', 'ST', 'AM', 'PM',
  'MO', 'DI', 'MI', 'DO', 'SA', 'SO', 'OK', 'VS', 'AB', 'AN', 'IN', 'IM', 'UM',
  'ZU', 'BI', 'CA', 'EX', 'JR', 'IC', 'EC', 'RE', 'RB', 'TG', 'HR', 'PL', 'CH',
  'AT', 'US', 'UK', 'GB', 'NL', 'BE', 'IT', 'ES', 'PT', 'SE', 'FI', 'DK', 'CZ',
]);

// Extrahiert die Flugnummer (z. B. NH218, LH 716, JL503) für Flüge aus details_json, Titel oder Notizen
function extractFlightNumber(item) {
  if (!item || item.category !== 'flight') return null;

  const explicit = String(
    item?.details_json?.flight_number || item?.flight_number || ''
  ).trim();
  if (explicit) return explicit.replace(/\s+/g, '').toUpperCase();

  // Bekannte Airline-Codes (inkl. 2-Buchstaben- & Alphanumerik-Codes wie 7G, U2, 5J, 6E)
  const knownAirlineRe =
    /\b(NH|JL|LH|LX|OS|AF|KL|BA|AY|SK|LO|EW|FR|U2|TK|EK|QR|EY|SQ|CX|KE|OZ|CI|BR|CA|MU|CZ|TG|VN|MH|GA|QF|NZ|UA|AA|DL|AC|MM|GK|BC|HD|7G|NU|FW|JH|IB|VY|AZ|TP|SN|A3|DY|WF|FI|SV|WY|GF|KU|RJ|MS|ET|SA|LA|AV|CM|WS|AS|B6|WN|NK|F9|VA|JQ|TR|AK|FD|VJ|5J|PR|AI|6E|DE)\s?(\d{2,4})\b/;
  // Allgemeiner Fallback für großgeschriebene IATA-Codes (z. B. XX123)
  const genericIataRe = /\b([A-Z]{2})\s?(\d{2,4})\b/g;

  const sources = [String(item.title || ''), String(item.notes || '')];
  for (const text of sources) {
    if (!text) continue;
    const knownMatch = text.match(knownAirlineRe);
    if (knownMatch) {
      const code = knownMatch[1].toUpperCase();
      const num = knownMatch[2];
      // DE + 4 Ziffern nur wenn kein IBAN-Fragment (IBAN hat direkt danach weitere Ziffern)
      if (code === 'DE' && new RegExp(`DE\s?${num}\d`).test(text)) {
        // überspringen
      } else {
        return `${code}${num}`;
      }
    }
    let m;
    genericIataRe.lastIndex = 0;
    while ((m = genericIataRe.exec(text)) !== null) {
      const code = m[1];
      const num = m[2];
      if (NON_FLIGHT_PREFIXES.has(code)) continue;
      if (Number(num) >= 2020 && Number(num) <= 2035 && num.length === 4) continue;
      return `${code}${num}`;
    }
  }
  return null;
}

// Stufe 8.1j: Position ohne Buchungsdokument und weder gesichert (is_locked) noch auf „Gebucht“/„Bestätigt“ -> Warnfarbe & nicht in Summe
function isUnbookedWithoutDoc(item, tripDocuments = []) {
  if (!item) return false;
  const status = String(item.booking_status || 'planned').trim().toLowerCase();
  if (status === 'cancelled') return false;
  if (Boolean(item.is_locked)) return false;
  if (status === 'booked' || status === 'confirmed') {
    return false;
  }
  const linkedDocs = getAllLinkedDocsForItem(item, tripDocuments);
  return linkedDocs.length === 0;
}

// Stufe 8.1j: Zahlungsstatus (Bezahlt / Offen) aus Excel-Sync (details_json.payment_status) oder Notizen ermitteln
function resolvePaymentStatus(item) {
  if (!item) return null;
  const bookingStatus = String(item.booking_status || 'planned').trim().toLowerCase();
  if (bookingStatus === 'cancelled') return null;

  const rawStatus = String(
    item?.details_json?.payment_status ?? item?.payment_status ?? ''
  )
    .trim()
    .toLowerCase();

  if (
    rawStatus === 'paid' ||
    rawStatus === 'bezahlt' ||
    rawStatus === 'ja' ||
    item?.details_json?.is_paid === true
  ) {
    return 'paid';
  }
  if (
    rawStatus === 'open' ||
    rawStatus === 'offen' ||
    rawStatus === 'unpaid' ||
    rawStatus === 'nein' ||
    item?.details_json?.is_paid === false
  ) {
    return 'open';
  }

  const notesLower = String(item.notes || '').toLowerCase();
  if (/zahlungsstatus:\s*bezahlt|\[bezahlt\]/i.test(notesLower)) return 'paid';
  if (/zahlungsstatus:\s*offen|\[offen\]/i.test(notesLower)) return 'open';

  const amount = Number(item.cost_amount);
  if (Number.isFinite(amount) && amount > 0) {
    return 'open';
  }
  return null;
}

// =============================================================================
// SMARTPHONE-TAUGLICHE DOKUMENT-HELPER (NEUTRAL & MULTI-USER-FÄHIG)
// =============================================================================

function extractDocPerson(doc) {
  if (doc?.person) {
    const clean = String(doc.person).trim();
    if (clean) return clean;
  }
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
  } else if (
    !nameLower.endsWith('.pdf') &&
    !nameLower.includes('pdf') &&
    mime &&
    mime !== 'application/pdf'
  ) {
    type = 'Datei';
  }

  const lang =
    doc?.language_tag ||
    (/(japanisch|_jp\b|\(jp\b)/i.test(nameLower)
      ? 'JP'
      : /(deutsch|_de\b|\(de\b)/i.test(nameLower)
      ? 'DE'
      : null);

  const person = extractDocPerson(doc);
  const isMirrored = Boolean(doc?.storage_path) && doc?.storage_status !== 'drive_only';

  return { lang, type, person, isMirrored };
}

// Kürzt Dokumentnamen gezielt für schmale Smartphones (320–360 px) auf den Kern
function buildShortMobileDocTitle(doc) {
  let text = String(doc?.label || doc?.file_name || 'Dokument').trim();
  const person = extractDocPerson(doc);

  text = text
    .replace(/\s*\((?:DE|JP|EN)?(?:,\s*)?(?:PDF|Bild|Doc|Tabelle|Datei)\)\s*$/i, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '');

  if (person) {
    const personSuffix = new RegExp(`\\s*[•·\\-–]\\s*${escapeRegExp(person)}\\s*$`, 'i');
    text = text.replace(personSuffix, '');
  }

  text = text
    .replace(/^Flugticket\s+/i, 'Flug ')
    .replace(/^Zugticket\s+/i, 'Zug ')
    .replace(/^Zug\s+Hinfahrt\s+/i, 'Zug Hin ')
    .replace(/^Zug\s+Rückfahrt\s+/i, 'Zug Rück ')
    .replace(/^Zahlungsbeleg\s+Flug/i, 'Zahlung Flug')
    .replace(/\s+Hbf\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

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
// 2. Gibt es E-Ticket UND Zahlungsbeleg -> vorne Zahlungsbeleg ausblenden (bleibt unter Tickets).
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
  isOwnerRole = false,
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

  // Pointer-Drag-&-Drop-Zustand für Maus & Touch (ohne HTML5-DnD-Mobile-Bugs)
  const [draggingIndex, setDraggingIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const dragPointerIdRef = useRef(null);
  const rowRefs = useRef([]);

  // Ref für sanftes Auto-Scroll zur geöffneten Detailansicht (Punkt 7)
  const detailCardRef = useRef(null);

  const canReorder = Boolean(
    canEdit && !isReadOnlyGuest && onReorderItems && mode === 'stops' && (items || []).length > 1
  );
  const reorderActive = Boolean(isReorderMode && canReorder);

  const hasManualOrder = useMemo(
    () => (items || []).some((it) => Number(it.sort_order || 0) > 0),
    [items]
  );

  // Beim Öffnen einer Station sauber auf die Detailansicht scrollen
  useEffect(() => {
    if (mode !== 'stops' || !selectedItemId || reorderActive) return;
    if (typeof window === 'undefined') return;
    const rafId = window.requestAnimationFrame(() => {
      const el = detailCardRef.current;
      if (!el || typeof el.scrollIntoView !== 'function') return;
      const reduceMotion =
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({
        behavior: reduceMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [selectedItemId, mode, reorderActive]);

  // Sortier-Modus automatisch verlassen, wenn Tab gewechselt wird
  useEffect(() => {
    if (mode !== 'stops' && isReorderMode) {
      setIsReorderMode(false);
      setDraggingIndex(null);
      setDragOverIndex(null);
      dragPointerIdRef.current = null;
    }
  }, [mode, isReorderMode]);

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
      setDraggingIndex(null);
      setDragOverIndex(null);
      dragPointerIdRef.current = null;
    }
  };

  const commitReorder = (fromIndex, toIndex) => {
    if (!onReorderItems || reorderingItems || isOffline) return;
    const list = Array.isArray(items) ? items : [];
    if (
      fromIndex === null ||
      toIndex === null ||
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= list.length ||
      toIndex >= list.length
    ) {
      return;
    }
    const next = [...list];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    onReorderItems(next);
  };

  const handleMoveItem = (index, direction) => {
    commitReorder(index, index + direction);
  };

  // --- POINTER-EVENTS DRAG & DROP AM ZIEHGRIFF (MAUS + TOUCH) ---
  const handleDragStart = (e, idx) => {
    if (!reorderActive || reorderingItems || isOffline) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignorieren, falls Browser keine Capture-API unterstützt
    }
    dragPointerIdRef.current = e.pointerId;
    setDraggingIndex(idx);
    setDragOverIndex(idx);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(10);
      }
    } catch {
      // Haptik optional
    }
  };

  const handleDragMove = (e) => {
    if (draggingIndex === null || dragPointerIdRef.current !== e.pointerId) return;
    e.preventDefault();

    const y = e.clientY;

    // Sanftes Rand-Scrollen bei längeren Listen
    if (typeof window !== 'undefined') {
      const topEdge = 76;
      const bottomEdge = window.innerHeight - 96;
      if (y < topEdge) {
        window.scrollBy(0, -14);
      } else if (y > bottomEdge) {
        window.scrollBy(0, 14);
      }
    }

    const total = items.length;
    let targetIdx = draggingIndex;
    for (let i = 0; i < total; i += 1) {
      const el = rowRefs.current[i];
      if (!el) continue;
      const rect = el.getBoundingClientRect();
      const midY = rect.top + rect.height / 2;
      if (y < midY) {
        targetIdx = i;
        break;
      }
      targetIdx = i;
    }
    if (targetIdx !== dragOverIndex) {
      setDragOverIndex(targetIdx);
    }
  };

  const finishDrag = (e, shouldCommit) => {
    if (draggingIndex === null || dragPointerIdRef.current !== e.pointerId) return;
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignorieren
    }
    const fromIdx = draggingIndex;
    const toIdx = dragOverIndex;
    dragPointerIdRef.current = null;
    setDraggingIndex(null);
    setDragOverIndex(null);
    if (shouldCommit && toIdx !== null && toIdx !== fromIdx) {
      commitReorder(fromIdx, toIdx);
    }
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

  // Dokumente nach Filter für den Tab „Tickets“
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
    const base = Array.isArray(items) ? items : [];
    if (activeCategory && activeCategory !== 'all') {
      return base.filter((it) => it.category === activeCategory);
    }
    return base;
  }, [items, activeCategory]);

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

  // Einheitlicher Dokument-Button (strikte 4-Farben-Disziplin + einfarbige Line-Icons)
  const renderDocumentButton = (doc, variant = 'central') => {
    const badge = detectDocBadge(doc);
    const docKey = doc.id || doc.storage_path || doc.url;
    const isOpening = Boolean(openingDocId && openingDocId === docKey);
    const useSignedSupabase = Boolean(onOpenDocument && doc.storage_path);

    let containerClass =
      'w-full max-w-full min-w-0 min-h-[42px] px-2.5 sm:px-3 py-2 rounded-[10px] border transition-colors flex items-center justify-between gap-2 text-left disabled:opacity-60';
    let iconTone = 'rp-text-2';

    if (variant === 'front') {
      containerClass += ' rp-card-interactive rp-border-brand';
      iconTone = 'rp-text-brand';
    } else if (variant === 'airport_id') {
      containerClass += ' rp-card-interactive rp-border-highlight';
      iconTone = 'rp-text-highlight';
    } else {
      containerClass += ' rp-card-interactive';
      iconTone = 'rp-text-marker';
    }

    const innerContent = (
      <>
        <span className="flex items-center gap-2 min-w-0 flex-1">
          <DocIcon category={doc.category} className={`w-4 h-4 ${iconTone}`} strokeWidth={2} />
          <span className="text-[11px] sm:text-xs font-bold rp-text-1 truncate">
            {buildShortMobileDocTitle(doc)}
          </span>
        </span>
        <span className="shrink-0 flex items-center gap-1">
          {badge.person && (
            <span className="rp-badge rp-badge-neutral">{badge.person}</span>
          )}
          {badge.lang && (
            <span className="rp-badge rp-badge-neutral">{badge.lang}</span>
          )}
          <span
            title={
              badge.isMirrored
                ? 'Sicher gespiegelt (direkter Abruf unterwegs)'
                : 'Externer Dokument-Link'
            }
            className={`rp-badge ${
              badge.isMirrored ? 'rp-badge-brand' : 'rp-badge-marker'
            }`}
          >
            <span>{isOpening ? 'Lädt...' : badge.type}</span>
            {!isOpening && (
              <TravelIcon
                name={badge.isMirrored ? 'check' : 'externalLink'}
                className="w-2.5 h-2.5"
                strokeWidth={2.5}
              />
            )}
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

  const isSelectedRefCopied = Boolean(selectedItem && copiedRefId === selectedItem.id);
  const selectedFlightNumber = useMemo(
    () => (selectedItem ? extractFlightNumber(selectedItem) : null),
    [selectedItem]
  );
  const selectedIsUnbookedWarn = useMemo(
    () => (selectedItem ? isUnbookedWithoutDoc(selectedItem, allDocuments) : false),
    [selectedItem, allDocuments]
  );
  const selectedPaymentStatus = useMemo(
    () => (selectedItem ? resolvePaymentStatus(selectedItem) : null),
    [selectedItem]
  );

  // ===========================================================================
  // ANSICHT B: TAB „TICKETS“ – AUSSCHLIESSLICH DOKUMENTE, TICKETS & AUSWEISE
  // (KEINE STATIONEN-LISTE DARUNTER – PUNKT 6)
  // ===========================================================================
  if (mode === 'tickets') {
    return (
      <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-3 sm:space-y-4">
        {isOffline && (
          <div className="w-full max-w-full min-w-0 px-2.5 sm:px-3.5 py-2 rounded-[14px] border text-[10px] sm:text-[11px] flex items-center justify-between gap-2 rp-badge-highlight">
            <span className="flex items-center gap-1.5 min-w-0 truncate">
              <TravelIcon
                name="wifiOff"
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={2.1}
              />
              <span className="truncate">
                Offline-Modus: PDF-Abruf braucht kurz Internet
              </span>
            </span>
          </div>
        )}

        <div className="w-full max-w-full min-w-0 rounded-[20px] rp-card p-3 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <h2 className="text-[11px] sm:text-xs font-extrabold uppercase tracking-wider rp-text-1 flex items-center gap-1.5 truncate">
              <TravelIcon name="folder" className="w-4 h-4 rp-text-marker" strokeWidth={2.1} />
              <span className="truncate">
                Tickets, Belege & Ausweise ({allDocuments.length})
              </span>
            </h2>
            {allDocuments.length > 0 && (
              <span className="rp-badge rp-badge-neutral shrink-0">
                <TravelIcon name="cloud" className="w-3 h-3" strokeWidth={2.1} />
                <span>
                  {mirroredDocStats.mirrored > 0
                    ? `${mirroredDocStats.mirrored}/${mirroredDocStats.mirrorable} gesichert`
                    : 'Alle Sprachen'}
                </span>
              </span>
            )}
          </div>

          {/* KATEGORIE-PILLS MEHRZEILIG UMBRECHEND (KEIN HORIZONTALES SCROLLEN MOBIL) */}
          {allDocuments.length > 0 && (
            <div className="w-full max-w-full min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 py-0.5">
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
                      className={`rp-pill ${active ? 'rp-pill-active' : ''}`}
                    >
                      <DocIcon category={df.value} className="w-3.5 h-3.5" strokeWidth={2.1} />
                      <span>{df.label}</span>
                      <span
                        className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                          active ? 'bg-black/20 text-white' : 'rp-surface-2 rp-text-3'
                        }`}
                      >
                        {cnt}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {allDocuments.length === 0 ? (
            <div className="p-5 sm:p-6 rounded-[14px] rp-card-inset border-dashed text-center space-y-1.5">
              <div className="w-9 h-9 mx-auto rounded-[10px] rp-surface-2 border rp-border flex items-center justify-center rp-text-3">
                <TravelIcon name="ticket" className="w-4 h-4" strokeWidth={2} />
              </div>
              <p className="text-xs font-bold rp-text-1">
                Noch keine Belege oder Tickets hinterlegt
              </p>
              <p className="text-[11px] sm:text-xs rp-text-3 max-w-md mx-auto">
                {canEdit && !isReadOnlyGuest
                  ? 'Tippe oben auf „Aktualisieren“, um Tickets, Hotelbelege und Ausweise aus deinem verknüpften Reiseordner bereitzustellen.'
                  : 'Verknüpfte Tickets, Belege und Ausweise zu dieser Reise erscheinen automatisch in dieser Übersicht.'}
              </p>
            </div>
          ) : filteredCentralDocs.length === 0 ? (
            <div className="p-4 rounded-[14px] rp-card-inset border-dashed text-center">
              <p className="text-[11px] sm:text-xs rp-text-3">
                {docCategoryFilter === 'airport_id'
                  ? 'Keine Ausweise oder QR-Codes hinterlegt.'
                  : 'Keine Dokumente in dieser Kategorie.'}
              </p>
            </div>
          ) : (
            <div className="w-full max-w-full grid grid-cols-1 sm:grid-cols-2 gap-2">
              {filteredCentralDocs.map((doc) => {
                const isIdOrQr = doc.category === 'qr' || doc.category === 'identity';
                return renderDocumentButton(doc, isIdOrQr ? 'airport_id' : 'central');
              })}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ===========================================================================
  // ANSICHT A: TAB „STATIONEN“ – FILTER, FOKUS-DETAILKARTE & STATIONEN-LISTE
  // ===========================================================================
  return (
    <div className="w-full max-w-full min-w-0 overflow-x-hidden space-y-3 sm:space-y-4">
      {/* OFFLINE-HINWEIS NUR BEI ECHTEM NETZAUSFALL (KEINE VERWIRRENDE SICHERUNGS-ANZEIGE IM NORMALBETRIEB) */}
      {isOffline && (
        <div className="w-full max-w-full min-w-0 px-2.5 sm:px-3.5 py-2 rounded-[14px] border text-[10px] sm:text-[11px] flex items-center justify-between gap-2 rp-badge-highlight">
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            <TravelIcon
              name="wifiOff"
              className="w-3.5 h-3.5 shrink-0"
              strokeWidth={2.1}
            />
            <span className="truncate">
              Offline-Modus: Buchungsnummern lesbar
            </span>
          </span>
        </div>
      )}

      {/* SCHNELLFILTER-PILLS MEHRZEILIG UMBRECHEND (MOBIL UNTEREINANDER STATT SCROLLEN) + KI-ZIEL-ENTDECKER */}
      <div className="w-full max-w-full min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="w-full max-w-full min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 py-0.5">
            {QUICK_FILTERS.map((f) => {
              const count = categoryCounts[f.value] || 0;
              const isActive = activeCategory === f.value;
              return (
                <button
                  key={f.value}
                  type="button"
                  onClick={() => onCategoryChange && onCategoryChange(f.value)}
                  className={`rp-pill ${isActive ? 'rp-pill-active' : ''}`}
                >
                  <CategoryIcon category={f.value} className="w-3.5 h-3.5" strokeWidth={2.1} />
                  <span>{f.label}</span>
                  {count > 0 && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        isActive ? 'bg-black/20 text-white' : 'rp-surface-2 rp-text-3'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {!isReadOnlyGuest && canEdit && onOpenExploreSearch && (
          <button
            type="button"
            onClick={onOpenExploreSearch}
            className="rp-btn rp-btn-secondary rp-btn-sm w-full sm:w-auto shrink-0"
          >
            <TravelIcon name="sparkles" className="w-3.5 h-3.5 rp-text-marker" strokeWidth={2.1} />
            <span>Ziel & Anreise erkunden</span>
          </button>
        )}
      </div>

      {/* STRESSFREI-FOKUS-DETAIL-ANSICHT (MIT AUTO-SCROLL-ANKER) */}
      {selectedItem && !reorderActive && (
        <div
          ref={detailCardRef}
          className={`scroll-mt-16 sm:scroll-mt-20 w-full max-w-full min-w-0 rounded-[22px] sm:rounded-[24px] rp-card border overflow-hidden ${
            selectedIsUnbookedWarn
              ? 'rp-border-danger'
              : selectedItem.is_locked
              ? 'rp-border-highlight'
              : 'rp-border-brand'
          }`}
        >
          <div
            className={`p-3.5 sm:p-5 flex items-start justify-between gap-2 sm:gap-3 ${
              selectedItem.is_locked ? 'rp-detail-head-locked' : 'rp-detail-head'
            }`}
          >
            <div className="flex items-start gap-2.5 sm:gap-3 min-w-0 flex-1">
              <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-[12px] rp-card-inset flex items-center justify-center shrink-0 rp-text-brand">
                <CategoryIcon
                  category={selectedItem.category}
                  className="w-5 h-5"
                  strokeWidth={2}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] sm:text-[11px] font-bold uppercase rp-text-brand">
                    {(
                      ITEM_CATEGORY_OPTIONS.find((c) => c.value === selectedItem.category) || {
                        label: selectedItem.category,
                      }
                    ).label}
                  </span>
                  {selectedFlightNumber && (
                    <span className="rp-badge rp-badge-brand font-mono">
                      {selectedFlightNumber}
                    </span>
                  )}
                  <span
                    className={`rp-badge ${
                      selectedIsUnbookedWarn ? 'rp-badge-danger' : 'rp-badge-neutral'
                    }`}
                  >
                    {(
                      BOOKING_STATUS_OPTIONS.find(
                        (s) => s.value === selectedItem.booking_status
                      ) || { label: selectedItem.booking_status }
                    ).label}
                  </span>
                  {selectedPaymentStatus && (
                    <span
                      title={
                        selectedPaymentStatus === 'paid'
                          ? 'Zahlungsstatus laut Excel/Beleg: Bezahlt'
                          : 'Zahlungsstatus laut Excel/Beleg: Offen'
                      }
                      className={`rp-badge ${
                        selectedPaymentStatus === 'paid'
                          ? 'rp-badge-brand'
                          : 'rp-badge-highlight'
                      }`}
                    >
                      {selectedPaymentStatus === 'paid' && (
                        <TravelIcon name="check" className="w-3 h-3" strokeWidth={2.4} />
                      )}
                      <span>{selectedPaymentStatus === 'paid' ? 'Bezahlt' : 'Offen'}</span>
                    </span>
                  )}
                  {selectedIsUnbookedWarn && (
                    <span
                      title="Kein Buchungsdokument hinterlegt und weder gesichert noch auf „Gebucht“ gesetzt – wird nicht in die Gesamtsumme eingerechnet."
                      className="rp-badge rp-badge-danger"
                    >
                      <TravelIcon name="alert" className="w-3 h-3" strokeWidth={2.2} />
                      <span>Kein Beleg • nicht in Summe</span>
                    </span>
                  )}
                  {selectedItem.is_locked && (
                    <span
                      title="Diese Buchung ist geprüft und vor Überschreiben oder versehentlichem Löschen geschützt."
                      className="rp-badge rp-badge-highlight"
                    >
                      <TravelIcon name="lock" className="w-3 h-3" strokeWidth={2.2} />
                      <span>{isReadOnlyGuest ? 'Geprüft' : 'Gesichert'}</span>
                    </span>
                  )}
                </div>
                <h3 className="text-sm sm:text-lg font-extrabold rp-text-1 mt-0.5 leading-snug break-words">
                  {selectedItem.title}
                </h3>
                {selectedItem.provider && (
                  <p className="text-[11px] sm:text-xs rp-text-2 mt-0.5 break-words">
                    {selectedItem.provider}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => onSelectItem && onSelectItem(null)}
              aria-label="Fokus-Ansicht schließen"
              className="rp-btn rp-btn-ghost rp-btn-icon shrink-0"
            >
              <TravelIcon name="close" className="w-4 h-4" strokeWidth={2.2} />
            </button>
          </div>

          <div className="p-3.5 sm:p-5 space-y-3 sm:space-y-4">
            {/* PROMINENTE BUCHUNGSNUMMER (KOPIEREN -> CHECK MIT ICON-BLUR) + PREIS */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3">
              <div className="p-3 sm:p-3.5 rounded-[14px] rp-card-inset rp-border-marker flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] uppercase tracking-wider rp-text-marker font-bold">
                    Buchungsnummer / Ref.
                  </p>
                  <p className="text-sm sm:text-base font-mono font-extrabold rp-text-1 break-all sm:truncate mt-0.5">
                    {selectedItem.booking_ref || 'Keine Nummer'}
                  </p>
                </div>
                {selectedItem.booking_ref && (
                  <button
                    type="button"
                    onClick={() => handleCopyBookingRef(selectedItem)}
                    aria-label={
                      isSelectedRefCopied ? 'Buchungsnummer kopiert' : 'Buchungsnummer kopieren'
                    }
                    className={`rp-btn rp-btn-sm shrink-0 ${
                      isSelectedRefCopied ? 'rp-btn-primary' : 'rp-btn-secondary'
                    }`}
                  >
                    <span
                      key={isSelectedRefCopied ? 'copied' : 'copy'}
                      className="rp-icon-swap"
                    >
                      <TravelIcon
                        name={isSelectedRefCopied ? 'check' : 'copy'}
                        className="w-3.5 h-3.5"
                        strokeWidth={isSelectedRefCopied ? 2.5 : 2.1}
                      />
                    </span>
                    <span>{isSelectedRefCopied ? 'Kopiert' : 'Kopieren'}</span>
                  </button>
                )}
              </div>

              <div className="p-3 sm:p-3.5 rounded-[14px] rp-card-inset flex items-center justify-between gap-2 min-w-0">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-wider rp-text-3 font-bold">
                    Preis / Kosten
                  </p>
                  <p
                    className={`text-sm sm:text-base font-extrabold mt-0.5 ${
                      selectedIsUnbookedWarn ? 'rp-text-3 line-through' : 'rp-text-brand'
                    }`}
                  >
                    {selectedItem.cost_amount !== null && selectedItem.cost_amount !== undefined
                      ? formatMoney(selectedItem.cost_amount, selectedItem.cost_currency)
                      : 'Kein Betrag hinterlegt'}
                  </p>
                  {selectedIsUnbookedWarn && (
                    <p className="text-[10px] rp-text-danger mt-0.5">
                      Nicht in Gesamtsumme (ohne Beleg &amp; weder gesichert noch auf „Gebucht“)
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* FLUGHAFEN- / GATE-SCHNELLZUGRIFF ODER KLICKBARER BELEG VORNE */}
            {(selectedItemFrontDocs.length > 0 ||
              (isAirportOrTrainSelected &&
                (airportIdentityAndQrDocs.length > 0 || isOwnerRole))) && (
              <div
                className={`p-3 sm:p-3.5 rounded-[14px] rp-card-inset space-y-2.5 min-w-0 ${
                  isAirportOrTrainSelected ? 'rp-border-marker' : 'rp-border-brand'
                }`}
              >
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <p
                    className={`text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider flex items-center gap-1.5 truncate ${
                      isAirportOrTrainSelected ? 'rp-text-marker' : 'rp-text-brand'
                    }`}
                  >
                    <DocIcon
                      category={
                        selectedItem.category === 'flight'
                          ? 'flight'
                          : selectedItem.category === 'train'
                          ? 'train'
                          : 'file'
                      }
                      className="w-3.5 h-3.5"
                      strokeWidth={2.2}
                    />
                    <span className="truncate">
                      {selectedItem.category === 'flight'
                        ? 'Flughafen- & Gate-Schnellzugriff'
                        : selectedItem.category === 'train'
                        ? 'Ticket- & Ausweis-Schnellzugriff'
                        : 'Buchungsbeleg öffnen'}
                    </span>
                  </p>
                  {selectedItemHiddenJpCount > 0 && (
                    <span className="shrink-0 text-[10px] rp-text-3 whitespace-nowrap">
                      Weitere Sprache unter Tickets
                    </span>
                  )}
                </div>

                {selectedItemFrontDocs.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
                    {selectedItemFrontDocs.map((doc) =>
                      renderDocumentButton(doc, 'front')
                    )}
                  </div>
                )}

                {isAirportOrTrainSelected &&
                  (airportIdentityAndQrDocs.length > 0 || isOwnerRole) && (
                    <div className="pt-2 border-t rp-border space-y-1.5">
                      {airportIdentityAndQrDocs.length > 0 ? (
                        <>
                          <p className="text-[10px] font-bold uppercase tracking-wider rp-text-highlight flex items-center gap-1.5">
                            <TravelIcon name="idCard" className="w-3.5 h-3.5" strokeWidth={2.1} />
                            <span>Ausweise & QR-Codes (1-Klick am Schalter/Gate)</span>
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
                            {airportIdentityAndQrDocs.map((doc) =>
                              renderDocumentButton(doc, 'airport_id')
                            )}
                          </div>
                        </>
                      ) : (
                        <p className="text-[11px] rp-text-3 leading-snug flex items-start gap-1.5">
                          <TravelIcon name="info" className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={2} />
                          <span>
                            Tipp: Reisepass-, Ausweis- oder QR-Dateien im verknüpften Reiseordner erscheinen hier automatisch als 1-Klick-Button.
                          </span>
                        </p>
                      )}
                    </div>
                  )}
              </div>
            )}

            {/* ROUTE & ZEITEN */}
            {(selectedItem.location_from ||
              selectedItem.location_to ||
              selectedItem.starts_at ||
              selectedItem.ends_at ||
              selectedItem.notes) && (
              <div className="p-3 sm:p-3.5 rounded-[14px] rp-card-inset space-y-1.5 sm:space-y-2 text-[11px] sm:text-xs min-w-0">
                {(selectedItem.location_from || selectedItem.location_to) && (
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="rp-text-3 shrink-0">Route:</span>
                    <span className="rp-text-1 font-semibold min-w-0 break-words">
                      {selectedItem.location_from || '—'} → {selectedItem.location_to || '—'}
                    </span>
                  </div>
                )}
                {(selectedItem.starts_at || selectedItem.ends_at) && (
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="rp-text-3 shrink-0">Zeit:</span>
                    <span className="rp-text-1 font-semibold min-w-0 break-words">
                      {formatDateTime(selectedItem.starts_at) || '—'}
                      {selectedItem.ends_at ? ` bis ${formatDateTime(selectedItem.ends_at)}` : ''}
                    </span>
                  </div>
                )}
                {selectedItem.notes && (
                  <div className="pt-1.5 border-t rp-border rp-text-2 whitespace-pre-line break-words [overflow-wrap:anywhere] leading-relaxed">
                    {selectedItem.notes}
                  </div>
                )}
              </div>
            )}

            {/* GESPEICHERTE KI-HIGHLIGHTS & ANREISE-INFOS */}
            {selectedItem.ai_insights && (
              <div className="p-3 sm:p-3.5 rounded-[14px] rp-card-inset rp-border-brand space-y-2 min-w-0">
                <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider rp-text-brand flex items-center gap-1.5">
                  <TravelIcon name="sparkles" className="w-3.5 h-3.5" strokeWidth={2.1} />
                  <span>Ziel-Kurzinfo & Highlights</span>
                </p>
                {selectedItem.ai_insights.short_description && (
                  <p className="text-[11px] sm:text-xs rp-text-2 leading-relaxed break-words">
                    {selectedItem.ai_insights.short_description}
                  </p>
                )}
                {Array.isArray(selectedItem.ai_insights.highlights) &&
                  selectedItem.ai_insights.highlights.length > 0 && (
                    <ul className="space-y-1.5">
                      {selectedItem.ai_insights.highlights.map((hl, idx) => (
                        <li
                          key={idx}
                          className="text-[11px] sm:text-xs rp-text-2 rp-card rounded-[10px] px-2.5 sm:px-3 py-1.5 sm:py-2 break-words"
                        >
                          <strong className="rp-text-1">{hl.title}:</strong> {hl.description}
                        </li>
                      ))}
                    </ul>
                  )}
              </div>
            )}

            {/* EINHEITLICHE AKTIONS-LEISTE (4-VARIANTEN-BUTTON-SYSTEM) */}
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-0.5">
              {!isReadOnlyGuest && canEdit && onToggleLockItem && (
                <button
                  type="button"
                  onClick={() => onToggleLockItem(selectedItem)}
                  disabled={lockingItemId === selectedItem.id}
                  title={
                    selectedItem.is_locked
                      ? 'Änderungsschutz aufheben'
                      : 'Geprüfte Buchung gegen versehentliches Überschreiben oder Löschen sichern'
                  }
                  className={`rp-btn rp-btn-sm ${
                    selectedItem.is_locked ? 'rp-btn-highlight' : 'rp-btn-secondary'
                  }`}
                >
                  <span
                    key={selectedItem.is_locked ? 'locked' : 'unlocked'}
                    className="rp-icon-swap"
                  >
                    <TravelIcon
                      name={selectedItem.is_locked ? 'unlock' : 'lock'}
                      className="w-3.5 h-3.5"
                      strokeWidth={2.2}
                    />
                  </span>
                  <span>
                    {lockingItemId === selectedItem.id
                      ? 'Speichert...'
                      : selectedItem.is_locked
                      ? 'Gesichert (Entsperren)'
                      : 'Buchung sichern'}
                  </span>
                </button>
              )}

              {buildGoogleMapsLink(selectedItem) && (
                <a
                  href={buildGoogleMapsLink(selectedItem)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rp-btn rp-btn-secondary rp-btn-sm"
                >
                  <TravelIcon name="map" className="w-3.5 h-3.5" strokeWidth={2.1} />
                  <span>Google Maps</span>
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
                  className="rp-btn rp-btn-secondary rp-btn-sm"
                >
                  <TravelIcon name="sparkles" className="w-3.5 h-3.5 rp-text-marker" strokeWidth={2.1} />
                  <span>Anreise & Highlights</span>
                </button>
              )}

              {!isReadOnlyGuest && canEdit && onEditItem && (
                <button
                  type="button"
                  onClick={() => onEditItem(selectedItem)}
                  className="rp-btn rp-btn-secondary rp-btn-sm"
                >
                  <TravelIcon name="edit" className="w-3.5 h-3.5" strokeWidth={2.1} />
                  <span>Bearbeiten</span>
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
                  className="rp-btn rp-btn-danger rp-btn-sm"
                >
                  <TravelIcon name="trash" className="w-3.5 h-3.5" strokeWidth={2.1} />
                  <span>Löschen</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* STATIONEN-LISTE MIT DRAG-&-DROP-SORTIERMODUS */}
      <div className="w-full max-w-full min-w-0 space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5 sm:px-1 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <h3 className="text-[11px] sm:text-xs font-bold uppercase tracking-wider rp-text-3 truncate">
              Stationen & Ziele ({reorderActive ? items.length : filteredItems.length})
            </h3>
            {hasManualOrder && !reorderActive && (
              <span
                title="Manuelle Reihenfolge aktiv"
                className="rp-badge rp-badge-highlight shrink-0"
              >
                <TravelIcon name="sort" className="w-3 h-3" strokeWidth={2.2} />
                <span>Angepasst</span>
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
                    : 'Stationen per Ziehen (Drag & Drop) flexibel umordnen'
                }
                className={`rp-btn rp-btn-sm ${
                  reorderActive ? 'rp-btn-primary' : 'rp-btn-secondary'
                }`}
              >
                <span
                  key={reorderActive ? 'reorder-done' : 'reorder-idle'}
                  className="rp-icon-swap"
                >
                  <TravelIcon
                    name={reorderActive ? 'check' : 'sort'}
                    className="w-3.5 h-3.5"
                    strokeWidth={reorderActive ? 2.5 : 2.1}
                  />
                </span>
                <span>{reorderActive ? 'Fertig' : 'Sortieren'}</span>
              </button>
            )}

            {selectedItem && !reorderActive && (
              <button
                type="button"
                onClick={() => onSelectItem && onSelectItem(null)}
                className="rp-btn rp-btn-ghost h-9 px-2.5 text-[11px]"
              >
                Schließen
              </button>
            )}
          </div>
        </div>

        {/* INFO- & RESET-LEISTE IM DRAG-&-DROP-SORTIERMODUS */}
        {reorderActive && (
          <div className="w-full max-w-full min-w-0 p-2.5 sm:p-3 rounded-[14px] rp-badge-highlight border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <p className="text-[11px] sm:text-xs rp-text-1 font-normal whitespace-normal leading-snug min-w-0">
              <strong className="rp-text-highlight">Sortier-Modus aktiv:</strong>{' '}
              Halte den Ziehgriff links gedrückt und ziehe eine Station an die gewünschte Position (oder nutze die Pfeiltasten rechts).
              {reorderingItems ? ' Speichert...' : ' Änderungen werden sofort gesichert.'}
            </p>
            {hasManualOrder && onResetItemsOrder && (
              <button
                type="button"
                onClick={onResetItemsOrder}
                disabled={reorderingItems || isOffline}
                className="rp-btn rp-btn-secondary rp-btn-sm w-full sm:w-auto shrink-0"
              >
                <TravelIcon name="reset" className="w-3.5 h-3.5" strokeWidth={2.2} />
                <span>Chronologisch zurücksetzen</span>
              </button>
            )}
          </div>
        )}

        {reorderActive ? (
          <div className="w-full max-w-full grid grid-cols-1 gap-2 select-none">
            {items.map((item, idx) => {
              const shortDate = formatShortDate(item.starts_at);
              const isFirst = idx === 0;
              const isLast = idx === items.length - 1;
              const isDragging = draggingIndex === idx;
              const showDropBefore =
                draggingIndex !== null &&
                dragOverIndex === idx &&
                dragOverIndex < draggingIndex;
              const showDropAfter =
                draggingIndex !== null &&
                dragOverIndex === idx &&
                dragOverIndex > draggingIndex;

              return (
                <div
                  key={item.id}
                  ref={(el) => {
                    rowRefs.current[idx] = el;
                  }}
                  className="relative w-full max-w-full min-w-0"
                >
                  {showDropBefore && (
                    <div
                      aria-hidden="true"
                      className="h-0.5 rounded-full mb-1.5"
                      style={{ backgroundColor: 'var(--rp-brand-solid)' }}
                    />
                  )}

                  <div
                    className={`w-full max-w-full min-w-0 overflow-hidden p-2 sm:p-2.5 rounded-[16px] border transition-all flex items-center justify-between gap-2 ${
                      isDragging
                        ? 'rp-surface-2 rp-border-brand opacity-85 scale-[0.99]'
                        : item.is_locked
                        ? 'rp-card rp-border-highlight'
                        : 'rp-card'
                    }`}
                  >
                    {/* DEDIZIERTER POINTER-DRAG-GRIFF (44×44 PX, TOUCH-ACTION: NONE) */}
                    <button
                      type="button"
                      onPointerDown={(e) => handleDragStart(e, idx)}
                      onPointerMove={handleDragMove}
                      onPointerUp={(e) => finishDrag(e, true)}
                      onPointerCancel={(e) => finishDrag(e, false)}
                      disabled={reorderingItems || isOffline}
                      style={{ touchAction: 'none' }}
                      aria-label={`${item.title} per Ziehen verschieben`}
                      title="Gedrückt halten & ziehen"
                      className={`rp-btn rp-btn-icon-md shrink-0 cursor-grab active:cursor-grabbing ${
                        isDragging ? 'rp-btn-primary' : 'rp-btn-secondary'
                      }`}
                    >
                      <TravelIcon name="grip" className="w-4 h-4" strokeWidth={2} />
                    </button>

                    {/* STATIONS-INFO */}
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <div className="w-8 h-8 rounded-[10px] rp-card-inset flex flex-col items-center justify-center shrink-0 rp-text-2">
                        <CategoryIcon
                          category={item.category}
                          className="w-3.5 h-3.5"
                          strokeWidth={2}
                        />
                        <span className="text-[9px] font-extrabold rp-text-highlight leading-none mt-0.5">
                          #{idx + 1}
                        </span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {shortDate && (
                            <span className="text-[10px] font-semibold rp-text-brand">
                              {shortDate}
                            </span>
                          )}
                          {extractFlightNumber(item) && (
                            <span className="rp-badge rp-badge-brand font-mono">
                              {extractFlightNumber(item)}
                            </span>
                          )}
                          {item.is_locked && (
                            <TravelIcon
                              name="lock"
                              className="w-3 h-3 rp-text-highlight"
                              strokeWidth={2.2}
                            />
                          )}
                        </div>
                        <p className="text-xs sm:text-sm font-bold rp-text-1 truncate">
                          {item.title}
                        </p>
                        {(item.location_from || item.location_to) && (
                          <p className="text-[10px] sm:text-[11px] rp-text-3 truncate">
                            {item.location_from ? `${item.location_from} → ` : ''}
                            {item.location_to || ''}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* KOMPAKTER ↑/↓-FALLBACK FÜR TASTATUR & EINZELTIPP */}
                    <div className="shrink-0 flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleMoveItem(idx, -1)}
                        disabled={isFirst || reorderingItems || isOffline}
                        aria-label={`${item.title} nach oben verschieben`}
                        title="Nach oben"
                        className="rp-btn rp-btn-secondary rp-btn-icon"
                      >
                        <TravelIcon name="arrowUp" className="w-4 h-4" strokeWidth={2.4} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMoveItem(idx, 1)}
                        disabled={isLast || reorderingItems || isOffline}
                        aria-label={`${item.title} nach unten verschieben`}
                        title="Nach unten"
                        className="rp-btn rp-btn-secondary rp-btn-icon"
                      >
                        <TravelIcon name="arrowDown" className="w-4 h-4" strokeWidth={2.4} />
                      </button>
                    </div>
                  </div>

                  {showDropAfter && (
                    <div
                      aria-hidden="true"
                      className="h-0.5 rounded-full mt-1.5"
                      style={{ backgroundColor: 'var(--rp-brand-solid)' }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-5 sm:p-6 rounded-[18px] rp-card border-dashed text-center space-y-1.5">
            <p className="text-xs sm:text-sm font-semibold rp-text-2">
              Keine Stationen für diesen Filter
            </p>
            <p className="text-[11px] sm:text-xs rp-text-3">
              Wähle „Alle“ oder lege über „+ Station“ bzw. „Ziel & Anreise erkunden“ einen neuen Abschnitt an.
            </p>
          </div>
        ) : (
          <div className="w-full max-w-full grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-2.5">
            {filteredItems.map((item, idx) => {
              const isSelected = item.id === selectedItemId;
              const shortDate = formatShortDate(item.starts_at);
              const flightNumber = extractFlightNumber(item);
              const frontDocsCount = selectPrimaryFrontDocs(
                getAllLinkedDocsForItem(item, allDocuments)
              ).length;
              const isUnbookedWarn = isUnbookedWithoutDoc(item, allDocuments);
              const paymentStatus = resolvePaymentStatus(item);

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectItem && onSelectItem(isSelected ? null : item)}
                  className={`w-full max-w-full min-w-0 overflow-hidden text-left p-2.5 sm:p-3.5 rounded-[16px] border transition-colors flex items-center justify-between gap-2 sm:gap-3 ${
                    isSelected
                      ? isUnbookedWarn
                        ? 'rp-surface-2 rp-border-danger'
                        : item.is_locked
                        ? 'rp-surface-2 rp-border-highlight'
                        : 'rp-surface-2 rp-border-brand'
                      : item.booking_status === 'cancelled'
                      ? 'rp-card rp-border-danger opacity-60'
                      : isUnbookedWarn
                      ? 'rp-card-interactive rp-border-danger'
                      : item.is_locked
                      ? 'rp-card-interactive rp-border-highlight'
                      : 'rp-card-interactive'
                  }`}
                >
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
                    <div
                      className={`w-8 h-8 sm:w-9 sm:h-9 rounded-[10px] rp-card-inset flex items-center justify-center shrink-0 ${
                        isUnbookedWarn ? 'rp-text-danger' : 'rp-text-2'
                      }`}
                    >
                      <CategoryIcon
                        category={item.category}
                        className="w-4 h-4"
                        strokeWidth={2}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1 sm:gap-1.5 flex-wrap">
                        <span className="text-[10px] font-bold rp-text-3">#{idx + 1}</span>
                        {shortDate && (
                          <span className="text-[10px] font-semibold rp-text-brand">
                            {shortDate}
                          </span>
                        )}
                        {flightNumber && (
                          <span
                            title="Flugnummer"
                            className="rp-badge rp-badge-brand font-mono"
                          >
                            {flightNumber}
                          </span>
                        )}
                        {item.booking_ref && (
                          <span className="rp-badge rp-badge-marker font-mono truncate max-w-[92px] sm:max-w-[116px]">
                            {item.booking_ref}
                          </span>
                        )}
                        {paymentStatus && (
                          <span
                            title={
                              paymentStatus === 'paid'
                                ? 'Zahlungsstatus: Bezahlt'
                                : 'Zahlungsstatus: Offen'
                            }
                            className={`rp-badge ${
                              paymentStatus === 'paid'
                                ? 'rp-badge-brand'
                                : 'rp-badge-highlight'
                            }`}
                          >
                            {paymentStatus === 'paid' && (
                              <TravelIcon name="check" className="w-2.5 h-2.5" strokeWidth={2.5} />
                            )}
                            <span>{paymentStatus === 'paid' ? 'Bezahlt' : 'Offen'}</span>
                          </span>
                        )}
                        {frontDocsCount > 0 && (
                          <span
                            title="Buchungsbeleg / Ticket direkt anklickbar"
                            className="rp-badge rp-badge-brand"
                          >
                            <TravelIcon name="file" className="w-2.5 h-2.5" strokeWidth={2.2} />
                          </span>
                        )}
                        {isUnbookedWarn && (
                          <span
                            title="Kein Buchungsdokument hinterlegt und noch nicht auf „Gebucht“ gesetzt – zählt nicht in die Gesamtsumme."
                            className="rp-badge rp-badge-danger"
                          >
                            <TravelIcon name="alert" className="w-2.5 h-2.5" strokeWidth={2.2} />
                            <span>Kein Beleg</span>
                          </span>
                        )}
                        {item.is_locked && (
                          <span
                            title="Buchung gesichert"
                            className="rp-badge rp-badge-highlight"
                          >
                            <TravelIcon name="lock" className="w-2.5 h-2.5" strokeWidth={2.2} />
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm font-bold rp-text-1 truncate mt-0.5">
                        {item.title}
                      </p>
                      {(item.location_from || item.location_to) && (
                        <p className="text-[10px] sm:text-[11px] rp-text-3 truncate">
                          {item.location_from ? `${item.location_from} → ` : ''}
                          {item.location_to || ''}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-right pl-1">
                    {item.cost_amount !== null && item.cost_amount !== undefined && (
                      <p
                        className={`text-[11px] sm:text-xs font-extrabold whitespace-nowrap ${
                          isUnbookedWarn ? 'rp-text-3 line-through' : 'rp-text-brand'
                        }`}
                      >
                        {formatMoney(item.cost_amount, item.cost_currency)}
                      </p>
                    )}
                    <span className="text-[10px] rp-text-3 inline-flex items-center gap-0.5 whitespace-nowrap">
                      <span>{isUnbookedWarn ? 'Offen' : isSelected ? 'Aktiv' : 'Details'}</span>
                      {!isSelected && (
                        <TravelIcon name="chevronRight" className="w-3 h-3" strokeWidth={2.2} />
                      )}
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
