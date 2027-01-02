// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1b/8.1e/8.1h/8.1j: Modulares Reiseplaner-Tool
// Datei: src/travel/travelApi.js
// Zweck: Zentraler Supabase-Daten-Layer gegen das FORCE-RLS-Schema
//        (travel_user_roles, travel_trips, travel_items, travel_trip_shares),
//        inkl. Fähren-Kategorie, Karten-Koordinaten, KI-Ziel-Entdecker,
//        flexiblem Stationen-Umordnen (sort_order) & lokalem Offline-Lesecache
// =============================================================================

import { supabase } from '../supabaseClient';

export const TRAVEL_ROLE_META = {
  owner: {
    label: 'Eigennutzung (Owner)',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  },
  tester: {
    label: 'Tester',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  },
  external: {
    label: 'Fremdnutzer',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
  },
};

export const TRIP_STATUS_OPTIONS = [
  { value: 'planning', label: 'In Planung' },
  { value: 'booked', label: 'Gebucht' },
  { value: 'active', label: 'Unterwegs' },
  { value: 'completed', label: 'Abgeschlossen' },
  { value: 'archived', label: 'Archiviert' },
];

export const ITEM_CATEGORY_OPTIONS = [
  { value: 'flight', label: 'Flug', icon: '✈️' },
  { value: 'train', label: 'Zug / Bahn', icon: '🚆' },
  { value: 'ferry', label: 'Fähre', icon: '⛴️' },
  { value: 'car_rental', label: 'Mietwagen', icon: '🚗' },
  { value: 'hotel', label: 'Hotel / Unterkunft', icon: '🏨' },
  { value: 'activity', label: 'Aktivität / Termin', icon: '📍' },
  { value: 'expense', label: 'Ausgabe / Budget', icon: '💶' },
  { value: 'note', label: 'Notiz / Info', icon: '📝' },
  { value: 'other', label: 'Sonstiges', icon: '🧳' },
];

export const BOOKING_STATUS_OPTIONS = [
  { value: 'planned', label: 'Geplant' },
  { value: 'booked', label: 'Gebucht' },
  { value: 'confirmed', label: 'Bestätigt' },
  { value: 'cancelled', label: 'Storniert' },
];

// Hilfsfunktion: Verständliche deutsche Fehlermeldungen für RLS-/DB-Fehler
function formatDbError(error, fallbackMessage) {
  if (!error) return fallbackMessage;
  const msg = String(error.message || '');
  const code = String(error.code || '');

  if (code === '42501' || msg.toLowerCase().includes('row-level security')) {
    return 'Aktion durch Sicherheitsrichtlinie (RLS) oder Reise-Kontingent blockiert.';
  }
  if (code === '23505') {
    return 'Dieser Eintrag existiert bereits (eindeutiger Schlüssel verletzt).';
  }
  if (code === '23514') {
    return 'Ungültige Eingabewerte (z. B. Enddatum liegt vor Startdatum oder negativer Betrag).';
  }
  return msg || fallbackMessage;
}

function toFiniteNumberOrNull(val) {
  if (val === '' || val === null || val === undefined) return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

// Prüft, ob eine Rolle aktuell aktiv und nicht abgelaufen ist
export function isTravelRoleActive(roleRow) {
  if (!roleRow) return false;
  if (roleRow.status !== 'active') return false;
  if (roleRow.expires_at && new Date(roleRow.expires_at).getTime() <= Date.now()) {
    return false;
  }
  return true;
}

// =============================================================================
// 1. ROLLEN & SELF-SIGNUP (travel_user_roles)
// =============================================================================

export async function getMyTravelRole(userId) {
  if (!userId) return null;

  const { data, error } = await supabase
    .from('travel_user_roles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(formatDbError(error, 'Reiseplaner-Rolle konnte nicht geladen werden.'));
  }

  return data || null;
}

export async function selfRegisterExternalRole() {
  const { data, error } = await supabase.rpc('travel_self_register_external');

  if (error) {
    throw new Error(formatDbError(error, 'Automatische Freischaltung als Fremdnutzer fehlgeschlagen.'));
  }

  return data;
}

// Lädt bestehende Rolle oder führt einmalig das sichere Self-Signup als 'external' aus
export async function ensureTravelRole(userId) {
  const existing = await getMyTravelRole(userId);
  if (existing) return existing;
  return await selfRegisterExternalRole();
}

// Nur für Rolle 'owner' (durch FORCE RLS geschützt)
export async function listAllTravelRoles() {
  const { data, error } = await supabase
    .from('travel_user_roles')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(formatDbError(error, 'Rollenliste konnte nicht geladen werden.'));
  }

  return data || [];
}

