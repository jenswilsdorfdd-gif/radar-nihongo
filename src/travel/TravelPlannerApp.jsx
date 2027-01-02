// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1b–8.1j: Modulares Reiseplaner-Tool
// Datei: src/travel/TravelPlannerApp.jsx
// Zweck: Mobile-First-Startseite ohne Karten-Ballast mit Schnellfilter-Pills,
//        Stressfrei-Fokus-Ansicht (Buchungsnummern, klickbare Belege vorne,
//        Flughafen-/QR-Schnellzugriff, zentrale Ticket-/Ausweis-Liste im Tab
//        Tickets & Offline-Cache), KI-Ziel-Entdecker, 1-Klick-Aktualisieren,
//        Hell-/Dunkel-Modus sowie ausgelagertem Technik-/Verwaltungs-Menü
//        (Reisen, Drive-Sync für Owner, JSON-Import, allgemeiner Nur-Lesen-
//        Reiselink für Mitreisende & Rollensteuerung)
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../supabaseClient';
import TravelAuthGate from './TravelAuthGate';
import TravelMapDashboard from './TravelMapDashboard';
import TravelAiExploreModal from './TravelAiExploreModal';
import TravelSettingsDrawer from './TravelSettingsDrawer';
import {
  useTravelTheme,
  TravelThemeStyles,
  TravelIcon,
} from './TravelUiKit';
import {
  TRAVEL_ROLE_META,
  TRIP_STATUS_OPTIONS,
  ITEM_CATEGORY_OPTIONS,
  BOOKING_STATUS_OPTIONS,
  listTrips,
  createTrip,
  updateTrip,
  deleteTrip,
  listTripItems,
  createTripItem,
  updateTripItem,
  reorderTripItems,
  resetTripItemsOrder,
  deleteTripItem,
  listTripShares,
  createTripShare,
  updateTripShare,
  deleteTripShare,
  listAllTravelRoles,
  upsertTravelRole,
  deleteTravelRole,
  calculateTripPaymentSummary,
  isItemCountedInTotals,
  isItemPaid,
  importTravelJsonToTrip,
  saveTripOfflineCache,
  loadTripOfflineCache,
} from './travelApi';

const OWNER_BYPASS_STORAGE_KEY = 'sonar_travel_owner_bypass_key_v1';

const EMPTY_TRIP_FORM = {
  title: '',
  destination: '',
  start_date: '',
  end_date: '',
  currency: 'EUR',
  status: 'planning',
};

const EMPTY_ITEM_FORM = {
  category: 'flight',
  title: '',
  provider: '',
  booking_ref: '',
  location_from: '',
  location_to: '',
  starts_at: '',
  ends_at: '',
  cost_amount: '',
  cost_currency: 'EUR',
  booking_status: 'planned',
  payment_status: 'open',
  notes: '',
  is_locked: false,
};

const EMPTY_ROLE_FORM = {
  user_id: '',
  role: 'tester',
  status: 'active',
  max_trips: '3',
  expires_at: '',
  notes: '',
};

function toDateTimeLocalInput(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

function formatDateRange(startDate, endDate) {
  if (!startDate && !endDate) return 'Zeitraum offen';
  const fmt = (val) => {
    const d = new Date(`${val}T00:00:00`);
    return Number.isNaN(d.getTime()) ? val : d.toLocaleDateString('de-DE');
  };
  if (startDate && endDate) return `${fmt(startDate)} – ${fmt(endDate)}`;
  return startDate ? `Ab ${fmt(startDate)}` : `Bis ${fmt(endDate)}`;
}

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

function formatCurrencyTotalsMap(totalsMap, fallbackCurrency = 'EUR') {
  const entries = Object.entries(totalsMap || {}).filter(
    ([, sum]) => Number.isFinite(Number(sum)) && Number(sum) > 0
  );
  if (entries.length === 0) {
    return formatMoney(0, fallbackCurrency || 'EUR');
  }
  return entries.map(([curr, sum]) => formatMoney(sum, curr)).join(' + ');
}

function suggestTitleFromDriveFolder(folderName) {
  return String(folderName || '')
    .replace(/\s*\(Geteilt\)\s*$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Stufe 8.1j (Variante B): Extrahiert eine Google-Drive-Ordner-ID aus URL oder Direkt-Eingabe
function extractDriveFolderIdFromInput(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) return '';
  const folderPathMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,120})/i);
  if (folderPathMatch?.[1]) return folderPathMatch[1];
  const queryIdMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,120})/i);
  if (queryIdMatch?.[1]) return queryIdMatch[1];
  if (/^[a-zA-Z0-9_-]{10,120}$/.test(trimmed)) return trimmed;
  return '';
}

const LOCAL_TRAVEL_MAX_FILE_BYTES = 8 * 1024 * 1024;
const LOCAL_TRAVEL_ALLOWED_EXT = /\.(pdf|png|jpe?g|webp|heic|csv|txt|md|json)$/i;

function isSupportedLocalTravelFile(file) {
  if (!file || !file.name) return false;
  const name = String(file.name).trim();
  if (!name || name.startsWith('.') || /^thumbs\.db$/i.test(name)) return false;
  if (LOCAL_TRAVEL_ALLOWED_EXT.test(name)) return true;
  const mime = String(file.type || '').toLowerCase();
  return (
    mime === 'application/pdf' ||
    mime.startsWith('image/') ||
    mime.startsWith('text/') ||
    mime === 'application/json'
  );
}

function guessMimeTypeFromFile(file) {
  if (file?.type) return file.type;
  const n = String(file?.name || '').toLowerCase();
  if (n.endsWith('.pdf')) return 'application/pdf';
  if (n.endsWith('.png')) return 'image/png';
  if (n.endsWith('.jpg') || n.endsWith('.jpeg')) return 'image/jpeg';
  if (n.endsWith('.webp')) return 'image/webp';
  if (n.endsWith('.heic')) return 'image/heic';
  if (n.endsWith('.csv')) return 'text/csv';
  if (n.endsWith('.json')) return 'application/json';
  return 'text/plain';
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const commaIdx = res.indexOf(',');
      resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
    };
    reader.onerror = () => reject(new Error(`Datei „${file?.name || ''}“ konnte nicht gelesen werden.`));
    reader.readAsDataURL(file);
  });
}

function getRoleBadgeTone(role) {
  if (role === 'owner') return 'rp-badge rp-badge-highlight';
  if (role === 'tester') return 'rp-badge rp-badge-marker';
  return 'rp-badge rp-badge-neutral';
}