// Nur für Rolle 'owner' (durch FORCE RLS geschützt)
export async function upsertTravelRole({
  user_id,
  role,
  status = 'active',
  max_trips = null,
  expires_at = null,
  notes = null,
  assigned_by = null,
}) {
  const payload = {
    user_id: String(user_id || '').trim(),
    role,
    status,
    max_trips: max_trips === '' || max_trips === null || max_trips === undefined
      ? null
      : Number(max_trips),
    expires_at: expires_at ? new Date(expires_at).toISOString() : null,
    notes: notes ? String(notes).trim() : null,
    assigned_by: assigned_by || null,
  };

  const { data, error } = await supabase
    .from('travel_user_roles')
    .upsert(payload, { onConflict: 'user_id' })
    .select()
    .single();

  if (error) {
    throw new Error(formatDbError(error, 'Rolle konnte nicht gespeichert werden.'));
  }

  return data;
}

// Nur für Rolle 'owner' (kann sich selbst per RLS nicht löschen)
export async function deleteTravelRole(userId) {
  const { error } = await supabase
    .from('travel_user_roles')
    .delete()
    .eq('user_id', userId);

  if (error) {
    throw new Error(formatDbError(error, 'Rolle konnte nicht gelöscht werden.'));
  }
}

// =============================================================================
// 2. REISEN (travel_trips)
// =============================================================================

export async function listTrips() {
  const { data, error } = await supabase
    .from('travel_trips')
    .select('*')
    .order('start_date', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(formatDbError(error, 'Reisen konnten nicht geladen werden.'));
  }

  return data || [];
}

export async function createTrip(payload) {
  const cleanPayload = {
    title: String(payload.title || '').trim(),
    destination: payload.destination ? String(payload.destination).trim() : null,
    start_date: payload.start_date || null,
    end_date: payload.end_date || null,
    currency: (payload.currency || 'EUR').toUpperCase().slice(0, 6),
    status: payload.status || 'planning',
    is_demo: Boolean(payload.is_demo),
    metadata_json: payload.metadata_json || {},
  };

  const { data, error } = await supabase
    .from('travel_trips')
    .insert(cleanPayload)
    .select()
    .single();

  if (error) {
    throw new Error(formatDbError(error, 'Reise konnte nicht angelegt werden (ggf. Kontingent erreicht).'));
  }

  return data;
}

export async function updateTrip(tripId, updates) {
  const cleanUpdates = {};
  if (updates.title !== undefined) cleanUpdates.title = String(updates.title).trim();
  if (updates.destination !== undefined) cleanUpdates.destination = updates.destination ? String(updates.destination).trim() : null;
  if (updates.start_date !== undefined) cleanUpdates.start_date = updates.start_date || null;
  if (updates.end_date !== undefined) cleanUpdates.end_date = updates.end_date || null;
  if (updates.currency !== undefined) cleanUpdates.currency = (updates.currency || 'EUR').toUpperCase().slice(0, 6);
  if (updates.status !== undefined) cleanUpdates.status = updates.status;
  if (updates.metadata_json !== undefined) cleanUpdates.metadata_json = updates.metadata_json || {};

  const { data, error } = await supabase
    .from('travel_trips')
    .update(cleanUpdates)
    .eq('id', tripId)
    .select()
    .single();

  if (error) {
    throw new Error(formatDbError(error, 'Reise konnte nicht aktualisiert werden.'));
  }

  return data;
}

export async function deleteTrip(tripId) {
  const { error } = await supabase
    .from('travel_trips')
    .delete()
    .eq('id', tripId);

  if (error) {
    throw new Error(formatDbError(error, 'Reise konnte nicht gelöscht werden.'));
  }
}

// =============================================================================
// 3. REISE-BAUSTEINE (travel_items)
// =============================================================================

export async function listTripItems(tripId) {
  if (!tripId) return [];

  // Stufe 8.1h: Manuelle Reihenfolge (sort_order) hat Vorrang vor starts_at.
  // Bei einheitlichem sort_order (z. B. 0) greift automatisch starts_at ASC als Tie-Breaker.
  const { data, error } = await supabase
    .from('travel_items')
    .select('*')
    .eq('trip_id', tripId)
    .order('sort_order', { ascending: true, nullsFirst: false })
    .order('starts_at', { ascending: true, nullsFirst: false })
    .order('created_at', { ascending: true });

  if (error) {
    throw new Error(formatDbError(error, 'Reise-Bausteine konnten nicht geladen werden.'));
  }

  return data || [];
}

export async function createTripItem(payload) {
  const cleanPayload = {
    trip_id: payload.trip_id,
    category: payload.category || 'other',
    title: String(payload.title || '').trim(),
    provider: payload.provider ? String(payload.provider).trim() : null,
    booking_ref: payload.booking_ref ? String(payload.booking_ref).trim() : null,
    location_from: payload.location_from ? String(payload.location_from).trim() : null,
    location_to: payload.location_to ? String(payload.location_to).trim() : null,
    starts_at: payload.starts_at ? new Date(payload.starts_at).toISOString() : null,
    ends_at: payload.ends_at ? new Date(payload.ends_at).toISOString() : null,
    cost_amount:
      payload.cost_amount === '' || payload.cost_amount === null || payload.cost_amount === undefined
        ? null
        : Number(payload.cost_amount),
    cost_currency: (payload.cost_currency || 'EUR').toUpperCase().slice(0, 6),
    booking_status: payload.booking_status || 'planned',
    sort_order: Number.isFinite(Number(payload.sort_order)) ? Number(payload.sort_order) : 0,
    notes: payload.notes ? String(payload.notes).trim() : null,
    details_json: payload.details_json || {},
    from_lat: toFiniteNumberOrNull(payload.from_lat),
    from_lng: toFiniteNumberOrNull(payload.from_lng),
    lat: toFiniteNumberOrNull(payload.lat),
    lng: toFiniteNumberOrNull(payload.lng),
    geo_label: payload.geo_label ? String(payload.geo_label).trim() : null,
    ai_insights: payload.ai_insights || null,
  };

  const { data, error } = await supabase
    .from('travel_items')
    .insert(cleanPayload)
    .select()
    .single();

  if (error) {
    throw new Error(formatDbError(error, 'Reise-Baustein konnte nicht gespeichert werden.'));
  }

  return data;
}