function useOnlineStatus() {
  const [isOffline, setIsOffline] = useState(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  useEffect(() => {
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);
  return isOffline;
}

// Stufe 8.1g: Mobilsicheres Öffnen gespiegelter Supabase-Dokumente (ohne Pop-up-Blocker auf iOS/Android)
async function openMirroredTravelDocument({
  doc,
  tripId = '',
  shareToken = '',
  theme = 'dark',
  onError,
}) {
  if (!doc) return;
  const fallbackUrl = doc.url || '';

  // Falls noch nicht in Supabase gespiegelt, direkt über Ursprungs-Link öffnen
  if (!doc.storage_path) {
    if (fallbackUrl && typeof window !== 'undefined') {
      window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    }
    return;
  }

  // Tab synchron im Klick-Handler öffnen, damit Safari/Chrome am Smartphone nichts blockieren
  const previewWin = typeof window !== 'undefined' ? window.open('', '_blank') : null;
  if (previewWin && previewWin.document) {
    const bg = theme === 'light' ? '#f3f5f8' : '#090d14';
    const fg = theme === 'light' ? '#0f172a' : '#e5e7eb';
    try {
      previewWin.document.title = 'Beleg wird geladen...';
      previewWin.document.body.innerHTML =
        `<div style="font-family:system-ui,-apple-system,sans-serif;background:${bg};color:${fg};display:flex;align-items:center;justify-content:center;min-height:100vh;min-height:100dvh;margin:0;padding:24px;text-align:center;font-size:15px;">Dokument wird sicher geladen...</div>`;
    } catch {
      // Sicherheitsrestriktion ignorieren
    }
  }

  try {
    const payload = {
      action: 'get_document_url',
      storage_path: doc.storage_path,
    };
    if (shareToken) {
      payload.share_token = shareToken;
    } else if (tripId) {
      payload.trip_id = tripId;
    }

    const { data, error } = await supabase.functions.invoke('travel-drive-sync', {
      body: payload,
    });
    if (error) throw error;
    if (data?.error || !data?.signed_url) {
      throw new Error(data?.error || 'Signierte Dokument-URL nicht verfügbar.');
    }

    if (previewWin && !previewWin.closed) {
      previewWin.location.replace(data.signed_url);
    } else if (typeof window !== 'undefined') {
      window.location.assign(data.signed_url);
    }
  } catch (err) {
    if (fallbackUrl) {
      if (previewWin && !previewWin.closed) {
        previewWin.location.replace(fallbackUrl);
      } else if (typeof window !== 'undefined') {
        window.location.assign(fallbackUrl);
      }
      return;
    }
    if (previewWin && !previewWin.closed) {
      try {
        previewWin.close();
      } catch {
        // ignorieren
      }
    }
    if (onError) {
      onError(err?.message || 'Dokument konnte nicht geöffnet werden.');
    }
  }
}

// =============================================================================
// HAUPT-WORKSPACE (MOBILE-FIRST, MULTI-USER & HELL/DUNKEL-MODUS)
// =============================================================================

function TravelWorkspace({
  session,
  roleRow,
  onSignOut,
  onExitTravel,
  theme,
  onToggleTheme,
}) {
  const userId = session.user.id;
  const isOwnerRole = roleRow?.role === 'owner';
  const roleMeta = {
    label: TRAVEL_ROLE_META[roleRow?.role]?.label || roleRow?.role || 'Nutzer',
    badgeClass: getRoleBadgeTone(roleRow?.role),
  };
  const isOffline = useOnlineStatus();

  // --- MOBILE NAVIGATION & ANSICHT ---
  const [activeView, setActiveView] = useState('stops'); // 'stops' | 'tickets'
  const [activeCategory, setActiveCategory] = useState('all');
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // --- KI-ENTDECKER & OFFLINE-CACHE ---
  const [exploreOpen, setExploreOpen] = useState(false);
  const [exploreContext, setExploreContext] = useState(null);
  const [offlineCachedAt, setOfflineCachedAt] = useState(null);

  // --- REISEN & AUSWAHL ---
  const [trips, setTrips] = useState([]);
  const [tripsLoading, setTripsLoading] = useState(true);
  const [selectedTripId, setSelectedTripId] = useState(null);

  // --- STATIONEN & FREIGABEN ---
  const [items, setItems] = useState([]);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [shares, setShares] = useState([]);
  const [sharesLoading, setSharesLoading] = useState(false);

  // --- MELDUNGEN & WARNUNG FEHLENDER BUCHUNGEN ---
  const [bannerError, setBannerError] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState('');
  const [missingBookingsWarning, setMissingBookingsWarning] = useState(null);
  const [copiedUid, setCopiedUid] = useState(false);

  // --- MODALS & FORMULARE ---
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [editingTripId, setEditingTripId] = useState(null);
  const [tripForm, setTripForm] = useState(EMPTY_TRIP_FORM);
  const [tripSaving, setTripSaving] = useState(false);
  const [newTripDriveFolderId, setNewTripDriveFolderId] = useState('');
  const [newTripManualDriveInput, setNewTripManualDriveInput] = useState('');
  const [newTripAutoSync, setNewTripAutoSync] = useState(true);
  const [newTripLocalFiles, setNewTripLocalFiles] = useState([]);
  const [autoSuggestedTitle, setAutoSuggestedTitle] = useState('');

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [itemForm, setItemForm] = useState(EMPTY_ITEM_FORM);
  const [itemSaving, setItemSaving] = useState(false);
  const [itemDocUploading, setItemDocUploading] = useState(false);
  const [itemDocExtractFields, setItemDocExtractFields] = useState(true);
  const [pendingNewItemDocFile, setPendingNewItemDocFile] = useState(null);

  const [shareUserId, setShareUserId] = useState('');
  const [sharePermission, setSharePermission] = useState('read');
  const [shareSaving, setShareSaving] = useState(false);
  const [guestLink, setGuestLink] = useState(null);
  const [guestLinkLabel, setGuestLinkLabel] = useState('Mitreisender');
  const [guestLinkBusy, setGuestLinkBusy] = useState(false);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [importTargetMode, setImportTargetMode] = useState('new');
  const [importSaving, setImportSaving] = useState(false);

  const [rolesModalOpen, setRolesModalOpen] = useState(false);
  const [allRoles, setAllRoles] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [roleForm, setRoleForm] = useState(EMPTY_ROLE_FORM);
  const [roleSaving, setRoleSaving] = useState(false);

  // --- STUFE 8.1c & 8.1j: GOOGLE-DRIVE-ORDNER, MANUELLER LINK & LOKALER ORDNER-UPLOAD ---
  const [driveFolders, setDriveFolders] = useState([]);
  const [driveFolderMode, setDriveFolderMode] = useState('travel');
  const [driveFoldersLoading, setDriveFoldersLoading] = useState(false);
  const [selectedDriveFolderId, setSelectedDriveFolderId] = useState('');
  const [manualDriveFolderInput, setManualDriveFolderInput] = useState('');
  const [driveAutoSyncEnabled, setDriveAutoSyncEnabled] = useState(true);
  const [driveSource, setDriveSource] = useState(null);
  const [driveSyncing, setDriveSyncing] = useState(false);
  const [localUploading, setLocalUploading] = useState(false);
  const [quickRefreshing, setQuickRefreshing] = useState(false);
  const [syncProgressLabel, setSyncProgressLabel] = useState('');
  const [lockingItemId, setLockingItemId] = useState(null);
  const [openingDocId, setOpeningDocId] = useState(null);
  const [reorderingItems, setReorderingItems] = useState(false);

  const showSuccess = useCallback((msg) => {
    setBannerError('');
    setBannerSuccess(msg);
    setTimeout(() => {
      setBannerSuccess((prev) => (prev === msg ? '' : prev));
    }, 4500);
  }, []);

  const showError = useCallback((msg) => {
    setBannerSuccess('');
    setBannerError(msg);
  }, []);

  // --- REISEN LADEN (MIT OFFLINE-FALLBACK) ---
  const loadTrips = useCallback(async () => {
    setTripsLoading(true);
    try {
      const data = await listTrips();
      setTrips(data);
      saveTripOfflineCache(`user_${userId}_trips`, { trips: data });
      setSelectedTripId((prev) => {
        if (prev && data.some((t) => t.id === prev)) return prev;
        return data[0]?.id || null;
      });
      return data;
    } catch (err) {
      const cached = loadTripOfflineCache(`user_${userId}_trips`);
      if (cached?.trips?.length) {
        setTrips(cached.trips);
        setOfflineCachedAt(cached.cached_at || null);
        setSelectedTripId((prev) => prev || cached.trips[0]?.id || null);
        return cached.trips;
      } else {
        showError(err.message);
        return [];
      }
    } finally {
      setTripsLoading(false);
    }
  }, [userId, showError]);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  const selectedTrip = useMemo(
    () => trips.find((t) => t.id === selectedTripId) || null,
    [trips, selectedTripId]
  );

  // Zentrale verknüpfte Belege (Tickets, Hotels, Ausweise & QR-Codes)
  const selectedTripDocuments = useMemo(() => {
    const docs = selectedTrip?.metadata_json?.drive_documents;
    return Array.isArray(docs) ? docs : [];
  }, [selectedTrip]);

  const isSelectedTripOwner = Boolean(selectedTrip && selectedTrip.user_id === userId);

  const ownActiveTripCount = useMemo(
    () => trips.filter((t) => t.user_id === userId && t.status !== 'archived').length,
    [trips, userId]
  );

  // --- STATIONEN & FREIGABEN LADEN (MIT OFFLINE-CACHE) ---
  const loadTripDetails = useCallback(
    async (tripId) => {
      if (!tripId) {
        setItems([]);
        setShares([]);
        return [];
      }

      setItemsLoading(true);
      setSharesLoading(true);
      try {
        const [loadedItems, loadedShares] = await Promise.all([
          listTripItems(tripId),
          listTripShares(tripId),
        ]);
        setItems(loadedItems);
        setShares(loadedShares);
        const nowIso = new Date().toISOString();
        setOfflineCachedAt(nowIso);
        saveTripOfflineCache(`trip_${tripId}`, { items: loadedItems });
        return loadedItems;
      } catch (err) {
        const cached = loadTripOfflineCache(`trip_${tripId}`);
        if (cached?.items) {
          setItems(cached.items);
          setOfflineCachedAt(cached.cached_at || null);
          return cached.items;
        } else {
          showError(err.message);
          return [];
        }
      } finally {
        setItemsLoading(false);
        setSharesLoading(false);
      }
    },
    [showError]
  );

  // Stufe 8.1j: Prüft nach jedem Aktualisieren, ob noch Buchungen komplett fehlen
  // (kein Buchungsdokument verknüpft UND nicht auf „Gebucht“ / „Bestätigt“ gesetzt)
  const checkAndWarnMissingBookings = useCallback((freshTrips, freshItems, tripId) => {
    const targetTrip = (freshTrips || []).find((t) => t.id === tripId);
    const docs = Array.isArray(targetTrip?.metadata_json?.drive_documents)
      ? targetTrip.metadata_json.drive_documents
      : [];
    const missingItems = (freshItems || []).filter((it) => {
      if (!it) return false;
      const status = String(it.booking_status || 'planned').trim().toLowerCase();
      if (status === 'cancelled') return false;
      return !isItemCountedInTotals(it, docs);
    });

    if (missingItems.length > 0) {
      setMissingBookingsWarning({
        count: missingItems.length,
        items: missingItems.map((it) => ({
          id: it.id,
          title: it.title || 'Unbenannte Station',
          category: it.category || 'other',
        })),
      });
    } else {
      setMissingBookingsWarning(null);
    }
  }, []);

  useEffect(() => {
    setSelectedItemId(null);
    setActiveCategory('all');
    setMissingBookingsWarning(null);
    loadTripDetails(selectedTripId);
  }, [selectedTripId, loadTripDetails]);

  // --- DRIVE-QUELLE (ALLE NUTZER FÜR EIGENE REISEN) & ORDNERLISTE (EXKLUSIV OWNER) ---
  const loadDriveSourceForTrip = useCallback(async (tripId) => {
    if (!tripId) {
      setDriveSource(null);
      setManualDriveFolderInput('');
      return;
    }
    try {
      const { data, error } = await supabase
        .from('travel_drive_sources')
        .select('*')
        .eq('trip_id', tripId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      setDriveSource(data || null);
      if (data?.drive_folder_id) {
        setSelectedDriveFolderId(data.drive_folder_id);
        setManualDriveFolderInput(data.drive_folder_id);
        setDriveAutoSyncEnabled(Boolean(data.auto_sync_enabled));
      } else {
        setManualDriveFolderInput('');
      }
    } catch {
      setDriveSource(null);
    }
  }, []);

  const loadDriveFolders = useCallback(
    async (mode = 'travel') => {
      if (!isOwnerRole) return;
      const targetMode = mode === 'all' ? 'all' : 'travel';
      setDriveFoldersLoading(true);
      try {
        const { data, error } = await supabase.functions.invoke('travel-drive-sync', {
          body: { action: 'list_folders', mode: targetMode },
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);
        const folders = Array.isArray(data?.folders) ? data.folders : [];
        setDriveFolders(folders);
        setDriveFolderMode(targetMode);
        setSelectedDriveFolderId((prev) => {
          if (prev) return prev;
          const preferred =
            folders.find((f) => String(f.name || '').toLowerCase().includes('urlaub_2027')) ||
            folders[0];
          return preferred?.id || '';
        });
      } catch (err) {
        showError(err?.message || 'Google-Drive-Ordner konnten nicht geladen werden.');
      } finally {
        setDriveFoldersLoading(false);
      }
    },
    [isOwnerRole, showError]
  );

  useEffect(() => {
    loadDriveSourceForTrip(selectedTripId);
  }, [selectedTripId, loadDriveSourceForTrip]);

  useEffect(() => {
    if (!isOwnerRole) return;
    loadDriveFolders('travel');
  }, [isOwnerRole, loadDriveFolders]);

  // --- WIDERRUFBARER NUR-LESEN-REISELINK FÜR MITREISENDE ---
  const buildGuestShareUrl = useCallback((token) => {
    if (!token) return '';
    return `${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(
      token
    )}`;
  }, []);

  const loadGuestLink = useCallback(async (tripId) => {
    if (!tripId) {
      setGuestLink(null);
      return;
    }
    try {
      const { data, error } = await supabase
        .from('travel_guest_links')
        .select('*')
        .eq('trip_id', tripId)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      setGuestLink(data || null);
      if (data?.label) {
        setGuestLinkLabel(data.label);
      } else {
        setGuestLinkLabel('Mitreisender');
      }
    } catch {
      setGuestLink(null);
    }
  }, []);

  useEffect(() => {
    if (!selectedTripId || (!isSelectedTripOwner && !isOwnerRole)) {
      setGuestLink(null);
      return;
    }
    loadGuestLink(selectedTripId);
  }, [selectedTripId, isSelectedTripOwner, isOwnerRole, loadGuestLink]);

  const handleCreateOrCopyGuestLink = async () => {
    if (!selectedTrip || (!isSelectedTripOwner && !isOwnerRole)) return;
    setGuestLinkBusy(true);
    try {
      const cleanLabel = String(guestLinkLabel || '').trim() || 'Mitreisender';
      let activeLink = guestLink && guestLink.is_active ? guestLink : null;

      if (!activeLink) {
        const { data, error } = await supabase
          .from('travel_guest_links')
          .insert({
            trip_id: selectedTrip.id,
            created_by: userId,
            label: cleanLabel,
            is_active: true,
          })
          .select('*')
          .single();
        if (error) throw error;
        activeLink = data;
        setGuestLink(data);
      } else if (activeLink.label !== cleanLabel) {
        const { data, error } = await supabase
          .from('travel_guest_links')
          .update({
            label: cleanLabel,
            updated_at: new Date().toISOString(),
          })
          .eq('id', activeLink.id)
          .select('*')
          .single();
        if (!error && data) {
          activeLink = data;
          setGuestLink(data);
        }
      }

      const shareUrl = buildGuestShareUrl(activeLink.token);
      let copied = false;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(shareUrl);
          copied = true;
        }
      } catch {
        copied = false;
      }

      showSuccess(
        copied
          ? `Nur-Lesen-Reiselink (${activeLink.label || cleanLabel}) in die Zwischenablage kopiert.`
          : 'Nur-Lesen-Reiselink ist aktiv – du kannst ihn im Menü unter „Teilen“ kopieren.'
      );
    } catch (err) {
      showError(err?.message || 'Reiselink konnte nicht erstellt werden.');
    } finally {
      setGuestLinkBusy(false);
    }
  };

  const handleRevokeGuestLink = async () => {
    if (!guestLink?.id) return;
    if (
      !window.confirm(
        'Aktiven Nur-Lesen-Reiselink wirklich widerrufen? Der bisherige Link funktioniert danach sofort nicht mehr.'
      )
    ) {
      return;
    }
    setGuestLinkBusy(true);
    try {
      const { error } = await supabase
        .from('travel_guest_links')
        .update({
          is_active: false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', guestLink.id);
      if (error) throw error;
      setGuestLink(null);
      showSuccess('Nur-Lesen-Reiselink wurde widerrufen.');
    } catch (err) {
      showError(err?.message || 'Reiselink konnte nicht widerrufen werden.');
    } finally {
      setGuestLinkBusy(false);
    }
  };

  // --- DRIVE SYNC (INKL. AUTOMATISCHEM NACHZIEHEN BEI GROSSEN BELEG-ORDNERN) ---
  const runDriveSyncWithAutoFollowUp = async ({
    tripId,
    folderId,
    folderName,
    autoSyncEnabled,
  }) => {
    const MAX_ROUNDS = 6;
    let totalSyncedFiles = 0;
    let totalUpserted = 0;
    let totalEnriched = 0;
    let maxSkippedLocked = 0;
    let linkedDocuments = 0;
    let mirroredDocuments = 0;
    let metaUpdated = false;

    for (let round = 1; round <= MAX_ROUNDS; round++) {
      const { data, error } = await supabase.functions.invoke('travel-drive-sync', {
        body: {
          action: 'sync_trip',
          trip_id: tripId,
          drive_folder_id: folderId,
          drive_folder_name: folderName,
          auto_sync_enabled: autoSyncEnabled,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      const res = data?.result || {};
      totalSyncedFiles += Number(res.synced_files || 0);
      totalUpserted += Number(res.upserted_items || 0);
      totalEnriched += Number(res.enriched_items || 0);
      maxSkippedLocked = Math.max(maxSkippedLocked, Number(res.skipped_locked || 0));
      linkedDocuments = Math.max(linkedDocuments, Number(res.linked_documents || 0));
      mirroredDocuments += Number(res.mirrored_documents || 0);
      if (res.trip_meta_update?.updated) metaUpdated = true;

      const remaining = Number(res.remaining_docs || 0);
      if (remaining > 0 && round < MAX_ROUNDS) {
        setSyncProgressLabel(`Belege (${remaining})...`);
        continue;
      }
      break;
    }

    setSyncProgressLabel('');
    return {
      totalSyncedFiles,
      totalUpserted,
      totalEnriched,
      maxSkippedLocked,
      linkedDocuments,
      mirroredDocuments,
      metaUpdated,
    };
  };

  const formatSyncSuccessMessage = (prefix, stats) => {
    const parts = [`${stats.totalSyncedFiles} Dateien geprüft`];
    if (stats.totalUpserted > 0) parts.push(`${stats.totalUpserted} Plan-Zeilen geladen`);
    if (stats.totalEnriched > 0) parts.push(`${stats.totalEnriched} mit Belegen angereichert`);
    if (stats.mirroredDocuments > 0) {
      parts.push(`${stats.mirroredDocuments} neu in Supabase gespiegelt`);
    } else if (stats.linkedDocuments > 0) {
      parts.push(`${stats.linkedDocuments} Belege verknüpft`);
    }
    if (stats.maxSkippedLocked > 0) {
      parts.push(`${stats.maxSkippedLocked} gesichert übersprungen`);
    }
    if (stats.metaUpdated) parts.push('Kopfdaten aktualisiert');
    return `${prefix}: ${parts.join(' • ')}.`;
  };

  const handleSyncDriveNow = async () => {
    if (!isOwnerRole || !selectedTrip || !selectedDriveFolderId) return;
    const folderObj = driveFolders.find((f) => f.id === selectedDriveFolderId);
    setDriveSyncing(true);
    setSyncProgressLabel('');
    try {
      const stats = await runDriveSyncWithAutoFollowUp({
        tripId: selectedTrip.id,
        folderId: selectedDriveFolderId,
        folderName:
          folderObj?.name || driveSource?.drive_folder_name || selectedDriveFolderId,
        autoSyncEnabled: driveAutoSyncEnabled,
      });
      const [freshTrips, , freshItems] = await Promise.all([
        loadTrips(),
        loadDriveSourceForTrip(selectedTrip.id),
        loadTripDetails(selectedTrip.id),
      ]);
      checkAndWarnMissingBookings(freshTrips, freshItems, selectedTrip.id);
      showSuccess(formatSyncSuccessMessage('Drive-Sync erfolgreich', stats));
    } catch (err) {
      showError(err?.message || 'Google-Drive-Sync fehlgeschlagen.');
      await loadDriveSourceForTrip(selectedTrip.id);
    } finally {
      setSyncProgressLabel('');
      setDriveSyncing(false);
    }
  };

  // --- STUFE 8.1j (VARIANTE B): MANUELLER GOOGLE-DRIVE-ORDNER-LINK FÜR ALLE NUTZER ---
  const handleSyncManualDriveLink = async (rawInputOverride = null) => {
    if (!selectedTrip || !canEditSelectedTrip) return;
    const rawVal =
      rawInputOverride !== null ? rawInputOverride : manualDriveFolderInput;
    const folderId = extractDriveFolderIdFromInput(rawVal);
    if (!folderId) {
      showError(
        'Bitte einen gültigen Google-Drive-Ordner-Link (z. B. https://drive.google.com/drive/folders/...) oder eine Ordner-ID eingeben.'
      );
      return;
    }
    setDriveSyncing(true);
    setSyncProgressLabel('');
    try {
      const stats = await runDriveSyncWithAutoFollowUp({
        tripId: selectedTrip.id,
        folderId,
        folderName: driveSource?.drive_folder_name || `Drive-Ordner (${folderId.slice(0, 8)}…)`,
        autoSyncEnabled: driveAutoSyncEnabled,
      });
      const [freshTrips, , freshItems] = await Promise.all([
        loadTrips(),
        loadDriveSourceForTrip(selectedTrip.id),
        loadTripDetails(selectedTrip.id),
      ]);
      checkAndWarnMissingBookings(freshTrips, freshItems, selectedTrip.id);
      showSuccess(formatSyncSuccessMessage('Drive-Ordner übernommen', stats));
    } catch (err) {
      showError(err?.message || 'Google-Drive-Ordner konnte nicht synchronisiert werden.');
      await loadDriveSourceForTrip(selectedTrip.id);
    } finally {
      setSyncProgressLabel('');
      setDriveSyncing(false);
    }
  };

  // --- STUFE 8.1j (VARIANTE A): LOKALER ORDNER- / DATEI-UPLOAD FÜR ALLE NUTZER ---
  const handleUploadLocalTravelFiles = async (fileList, overrideTripId = null) => {
    const targetTripId = overrideTripId || selectedTrip?.id;
    if (!targetTripId) {
      showError('Bitte zuerst eine Reise auswählen oder anlegen.');
      return null;
    }
    if (!overrideTripId && !canEditSelectedTrip) {
      showError('Keine Bearbeitungsberechtigung für diese Reise.');
      return null;
    }
    if (isOffline) {
      showError('Offline-Modus aktiv – Dateien können erst mit Internetverbindung hochgeladen werden.');
      return null;
    }

    const rawFiles = Array.from(fileList || []);
    const supported = rawFiles.filter(isSupportedLocalTravelFile);
    if (supported.length === 0) {
      showError(
        'Keine unterstützten Reise-Dateien gefunden (PDF, Bild, CSV, TXT, MD oder JSON).'
      );
      return null;
    }

    const oversized = supported.filter((f) => f.size > LOCAL_TRAVEL_MAX_FILE_BYTES);
    const validFiles = supported.filter((f) => f.size <= LOCAL_TRAVEL_MAX_FILE_BYTES);
    if (validFiles.length === 0) {
      showError('Alle ausgewählten Dateien sind größer als 8 MB.');
      return null;
    }

    // Masterplan-CSVs/TXT zuerst verarbeiten, danach Buchungs-PDFs (damit PDF-Preise am Ende Vorrang haben)
    validFiles.sort((a, b) => {
      const aIsSheet = /\.(csv|txt|md)$/i.test(a.name) ? 0 : 1;
      const bIsSheet = /\.(csv|txt|md)$/i.test(b.name) ? 0 : 1;
      if (aIsSheet !== bIsSheet) return aIsSheet - bIsSheet;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

    setLocalUploading(true);
    setSyncProgressLabel(`Lade 1/${validFiles.length}...`);

    let totalFiles = 0;
    let totalUpserted = 0;
    let totalEnriched = 0;
    let totalMirrored = 0;
    let metaUpdated = false;
    const BATCH_SIZE = 2;

    try {
      for (let i = 0; i < validFiles.length; i += BATCH_SIZE) {
        const chunk = validFiles.slice(i, i + BATCH_SIZE);
        setSyncProgressLabel(
          `Verarbeite ${Math.min(i + chunk.length, validFiles.length)}/${validFiles.length}...`
        );

        const payloadFiles = await Promise.all(
          chunk.map(async (file) => ({
            file_name: file.name,
            relative_path: file.webkitRelativePath || file.name,
            mime_type: guessMimeTypeFromFile(file),
            size_bytes: file.size,
            base64_data: await readFileAsBase64(file),
          }))
        );

        const { data, error } = await supabase.functions.invoke('travel-drive-sync', {
          body: {
            action: 'import_local_files',
            trip_id: targetTripId,
            files: payloadFiles,
          },
        });
        if (error) throw error;
        if (data?.error) throw new Error(data.error);

        const res = data?.result || {};
        totalFiles += Number(res.synced_files || chunk.length);
        totalUpserted += Number(res.upserted_items || 0);
        totalEnriched += Number(res.enriched_items || 0);
        totalMirrored += Number(res.mirrored_documents || 0);
        if (res.trip_meta_update?.updated) metaUpdated = true;
      }

      const [freshTrips, freshItems] = await Promise.all([
        loadTrips(),
        loadTripDetails(targetTripId),
      ]);
      checkAndWarnMissingBookings(freshTrips, freshItems, targetTripId);

      const parts = [`${totalFiles} Datei(en) eingelesen`];
      if (totalUpserted > 0) parts.push(`${totalUpserted} Station(en) angelegt`);
      if (totalEnriched > 0) parts.push(`${totalEnriched} mit Beleg/Preis aktualisiert`);
      if (totalMirrored > 0) parts.push(`${totalMirrored} Beleg(e) sicher abgelegt`);
      if (metaUpdated) parts.push('Kopfdaten aktualisiert');
      if (oversized.length > 0) parts.push(`${oversized.length} Datei(en) > 8 MB übersprungen`);

      showSuccess(`Lokaler Import erfolgreich: ${parts.join(' • ')}.`);
      return { totalFiles, totalUpserted, totalEnriched, totalMirrored, metaUpdated };
    } catch (err) {
      showError(err?.message || 'Lokaler Ordner-/Datei-Import fehlgeschlagen.');
      return null;
    } finally {
      setSyncProgressLabel('');
      setLocalUploading(false);
    }
  };

  // --- 1-KLICK-SOFORT-AKTUALISIERUNG IM HEADER (DRIVE-SYNC + DB-REFRESH) ---
  const handleQuickRefreshTrip = async () => {
    if (!selectedTrip || quickRefreshing || driveSyncing || localUploading) return;
    if (isOffline) {
      showError('Offline-Modus aktiv – sobald wieder Netz da ist, kannst du neu synchronisieren.');
      return;
    }

    setQuickRefreshing(true);
    setSyncProgressLabel('');
    try {
      if (canEditSelectedTrip && driveSource?.drive_folder_id) {
        const stats = await runDriveSyncWithAutoFollowUp({
          tripId: selectedTrip.id,
          folderId: driveSource.drive_folder_id,
          folderName: driveSource.drive_folder_name || driveSource.drive_folder_id,
          autoSyncEnabled: driveSource.auto_sync_enabled !== false,
        });

        const [freshTrips, , freshItems] = await Promise.all([
          loadTrips(),
          loadDriveSourceForTrip(selectedTrip.id),
          loadTripDetails(selectedTrip.id),
        ]);
        checkAndWarnMissingBookings(freshTrips, freshItems, selectedTrip.id);
        showSuccess(formatSyncSuccessMessage('Reise aktualisiert', stats));
      } else {
        const [freshTrips, freshItems] = await Promise.all([
          loadTrips(),
          loadTripDetails(selectedTrip.id),
        ]);
        checkAndWarnMissingBookings(freshTrips, freshItems, selectedTrip.id);
        showSuccess('Reisedaten wurden frisch geladen.');
      }
    } catch (err) {
      showError(err?.message || 'Reisedaten konnten nicht aktualisiert werden.');
      if (selectedTrip?.id) {
        await loadDriveSourceForTrip(selectedTrip.id);
      }
    } finally {
      setSyncProgressLabel('');
      setQuickRefreshing(false);
    }
  };

  const canEditSelectedTrip = useMemo(() => {
    if (!selectedTrip) return false;
    if (selectedTrip.user_id === userId) return true;
    return shares.some(
      (s) =>
        s.shared_with_user_id === userId &&
        s.status === 'active' &&
        s.permission === 'edit'
    );
  }, [selectedTrip, shares, userId]);

  const tripPaymentSummary = useMemo(
    () => calculateTripPaymentSummary(items, selectedTripDocuments),
    [items, selectedTripDocuments]
  );

  // --- REISE ANLEGEN / BEARBEITEN / LÖSCHEN ---
  const openCreateTripModal = () => {
    setEditingTripId(null);
    setTripForm(EMPTY_TRIP_FORM);
    setNewTripDriveFolderId('');
    setNewTripManualDriveInput('');
    setNewTripLocalFiles([]);
    setNewTripAutoSync(true);
    setAutoSuggestedTitle('');
    setTripModalOpen(true);
  };

  const openEditTripModal = (trip) => {
    setEditingTripId(trip.id);
    setNewTripDriveFolderId('');
    setNewTripManualDriveInput('');
    setNewTripLocalFiles([]);
    setAutoSuggestedTitle('');
    setTripForm({
      title: trip.title || '',
      destination: trip.destination || '',
      start_date: trip.start_date || '',
      end_date: trip.end_date || '',
      currency: trip.currency || 'EUR',
      status: trip.status || 'planning',
    });
    setTripModalOpen(true);
  };

  const handleSelectNewTripLocalFiles = (fileList) => {
    const picked = Array.from(fileList || []).filter(isSupportedLocalTravelFile);
    setNewTripLocalFiles(picked);
    if (picked.length === 0) return;

    // Ordnername (falls via webkitdirectory gewählt) als Reisetitel vorschlagen
    const rel = String(picked[0]?.webkitRelativePath || '');
    const folderFromPath = rel.includes('/') ? rel.split('/')[0] : '';
    if (folderFromPath) {
      const suggested = suggestTitleFromDriveFolder(folderFromPath);
      setTripForm((prev) => {
        const currentTitle = String(prev.title || '').trim();
        if (!currentTitle || currentTitle === autoSuggestedTitle) {
          setAutoSuggestedTitle(suggested);
          return { ...prev, title: suggested };
        }
        return prev;
      });
    }
  };

  const handleSelectNewTripDriveFolder = (folderId) => {
    setNewTripDriveFolderId(folderId);
    if (!folderId) return;
    const folderObj = driveFolders.find((f) => f.id === folderId);
    if (!folderObj?.name) return;
    const suggested = suggestTitleFromDriveFolder(folderObj.name);
    setTripForm((prev) => {
      const currentTitle = String(prev.title || '').trim();
      if (!currentTitle || currentTitle === autoSuggestedTitle) {
        setAutoSuggestedTitle(suggested);
        return { ...prev, title: suggested };
      }
      return prev;
    });
  };

  const handleSaveTrip = async (e) => {
    e.preventDefault();
    if (!tripForm.title.trim()) {
      showError('Bitte einen Reisetitel eingeben.');
      return;
    }
    setTripSaving(true);
    try {
      if (editingTripId) {
        await updateTrip(editingTripId, tripForm);
        setTripModalOpen(false);
        await loadTrips();
        showSuccess('Reise aktualisiert.');
      } else {
        const created = await createTrip(tripForm);
        setSelectedTripId(created.id);

        const resolvedDriveFolderId = isOwnerRole
          ? newTripDriveFolderId
          : extractDriveFolderIdFromInput(newTripManualDriveInput);
        const hasLocalFiles = Array.isArray(newTripLocalFiles) && newTripLocalFiles.length > 0;

        if (resolvedDriveFolderId) {
          const folderObj = isOwnerRole
            ? driveFolders.find((f) => f.id === resolvedDriveFolderId)
            : null;
          try {
            const stats = await runDriveSyncWithAutoFollowUp({
              tripId: created.id,
              folderId: resolvedDriveFolderId,
              folderName:
                folderObj?.name || `Drive-Ordner (${resolvedDriveFolderId.slice(0, 8)}…)`,
              autoSyncEnabled: newTripAutoSync,
            });

            if (hasLocalFiles) {
              await handleUploadLocalTravelFiles(newTripLocalFiles, created.id);
            }

            setTripModalOpen(false);
            setNewTripLocalFiles([]);
            setNewTripManualDriveInput('');
            await Promise.all([
              loadTrips(),
              loadDriveSourceForTrip(created.id),
              loadTripDetails(created.id),
            ]);
            showSuccess(formatSyncSuccessMessage('Reise angelegt & Drive-Sync abgeschlossen', stats));
          } catch (syncErr) {
            setTripModalOpen(false);
            await loadTrips();
            showError(
              `Reise wurde angelegt, aber der erste Drive-Sync schlug fehl: ${
                syncErr?.message || 'Unbekannter Fehler'
              }`
            );
          }
        } else if (hasLocalFiles) {
          setTripModalOpen(false);
          const filesToUpload = [...newTripLocalFiles];
          setNewTripLocalFiles([]);
          await loadTrips();
          await handleUploadLocalTravelFiles(filesToUpload, created.id);
        } else {
          setTripModalOpen(false);
          await loadTrips();
          showSuccess('Neue Reise angelegt.');
        }
      }
    } catch (err) {
      showError(err.message);
    } finally {
      setTripSaving(false);
    }
  };

  const handleDeleteTrip = async (trip) => {
    if (!window.confirm(`Reise „${trip.title}“ inklusive aller Stationen wirklich löschen?`)) {
      return;
    }
    try {
      await deleteTrip(trip.id);
      setSettingsOpen(false);
      showSuccess('Reise gelöscht.');
      await loadTrips();
    } catch (err) {
      showError(err.message);
    }
  };

  // --- STATION ANLEGEN / BEARBEITEN / LÖSCHEN ---
  const openCreateItemModal = () => {
    setEditingItemId(null);
    setPendingNewItemDocFile(null);
    setItemDocExtractFields(true);
    setItemForm({
      ...EMPTY_ITEM_FORM,
      cost_currency: selectedTrip?.currency || 'EUR',
    });
    setItemModalOpen(true);
  };

  const openEditItemModal = (item) => {
    setEditingItemId(item.id);
    setPendingNewItemDocFile(null);
    setItemDocExtractFields(true);
    setItemForm({
      category: item.category || 'other',
      title: item.title || '',
      provider: item.provider || '',
      booking_ref: item.booking_ref || '',
      location_from: item.location_from || '',
      location_to: item.location_to || '',
      starts_at: toDateTimeLocalInput(item.starts_at),
      ends_at: toDateTimeLocalInput(item.ends_at),
      cost_amount: item.cost_amount ?? '',
      cost_currency: item.cost_currency || selectedTrip?.currency || 'EUR',
      booking_status: item.booking_status || 'planned',
      payment_status: isItemPaid(item) ? 'paid' : 'open',
      notes: item.notes || '',
      is_locked: Boolean(item.is_locked),
    });
    setItemModalOpen(true);
  };

  // Stufe 8.1j: Direkter Beleg-/Buchungs-PDF-Upload an einer Station (direkt in Supabase Storage)
  const uploadDocumentToItem = async (file, targetItemId, shouldRefreshForm = true) => {
    if (!file || !selectedTrip?.id || !targetItemId) return false;
    if (isOffline) {
      showError('Offline-Modus aktiv – Beleg-Upload braucht kurz Internet.');
      return false;
    }
    if (file.size > LOCAL_TRAVEL_MAX_FILE_BYTES) {
      showError(`Die Datei „${file.name}“ ist größer als 8 MB.`);
      return false;
    }

    setItemDocUploading(true);
    try {
      const base64Data = await readFileAsBase64(file);
      const { data, error } = await supabase.functions.invoke('travel-drive-sync', {
        body: {
          action: 'upload_item_document',
          trip_id: selectedTrip.id,
          item_id: targetItemId,
          file_name: file.name,
          mime_type: guessMimeTypeFromFile(file),
          base64_data: base64Data,
          extract_fields: Boolean(itemDocExtractFields),
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      const [, freshItems] = await Promise.all([
        loadTrips(),
        listTripItems(selectedTrip.id),
      ]);
      setItems(freshItems);
      saveTripOfflineCache(`trip_${selectedTrip.id}`, { items: freshItems });

      if (shouldRefreshForm) {
        const refreshed = freshItems.find((it) => it.id === targetItemId);
        if (refreshed) {
          setItemForm({
            category: refreshed.category || 'other',
            title: refreshed.title || '',
            provider: refreshed.provider || '',
            booking_ref: refreshed.booking_ref || '',
            location_from: refreshed.location_from || '',
            location_to: refreshed.location_to || '',
            starts_at: toDateTimeLocalInput(refreshed.starts_at),
            ends_at: toDateTimeLocalInput(refreshed.ends_at),
            cost_amount: refreshed.cost_amount ?? '',
            cost_currency: refreshed.cost_currency || selectedTrip?.currency || 'EUR',
            booking_status: refreshed.booking_status || 'booked',
            payment_status: isItemPaid(refreshed) ? 'paid' : 'open',
            notes: refreshed.notes || '',
            is_locked: Boolean(refreshed.is_locked),
          });
        }
      }

      showSuccess(
        data?.was_locked
          ? `Beleg „${file.name}“ in Supabase gesichert & angehängt (gesicherte Datenfelder blieben unangetastet).`
          : data?.extracted_applied
          ? `Beleg „${file.name}“ in Supabase gesichert & Buchungsdaten automatisch übernommen.`
          : `Beleg „${file.name}“ in Supabase gesichert & mit der Station verknüpft.`
      );
      return true;
    } catch (err) {
      showError(err?.message || 'Beleg konnte nicht hochgeladen werden.');
      return false;
    } finally {
      setItemDocUploading(false);
    }
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    if (!selectedTrip) return;
    if (!itemForm.title.trim()) {
      showError('Bitte einen Titel für die Station eingeben.');
      return;
    }
    setItemSaving(true);
    try {
      const normalizedPaymentStatus = itemForm.payment_status === 'paid' ? 'paid' : 'open';
      let targetId = editingItemId;
      if (editingItemId) {
        const existingItem = items.find((it) => it.id === editingItemId);
        const existingDetails =
          existingItem?.details_json && typeof existingItem.details_json === 'object'
            ? { ...existingItem.details_json }
            : {};
        const prevPaid = existingItem ? isItemPaid(existingItem) : false;
        const nextPaid = normalizedPaymentStatus === 'paid';
        const nextDetails = {
          ...existingDetails,
          payment_status: normalizedPaymentStatus,
          is_paid: nextPaid,
          ...(prevPaid !== nextPaid || existingDetails.payment_status_manual === true
            ? { payment_status_manual: true }
            : {}),
        };
        await updateTripItem(editingItemId, {
          ...itemForm,
          details_json: nextDetails,
        });
      } else {
        const hasManualOrder = items.some((it) => Number(it.sort_order || 0) > 0);
        const nextSortOrder = hasManualOrder
          ? Math.max(...items.map((it) => Number(it.sort_order || 0)), 0) + 1
          : 0;
        const created = await createTripItem({
          ...itemForm,
          trip_id: selectedTrip.id,
          sort_order: nextSortOrder,
          details_json: {
            payment_status: normalizedPaymentStatus,
            is_paid: normalizedPaymentStatus === 'paid',
            payment_status_manual: normalizedPaymentStatus === 'paid',
          },
        });
        targetId = created?.id || null;
        setSelectedItemId(targetId);
      }

      if (targetId) {
        const { error: lockErr } = await supabase
          .from('travel_items')
          .update({ is_locked: Boolean(itemForm.is_locked) })
          .eq('id', targetId);
        if (lockErr) throw lockErr;
      }

      if (!editingItemId && targetId && pendingNewItemDocFile) {
        const fileToAttach = pendingNewItemDocFile;
        setPendingNewItemDocFile(null);
        await uploadDocumentToItem(fileToAttach, targetId, false);
      } else {
        showSuccess(
          editingItemId
            ? itemForm.is_locked
              ? 'Station aktualisiert & gesichert (Sync-Schutz aktiv).'
              : 'Station aktualisiert.'
            : itemForm.is_locked
            ? 'Station hinzugefügt & gesichert (Sync-Schutz aktiv).'
            : 'Station hinzugefügt.'
        );
      }

      setItemModalOpen(false);
      await loadTripDetails(selectedTrip.id);
    } catch (err) {
      showError(err.message);
    } finally {
      setItemSaving(false);
    }
  };

  // --- BUCHUNG SICHERN / ENTSPERREN (is_locked SYNC-SCHUTZ) ---
  const handleToggleLockItem = async (item) => {
    if (!item?.id || !canEditSelectedTrip || lockingItemId) return;
    if (isOffline) {
      showError('Offline-Modus aktiv – Sperrstatus kann erst mit Internetverbindung geändert werden.');
      return;
    }

    const nextLocked = !item.is_locked;
    setLockingItemId(item.id);
    try {
      const { error } = await supabase
        .from('travel_items')
        .update({ is_locked: nextLocked })
        .eq('id', item.id);
      if (error) throw error;

      setItems((prev) => {
        const updated = prev.map((it) =>
          it.id === item.id ? { ...it, is_locked: nextLocked } : it
        );
        if (selectedTrip?.id) {
          saveTripOfflineCache(`trip_${selectedTrip.id}`, { items: updated });
        }
        return updated;
      });

      showSuccess(
        nextLocked
          ? `„${item.title}“ gesichert – wird beim Synchronisieren nicht mehr überschrieben.`
          : `„${item.title}“ entsperrt – kann wieder regulär aktualisiert werden.`
      );
    } catch (err) {
      showError(err?.message || 'Sperrstatus konnte nicht gespeichert werden.');
    } finally {
      setLockingItemId(null);
    }
  };

  // --- STUFE 8.1h/8.1i: STATIONEN FLEXIBEL UMORDNEN (SORT_ORDER PERSISTENZ) ---
  const handleReorderItems = useCallback(
    async (orderedItems) => {
      if (!selectedTrip?.id || !canEditSelectedTrip || reorderingItems) return;
      if (!Array.isArray(orderedItems) || orderedItems.length === 0) return;
      if (isOffline) {
        showError('Offline-Modus aktiv – neue Reihenfolge kann erst mit Internetverbindung gespeichert werden.');
        return;
      }

      const prevItems = items;
      const optimisticItems = orderedItems.map((it, idx) => ({
        ...it,
        sort_order: idx,
      }));

      setItems(optimisticItems);
      saveTripOfflineCache(`trip_${selectedTrip.id}`, { items: optimisticItems });
      setReorderingItems(true);
      try {
        await reorderTripItems(
          selectedTrip.id,
          optimisticItems.map((it) => it.id)
        );
      } catch (err) {
        setItems(prevItems);
        saveTripOfflineCache(`trip_${selectedTrip.id}`, { items: prevItems });
        showError(err?.message || 'Neue Reihenfolge konnte nicht gespeichert werden.');
      } finally {
        setReorderingItems(false);
      }
    },
    [selectedTrip?.id, canEditSelectedTrip, reorderingItems, isOffline, items, showError]
  );

  const handleResetItemsOrder = useCallback(async () => {
    if (!selectedTrip?.id || !canEditSelectedTrip || reorderingItems) return;
    if (isOffline) {
      showError('Offline-Modus aktiv – Reihenfolge kann erst mit Internetverbindung zurückgesetzt werden.');
      return;
    }
    if (
      !window.confirm(
        'Manuelle Reihenfolge aufheben und wieder chronologisch nach Datum sortieren?'
      )
    ) {
      return;
    }

    setReorderingItems(true);
    try {
      await resetTripItemsOrder(selectedTrip.id);
      await loadTripDetails(selectedTrip.id);
      showSuccess('Chronologische Reihenfolge wiederhergestellt.');
    } catch (err) {
      showError(err?.message || 'Reihenfolge konnte nicht zurückgesetzt werden.');
    } finally {
      setReorderingItems(false);
    }
  }, [
    selectedTrip?.id,
    canEditSelectedTrip,
    reorderingItems,
    isOffline,
    loadTripDetails,
    showSuccess,
    showError,
  ]);

  // --- STUFE 8.1g: GESPIEGELTES DOKUMENT ÜBER SIGNIERTE SUPABASE-URL ÖFFNEN ---
  const handleOpenDocument = useCallback(
    async (doc) => {
      if (!doc) return;
      const docKey = doc.id || doc.storage_path || doc.url;
      if (openingDocId) return;
      if (isOffline && doc.storage_path) {
        showError('Offline-Modus aktiv – PDF-Abruf braucht kurz Internet (Buchungsnummern sind offline lesbar).');
        return;
      }
      setOpeningDocId(docKey);
      try {
        await openMirroredTravelDocument({
          doc,
          tripId: selectedTrip?.id || '',
          theme,
          onError: showError,
        });
      } finally {
        setOpeningDocId(null);
      }
    },
    [openingDocId, isOffline, selectedTrip?.id, theme, showError]
  );

  const handleDeleteItem = async (item) => {
    if (item?.is_locked) {
      showError('Diese Buchung ist gesichert. Bitte zuerst entsperren, um sie zu löschen.');
      return;
    }
    if (!window.confirm(`Station „${item.title}“ wirklich löschen?`)) return;
    try {
      await deleteTripItem(item.id);
      if (selectedItemId === item.id) setSelectedItemId(null);
      showSuccess('Station gelöscht.');
      await loadTripDetails(selectedTripId);
    } catch (err) {
      showError(err.message);
    }
  };

  // --- KI-ENTDECKER ÜBERNAHME ---
  const handleSaveExploredItem = async (itemPayload) => {
    const hasManualOrder = items.some((it) => Number(it.sort_order || 0) > 0);
    const nextSortOrder = hasManualOrder
      ? Math.max(...items.map((it) => Number(it.sort_order || 0)), 0) + 1
      : 0;
    const created = await createTripItem({
      ...itemPayload,
      sort_order: nextSortOrder,
    });
    await loadTripDetails(selectedTrip.id);
    if (created?.id) setSelectedItemId(created.id);
    showSuccess(`Zwischenziel „${itemPayload.title}“ zur Route hinzugefügt.`);
  };

  const handleAttachExploredInsights = async (itemId, patch) => {
    await updateTripItem(itemId, patch);
    await loadTripDetails(selectedTrip.id);
    showSuccess('Kurzinfo & Highlights an der Station gespeichert.');
  };

  // --- FREIGABEN (SHARES) ---
  const handleAddShare = async (e) => {
    e.preventDefault();
    if (!selectedTrip || !shareUserId.trim()) return;
    setShareSaving(true);
    try {
      await createTripShare({
        trip_id: selectedTrip.id,
        shared_with_user_id: shareUserId.trim(),
        permission: sharePermission,
      });
      setShareUserId('');
      showSuccess('Reise-Freigabe angelegt.');
      await loadTripDetails(selectedTrip.id);
    } catch (err) {
      showError(err.message);
    } finally {
      setShareSaving(false);
    }
  };

  const handleToggleSharePermission = async (share) => {
    try {
      const nextPerm = share.permission === 'edit' ? 'read' : 'edit';
      await updateTripShare(share.id, { permission: nextPerm });
      showSuccess(
        `Berechtigung auf „${nextPerm === 'edit' ? 'Bearbeiten' : 'Nur Lesen'}“ geändert.`
      );
      await loadTripDetails(selectedTrip.id);
    } catch (err) {
      showError(err.message);
    }
  };

  const handleRemoveShare = async (share) => {
    const isLeaving = share.shared_with_user_id === userId;
    const msg = isLeaving
      ? 'Diese geteilte Reise wirklich verlassen?'
      : 'Freigabe für diesen Mitreisenden wirklich entfernen?';
    if (!window.confirm(msg)) return;
    try {
      await deleteTripShare(share.id);
      showSuccess(isLeaving ? 'Geteilte Reise verlassen.' : 'Freigabe entfernt.');
      if (isLeaving) {
        await loadTrips();
      } else {
        await loadTripDetails(selectedTrip.id);
      }
    } catch (err) {
      showError(err.message);
    }
  };

  // --- JSON-IMPORT ---
  const handleJsonFileUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setImportJsonText(String(reader.result || ''));
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleRunJsonImport = async (e) => {
    e.preventDefault();
    if (!importJsonText.trim()) {
      showError('Bitte zuerst JSON-Text einfügen oder eine .json-Datei wählen.');
      return;
    }
    setImportSaving(true);
    try {
      const targetId = importTargetMode === 'current' && selectedTrip ? selectedTrip.id : null;
      const result = await importTravelJsonToTrip(importJsonText, targetId);
      setImportModalOpen(false);
      setImportJsonText('');
      await loadTrips();
      if (result.trip?.id) {
        setSelectedTripId(result.trip.id);
        await loadTripDetails(result.trip.id);
      }
      showSuccess(`JSON-Import erfolgreich: ${result.importedCount} Stationen übernommen.`);
    } catch (err) {
      showError(err.message || 'JSON konnte nicht importiert werden.');
    } finally {
      setImportSaving(false);
    }
  };

  // --- OWNER ROLLEN-VERWALTUNG ---
  const openRolesModal = async () => {
    setRolesModalOpen(true);
    setRolesLoading(true);
    try {
      const data = await listAllTravelRoles();
      setAllRoles(data);
    } catch (err) {
      showError(err.message);
    } finally {
      setRolesLoading(false);
    }
  };

  const handleSaveRole = async (e) => {
    e.preventDefault();
    if (!roleForm.user_id.trim()) {
      showError('Bitte eine gültige User-UUID eingeben.');
      return;
    }
    setRoleSaving(true);
    try {
      await upsertTravelRole({
        ...roleForm,
        assigned_by: userId,
      });
      setRoleForm(EMPTY_ROLE_FORM);
      const data = await listAllTravelRoles();
      setAllRoles(data);
      showSuccess('Benutzerrolle gespeichert.');
    } catch (err) {
      showError(err.message);
    } finally {
      setRoleSaving(false);
    }
  };

  const handleDeleteRole = async (targetUserId) => {
    if (!window.confirm('Diesen Rollen-Eintrag wirklich löschen?')) return;
    try {
      await deleteTravelRole(targetUserId);
      const data = await listAllTravelRoles();
      setAllRoles(data);
      showSuccess('Rollen-Eintrag gelöscht.');
    } catch (err) {
      showError(err.message);
    }
  };

  const handleCopyUid = async () => {
    try {
      await navigator.clipboard.writeText(userId);
      setCopiedUid(true);
      setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // Clipboard fallback ignorieren
    }
  };

  const navTabs = [
    { id: 'stops', label: 'Stationen', icon: 'pin' },
    { id: 'tickets', label: 'Tickets', icon: 'ticket' },
  ];

  const guestShareUrl = guestLink ? buildGuestShareUrl(guestLink.token) : '';

  return (
    <div
      data-theme={theme}
      className="rp-root min-h-[100dvh] w-full max-w-[100vw] overflow-x-hidden font-sans flex flex-col pb-24 sm:pb-6"
    >
      <TravelThemeStyles />

      {/* SCHLANKER MOBILE-FIRST HEADER (OPTIMIERT AB 320–360 PX / SAMSUNG S22) */}
      <header className="sticky top-0 z-30 w-full max-w-full rp-header-bar backdrop-blur-md border-b px-2.5 sm:px-6 py-2 sm:py-2.5">
        <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 text-left group"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-[12px] rp-brand-orb flex items-center justify-center shrink-0">
              <TravelIcon name="compass" className="w-4 h-4 sm:w-[18px] sm:h-[18px]" strokeWidth={2.1} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 min-w-0">
                <h1 className="text-sm sm:text-base font-extrabold rp-text-1 truncate min-w-0">
                  {selectedTrip ? selectedTrip.title : 'SONAR Reiseplaner'}
                </h1>
                <TravelIcon
                  name="chevronDown"
                  className="w-3.5 h-3.5 rp-text-3 group-hover:rp-text-brand transition-colors shrink-0"
                  strokeWidth={2.3}
                />
              </div>
            </div>
          </button>

          {/* DESKTOP-TABS (KONZENTRISCH: AUSSEN 12px / PADDING 4px / INNEN 8px) */}
          <nav className="hidden sm:flex items-center gap-1 rp-surface-0 p-1 rounded-[12px] border rp-border shrink-0">
            {navTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveView(t.id)}
                className={`px-3 py-1.5 rounded-[8px] text-xs font-bold transition-colors flex items-center gap-1.5 ${
                  activeView === t.id
                    ? 'rp-btn-primary'
                    : 'rp-text-2 hover:rp-text-1'
                }`}
              >
                <TravelIcon name={t.icon} className="w-3.5 h-3.5" strokeWidth={2.1} />
                <span>{t.label}</span>
              </button>
            ))}
          </nav>

          {/* RECHTE KURZAKTIONEN (EINHEITLICHE 36PX BUTTONS) */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Zum hellen Modus wechseln' : 'Zum dunklen Modus wechseln'}
              aria-label={theme === 'dark' ? 'Zum hellen Modus wechseln' : 'Zum dunklen Modus wechseln'}
              className="rp-btn rp-btn-secondary rp-btn-icon"
            >
              <span key={theme} className="rp-icon-swap">
                <TravelIcon
                  name={theme === 'dark' ? 'sun' : 'moon'}
                  className="w-4 h-4"
                  strokeWidth={2}
                />
              </span>
            </button>

            {selectedTrip && (
              <button
                type="button"
                onClick={handleQuickRefreshTrip}
                disabled={quickRefreshing || driveSyncing || localUploading}
                title={
                  canEditSelectedTrip && driveSource?.drive_folder_id
                    ? `Jetzt aus Google Drive (${driveSource.drive_folder_name}) & Datenbank aktualisieren`
                    : 'Reisedaten jetzt aktualisieren'
                }
                aria-label="Reisedaten jetzt aktualisieren"
                className="rp-btn rp-btn-secondary rp-btn-icon sm:w-auto sm:px-3"
              >
                <span
                  key={quickRefreshing || driveSyncing || localUploading ? 'syncing' : 'idle'}
                  className={`rp-icon-swap ${
                    quickRefreshing || driveSyncing || localUploading ? 'animate-spin' : ''
                  }`}
                >
                  <TravelIcon name="refresh" className="w-3.5 h-3.5" strokeWidth={2.2} />
                </span>
                <span className="hidden sm:inline">
                  {quickRefreshing || driveSyncing || localUploading
                    ? syncProgressLabel || 'Lädt...'
                    : 'Aktualisieren'}
                </span>
              </button>
            )}

            {selectedTrip && canEditSelectedTrip && (
              <button
                type="button"
                onClick={openCreateItemModal}
                title="Station manuell hinzufügen"
                aria-label="Station manuell hinzufügen"
                className="rp-btn rp-btn-primary rp-btn-icon sm:w-auto sm:px-3"
              >
                <TravelIcon name="plus" className="w-4 h-4" strokeWidth={2.4} />
                <span className="hidden sm:inline">Station</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Menü & Einstellungen öffnen"
              className="rp-btn rp-btn-secondary rp-btn-icon sm:w-auto sm:px-3"
            >
              <TravelIcon name="menu" className="w-4 h-4" strokeWidth={2.1} />
              <span className="hidden sm:inline">Menü</span>
            </button>
          </div>
        </div>
      </header>

      {/* REISEDATEN- & KOSTENZEILE DIREKT UNTER DER MENÜZEILE (ZEITRAUM, GESAMT, BEZAHLT, OFFEN) */}
      {selectedTrip && (
        <div className="w-full max-w-full rp-surface-0 border-b rp-border px-2.5 sm:px-6 py-2">
          <div className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[11px] sm:text-xs min-w-0">
            <span className="inline-flex items-center gap-1.5 font-semibold rp-text-2 min-w-0">
              <TravelIcon name="calendar" className="w-3.5 h-3.5 rp-text-brand shrink-0" strokeWidth={2.1} />
              <span className="truncate">
                {formatDateRange(selectedTrip.start_date, selectedTrip.end_date)}
              </span>
            </span>

            <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="rp-text-3">Gesamt:</span>
                <strong className="font-extrabold rp-text-1">
                  {formatCurrencyTotalsMap(tripPaymentSummary.total, selectedTrip.currency)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="rp-text-3">Bezahlt:</span>
                <strong className="font-extrabold rp-text-brand">
                  {formatCurrencyTotalsMap(tripPaymentSummary.paid, selectedTrip.currency)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="rp-text-3">Offen:</span>
                <strong className="font-extrabold rp-text-highlight">
                  {formatCurrencyTotalsMap(tripPaymentSummary.open, selectedTrip.currency)}
                </strong>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* UNÜBERSEHBARES FIXED LADE-OVERLAY BEIM AKTUALISIEREN / SYNC / UPLOAD (ÜBER SCROLL, MENÜ & MODALS) */}
      {(quickRefreshing || driveSyncing || localUploading) && (
        <div
          role="status"
          aria-live="polite"
          className="fixed inset-0 z-[1200] rp-backdrop backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-sm rounded-[22px] rp-card rp-border-brand border p-5 shadow-2xl flex flex-col items-center text-center gap-3">
            <div className="w-12 h-12 rounded-[14px] rp-brand-orb flex items-center justify-center">
              <TravelIcon
                name="refresh"
                className="w-6 h-6 animate-spin"
                strokeWidth={2.3}
              />
            </div>
            <div className="space-y-1 min-w-0 w-full">
              <p className="text-sm sm:text-base font-extrabold rp-text-1 leading-snug">
                {localUploading
                  ? syncProgressLabel
                    ? `Dateien werden eingelesen (${syncProgressLabel})`
                    : 'Lokale Dateien werden eingelesen...'
                  : driveSyncing || (canEditSelectedTrip && driveSource?.drive_folder_id)
                  ? syncProgressLabel
                    ? `Reisedaten werden aktualisiert (${syncProgressLabel})`
                    : 'Reisedaten & Belege werden aktualisiert...'
                  : 'Reisedaten werden aktualisiert...'}
              </p>
              <p className="text-xs rp-text-3 leading-relaxed">
                Bitte kurz warten – Buchungs-PDFs, Preise und offene Positionen werden abgeglichen.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* STATUS-BANNER & WARNUNG FEHLENDER BUCHUNGEN */}
      {(bannerError || bannerSuccess || missingBookingsWarning) && (
        <div className="max-w-5xl w-full max-w-full min-w-0 mx-auto px-2.5 sm:px-6 pt-2.5 sm:pt-3 space-y-2">
          {bannerError && (
            <div className="p-2.5 sm:p-3 rounded-[14px] rp-badge-danger border text-[11px] sm:text-xs flex items-center justify-between gap-2 min-w-0">
              <span className="flex items-center gap-2 min-w-0">
                <TravelIcon name="alert" className="w-4 h-4 shrink-0" strokeWidth={2.1} />
                <span className="min-w-0 break-words">{bannerError}</span>
              </span>
              <button
                type="button"
                onClick={() => setBannerError('')}
                aria-label="Fehlermeldung schließen"
                className="rp-btn rp-btn-ghost w-7 h-7 p-0 shrink-0"
              >
                <TravelIcon name="close" className="w-3.5 h-3.5" strokeWidth={2.3} />
              </button>
            </div>
          )}

          {bannerSuccess && (
            <div className="p-2.5 sm:p-3 rounded-[14px] rp-badge-brand border text-[11px] sm:text-xs flex items-center justify-between gap-2 min-w-0">
              <span className="flex items-center gap-2 min-w-0">
                <TravelIcon name="check" className="w-4 h-4 shrink-0" strokeWidth={2.4} />
                <span className="min-w-0 break-words">{bannerSuccess}</span>
              </span>
              <button
                type="button"
                onClick={() => setBannerSuccess('')}
                aria-label="Hinweis schließen"
                className="rp-btn rp-btn-ghost w-7 h-7 p-0 shrink-0"
              >
                <TravelIcon name="close" className="w-3.5 h-3.5" strokeWidth={2.3} />
              </button>
            </div>
          )}

          {missingBookingsWarning && missingBookingsWarning.count > 0 && (
            <div
              role="alert"
              className="p-3 sm:p-3.5 rounded-[14px] rp-badge-danger border text-[11px] sm:text-xs space-y-2 min-w-0"
            >
              <div className="flex items-start justify-between gap-2 min-w-0">
                <div className="flex items-start gap-2 min-w-0">
                  <TravelIcon name="alert" className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2.2} />
                  <div className="min-w-0">
                    <p className="font-extrabold leading-snug">
                      Achtung: {missingBookingsWarning.count === 1
                        ? 'Noch 1 Buchung komplett offen (ohne Buchungsdokument)'
                        : `Noch ${missingBookingsWarning.count} Buchungen komplett offen (ohne Buchungsdokument)`}
                    </p>
                    <p className="text-[10px] sm:text-[11px] opacity-90 mt-0.5 leading-snug">
                      Diese Positionen stehen nicht auf „Gebucht“ und werden nicht in die Gesamtsumme eingerechnet. Tippe eine Station an, um den Beleg hochzuladen oder den Status umzustellen:
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMissingBookingsWarning(null)}
                  aria-label="Warnung schließen"
                  className="rp-btn rp-btn-ghost w-7 h-7 p-0 shrink-0"
                >
                  <TravelIcon name="close" className="w-3.5 h-3.5" strokeWidth={2.3} />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {missingBookingsWarning.items.slice(0, 8).map((mi) => (
                  <button
                    key={mi.id}
                    type="button"
                    onClick={() => {
                      setActiveView('stops');
                      setActiveCategory('all');
                      setSelectedItemId(mi.id);
                    }}
                    className="px-2 py-1 rounded-[8px] rp-card border rp-border-danger text-[10px] sm:text-[11px] font-bold rp-text-1 hover:rp-surface-2 transition-colors truncate max-w-[220px]"
                  >
                    {mi.title}
                  </button>
                ))}
                {missingBookingsWarning.items.length > 8 && (
                  <span className="px-2 py-1 text-[10px] sm:text-[11px] font-bold opacity-85">
                    +{missingBookingsWarning.items.length - 8} weitere
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* HAUPTBEREICH: RUHIGES FOKUS-DASHBOARD */}
      <main className="max-w-5xl w-full max-w-full min-w-0 mx-auto px-2.5 sm:px-6 py-3 sm:py-4 flex-1">
        {tripsLoading ? (
          <div className="p-10 rounded-[22px] rp-card text-center text-sm rp-text-3">
            Reiseplan wird geladen...
          </div>
        ) : !selectedTrip ? (
          <div className="p-6 sm:p-8 rounded-[22px] rp-card border-dashed text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-[14px] rp-brand-orb flex items-center justify-center">
              <TravelIcon name="compass" className="w-6 h-6" strokeWidth={1.9} />
            </div>
            <h2 className="text-lg font-extrabold rp-text-1">Noch keine Reise angelegt</h2>
            <p className="text-xs sm:text-sm rp-text-2 max-w-md mx-auto">
              Starte deine erste Reiseplanung, importiere ein fertiges Reise-JSON oder öffne eine geteilte Reise im Menü.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={openCreateTripModal}
                className="rp-btn rp-btn-primary rp-btn-md"
              >
                <TravelIcon name="plus" className="w-4 h-4" strokeWidth={2.4} />
                <span>Erste Reise anlegen</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="rp-btn rp-btn-secondary rp-btn-md"
              >
                <TravelIcon name="menu" className="w-4 h-4" strokeWidth={2.1} />
                <span>Menü öffnen</span>
              </button>
            </div>
          </div>
        ) : itemsLoading && items.length === 0 ? (
          <div className="p-10 rounded-[22px] rp-card text-center text-sm rp-text-3">
            Stationen werden geladen...
          </div>
        ) : (
          <TravelMapDashboard
            trip={selectedTrip}
            items={items}
            tripDocuments={selectedTripDocuments}
            activeCategory={activeCategory}
            onCategoryChange={setActiveCategory}
            selectedItemId={selectedItemId}
            onSelectItem={(item) => setSelectedItemId(item ? item.id : null)}
            canEdit={canEditSelectedTrip}
            isOwnerRole={isOwnerRole}
            isReadOnlyGuest={false}
            onEditItem={openEditItemModal}
            onDeleteItem={handleDeleteItem}
            onToggleLockItem={handleToggleLockItem}
            lockingItemId={lockingItemId}
            onReorderItems={handleReorderItems}
            onResetItemsOrder={handleResetItemsOrder}
            reorderingItems={reorderingItems}
            onOpenDocument={handleOpenDocument}
            openingDocId={openingDocId}
            onExplorePoint={(ctx) => {
              setExploreContext(ctx);
              setExploreOpen(true);
            }}
            onOpenExploreSearch={() => {
              setExploreContext({});
              setExploreOpen(true);
            }}
            isOffline={isOffline}
            offlineCachedAt={offlineCachedAt}
            mode={activeView}
          />
        )}
      </main>

      {/* MOBILE BOTTOM-NAVIGATION (DAUMENFREUNDLICH AB 320 PX + SAFE-AREA) */}
      <nav className="sm:hidden fixed bottom-0 left-0 right-0 w-full max-w-[100vw] z-40 rp-header-bar backdrop-blur-md border-t px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] grid grid-cols-4 gap-1">
        {navTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveView(t.id)}
            className={`min-w-0 min-h-[44px] py-1.5 rounded-[10px] border flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
              activeView === t.id
                ? 'rp-badge-brand'
                : 'border-transparent rp-text-2'
            }`}
          >
            <TravelIcon name={t.icon} className="w-4 h-4" strokeWidth={2.1} />
            <span className="truncate max-w-full px-0.5">{t.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => {
            if (!selectedTrip) {
              setSettingsOpen(true);
              return;
            }
            setExploreContext({});
            setExploreOpen(true);
          }}
          className={`min-w-0 min-h-[44px] py-1.5 rounded-[10px] border flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
            exploreOpen
              ? 'rp-badge-marker'
              : 'border-transparent rp-text-2'
          }`}
        >
          <TravelIcon name="sparkles" className="w-4 h-4" strokeWidth={2.1} />
          <span className="truncate max-w-full px-0.5">Erkunden</span>
        </button>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className={`min-w-0 min-h-[44px] py-1.5 rounded-[10px] border flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
            settingsOpen
              ? 'rp-badge-marker'
              : 'border-transparent rp-text-2'
          }`}
        >
          <TravelIcon name="menu" className="w-4 h-4" strokeWidth={2.1} />
          <span className="truncate max-w-full px-0.5">Menü</span>
        </button>
      </nav>

      {/* TECHNIK- & VERWALTUNGS-MENÜ (DRAWER) */}
      <TravelSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        theme={theme}
        onToggleTheme={onToggleTheme}
        session={session}
        roleRow={roleRow}
        roleMeta={roleMeta}
        userId={userId}
        isOwnerRole={isOwnerRole}
        ownActiveTripCount={ownActiveTripCount}
        copiedUid={copiedUid}
        onCopyUid={handleCopyUid}
        onOpenRolesModal={openRolesModal}
        onExitTravel={onExitTravel}
        onSignOut={onSignOut}
        trips={trips}
        tripsLoading={tripsLoading}
        selectedTrip={selectedTrip}
        selectedTripId={selectedTripId}
        isSelectedTripOwner={isSelectedTripOwner}
        canEditSelectedTrip={canEditSelectedTrip}
        onSelectTrip={(id) => setSelectedTripId(id)}
        onOpenCreateTrip={openCreateTripModal}
        onOpenEditTrip={openEditTripModal}
        onDeleteTrip={handleDeleteTrip}
        onOpenImportModal={() => {
          setImportTargetMode(selectedTrip && canEditSelectedTrip ? 'current' : 'new');
          setImportModalOpen(true);
        }}
        driveFolders={driveFolders}
        driveFolderMode={driveFolderMode}
        driveFoldersLoading={driveFoldersLoading}
        selectedDriveFolderId={selectedDriveFolderId}
        onChangeDriveFolderId={setSelectedDriveFolderId}
        driveAutoSyncEnabled={driveAutoSyncEnabled}
        onChangeDriveAutoSync={setDriveAutoSyncEnabled}
        driveSource={driveSource}
        driveSyncing={driveSyncing}
        onLoadDriveFolders={loadDriveFolders}
        onSyncDriveNow={handleSyncDriveNow}
        manualDriveFolderInput={manualDriveFolderInput}
        onChangeManualDriveFolderInput={setManualDriveFolderInput}
        onSyncManualDriveLink={handleSyncManualDriveLink}
        localUploading={localUploading}
        localUploadProgress={syncProgressLabel}
        onUploadLocalFiles={handleUploadLocalTravelFiles}
        guestLink={guestLink}
        guestLinkLabel={guestLinkLabel}
        onChangeGuestLinkLabel={setGuestLinkLabel}
        guestLinkBusy={guestLinkBusy}
        guestShareUrl={guestShareUrl}
        onCreateOrCopyGuestLink={handleCreateOrCopyGuestLink}
        onRevokeGuestLink={handleRevokeGuestLink}
        // Übergangs-Aliase für nahtlose Abwärtskompatibilität beim 1-Schritt-Austausch
        alexGuestLink={guestLink}
        alexLinkBusy={guestLinkBusy}
        alexShareUrl={guestShareUrl}
        onShareWithAlex={handleCreateOrCopyGuestLink}
        onRevokeAlexLink={handleRevokeGuestLink}
        shares={shares}
        sharesLoading={sharesLoading}
        shareUserId={shareUserId}
        onChangeShareUserId={setShareUserId}
        sharePermission={sharePermission}
        onChangeSharePermission={setSharePermission}
        shareSaving={shareSaving}
        onAddShare={handleAddShare}
        onToggleSharePermission={handleToggleSharePermission}
        onRemoveShare={handleRemoveShare}
      />

      {/* KI-ZIEL- & ANREISE-ENTDECKER */}
      <TravelAiExploreModal
        open={exploreOpen}
        onClose={() => setExploreOpen(false)}
        trip={selectedTrip}
        items={items}
        initialContext={exploreContext}
        canEdit={canEditSelectedTrip}
        onSaveAsItem={handleSaveExploredItem}
        onAttachInsightsToItem={handleAttachExploredInsights}
      />

      {/* ===================================================================== */}
      {/* MODAL: REISE ANLEGEN / BEARBEITEN                                     */}
      {/* ===================================================================== */}
      {tripModalOpen && (
        <div className="fixed inset-0 z-[1050] rp-backdrop backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-lg max-h-[calc(100dvh-1.5rem)] overflow-y-auto rp-card rounded-[24px] p-4 sm:p-5 my-auto">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-base font-extrabold rp-text-1">
                {editingTripId ? 'Reise bearbeiten' : 'Neue Reise anlegen'}
              </h3>
              <button
                type="button"
                onClick={() => setTripModalOpen(false)}
                aria-label="Modal schließen"
                className="rp-btn rp-btn-ghost rp-btn-icon"
              >
                <TravelIcon name="close" className="w-4 h-4" strokeWidth={2.2} />
              </button>
            </div>

            <form onSubmit={handleSaveTrip} className="space-y-4">
              {!editingTripId && (
                <div className="space-y-3">
                  {/* VARIANTE A: LOKALER ORDNER / DATEIEN VOM EIGENEN GERÄT (ALLE NUTZER) */}
                  <div className="p-3 rounded-[14px] rp-card-inset rp-border-brand space-y-2">
                    <label className="block text-xs font-bold rp-text-brand">
                      Optional: Lokalen Reise-Ordner oder Buchungs-PDFs laden
                    </label>
                    <p className="text-[11px] rp-text-3 leading-snug">
                      Wähle einen Ordner vom Computer oder einzelne Tickets/PDFs/Tabellen vom Smartphone – Stationen, Preise und Belege werden automatisch ausgelesen.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="rp-btn rp-btn-secondary rp-btn-sm cursor-pointer">
                        <TravelIcon name="folder" className="w-3.5 h-3.5" strokeWidth={2.1} />
                        <span>Ordner wählen</span>
                        <input
                          type="file"
                          multiple
                          webkitdirectory=""
                          directory=""
                          onChange={(e) => handleSelectNewTripLocalFiles(e.target.files)}
                          className="hidden"
                        />
                      </label>
                      <label className="rp-btn rp-btn-secondary rp-btn-sm cursor-pointer">
                        <TravelIcon name="upload" className="w-3.5 h-3.5" strokeWidth={2.1} />
                        <span>Dateien wählen</span>
                        <input
                          type="file"
                          multiple
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.heic,.csv,.txt,.md,.json"
                          onChange={(e) => handleSelectNewTripLocalFiles(e.target.files)}
                          className="hidden"
                        />
                      </label>
                      {newTripLocalFiles.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setNewTripLocalFiles([])}
                          className="rp-btn rp-btn-ghost h-8 px-2 text-[11px]"
                        >
                          Auswahl leeren
                        </button>
                      )}
                    </div>
                    {newTripLocalFiles.length > 0 && (
                      <p className="text-[11px] font-semibold rp-text-brand">
                        {newTripLocalFiles.length} Datei(en) zum automatischen Einlesen vorgemerkt.
                      </p>
                    )}
                  </div>

                  {/* VARIANTE B: GOOGLE-DRIVE-ORDNER (OWNER-DROPDOWN ODER MANUELLER LINK FÜR ANDERE NUTZER) */}
                  {isOwnerRole ? (
                    <div className="p-3 rounded-[14px] rp-card-inset space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <label className="block text-xs font-bold rp-text-1">
                          Optional: Google-Drive-Ordner direkt verknüpfen
                        </label>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => loadDriveFolders('travel')}
                            disabled={driveFoldersLoading}
                            className={`rp-btn h-7 px-2.5 text-[11px] ${
                              driveFolderMode === 'travel'
                                ? 'rp-btn-primary'
                                : 'rp-btn-secondary'
                            }`}
                          >
                            Reise-Ordner
                          </button>
                          <button
                            type="button"
                            onClick={() => loadDriveFolders('all')}
                            disabled={driveFoldersLoading}
                            className={`rp-btn h-7 px-2.5 text-[11px] ${
                              driveFolderMode === 'all'
                                ? 'rp-btn-marker'
                                : 'rp-btn-secondary'
                            }`}
                          >
                            Alle Ordner
                          </button>
                        </div>
                      </div>

                      <select
                        value={newTripDriveFolderId}
                        onChange={(e) => handleSelectNewTripDriveFolder(e.target.value)}
                        className="rp-input rp-input-sm"
                      >
                        <option value="">Ohne Drive-Ordner anlegen...</option>
                        {driveFolders.map((folder) => (
                          <option key={folder.id} value={folder.id}>
                            {folder.name}
                          </option>
                        ))}
                      </select>

                      {newTripDriveFolderId && (
                        <div className="space-y-1.5">
                          <label className="flex items-center gap-2 text-[11px] rp-text-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={newTripAutoSync}
                              onChange={(e) => setNewTripAutoSync(e.target.checked)}
                              className="rounded"
                            />
                            <span>Automatischen Cron-Sync direkt aktivieren</span>
                          </label>
                          <p className="text-[11px] rp-text-3">
                            Start-/Enddatum, Ziel und Stationen werden beim Speichern automatisch aus den Dokumenten im Ordner gezogen.
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-3 rounded-[14px] rp-card-inset space-y-2">
                      <label className="block text-xs font-bold rp-text-1">
                        Optional: Eigenen Google-Drive-Ordner-Link einfügen
                      </label>
                      <input
                        type="text"
                        value={newTripManualDriveInput}
                        onChange={(e) => setNewTripManualDriveInput(e.target.value)}
                        placeholder="https://drive.google.com/drive/folders/... oder Ordner-ID"
                        className="rp-input rp-input-sm font-mono"
                      />
                      <p className="text-[11px] rp-text-3 leading-snug">
                        Der Ordner muss per Link (Leserechte) oder für den Sync-Dienst freigegeben sein.
                      </p>
                      {extractDriveFolderIdFromInput(newTripManualDriveInput) && (
                        <label className="flex items-center gap-2 text-[11px] rp-text-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newTripAutoSync}
                            onChange={(e) => setNewTripAutoSync(e.target.checked)}
                            className="rounded"
                          />
                          <span>Automatischen Sync für diesen Ordner aktivieren</span>
                        </label>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold rp-text-2 mb-1">Reisetitel *</label>
                <input
                  type="text"
                  value={tripForm.title}
                  onChange={(e) => setTripForm({ ...tripForm, title: e.target.value })}
                  placeholder="z. B. Japan Rundreise 2027"
                  className="rp-input"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold rp-text-2 mb-1">Reiseziel</label>
                <input
                  type="text"
                  value={tripForm.destination}
                  onChange={(e) => setTripForm({ ...tripForm, destination: e.target.value })}
                  placeholder="z. B. Tokio, Kyoto, Osaka"
                  className="rp-input"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Startdatum</label>
                  <input
                    type="date"
                    value={tripForm.start_date}
                    onChange={(e) => setTripForm({ ...tripForm, start_date: e.target.value })}
                    className="rp-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Enddatum</label>
                  <input
                    type="date"
                    value={tripForm.end_date}
                    onChange={(e) => setTripForm({ ...tripForm, end_date: e.target.value })}
                    className="rp-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Standard-Währung</label>
                  <input
                    type="text"
                    value={tripForm.currency}
                    onChange={(e) => setTripForm({ ...tripForm, currency: e.target.value.toUpperCase() })}
                    maxLength={6}
                    className="rp-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Status</label>
                  <select
                    value={tripForm.status}
                    onChange={(e) => setTripForm({ ...tripForm, status: e.target.value })}
                    className="rp-input"
                  >
                    {TRIP_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTripModalOpen(false)}
                  className="rp-btn rp-btn-secondary rp-btn-sm"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={tripSaving}
                  className="rp-btn rp-btn-primary rp-btn-sm"
                >
                  {tripSaving
                    ? !editingTripId &&
                      (newTripDriveFolderId ||
                        extractDriveFolderIdFromInput(newTripManualDriveInput) ||
                        newTripLocalFiles.length > 0)
                      ? 'Legt an & liest Daten ein...'
                      : 'Speichert...'
                    : !editingTripId &&
                      (newTripDriveFolderId ||
                        extractDriveFolderIdFromInput(newTripManualDriveInput) ||
                        newTripLocalFiles.length > 0)
                    ? 'Anlegen & Daten übernehmen'
                    : 'Speichern'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: STATION ANLEGEN / BEARBEITEN                                   */}
      {/* ===================================================================== */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-[1050] rp-backdrop backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto rp-card rounded-[24px] p-4 sm:p-5 my-auto">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-base font-extrabold rp-text-1">
                {editingItemId ? 'Station bearbeiten' : 'Neue Station hinzufügen'}
              </h3>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                aria-label="Modal schließen"
                className="rp-btn rp-btn-ghost rp-btn-icon"
              >
                <TravelIcon name="close" className="w-4 h-4" strokeWidth={2.2} />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Kategorie</label>
                  <select
                    value={itemForm.category}
                    onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}
                    className="rp-input"
                  >
                    {ITEM_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Buchungsstatus</label>
                  <select
                    value={itemForm.booking_status}
                    onChange={(e) => setItemForm({ ...itemForm, booking_status: e.target.value })}
                    className="rp-input"
                  >
                    {BOOKING_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold rp-text-2 mb-1">Titel *</label>
                <input
                  type="text"
                  value={itemForm.title}
                  onChange={(e) => setItemForm({ ...itemForm, title: e.target.value })}
                  placeholder="z. B. Flug FRA – HND oder Hotel Shinjuku"
                  className="rp-input"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Anbieter</label>
                  <input
                    type="text"
                    value={itemForm.provider}
                    onChange={(e) => setItemForm({ ...itemForm, provider: e.target.value })}
                    placeholder="Airline, Bahn, Fähre, Hotel"
                    className="rp-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Buchungscode / Ref.</label>
                  <input
                    type="text"
                    value={itemForm.booking_ref}
                    onChange={(e) => setItemForm({ ...itemForm, booking_ref: e.target.value })}
                    placeholder="z. B. ABC123"
                    className="rp-input font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Startort / Abflug</label>
                  <input
                    type="text"
                    value={itemForm.location_from}
                    onChange={(e) => setItemForm({ ...itemForm, location_from: e.target.value })}
                    className="rp-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Zielort / Adresse</label>
                  <input
                    type="text"
                    value={itemForm.location_to}
                    onChange={(e) => setItemForm({ ...itemForm, location_to: e.target.value })}
                    className="rp-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Start (Datum & Uhrzeit)</label>
                  <input
                    type="datetime-local"
                    value={itemForm.starts_at}
                    onChange={(e) => setItemForm({ ...itemForm, starts_at: e.target.value })}
                    className="rp-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Ende (Datum & Uhrzeit)</label>
                  <input
                    type="datetime-local"
                    value={itemForm.ends_at}
                    onChange={(e) => setItemForm({ ...itemForm, ends_at: e.target.value })}
                    className="rp-input"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Kosten (Betrag)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={itemForm.cost_amount}
                    onChange={(e) => setItemForm({ ...itemForm, cost_amount: e.target.value })}
                    placeholder="0.00"
                    className="rp-input"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Währung</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={itemForm.cost_currency}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, cost_currency: e.target.value.toUpperCase() })
                    }
                    className="rp-input"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold rp-text-2 mb-1">Zahlungsstatus</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setItemForm({ ...itemForm, payment_status: 'open' })}
                      className={`rp-btn rp-btn-sm ${
                        itemForm.payment_status !== 'paid'
                          ? 'rp-btn-highlight'
                          : 'rp-btn-secondary'
                      }`}
                    >
                      Offen
                    </button>
                    <button
                      type="button"
                      onClick={() => setItemForm({ ...itemForm, payment_status: 'paid' })}
                      className={`rp-btn rp-btn-sm ${
                        itemForm.payment_status === 'paid'
                          ? 'rp-btn-primary'
                          : 'rp-btn-secondary'
                      }`}
                    >
                      Bezahlt
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold rp-text-2 mb-1">Notizen</label>
                <textarea
                  rows={3}
                  value={itemForm.notes}
                  onChange={(e) => setItemForm({ ...itemForm, notes: e.target.value })}
                  placeholder="Terminal, Gepäck, Stornierungsfrist, Treffpunkt..."
                  className="rp-input"
                />
              </div>

              {/* STUFE 8.1j: DIREKTER BUCHUNGSBELEG-UPLOAD IN SUPABASE STORAGE */}
              <div className="p-3 rounded-[14px] rp-card-inset rp-border-brand space-y-2">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold rp-text-brand flex items-center gap-1.5">
                    <TravelIcon name="upload" className="w-3.5 h-3.5" strokeWidth={2.2} />
                    <span>Buchungs-PDF / Beleg direkt anhängen</span>
                  </span>
                  {editingItemId && (() => {
                    const cur = items.find((it) => it.id === editingItemId);
                    const cnt = Array.isArray(cur?.details_json?.documents)
                      ? cur.details_json.documents.length
                      : 0;
                    return cnt > 0 ? (
                      <span className="rp-badge rp-badge-brand">
                        {cnt} Beleg{cnt === 1 ? '' : 'e'} verknüpft
                      </span>
                    ) : null;
                  })()}
                </div>

                <p className="text-[11px] rp-text-3 leading-snug">
                  {editingItemId
                    ? 'Lade ein fehlendes Buchungs-PDF oder Ticket direkt hier hoch – es wird sofort sicher in Supabase gespeichert und vorne an dieser Station verknüpft.'
                    : 'Optional: Wähle ein Buchungs-PDF aus – es wird direkt beim Anlegen in Supabase gesichert und an dieser Station verknüpft.'}
                </p>

                <label className="flex items-center gap-2 text-[11px] rp-text-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemDocExtractFields}
                    onChange={(e) => setItemDocExtractFields(e.target.checked)}
                    disabled={Boolean(itemForm.is_locked)}
                    className="rounded"
                  />
                  <span>
                    {itemForm.is_locked
                      ? 'Station ist gesichert – Beleg wird angehängt, ohne Daten zu überschreiben'
                      : 'Buchungsnummer, Preis (PDF-Vorrang) & Status automatisch aus PDF übernehmen'}
                  </span>
                </label>

                <div className="flex flex-wrap items-center gap-2">
                  <label
                    className={`rp-btn rp-btn-secondary rp-btn-sm cursor-pointer ${
                      itemDocUploading || itemSaving ? 'opacity-60 pointer-events-none' : ''
                    }`}
                  >
                    <TravelIcon
                      name={itemDocUploading ? 'refresh' : 'file'}
                      className={`w-3.5 h-3.5 ${itemDocUploading ? 'animate-spin' : ''}`}
                      strokeWidth={2.1}
                    />
                    <span>
                      {itemDocUploading
                        ? 'Lädt hoch & liest PDF...'
                        : editingItemId
                        ? 'PDF / Beleg jetzt hochladen'
                        : pendingNewItemDocFile
                        ? `Ausgewählt: ${pendingNewItemDocFile.name}`
                        : 'PDF / Beleg auswählen'}
                    </span>
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,.heic"
                      disabled={itemDocUploading || itemSaving}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        if (editingItemId) {
                          await uploadDocumentToItem(file, editingItemId, true);
                        } else {
                          setPendingNewItemDocFile(file);
                        }
                      }}
                      className="hidden"
                    />
                  </label>

                  {!editingItemId && pendingNewItemDocFile && (
                    <button
                      type="button"
                      onClick={() => setPendingNewItemDocFile(null)}
                      className="rp-btn rp-btn-ghost h-8 px-2 text-[11px]"
                    >
                      Entfernen
                    </button>
                  )}
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-[14px] rp-badge-highlight border cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(itemForm.is_locked)}
                  onChange={(e) =>
                    setItemForm({ ...itemForm, is_locked: e.target.checked })
                  }
                  className="mt-0.5 rounded"
                />
                <span className="text-xs rp-text-1 leading-snug font-normal whitespace-normal">
                  <strong className="rp-text-highlight">Buchung sichern (Änderungsschutz):</strong>{' '}
                  Geprüfte Angaben einfrieren – schützt die Station vor versehentlichem Löschen oder Überschreiben beim Synchronisieren.
                </span>
              </label>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="rp-btn rp-btn-secondary rp-btn-sm"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={itemSaving}
                  className="rp-btn rp-btn-primary rp-btn-sm"
                >
                  {itemSaving ? 'Speichert...' : 'Speichern'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: JSON-IMPORT                                                    */}
      {/* ===================================================================== */}
      {importModalOpen && (
        <div className="fixed inset-0 z-[1050] rp-backdrop backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto rp-card rounded-[24px] p-4 sm:p-5 space-y-4 my-auto">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold rp-text-1 flex items-center gap-2">
                <TravelIcon name="upload" className="w-4 h-4 rp-text-marker" strokeWidth={2.2} />
                <span>Reise-JSON importieren</span>
              </h3>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                aria-label="Modal schließen"
                className="rp-btn rp-btn-ghost rp-btn-icon"
              >
                <TravelIcon name="close" className="w-4 h-4" strokeWidth={2.2} />
              </button>
            </div>

            <form onSubmit={handleRunJsonImport} className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 text-xs rp-text-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name="importTarget"
                    checked={importTargetMode === 'new'}
                    onChange={() => setImportTargetMode('new')}
                  />
                  <span>Als neue Reise anlegen</span>
                </label>
                {selectedTrip && canEditSelectedTrip && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="importTarget"
                      checked={importTargetMode === 'current'}
                      onChange={() => setImportTargetMode('current')}
                    />
                    <span>In „{selectedTrip.title}“ ergänzen</span>
                  </label>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold rp-text-2 mb-1">
                  .json-Datei auswählen (optional)
                </label>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleJsonFileUpload}
                  className="text-xs rp-text-2 max-w-full file:mr-3 file:py-1.5 file:px-3 file:rounded-[8px] file:border file:border-current/20 file:bg-transparent file:font-semibold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold rp-text-2 mb-1">
                  JSON-Inhalt
                </label>
                <textarea
                  rows={8}
                  value={importJsonText}
                  onChange={(e) => setImportJsonText(e.target.value)}
                  placeholder='{"title": "Urlaub 2027", "flights": [...], "hotels": [...]}'
                  className="rp-input rp-input-sm font-mono"
                  required
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(false)}
                  className="rp-btn rp-btn-secondary rp-btn-sm"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={importSaving}
                  className="rp-btn rp-btn-primary rp-btn-sm"
                >
                  {importSaving ? 'Importiert...' : 'Import starten'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL: OWNER ROLLEN-VERWALTUNG                                        */}
      {/* ===================================================================== */}
      {rolesModalOpen && isOwnerRole && (
        <div className="fixed inset-0 z-[1050] rp-backdrop backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-2xl max-h-[calc(100dvh-1.5rem)] overflow-y-auto rp-card rp-border-highlight rounded-[24px] p-4 sm:p-5 space-y-5 my-auto">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-extrabold rp-text-highlight flex items-center gap-2">
                  <TravelIcon name="shield" className="w-4 h-4" strokeWidth={2.2} />
                  <span>Owner-Rollensteuerung (travel_user_roles)</span>
                </h3>
                <p className="text-[11px] rp-text-3">
                  Verwaltet Eigennutzung (owner), Tester (tester) & Fremdnutzer (external) via FORCE RLS.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRolesModalOpen(false)}
                aria-label="Modal schließen"
                className="rp-btn rp-btn-ghost rp-btn-icon shrink-0"
              >
                <TravelIcon name="close" className="w-4 h-4" strokeWidth={2.2} />
              </button>
            </div>

            <form
              onSubmit={handleSaveRole}
              className="p-3.5 rounded-[14px] rp-card-inset grid grid-cols-1 sm:grid-cols-12 gap-3"
            >
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-semibold rp-text-2 mb-1">User-UUID *</label>
                <input
                  type="text"
                  value={roleForm.user_id}
                  onChange={(e) => setRoleForm({ ...roleForm, user_id: e.target.value })}
                  placeholder="UUID aus auth.users"
                  className="rp-input rp-input-sm font-mono"
                  required
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold rp-text-2 mb-1">Rolle</label>
                <select
                  value={roleForm.role}
                  onChange={(e) => setRoleForm({ ...roleForm, role: e.target.value })}
                  className="rp-input rp-input-sm"
                >
                  <option value="owner">owner (Eigennutzung)</option>
                  <option value="tester">tester (Tester)</option>
                  <option value="external">external (Fremdnutzer)</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold rp-text-2 mb-1">Status</label>
                <select
                  value={roleForm.status}
                  onChange={(e) => setRoleForm({ ...roleForm, status: e.target.value })}
                  className="rp-input rp-input-sm"
                >
                  <option value="active">active</option>
                  <option value="suspended">suspended</option>
                  <option value="expired">expired</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold rp-text-2 mb-1">
                  Max. Reisen (leer = ∞)
                </label>
                <input
                  type="number"
                  min="0"
                  value={roleForm.max_trips}
                  onChange={(e) => setRoleForm({ ...roleForm, max_trips: e.target.value })}
                  className="rp-input rp-input-sm"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold rp-text-2 mb-1">
                  Ablaufdatum (optional)
                </label>
                <input
                  type="datetime-local"
                  value={roleForm.expires_at}
                  onChange={(e) => setRoleForm({ ...roleForm, expires_at: e.target.value })}
                  className="rp-input rp-input-sm"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-semibold rp-text-2 mb-1">Notiz</label>
                <input
                  type="text"
                  value={roleForm.notes}
                  onChange={(e) => setRoleForm({ ...roleForm, notes: e.target.value })}
                  placeholder="z. B. Beta-Tester"
                  className="rp-input rp-input-sm"
                />
              </div>
              <div className="sm:col-span-12 flex justify-end">
                <button
                  type="submit"
                  disabled={roleSaving}
                  className="rp-btn rp-btn-primary rp-btn-sm"
                >
                  {roleSaving ? 'Speichert...' : 'Rolle speichern / aktualisieren'}
                </button>
              </div>
            </form>

            <div className="max-h-72 overflow-y-auto space-y-2">
              {rolesLoading ? (
                <p className="text-xs rp-text-3 text-center py-4">Rollen werden geladen...</p>
              ) : (
                allRoles.map((r) => {
                  const metaLabel = TRAVEL_ROLE_META[r.role]?.label || r.role;
                  const isSelf = r.user_id === userId;
                  return (
                    <div
                      key={r.user_id}
                      className="p-3 rounded-[14px] rp-card-inset flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono rp-text-1 break-all">{r.user_id}</span>
                          <span className={getRoleBadgeTone(r.role)}>{metaLabel}</span>
                          <span className="text-[10px] rp-text-3">Status: {r.status}</span>
                        </div>
                        <p className="text-[11px] rp-text-3 mt-0.5">
                          Max. Reisen: {r.max_trips === null ? '∞' : r.max_trips}
                          {r.expires_at ? ` • Läuft ab: ${formatDateTime(r.expires_at)}` : ''}
                          {r.notes ? ` • ${r.notes}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setRoleForm({
                              user_id: r.user_id,
                              role: r.role,
                              status: r.status,
                              max_trips: r.max_trips === null ? '' : String(r.max_trips),
                              expires_at: toDateTimeLocalInput(r.expires_at),
                              notes: r.notes || '',
                            })
                          }
                          className="rp-btn rp-btn-secondary h-8 px-2.5 text-[11px]"
                        >
                          Laden
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRole(r.user_id)}
                            className="rp-btn rp-btn-danger h-8 px-2.5 text-[11px]"
                          >
                            Löschen
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// LOGIN-FREIE NUR-LESEN-ANSICHT FÜR MITREISENDE (?share=<token>)
// =============================================================================

function SharedTripGuestView({ shareToken, theme, onToggleTheme }) {
  const isOffline = useOnlineStatus();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [guestLabel, setGuestLabel] = useState('Mitreisender');
  const [trip, setTrip] = useState(null);
  const [items, setItems] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [openingDocId, setOpeningDocId] = useState(null);
  const [docErrorMsg, setDocErrorMsg] = useState('');
  const [offlineCachedAt, setOfflineCachedAt] = useState(null);
  const [activeView, setActiveView] = useState('stops'); // 'stops' | 'tickets'
  const [activeCategory, setActiveCategory] = useState('all');
  const [selectedItemId, setSelectedItemId] = useState(null);

  const loadSharedTrip = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    const cacheKey = `share_${shareToken.slice(0, 16)}`;
    try {
      const { data, error } = await supabase.functions.invoke('travel-drive-sync', {
        body: { action: 'get_shared_trip', share_token: shareToken },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (!data?.trip) throw new Error('Reisedaten konnten nicht geladen werden.');
      const loadedItems = Array.isArray(data.items) ? data.items : [];
      const loadedDocs = Array.isArray(data.documents)
        ? data.documents
        : Array.isArray(data.trip?.metadata_json?.drive_documents)
        ? data.trip.metadata_json.drive_documents
        : [];
      setGuestLabel(data.label || 'Mitreisender');
      setTrip(data.trip);
      setItems(loadedItems);
      setDocuments(loadedDocs);
      const nowIso = new Date().toISOString();
      setOfflineCachedAt(nowIso);
      saveTripOfflineCache(cacheKey, {
        label: data.label || 'Mitreisender',
        trip: data.trip,
        items: loadedItems,
        documents: loadedDocs,
      });
    } catch (err) {
      const cached = loadTripOfflineCache(cacheKey);
      if (cached?.trip) {
        const cachedDocs = Array.isArray(cached.documents)
          ? cached.documents
          : Array.isArray(cached.trip?.metadata_json?.drive_documents)
          ? cached.trip.metadata_json.drive_documents
          : [];
        setGuestLabel(cached.label || 'Mitreisender');
        setTrip(cached.trip);
        setItems(Array.isArray(cached.items) ? cached.items : []);
        setDocuments(cachedDocs);
        setOfflineCachedAt(cached.cached_at || null);
      } else {
        setTrip(null);
        setItems([]);
        setDocuments([]);
        setErrorMsg(
          err?.message || 'Dieser Reiselink ist ungültig oder wurde widerrufen.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [shareToken]);

  useEffect(() => {
    loadSharedTrip();
  }, [loadSharedTrip]);

  const handleOpenGuestDocument = useCallback(
    async (doc) => {
      if (!doc || openingDocId) return;
      if (isOffline && doc.storage_path) {
        setDocErrorMsg('Offline-Modus aktiv – PDF-Abruf braucht kurz Internet.');
        return;
      }
      const docKey = doc.id || doc.storage_path || doc.url;
      setDocErrorMsg('');
      setOpeningDocId(docKey);
      try {
        await openMirroredTravelDocument({
          doc,
          shareToken,
          theme,
          onError: (msg) => setDocErrorMsg(msg),
        });
      } finally {
        setOpeningDocId(null);
      }
    },
    [openingDocId, isOffline, shareToken, theme]
  );

  const paymentSummary = useMemo(
    () => calculateTripPaymentSummary(items, documents),
    [items, documents]
  );
  const navTabs = [
    { id: 'stops', label: 'Stationen', icon: 'pin' },
    { id: 'tickets', label: 'Tickets', icon: 'ticket' },
  ];

  return (
    <div
      data-theme={theme}
      className="rp-root min-h-[100dvh] w-full max-w-[100vw] overflow-x-hidden font-sans flex flex-col pb-24 sm:pb-6"
    >
      <TravelThemeStyles />

      <header className="sticky top-0 z-30 w-full max-w-full rp-header-bar backdrop-blur-md border-b px-2.5 sm:px-6 py-2 sm:py-2.5">
        <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-1.5 sm:gap-2 min-w-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-[12px] rp-brand-orb flex items-center justify-center shrink-0">
              <TravelIcon name="compass" className="w-4 h-4 sm:w-[18px] sm:h-[18px]" strokeWidth={2.1} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <h1 className="text-sm sm:text-base font-extrabold rp-text-1 truncate min-w-0">
                  {trip ? trip.title : 'SONAR Reiseplaner'}
                </h1>
                <span className="rp-badge rp-badge-marker shrink-0">
                  {guestLabel}
                </span>
              </div>
            </div>
          </div>

          <nav className="hidden sm:flex items-center gap-1 rp-surface-0 p-1 rounded-[12px] border rp-border shrink-0">
            {navTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveView(t.id)}
                className={`px-3 py-1.5 rounded-[8px] text-xs font-bold transition-colors flex items-center gap-1.5 ${
                  activeView === t.id
                    ? 'rp-btn-primary'
                    : 'rp-text-2 hover:rp-text-1'
                }`}
              >
                <TravelIcon name={t.icon} className="w-3.5 h-3.5" strokeWidth={2.1} />
                <span>{t.label}</span>
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              title={theme === 'dark' ? 'Zum hellen Modus wechseln' : 'Zum dunklen Modus wechseln'}
              aria-label={theme === 'dark' ? 'Zum hellen Modus wechseln' : 'Zum dunklen Modus wechseln'}
              className="rp-btn rp-btn-secondary rp-btn-icon"
            >
              <span key={theme} className="rp-icon-swap">
                <TravelIcon
                  name={theme === 'dark' ? 'sun' : 'moon'}
                  className="w-4 h-4"
                  strokeWidth={2}
                />
              </span>
            </button>

            <button
              type="button"
              onClick={loadSharedTrip}
              disabled={loading}
              aria-label="Reisedaten neu laden"
              className="rp-btn rp-btn-secondary rp-btn-icon"
            >
              <span
                key={loading ? 'guest-loading' : 'guest-idle'}
                className={`rp-icon-swap ${loading ? 'animate-spin' : ''}`}
              >
                <TravelIcon name="refresh" className="w-3.5 h-3.5" strokeWidth={2.2} />
              </span>
            </button>
          </div>
        </div>
      </header>

      {trip && (
        <div className="w-full max-w-full rp-surface-0 border-b rp-border px-2.5 sm:px-6 py-2">
          <div className="max-w-5xl w-full mx-auto flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[11px] sm:text-xs min-w-0">
            <span className="inline-flex items-center gap-1.5 font-semibold rp-text-2 min-w-0">
              <TravelIcon name="calendar" className="w-3.5 h-3.5 rp-text-brand shrink-0" strokeWidth={2.1} />
              <span className="truncate">
                {formatDateRange(trip.start_date, trip.end_date)}
              </span>
            </span>

            <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="rp-text-3">Gesamt:</span>
                <strong className="font-extrabold rp-text-1">
                  {formatCurrencyTotalsMap(paymentSummary.total, trip.currency)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="rp-text-3">Bezahlt:</span>
                <strong className="font-extrabold rp-text-brand">
                  {formatCurrencyTotalsMap(paymentSummary.paid, trip.currency)}
                </strong>
              </span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="rp-text-3">Offen:</span>
                <strong className="font-extrabold rp-text-highlight">
                  {formatCurrencyTotalsMap(paymentSummary.open, trip.currency)}
                </strong>
              </span>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-5xl w-full max-w-full min-w-0 mx-auto px-2.5 sm:px-6 py-3 sm:py-4 flex-1">
        {loading && !trip ? (
          <div className="p-8 sm:p-10 rounded-[22px] rp-card text-center text-xs sm:text-sm rp-text-3">
            Reiseplan wird geladen...
          </div>
        ) : errorMsg && !trip ? (
          <div className="p-6 sm:p-8 rounded-[22px] rp-card rp-border-danger text-center space-y-2.5">
            <div className="w-11 h-11 mx-auto rounded-[12px] rp-badge-danger border flex items-center justify-center">
              <TravelIcon name="lock" className="w-5 h-5" strokeWidth={2} />
            </div>
            <h2 className="text-sm sm:text-base font-bold rp-text-1">Reiselink nicht verfügbar</h2>
            <p className="text-xs rp-text-danger break-words">{errorMsg}</p>
          </div>
        ) : (
          <>
            {loading && trip && (
              <div
                role="status"
                aria-live="polite"
                className="fixed inset-0 z-[1200] rp-backdrop backdrop-blur-xs flex items-center justify-center p-4"
              >
                <div className="w-full max-w-xs rounded-[20px] rp-card rp-border-brand border p-4 shadow-2xl flex flex-col items-center text-center gap-2.5">
                  <div className="w-11 h-11 rounded-[12px] rp-brand-orb flex items-center justify-center">
                    <TravelIcon
                      name="refresh"
                      className="w-5 h-5 animate-spin"
                      strokeWidth={2.3}
                    />
                  </div>
                  <p className="text-sm font-extrabold rp-text-1">
                    Reisedaten werden aktualisiert...
                  </p>
                </div>
              </div>
            )}
            {docErrorMsg && (
              <div className="mb-2.5 p-2.5 rounded-[14px] rp-badge-danger border text-[11px] flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 min-w-0">
                  <TravelIcon name="alert" className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
                  <span className="min-w-0 break-words">{docErrorMsg}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setDocErrorMsg('')}
                  aria-label="Fehlermeldung schließen"
                  className="rp-btn rp-btn-ghost w-7 h-7 p-0 shrink-0"
                >
                  <TravelIcon name="close" className="w-3.5 h-3.5" strokeWidth={2.3} />
                </button>
              </div>
            )}
            <TravelMapDashboard
              trip={trip}
              items={items}
              tripDocuments={documents}
              activeCategory={activeCategory}
              onCategoryChange={setActiveCategory}
              selectedItemId={selectedItemId}
              onSelectItem={(item) => setSelectedItemId(item ? item.id : null)}
              canEdit={false}
              isOwnerRole={false}
              isReadOnlyGuest={true}
              onOpenDocument={handleOpenGuestDocument}
              openingDocId={openingDocId}
              isOffline={isOffline}
              offlineCachedAt={offlineCachedAt}
              mode={activeView}
            />
          </>
        )}
      </main>

      {/* MOBILE BOTTOM-NAV FÜR GÄSTE (2 TABS, OHNE TECHNIK-MENÜ + SAFE-AREA) */}
      <nav className="sm:hidden fixed bottom-0 left-0 right-0 w-full max-w-[100vw] z-40 rp-header-bar backdrop-blur-md border-t px-1.5 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] grid grid-cols-2 gap-1">
        {navTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveView(t.id)}
            className={`min-w-0 min-h-[44px] py-1.5 rounded-[10px] border flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
              activeView === t.id
                ? 'rp-badge-brand'
                : 'border-transparent rp-text-2'
            }`}
          >
            <TravelIcon name={t.icon} className="w-4 h-4" strokeWidth={2.1} />
            <span className="truncate max-w-full px-1">{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

// =============================================================================
// EXPORT-WRAPPER (?share=, HELL/DUNKEL-THEME & STILLE OWNER-AUSNAHMEREGEL)
// =============================================================================

export default function TravelPlannerApp({ session, onExitTravel }) {
  const { theme, toggleTheme } = useTravelTheme();

  const shareToken = useMemo(() => {
    try {
      return (new URLSearchParams(window.location.search).get('share') || '').trim();
    } catch {
      return '';
    }
  }, []);

  useEffect(() => {
    if (shareToken) return;
    let cancelled = false;
    (async () => {
      try {
        const url = new URL(window.location.href);
        const keyFromUrl = url.searchParams.get('owner_key');
        if (keyFromUrl) {
          localStorage.setItem(OWNER_BYPASS_STORAGE_KEY, keyFromUrl);
          url.searchParams.delete('owner_key');
          window.history.replaceState({}, '', url.toString());
        }

        const savedKey = localStorage.getItem(OWNER_BYPASS_STORAGE_KEY);
        if (!savedKey) return;

        if (session?.user) return;
        const { data: sessionData } = await supabase.auth.getSession();
        if (sessionData?.session?.user || cancelled) return;

        const { data, error } = await supabase.functions.invoke('travel-drive-sync', {
          body: { action: 'owner_session', owner_key: savedKey },
        });
        if (error || !data?.email || !data?.email_otp || cancelled) return;

        await supabase.auth.verifyOtp({
          email: data.email,
          token: data.email_otp,
          type: 'email',
        });
      } catch {
        // Bei fehlendem/ungültigem Schlüssel greift unverändert das normale TravelAuthGate
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session?.user, shareToken]);

  if (shareToken) {
    return (
      <SharedTripGuestView
        shareToken={shareToken}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <TravelAuthGate
      session={session}
      onExitTravel={onExitTravel}
      theme={theme}
      onToggleTheme={toggleTheme}
    >
      {({ session: authedSession, roleRow, onSignOut }) => (
        <TravelWorkspace
          session={authedSession}
          roleRow={roleRow}
          onSignOut={onSignOut}
          onExitTravel={onExitTravel}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
      )}
    </TravelAuthGate>
  );
}