export async function updateTripItem(itemId, updates) {
  const cleanUpdates = {};
  if (updates.category !== undefined) cleanUpdates.category = updates.category;
  if (updates.title !== undefined) cleanUpdates.title = String(updates.title).trim();
  if (updates.provider !== undefined) cleanUpdates.provider = updates.provider ? String(updates.provider).trim() : null;
  if (updates.booking_ref !== undefined) cleanUpdates.booking_ref = updates.booking_ref ? String(updates.booking_ref).trim() : null;
  if (updates.location_from !== undefined) cleanUpdates.location_from = updates.location_from ? String(updates.location_from).trim() : null;
  if (updates.location_to !== undefined) cleanUpdates.location_to = updates.location_to ? String(updates.location_to).trim() : null;
  if (updates.starts_at !== undefined) cleanUpdates.starts_at = updates.starts_at ? new Date(updates.starts_at).toISOString() : null;
  if (updates.ends_at !== undefined) cleanUpdates.ends_at = updates.ends_at ? new Date(updates.ends_at).toISOString() : null;
  if (updates.cost_amount !== undefined) {
    cleanUpdates.cost_amount =
      updates.cost_amount === '' || updates.cost_amount === null
        ? null
        : Number(updates.cost_amount);
  }
  if (updates.cost_currency !== undefined) cleanUpdates.cost_currency = (updates.cost_currency || 'EUR').toUpperCase().slice(0, 6);
  if (updates.booking_status !== undefined) cleanUpdates.booking_status = updates.booking_status;
  if (updates.sort_order !== undefined) cleanUpdates.sort_order = Number(updates.sort_order) || 0;
  if (updates.notes !== undefined) cleanUpdates.notes = updates.notes ? String(updates.notes).trim() : null;
  if (updates.details_json !== undefined) cleanUpdates.details_json = updates.details_json || {};
  if (updates.from_lat !== undefined) cleanUpdates.from_lat = toFiniteNumberOrNull(updates.from_lat);
  if (updates.from_lng !== undefined) cleanUpdates.from_lng = toFiniteNumberOrNull(updates.from_lng);
  if (updates.lat !== undefined) cleanUpdates.lat = toFiniteNumberOrNull(updates.lat);
  if (updates.lng !== undefined) cleanUpdates.lng = toFiniteNumberOrNull(updates.lng);
  if (updates.geo_label !== undefined) cleanUpdates.geo_label = updates.geo_label ? String(updates.geo_label).trim() : null;
  if (updates.ai_insights !== undefined) cleanUpdates.ai_insights = updates.ai_insights || null;

  const { data, error } = await supabase
    .from('travel_items')
    .update(cleanUpdates)
    .eq('id', itemId)
    .select()
    .single();

  if (error) {
    throw new Error(formatDbError(error, 'Reise-Baustein konnte nicht aktualisiert werden.'));
  }

  return data;
}

// Stufe 8.1h: Speichert die neue manuelle Reihenfolge (0, 1, 2, ...) gezielt per UPDATE
// pro Station (FORCE-RLS-konform, ohne andere Spalten anzufassen).
export async function reorderTripItems(tripId, orderedItemIds = []) {
  if (!tripId || !Array.isArray(orderedItemIds) || orderedItemIds.length === 0) {
    return;
  }

  const results = await Promise.all(
    orderedItemIds.map((itemId, index) =>
      supabase
        .from('travel_items')
        .update({ sort_order: index })
        .eq('id', itemId)
        .eq('trip_id', tripId)
    )
  );

  const failed = results.find((res) => res.error);
  if (failed?.error) {
    throw new Error(formatDbError(failed.error, 'Neue Reihenfolge konnte nicht gespeichert werden.'));
  }
}

// Stufe 8.1h: Setzt alle sort_order-Werte einer Reise auf 0 zurück,
// sodass wieder die rein chronologische Reihenfolge (starts_at) greift.
export async function resetTripItemsOrder(tripId) {
  if (!tripId) return;

  const { error } = await supabase
    .from('travel_items')
    .update({ sort_order: 0 })
    .eq('trip_id', tripId);

  if (error) {
    throw new Error(formatDbError(error, 'Chronologische Reihenfolge konnte nicht wiederhergestellt werden.'));
  }
}

export async function deleteTripItem(itemId) {
  const { error } = await supabase
    .from('travel_items')
    .delete()
    .eq('id', itemId);

  if (error) {
    throw new Error(formatDbError(error, 'Reise-Baustein konnte nicht gelöscht werden.'));
  }
}

// =============================================================================
// 4. FREIGABEN FÜR MITREISENDE (travel_trip_shares)
// =============================================================================

export async function listTripShares(tripId) {
  if (!tripId) return [];

  const { data, error } = await supabase
    .from('travel_trip_shares')
    .select('*')
    .eq('trip_id', tripId)
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(formatDbError(error, 'Freigaben konnten nicht geladen werden.'));
  }

  return data || [];
}

export async function createTripShare({ trip_id, shared_with_user_id, permission = 'read' }) {
  const { data, error } = await supabase
    .from('travel_trip_shares')
    .insert({
      trip_id,
      shared_with_user_id: String(shared_with_user_id || '').trim(),
      permission,
      status: 'active',
    })
    .select()
    .single();

  if (error) {
    throw new Error(formatDbError(error, 'Freigabe konnte nicht angelegt werden (User-UUID prüfen).'));
  }

  return data;
}

export async function updateTripShare(shareId, updates) {
  const cleanUpdates = {};
  if (updates.permission !== undefined) cleanUpdates.permission = updates.permission;
  if (updates.status !== undefined) cleanUpdates.status = updates.status;

  const { data, error } = await supabase
    .from('travel_trip_shares')
    .update(cleanUpdates)
    .eq('id', shareId)
    .select()
    .single();

  if (error) {
    throw new Error(formatDbError(error, 'Freigabe konnte nicht aktualisiert werden.'));
  }

  return data;
}

export async function deleteTripShare(shareId) {
  const { error } = await supabase
    .from('travel_trip_shares')
    .delete()
    .eq('id', shareId);

  if (error) {
    throw new Error(formatDbError(error, 'Freigabe konnte nicht entfernt werden.'));
  }
}

// =============================================================================
// 5. KOSTEN-AGGREGATION & UNIVERSALER JSON-IMPORT
// =============================================================================

// Stufe 8.1j: Prüft, ob an einer Station mindestens ein Buchungsdokument verknüpft ist
export function hasLinkedBookingDocument(item, tripDocuments = []) {
  if (!item) return false;
  const fromDetails = Array.isArray(item?.details_json?.documents)
    ? item.details_json.documents.filter((d) => Boolean(d?.url || d?.storage_path))
    : [];
  if (fromDetails.length > 0) return true;

  if (Array.isArray(tripDocuments) && item?.id) {
    const hasFromTrip = tripDocuments.some(
      (d) =>
        Boolean(d?.url || d?.storage_path) &&
        Array.isArray(d?.linked_item_ids) &&
        d.linked_item_ids.includes(item.id)
    );
    if (hasFromTrip) return true;
  }
  return false;
}

// Stufe 8.1j: Regel für Gesamtsumme & Warnstatus:
// Positionen ohne Buchungsdokument werden nirgendwo hinzugerechnet,
// es sei denn, die Station ist auf „Gesichert“ (is_locked), „Gebucht“ oder „Bestätigt“ gesetzt.
export function isItemCountedInTotals(item, tripDocuments = []) {
  if (!item) return false;
  const status = String(item.booking_status || 'planned').trim().toLowerCase();
  if (status === 'cancelled') return false;
  if (Boolean(item.is_locked)) return true;
  if (status === 'booked' || status === 'confirmed') return true;
  return hasLinkedBookingDocument(item, tripDocuments);
}

// Stufe 8.1j: Prüft, ob eine Station als „Bezahlt“ gekennzeichnet ist (Excel-Spalte oder manuell)
export function isItemPaid(item) {
  if (!item) return false;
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
    return true;
  }
  if (
    rawStatus === 'open' ||
    rawStatus === 'offen' ||
    rawStatus === 'unpaid' ||
    rawStatus === 'nein' ||
    item?.details_json?.is_paid === false
  ) {
    return false;
  }

  const notesLower = String(item.notes || '').toLowerCase();
  if (/zahlungsstatus:\s*bezahlt|\[bezahlt\]/i.test(notesLower)) return true;
  return false;
}

export function calculateTripTotals(items = [], tripDocuments = []) {
  const totals = {};
  for (const item of items || []) {
    if (!isItemCountedInTotals(item, tripDocuments)) continue;
    const amount = Number(item.cost_amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const curr = (item.cost_currency || 'EUR').toUpperCase();
    totals[curr] = (totals[curr] || 0) + amount;
  }
  return totals;
}

// Stufe 8.1j: Währungsreine Aufschlüsselung Gesamt / Bereits bezahlt / Noch offen
// (zählt nur Positionen, die gemäß isItemCountedInTotals in die Gesamtsumme einfließen)
export function calculateTripPaymentSummary(items = [], tripDocuments = []) {
  const total = {};
  const paid = {};
  const open = {};

  for (const item of items || []) {
    if (!isItemCountedInTotals(item, tripDocuments)) continue;
    const amount = Number(item.cost_amount);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const curr = (item.cost_currency || 'EUR').toUpperCase();
    total[curr] = (total[curr] || 0) + amount;
    if (isItemPaid(item)) {
      paid[curr] = (paid[curr] || 0) + amount;
    } else {
      open[curr] = (open[curr] || 0) + amount;
    }
  }

  return { total, paid, open };
}

function normalizeCategory(raw) {
  const val = String(raw || '').toLowerCase().trim();
  if (['flight', 'flug', 'fluege', 'flights'].includes(val)) return 'flight';
  if (['train', 'zug', 'bahn', 'zuege', 'trains'].includes(val)) return 'train';
  if (['ferry', 'faehre', 'fähre', 'ferries', 'ship', 'schiff', 'boat'].includes(val)) return 'ferry';
  if (['car_rental', 'car', 'mietwagen', 'rental_car', 'rental_cars'].includes(val)) return 'car_rental';
  if (['hotel', 'hotels', 'unterkunft', 'accommodation', 'stay'].includes(val)) return 'hotel';
  if (['activity', 'aktivitaet', 'aktivität', 'event', 'termin'].includes(val)) return 'activity';
  if (['expense', 'ausgabe', 'kosten', 'budget'].includes(val)) return 'expense';
  if (['note', 'notiz', 'info'].includes(val)) return 'note';
  return 'other';
}

function safeIsoOrNull(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function safeDateOrNull(val) {
  if (!val) return null;
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

// Importiert ein strukturiertes Reise-JSON (z. B. aus dem Reiseplaner-Dashboard)
// in eine neue oder bestehende Reise.
export async function importTravelJsonToTrip(rawJson, existingTripId = null) {
  const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Ungültiges JSON-Format.');
  }

  let targetTrip = null;

  if (existingTripId) {
    targetTrip = { id: existingTripId };
  } else {
    const meta = parsed.trip || parsed.meta || parsed;
    targetTrip = await createTrip({
      title: meta.title || meta.name || meta.reiseName || 'Importierte Reise',
      destination: meta.destination || meta.ziel || meta.land || null,
      start_date: safeDateOrNull(meta.start_date || meta.startDate || meta.von),
      end_date: safeDateOrNull(meta.end_date || meta.endDate || meta.bis),
      currency: meta.currency || meta.waehrung || 'EUR',
      status: 'planning',
      metadata_json: { imported_at: new Date().toISOString(), source: 'json_import' },
    });
  }

  // Bausteine aus verschiedenen gängigen JSON-Strukturen einsammeln
  const rawItems = [];
  if (Array.isArray(parsed)) {
    rawItems.push(...parsed);
  } else {
    if (Array.isArray(parsed.items)) rawItems.push(...parsed.items);
    if (Array.isArray(parsed.bookings)) rawItems.push(...parsed.bookings);
    if (Array.isArray(parsed.flights)) rawItems.push(...parsed.flights.map((x) => ({ ...x, category: 'flight' })));
    if (Array.isArray(parsed.trains)) rawItems.push(...parsed.trains.map((x) => ({ ...x, category: 'train' })));
    if (Array.isArray(parsed.ferries)) rawItems.push(...parsed.ferries.map((x) => ({ ...x, category: 'ferry' })));
    if (Array.isArray(parsed.rental_cars)) rawItems.push(...parsed.rental_cars.map((x) => ({ ...x, category: 'car_rental' })));
    if (Array.isArray(parsed.hotels)) rawItems.push(...parsed.hotels.map((x) => ({ ...x, category: 'hotel' })));
    if (Array.isArray(parsed.activities)) rawItems.push(...parsed.activities.map((x) => ({ ...x, category: 'activity' })));
  }

  const createdItems = [];
  for (let i = 0; i < rawItems.length; i += 1) {
    const src = rawItems[i] || {};
    const title = src.title || src.name || src.label || src.hotelName || src.flightNumber || `Baustein ${i + 1}`;
    const amountRaw = src.cost_amount ?? src.price ?? src.preis ?? src.amount ?? null;
    const numericAmount =
      amountRaw === null || amountRaw === '' || amountRaw === undefined
        ? null
        : Number(String(amountRaw).replace(',', '.').replace(/[^\d.-]/g, ''));

    const created = await createTripItem({
      trip_id: targetTrip.id,
      category: normalizeCategory(src.category || src.type || src.kategorie),
      title: String(title).slice(0, 200),
      provider: src.provider || src.anbieter || src.airline || null,
      booking_ref: src.booking_ref || src.bookingCode || src.buchungscode || src.reference || null,
      location_from: src.location_from || src.from || src.origin || src.abflug || null,
      location_to: src.location_to || src.to || src.destination || src.ankunft || src.address || null,
      starts_at: safeIsoOrNull(src.starts_at || src.start || src.departure || src.checkIn),
      ends_at: safeIsoOrNull(src.ends_at || src.end || src.arrival || src.checkOut),
      cost_amount: Number.isFinite(numericAmount) && numericAmount >= 0 ? numericAmount : null,
      cost_currency: src.cost_currency || src.currency || src.waehrung || 'EUR',
      booking_status: ['planned', 'booked', 'confirmed', 'cancelled'].includes(src.booking_status)
        ? src.booking_status
        : 'booked',
      sort_order: i,
      notes: src.notes || src.notizen || src.description || null,
      details_json: src,
      from_lat: src.from_lat,
      from_lng: src.from_lng,
      lat: src.lat,
      lng: src.lng,
      geo_label: src.geo_label || null,
      ai_insights: src.ai_insights || null,
    });
    createdItems.push(created);
  }

  return { trip: targetTrip, importedCount: createdItems.length };
}

// =============================================================================
// 6. STUFE 8.1e: KARTEN-GEOCODING, KI-ZIEL-ENTDECKER & OFFLINE-LESECACHE
// =============================================================================

export async function geocodeTripItems(tripId) {
  if (!tripId) return { ok: true, checked: 0, updated: 0 };
  const { data, error } = await supabase.functions.invoke('travel-drive-sync', {
    body: { action: 'geocode_trip_items', trip_id: tripId },
  });
  if (error) {
    throw new Error(error.message || 'Ortskoordinaten konnten nicht geladen werden.');
  }
  if (data?.error) {
    throw new Error(data.error);
  }
  return data;
}

export async function exploreTravelDestination({
  destination = '',
  origin = '',
  travel_date = '',
  trip_destination = '',
  lat = null,
  lng = null,
}) {
  const { data, error } = await supabase.functions.invoke('travel-drive-sync', {
    body: {
      action: 'explore_destination',
      destination,
      origin,
      travel_date,
      trip_destination,
      lat,
      lng,
    },
  });
  if (error) {
    throw new Error(error.message || 'KI-Zielanalyse konnte nicht geladen werden.');
  }
  if (data?.error) {
    throw new Error(data.error);
  }
  return data;
}

const OFFLINE_CACHE_PREFIX = 'sonar_travel_offline_v1_';

export function saveTripOfflineCache(cacheKey, payload) {
  if (!cacheKey || !payload) return;
  try {
    const wrapped = {
      ...payload,
      cached_at: new Date().toISOString(),
    };
    localStorage.setItem(`${OFFLINE_CACHE_PREFIX}${cacheKey}`, JSON.stringify(wrapped));
  } catch {
    // Speicherlimit oder Private-Mode still ignorieren
  }
}

export function loadTripOfflineCache(cacheKey) {
  if (!cacheKey) return null;
  try {
    const raw = localStorage.getItem(`${OFFLINE_CACHE_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}
