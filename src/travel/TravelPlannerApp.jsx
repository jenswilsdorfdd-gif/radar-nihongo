// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1b–8.1h: Modulares Reiseplaner-Tool
// Datei: src/travel/TravelPlannerApp.jsx
// Zweck: Mobile-First-Startseite ohne Karten-Ballast mit Schnellfilter-Pills,
//        Stressfrei-Fokus-Ansicht (Buchungsnummern, klickbare Belege vorne,
//        Flughafen-/QR-Schnellzugriff, zentrale Ticket-/Ausweis-Liste hinten &
//        Offline-Cache), KI-Ziel-Entdecker, 1-Klick-Aktualisieren sowie
//        ausgelagertem Technik-/Verwaltungs-Menü (Drive-Sync, JSON-Import,
//        Alex-Link & Rollen)
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../supabaseClient';
import TravelAuthGate from './TravelAuthGate';
import TravelMapDashboard from './TravelMapDashboard';
import TravelAiExploreModal from './TravelAiExploreModal';
import TravelSettingsDrawer from './TravelSettingsDrawer';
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
  calculateTripTotals,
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

function suggestTitleFromDriveFolder(folderName) {
  return String(folderName || '')
    .replace(/\s*\(Geteilt\)\s*$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
  onError,
}) {
  if (!doc) return;
  const fallbackUrl = doc.url || '';

  // Falls noch nicht in Supabase gespiegelt, direkt über Google Drive öffnen
  if (!doc.storage_path) {
    if (fallbackUrl && typeof window !== 'undefined') {
      window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
    }
    return;
  }

  // Tab synchron im Klick-Handler öffnen, damit Safari/Chrome am Smartphone nichts blockieren
  const previewWin = typeof window !== 'undefined' ? window.open('', '_blank') : null;
  if (previewWin && previewWin.document) {
    try {
      previewWin.document.title = 'Beleg wird geladen...';
      previewWin.document.body.innerHTML =
        '<div style="font-family:system-ui,-apple-system,sans-serif;background:#030712;color:#e5e7eb;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;font-size:15px;">Dokument wird sicher aus Supabase geladen...</div>';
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
// HAUPT-WORKSPACE (MOBILE-FIRST & MODULAR)
// =============================================================================

function TravelWorkspace({ session, roleRow, onSignOut, onExitTravel }) {
  const userId = session.user.id;
  const isOwnerRole = roleRow?.role === 'owner';
  const roleMeta = TRAVEL_ROLE_META[roleRow?.role] || {
    label: roleRow?.role || 'Nutzer',
    badgeClass: 'bg-gray-700/40 text-gray-200 border-gray-600',
  };
  const isOffline = useOnlineStatus();

  // --- MOBILE NAVIGATION & ANSICHT ---
  const [activeView, setActiveView] = useState('stops'); // 'stops' | 'tickets'
  const [activeCategory, setActiveCategory] = useState('all');
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // --- KI-ENTDECKER & GEOCODING ---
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

  // --- MELDUNGEN ---
  const [bannerError, setBannerError] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState('');
  const [copiedUid, setCopiedUid] = useState(false);

  // --- MODALS & FORMULARE ---
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [editingTripId, setEditingTripId] = useState(null);
  const [tripForm, setTripForm] = useState(EMPTY_TRIP_FORM);
  const [tripSaving, setTripSaving] = useState(false);
  const [newTripDriveFolderId, setNewTripDriveFolderId] = useState('');
  const [newTripAutoSync, setNewTripAutoSync] = useState(true);
  const [autoSuggestedTitle, setAutoSuggestedTitle] = useState('');

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItemId, setEditingItemId] = useState(null);
  const [itemForm, setItemForm] = useState(EMPTY_ITEM_FORM);
  const [itemSaving, setItemSaving] = useState(false);

  const [shareUserId, setShareUserId] = useState('');
  const [sharePermission, setSharePermission] = useState('read');
  const [shareSaving, setShareSaving] = useState(false);
  const [alexGuestLink, setAlexGuestLink] = useState(null);
  const [alexLinkBusy, setAlexLinkBusy] = useState(false);

  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importJsonText, setImportJsonText] = useState('');
  const [importTargetMode, setImportTargetMode] = useState('new');
  const [importSaving, setImportSaving] = useState(false);

  const [rolesModalOpen, setRolesModalOpen] = useState(false);
  const [allRoles, setAllRoles] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [roleForm, setRoleForm] = useState(EMPTY_ROLE_FORM);
  const [roleSaving, setRoleSaving] = useState(false);

  // --- STUFE 8.1c: GOOGLE-DRIVE-ORDNER & AUTO-CRON (EXKLUSIV OWNER) ---
  const [driveFolders, setDriveFolders] = useState([]);
  const [driveFolderMode, setDriveFolderMode] = useState('travel');
  const [driveFoldersLoading, setDriveFoldersLoading] = useState(false);
  const [selectedDriveFolderId, setSelectedDriveFolderId] = useState('');
  const [driveAutoSyncEnabled, setDriveAutoSyncEnabled] = useState(true);
  const [driveSource, setDriveSource] = useState(null);
  const [driveSyncing, setDriveSyncing] = useState(false);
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
    } catch (err) {
      const cached = loadTripOfflineCache(`user_${userId}_trips`);
      if (cached?.trips?.length) {
        setTrips(cached.trips);
        setOfflineCachedAt(cached.cached_at || null);
        setSelectedTripId((prev) => prev || cached.trips[0]?.id || null);
      } else {
        showError(err.message);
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

  // Stufe 8.1f: Zentrale verknüpfte Google-Drive-Belege (Tickets, Hotels, Ausweise & QR-Codes)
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
        return;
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
      } catch (err) {
        const cached = loadTripOfflineCache(`trip_${tripId}`);
        if (cached?.items) {
          setItems(cached.items);
          setOfflineCachedAt(cached.cached_at || null);
        } else {
          showError(err.message);
        }
      } finally {
        setItemsLoading(false);
        setSharesLoading(false);
      }
    },
    [showError]
  );

  useEffect(() => {
    setSelectedItemId(null);
    setActiveCategory('all');
    loadTripDetails(selectedTripId);
  }, [selectedTripId, loadTripDetails]);

  // --- DRIVE-QUELLE & ORDNERLISTE (EXKLUSIV OWNER) ---
  const loadDriveSourceForTrip = useCallback(
    async (tripId) => {
      if (!isOwnerRole || !tripId) {
        setDriveSource(null);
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
          setDriveAutoSyncEnabled(Boolean(data.auto_sync_enabled));
        }
      } catch {
        setDriveSource(null);
      }
    },
    [isOwnerRole]
  );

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
    if (!isOwnerRole) return;
    loadDriveSourceForTrip(selectedTripId);
  }, [isOwnerRole, selectedTripId, loadDriveSourceForTrip]);

  useEffect(() => {
    if (!isOwnerRole) return;
    loadDriveFolders('travel');
  }, [isOwnerRole, loadDriveFolders]);

  // --- WIDERRUFBARER NUR-LESEN-LINK FÜR ALEXANDER ---
  const buildGuestShareUrl = useCallback((token) => {
    if (!token) return '';
    return `${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(
      token
    )}`;
  }, []);

  const loadAlexGuestLink = useCallback(async (tripId) => {
    if (!tripId) {
      setAlexGuestLink(null);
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
      setAlexGuestLink(data || null);
    } catch {
      setAlexGuestLink(null);
    }
  }, []);

  useEffect(() => {
    if (!selectedTripId || (!isSelectedTripOwner && !isOwnerRole)) {
      setAlexGuestLink(null);
      return;
    }
    loadAlexGuestLink(selectedTripId);
  }, [selectedTripId, isSelectedTripOwner, isOwnerRole, loadAlexGuestLink]);

  const handleShareWithAlex = async () => {
    if (!selectedTrip || (!isSelectedTripOwner && !isOwnerRole)) return;
    setAlexLinkBusy(true);
    try {
      let activeLink = alexGuestLink && alexGuestLink.is_active ? alexGuestLink : null;
      if (!activeLink) {
        const { data, error } = await supabase
          .from('travel_guest_links')
          .insert({
            trip_id: selectedTrip.id,
            created_by: userId,
            label: 'Alexander',
            is_active: true,
          })
          .select('*')
          .single();
        if (error) throw error;
        activeLink = data;
        setAlexGuestLink(data);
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
          ? 'Reiselink für Alexander erstellt & in die Zwischenablage kopiert.'
          : 'Reiselink für Alexander ist aktiv – du kannst ihn im Menü unter „Teilen“ kopieren.'
      );
    } catch (err) {
      showError(err?.message || 'Reiselink für Alexander konnte nicht erstellt werden.');
    } finally {
      setAlexLinkBusy(false);
    }
  };

  const handleRevokeAlexLink = async () => {
    if (!alexGuestLink?.id) return;
    if (
      !window.confirm(
        'Aktiven Reiselink für Alexander wirklich widerrufen? Der bisherige Link funktioniert danach sofort nicht mehr.'
      )
    ) {
      return;
    }
    setAlexLinkBusy(true);
    try {
      const { error } = await supabase
        .from('travel_guest_links')
        .update({
          is_active: false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', alexGuestLink.id);
      if (error) throw error;
      setAlexGuestLink(null);
      showSuccess('Reiselink für Alexander wurde widerrufen.');
    } catch (err) {
      showError(err?.message || 'Reiselink konnte nicht widerrufen werden.');
    } finally {
      setAlexLinkBusy(false);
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
      parts.push(`☁️ ${stats.mirroredDocuments} neu in Supabase gespiegelt`);
    } else if (stats.linkedDocuments > 0) {
      parts.push(`📄 ${stats.linkedDocuments} Belege verknüpft`);
    }
    if (stats.maxSkippedLocked > 0) parts.push(`🔒 ${stats.maxSkippedLocked} gesichert übersprungen`);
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
      await Promise.all([
        loadTrips(),
        loadDriveSourceForTrip(selectedTrip.id),
        loadTripDetails(selectedTrip.id),
      ]);
      showSuccess(formatSyncSuccessMessage('Drive-Sync erfolgreich', stats));
    } catch (err) {
      showError(err?.message || 'Google-Drive-Sync fehlgeschlagen.');
      await loadDriveSourceForTrip(selectedTrip.id);
    } finally {
      setSyncProgressLabel('');
      setDriveSyncing(false);
    }
  };

  // --- 1-KLICK-SOFORT-AKTUALISIERUNG IM HEADER (DRIVE-SYNC + DB-REFRESH) ---
  const handleQuickRefreshTrip = async () => {
    if (!selectedTrip || quickRefreshing || driveSyncing) return;
    if (isOffline) {
      showError('Offline-Modus aktiv – sobald wieder Netz da ist, kannst du neu synchronisieren.');
      return;
    }

    setQuickRefreshing(true);
    setSyncProgressLabel('');
    try {
      if (isOwnerRole && driveSource?.drive_folder_id) {
        const stats = await runDriveSyncWithAutoFollowUp({
          tripId: selectedTrip.id,
          folderId: driveSource.drive_folder_id,
          folderName: driveSource.drive_folder_name || driveSource.drive_folder_id,
          autoSyncEnabled: driveSource.auto_sync_enabled !== false,
        });

        await Promise.all([
          loadTrips(),
          loadDriveSourceForTrip(selectedTrip.id),
          loadTripDetails(selectedTrip.id),
        ]);
        showSuccess(formatSyncSuccessMessage('Reise aktualisiert', stats));
      } else {
        await Promise.all([loadTrips(), loadTripDetails(selectedTrip.id)]);
        showSuccess('Reisedaten wurden frisch geladen.');
      }
    } catch (err) {
      showError(err?.message || 'Reisedaten konnten nicht aktualisiert werden.');
      if (isOwnerRole && selectedTrip?.id) {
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

  const tripTotals = useMemo(() => calculateTripTotals(items), [items]);

  // --- REISE ANLEGEN / BEARBEITEN / LÖSCHEN ---
  const openCreateTripModal = () => {
    setEditingTripId(null);
    setTripForm(EMPTY_TRIP_FORM);
    setNewTripDriveFolderId('');
    setNewTripAutoSync(true);
    setAutoSuggestedTitle('');
    setTripModalOpen(true);
  };

  const openEditTripModal = (trip) => {
    setEditingTripId(trip.id);
    setNewTripDriveFolderId('');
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

        if (isOwnerRole && newTripDriveFolderId) {
          const folderObj = driveFolders.find((f) => f.id === newTripDriveFolderId);
          try {
            const { data, error } = await supabase.functions.invoke('travel-drive-sync', {
              body: {
                action: 'sync_trip',
                trip_id: created.id,
                drive_folder_id: newTripDriveFolderId,
                drive_folder_name: folderObj?.name || newTripDriveFolderId,
                auto_sync_enabled: newTripAutoSync,
              },
            });
            if (error) throw error;
            if (data?.error) throw new Error(data.error);

            setTripModalOpen(false);
            await Promise.all([
              loadTrips(),
              loadDriveSourceForTrip(created.id),
              loadTripDetails(created.id),
            ]);
            const res = data?.result || {};
            showSuccess(
              `Reise angelegt & Drive-Sync abgeschlossen: ${res.synced_files ?? 0} Dateien geprüft, ${
                res.upserted_items ?? 0
              } Stationen übernommen.`
            );
          } catch (syncErr) {
            setTripModalOpen(false);
            await loadTrips();
            showError(
              `Reise wurde angelegt, aber der erste Drive-Sync schlug fehl: ${
                syncErr?.message || 'Unbekannter Fehler'
              }`
            );
          }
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
    setItemForm({
      ...EMPTY_ITEM_FORM,
      cost_currency: selectedTrip?.currency || 'EUR',
    });
    setItemModalOpen(true);
  };

  const openEditItemModal = (item) => {
    setEditingItemId(item.id);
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
      notes: item.notes || '',
      is_locked: Boolean(item.is_locked),
    });
    setItemModalOpen(true);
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
      let targetId = editingItemId;
      if (editingItemId) {
        await updateTripItem(editingItemId, itemForm);
      } else {
        const hasManualOrder = items.some((it) => Number(it.sort_order || 0) > 0);
        const nextSortOrder = hasManualOrder
          ? Math.max(...items.map((it) => Number(it.sort_order || 0)), 0) + 1
          : 0;
        const created = await createTripItem({
          ...itemForm,
          trip_id: selectedTrip.id,
          sort_order: nextSortOrder,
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

      showSuccess(
        editingItemId
          ? itemForm.is_locked
            ? 'Station aktualisiert & gesichert (🔒 Sync-Schutz aktiv).'
            : 'Station aktualisiert.'
          : itemForm.is_locked
          ? 'Station hinzugefügt & gesichert (🔒 Sync-Schutz aktiv).'
          : 'Station hinzugefügt.'
      );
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
          ? `🔒 „${item.title}“ gesichert – wird beim Google-Drive-Sync nicht mehr überschrieben.`
          : `🔓 „${item.title}“ entsperrt – kann wieder aus Google Drive aktualisiert werden.`
      );
    } catch (err) {
      showError(err?.message || 'Sperrstatus konnte nicht gespeichert werden.');
    } finally {
      setLockingItemId(null);
    }
  };

  // --- STUFE 8.1h: STATIONEN FLEXIBEL UMORDNEN (SORT_ORDER PERSISTENZ) ---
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
          onError: showError,
        });
      } finally {
        setOpeningDocId(null);
      }
    },
    [openingDocId, isOffline, selectedTrip?.id, showError]
  );

  const handleDeleteItem = async (item) => {
    if (item?.is_locked) {
      showError('Diese Buchung ist gesichert (🔒). Bitte zuerst entsperren, um sie zu löschen.');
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
    { id: 'stops', label: 'Stationen', icon: '📍' },
    { id: 'tickets', label: 'Tickets', icon: '🎫' },
  ];

  return (
    <div className="min-h-screen w-full max-w-[100vw] overflow-x-hidden bg-gray-950 text-gray-100 font-sans flex flex-col pb-20 sm:pb-6">
      {/* SCHLANKER MOBILE-FIRST HEADER (OPTIMIERT AB 320–360 PX / SAMSUNG S22) */}
      <header className="sticky top-0 z-30 w-full max-w-full bg-gray-900/95 backdrop-blur border-b border-gray-800 px-2.5 sm:px-6 py-2 sm:py-2.5">
        <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 text-left group"
          >
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-base sm:text-lg shrink-0">
              🧭
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1 min-w-0">
                <h1 className="text-xs sm:text-base font-extrabold text-white truncate min-w-0">
                  {selectedTrip ? selectedTrip.title : 'SONAR Reiseplaner'}
                </h1>
                <span className="shrink-0 text-[10px] text-gray-400 group-hover:text-emerald-300">▾</span>
              </div>
              <p className="text-[10px] sm:text-[11px] text-gray-400 truncate">
                {selectedTrip
                  ? `${formatDateRange(selectedTrip.start_date, selectedTrip.end_date)}${
                      Object.keys(tripTotals).length > 0
                        ? ` • ${Object.entries(tripTotals)
                            .map(([curr, sum]) => formatMoney(sum, curr))
                            .join(' + ')}`
                        : ''
                    }`
                  : 'Reise wählen oder neu anlegen'}
              </p>
            </div>
          </button>

          {/* DESKTOP-TABS */}
          <nav className="hidden sm:flex items-center gap-1 bg-gray-950 p-1 rounded-xl border border-gray-800 shrink-0">
            {navTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveView(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 ${
                  activeView === t.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                <span>{t.icon}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </nav>

          {/* RECHTE KURZAKTIONEN */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {selectedTrip && (
              <button
                type="button"
                onClick={handleQuickRefreshTrip}
                disabled={quickRefreshing || driveSyncing}
                title={
                  isOwnerRole && driveSource?.drive_folder_id
                    ? `Jetzt aus Google Drive (${driveSource.drive_folder_name}) & Datenbank aktualisieren`
                    : 'Reisedaten jetzt aktualisieren'
                }
                aria-label="Reisedaten jetzt aktualisieren"
                className="px-2 sm:px-3 py-1.5 rounded-lg sm:rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 disabled:opacity-50 border border-cyan-500/40 text-xs font-bold text-cyan-200 flex items-center gap-1.5 transition-colors"
              >
                <span
                  className={`inline-block ${
                    quickRefreshing || driveSyncing ? 'animate-spin' : ''
                  }`}
                >
                  ↻
                </span>
                <span className="hidden sm:inline">
                  {quickRefreshing || driveSyncing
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
                className="px-2 sm:px-3 py-1.5 rounded-lg sm:rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white shadow"
              >
                + <span className="hidden sm:inline">Station</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Menü & Technik öffnen"
              className="px-2 sm:px-3 py-1.5 rounded-lg sm:rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-xs font-bold text-gray-200 flex items-center gap-1.5"
            >
              <span>☰</span>
              <span className="hidden sm:inline">Menü</span>
            </button>
          </div>
        </div>
      </header>

      {/* STATUS-BANNER */}
      {(bannerError || bannerSuccess) && (
        <div className="max-w-5xl w-full max-w-full min-w-0 mx-auto px-2.5 sm:px-6 pt-2.5 sm:pt-3">
          {bannerError && (
            <div className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-red-500/15 border border-red-500/40 text-red-200 text-[11px] sm:text-xs flex items-center justify-between gap-2 min-w-0">
              <span className="min-w-0 break-words">⚠️ {bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError('')}
                className="shrink-0 text-red-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>
          )}
          {bannerSuccess && (
            <div className="p-2.5 sm:p-3 rounded-xl sm:rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-[11px] sm:text-xs flex items-center justify-between gap-2 min-w-0">
              <span className="min-w-0 break-words">✅ {bannerSuccess}</span>
              <button
                type="button"
                onClick={() => setBannerSuccess('')}
                className="shrink-0 text-emerald-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      {/* HAUPTBEREICH: RUHIGES FOKUS-DASHBOARD */}
      <main className="max-w-5xl w-full max-w-full min-w-0 mx-auto px-2.5 sm:px-6 py-3 sm:py-4 flex-1">
        {tripsLoading ? (
          <div className="p-10 rounded-3xl bg-gray-900 border border-gray-800 text-center text-sm text-gray-400">
            Reiseplan wird geladen...
          </div>
        ) : !selectedTrip ? (
          <div className="p-8 rounded-3xl bg-gray-900 border border-dashed border-gray-700 text-center space-y-4">
            <div className="text-4xl">🌍</div>
            <h2 className="text-lg font-extrabold text-white">Noch keine Reise angelegt</h2>
            <p className="text-xs sm:text-sm text-gray-400 max-w-md mx-auto">
              Starte deine erste Reiseplanung oder verknüpfe direkt einen Google-Drive-Reiseordner im Menü.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={openCreateTripModal}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-extrabold text-white shadow"
              >
                + Erste Reise anlegen
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="px-4 py-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-xs font-bold text-gray-200"
              >
                ☰ Menü & Drive öffnen
              </button>
            </div>
          </div>
        ) : itemsLoading && items.length === 0 ? (
          <div className="p-10 rounded-3xl bg-gray-900 border border-gray-800 text-center text-sm text-gray-400">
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

      {/* MOBILE BOTTOM-NAVIGATION (DAUMENFREUNDLICH AB 320 PX) */}
      <nav className="sm:hidden fixed bottom-0 left-0 right-0 w-full max-w-[100vw] z-40 bg-gray-900/95 backdrop-blur border-t border-gray-800 px-1.5 py-1.5 grid grid-cols-4 gap-1">
        {navTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveView(t.id)}
            className={`min-w-0 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
              activeView === t.id
                ? 'bg-emerald-600/20 text-emerald-300'
                : 'text-gray-400'
            }`}
          >
            <span className="text-sm leading-none">{t.icon}</span>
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
          className={`min-w-0 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
            exploreOpen ? 'bg-cyan-600/20 text-cyan-300' : 'text-gray-400'
          }`}
        >
          <span className="text-sm leading-none">✨</span>
          <span className="truncate max-w-full px-0.5">Erkunden</span>
        </button>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className={`min-w-0 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
            settingsOpen ? 'bg-cyan-600/20 text-cyan-300' : 'text-gray-400'
          }`}
        >
          <span className="text-sm leading-none">☰</span>
          <span className="truncate max-w-full px-0.5">Menü</span>
        </button>
      </nav>

      {/* TECHNIK- & VERWALTUNGS-MENÜ (DRAWER) */}
      <TravelSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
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
        alexGuestLink={alexGuestLink}
        alexLinkBusy={alexLinkBusy}
        alexShareUrl={alexGuestLink ? buildGuestShareUrl(alexGuestLink.token) : ''}
        onShareWithAlex={handleShareWithAlex}
        onRevokeAlexLink={handleRevokeAlexLink}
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
        <div className="fixed inset-0 z-[1050] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg bg-gray-900 border border-gray-700 rounded-3xl p-6 shadow-2xl my-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-extrabold text-white">
                {editingTripId ? 'Reise bearbeiten' : 'Neue Reise anlegen'}
              </h3>
              <button
                type="button"
                onClick={() => setTripModalOpen(false)}
                className="text-gray-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveTrip} className="space-y-4">
              {!editingTripId && isOwnerRole && (
                <div className="p-3.5 rounded-2xl bg-gray-950/90 border border-emerald-500/30 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="block text-xs font-bold text-emerald-300">
                      Optional: Google-Drive-Ordner direkt verknüpfen
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => loadDriveFolders('travel')}
                        disabled={driveFoldersLoading}
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                          driveFolderMode === 'travel'
                            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                            : 'bg-gray-800 border-gray-700 text-gray-300 hover:bg-gray-700'
                        }`}
                      >
                        Reise-Ordner
                      </button>
                      <button
                        type="button"
                        onClick={() => loadDriveFolders('all')}
                        disabled={driveFoldersLoading}
                        className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold ${
                          driveFolderMode === 'all'
                            ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                            : 'bg-gray-800 border-gray-700 text-gray-300 hover:bg-gray-700'
                        }`}
                      >
                        Alle Ordner
                      </button>
                    </div>
                  </div>

                  <select
                    value={newTripDriveFolderId}
                    onChange={(e) => handleSelectNewTripDriveFolder(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-gray-900 border border-gray-700 text-xs text-white focus:outline-none focus:border-emerald-500"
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
                      <label className="flex items-center gap-2 text-[11px] text-gray-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newTripAutoSync}
                          onChange={(e) => setNewTripAutoSync(e.target.checked)}
                          className="rounded border-gray-600 bg-gray-900 text-emerald-500 focus:ring-emerald-500"
                        />
                        <span>Automatischen Cron-Sync direkt aktivieren</span>
                      </label>
                      <p className="text-[11px] text-emerald-200/80">
                        Start-/Enddatum, Ziel und Stationen werden beim Speichern automatisch aus den Dokumenten im Ordner gezogen.
                      </p>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Reisetitel *</label>
                <input
                  type="text"
                  value={tripForm.title}
                  onChange={(e) => setTripForm({ ...tripForm, title: e.target.value })}
                  placeholder="z. B. Japan Rundreise 2027"
                  className="w-full px-3.5 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Reiseziel</label>
                <input
                  type="text"
                  value={tripForm.destination}
                  onChange={(e) => setTripForm({ ...tripForm, destination: e.target.value })}
                  placeholder="z. B. Tokio, Kyoto, Osaka"
                  className="w-full px-3.5 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Startdatum</label>
                  <input
                    type="date"
                    value={tripForm.start_date}
                    onChange={(e) => setTripForm({ ...tripForm, start_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Enddatum</label>
                  <input
                    type="date"
                    value={tripForm.end_date}
                    onChange={(e) => setTripForm({ ...tripForm, end_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Standard-Währung</label>
                  <input
                    type="text"
                    value={tripForm.currency}
                    onChange={(e) => setTripForm({ ...tripForm, currency: e.target.value.toUpperCase() })}
                    maxLength={6}
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Status</label>
                  <select
                    value={tripForm.status}
                    onChange={(e) => setTripForm({ ...tripForm, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                  >
                    {TRIP_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setTripModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-semibold text-gray-300"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={tripSaving}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white"
                >
                  {tripSaving
                    ? !editingTripId && newTripDriveFolderId
                      ? 'Legt an & synchronisiert...'
                      : 'Speichert...'
                    : !editingTripId && newTripDriveFolderId
                    ? 'Anlegen & aus Drive synchronisieren'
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
        <div className="fixed inset-0 z-[1050] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl bg-gray-900 border border-gray-700 rounded-3xl p-6 shadow-2xl my-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-extrabold text-white">
                {editingItemId ? 'Station bearbeiten' : 'Neue Station hinzufügen'}
              </h3>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="text-gray-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Kategorie</label>
                  <select
                    value={itemForm.category}
                    onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white"
                  >
                    {ITEM_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.icon} {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Buchungsstatus</label>
                  <select
                    value={itemForm.booking_status}
                    onChange={(e) => setItemForm({ ...itemForm, booking_status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white"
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
                <label className="block text-xs font-semibold text-gray-300 mb-1">Titel *</label>
                <input
                  type="text"
                  value={itemForm.title}
                  onChange={(e) => setItemForm({ ...itemForm, title: e.target.value })}
                  placeholder="z. B. Lufthansa LH716 FRA → HND oder Hotel Shinjuku"
                  className="w-full px-3.5 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Anbieter</label>
                  <input
                    type="text"
                    value={itemForm.provider}
                    onChange={(e) => setItemForm({ ...itemForm, provider: e.target.value })}
                    placeholder="Airline, Bahn, Fähre, Hotel"
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Buchungscode / Ref.</label>
                  <input
                    type="text"
                    value={itemForm.booking_ref}
                    onChange={(e) => setItemForm({ ...itemForm, booking_ref: e.target.value })}
                    placeholder="z. B. ABC123"
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Startort / Abflug</label>
                  <input
                    type="text"
                    value={itemForm.location_from}
                    onChange={(e) => setItemForm({ ...itemForm, location_from: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Zielort / Adresse</label>
                  <input
                    type="text"
                    value={itemForm.location_to}
                    onChange={(e) => setItemForm({ ...itemForm, location_to: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Start (Datum & Uhrzeit)</label>
                  <input
                    type="datetime-local"
                    value={itemForm.starts_at}
                    onChange={(e) => setItemForm({ ...itemForm, starts_at: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Ende (Datum & Uhrzeit)</label>
                  <input
                    type="datetime-local"
                    value={itemForm.ends_at}
                    onChange={(e) => setItemForm({ ...itemForm, ends_at: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Kosten (Betrag)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={itemForm.cost_amount}
                    onChange={(e) => setItemForm({ ...itemForm, cost_amount: e.target.value })}
                    placeholder="0.00"
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-300 mb-1">Währung</label>
                  <input
                    type="text"
                    maxLength={6}
                    value={itemForm.cost_currency}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, cost_currency: e.target.value.toUpperCase() })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">Notizen</label>
                <textarea
                  rows={3}
                  value={itemForm.notes}
                  onChange={(e) => setItemForm({ ...itemForm, notes: e.target.value })}
                  placeholder="Terminal, Gepäck, Stornierungsfrist, Treffpunkt..."
                  className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-gray-950 border border-amber-500/30 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(itemForm.is_locked)}
                  onChange={(e) =>
                    setItemForm({ ...itemForm, is_locked: e.target.checked })
                  }
                  className="mt-0.5 rounded border-gray-600 bg-gray-900 text-amber-500 focus:ring-amber-500"
                />
                <span className="text-xs text-gray-200 leading-snug">
                  <strong className="text-amber-200">🔒 Buchung sichern (Sync-Schutz):</strong>{' '}
                  Geprüfte Daten einfrieren – wird beim nächsten Google-Drive-Sync übersprungen und nicht überschrieben.
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-semibold text-gray-300"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={itemSaving}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white"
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
        <div className="fixed inset-0 z-[1050] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-gray-900 border border-gray-700 rounded-3xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-white">📥 Reise-JSON importieren</h3>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="text-gray-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleRunJsonImport} className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 text-xs">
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
                <label className="block text-xs font-semibold text-gray-300 mb-1">
                  .json-Datei auswählen (optional)
                </label>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleJsonFileUpload}
                  className="text-xs text-gray-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-gray-800 file:text-cyan-300 hover:file:bg-gray-700"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1">
                  JSON-Inhalt
                </label>
                <textarea
                  rows={8}
                  value={importJsonText}
                  onChange={(e) => setImportJsonText(e.target.value)}
                  placeholder='{"title": "Urlaub 2027", "flights": [...], "hotels": [...]}'
                  className="w-full px-3 py-2 rounded-xl bg-gray-950 border border-gray-700 text-xs font-mono text-gray-100"
                  required
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 text-xs font-semibold text-gray-300"
                >
                  Abbrechen
                </button>
                <button
                  type="submit"
                  disabled={importSaving}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-xs font-bold text-white"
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
        <div className="fixed inset-0 z-[1050] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl bg-gray-900 border border-amber-500/40 rounded-3xl p-6 shadow-2xl space-y-5 my-auto">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-amber-300">
                  🛡️ Owner-Rollensteuerung (travel_user_roles)
                </h3>
                <p className="text-[11px] text-gray-400">
                  Verwaltet Eigennutzung (owner), Tester (tester) & Fremdnutzer (external) via FORCE RLS.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRolesModalOpen(false)}
                className="text-gray-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={handleSaveRole}
              className="p-4 rounded-2xl bg-gray-950 border border-gray-800 grid grid-cols-1 sm:grid-cols-12 gap-3"
            >
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">User-UUID *</label>
                <input
                  type="text"
                  value={roleForm.user_id}
                  onChange={(e) => setRoleForm({ ...roleForm, user_id: e.target.value })}
                  placeholder="UUID aus auth.users"
                  className="w-full px-3 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-xs font-mono text-white"
                  required
                />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">Rolle</label>
                <select
                  value={roleForm.role}
                  onChange={(e) => setRoleForm({ ...roleForm, role: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-xs text-white"
                >
                  <option value="owner">owner (Eigennutzung)</option>
                  <option value="tester">tester (Tester)</option>
                  <option value="external">external (Fremdnutzer)</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">Status</label>
                <select
                  value={roleForm.status}
                  onChange={(e) => setRoleForm({ ...roleForm, status: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-xs text-white"
                >
                  <option value="active">active</option>
                  <option value="suspended">suspended</option>
                  <option value="expired">expired</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                  Max. Reisen (leer = ∞)
                </label>
                <input
                  type="number"
                  min="0"
                  value={roleForm.max_trips}
                  onChange={(e) => setRoleForm({ ...roleForm, max_trips: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-xs text-white"
                />
              </div>
              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                  Ablaufdatum (optional)
                </label>
                <input
                  type="datetime-local"
                  value={roleForm.expires_at}
                  onChange={(e) => setRoleForm({ ...roleForm, expires_at: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-xs text-white"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">Notiz</label>
                <input
                  type="text"
                  value={roleForm.notes}
                  onChange={(e) => setRoleForm({ ...roleForm, notes: e.target.value })}
                  placeholder="z. B. Beta-Tester"
                  className="w-full px-3 py-1.5 rounded-lg bg-gray-900 border border-gray-700 text-xs text-white"
                />
              </div>
              <div className="sm:col-span-12 flex justify-end">
                <button
                  type="submit"
                  disabled={roleSaving}
                  className="px-4 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-xs font-bold text-white"
                >
                  {roleSaving ? 'Speichert...' : 'Rolle speichern / aktualisieren'}
                </button>
              </div>
            </form>

            <div className="max-h-72 overflow-y-auto space-y-2">
              {rolesLoading ? (
                <p className="text-xs text-gray-400 text-center py-4">Rollen werden geladen...</p>
              ) : (
                allRoles.map((r) => {
                  const meta = TRAVEL_ROLE_META[r.role] || {
                    label: r.role,
                    badgeClass: 'bg-gray-800 text-gray-300 border-gray-700',
                  };
                  const isSelf = r.user_id === userId;
                  return (
                    <div
                      key={r.user_id}
                      className="p-3 rounded-xl bg-gray-950 border border-gray-800 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono text-gray-200">{r.user_id}</span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.badgeClass}`}>
                            {meta.label}
                          </span>
                          <span className="text-[10px] text-gray-400">Status: {r.status}</span>
                        </div>
                        <p className="text-[11px] text-gray-400 mt-0.5">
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
                          className="px-2.5 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-[11px] font-semibold text-gray-200"
                        >
                          Laden
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => handleDeleteRole(r.user_id)}
                            className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-[11px] font-semibold text-red-300"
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
// LOGIN-FREIE NUR-LESEN-ANSICHT FÜR ALEXANDER (?share=<token>)
// =============================================================================

function SharedTripGuestView({ shareToken }) {
  const isOffline = useOnlineStatus();
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [guestLabel, setGuestLabel] = useState('Gast');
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
      setGuestLabel(data.label || 'Gast');
      setTrip(data.trip);
      setItems(loadedItems);
      setDocuments(loadedDocs);
      const nowIso = new Date().toISOString();
      setOfflineCachedAt(nowIso);
      saveTripOfflineCache(cacheKey, {
        label: data.label || 'Gast',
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
        setGuestLabel(cached.label || 'Gast');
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
          onError: (msg) => setDocErrorMsg(msg),
        });
      } finally {
        setOpeningDocId(null);
      }
    },
    [openingDocId, isOffline, shareToken]
  );

  const totals = useMemo(() => calculateTripTotals(items), [items]);
  const navTabs = [
    { id: 'stops', label: 'Stationen', icon: '📍' },
    { id: 'tickets', label: 'Tickets', icon: '🎫' },
  ];

  return (
    <div className="min-h-screen w-full max-w-[100vw] overflow-x-hidden bg-gray-950 text-gray-100 font-sans flex flex-col pb-20 sm:pb-6">
      <header className="sticky top-0 z-30 w-full max-w-full bg-gray-900/95 backdrop-blur border-b border-gray-800 px-2.5 sm:px-6 py-2 sm:py-2.5">
        <div className="max-w-5xl w-full mx-auto flex items-center justify-between gap-1.5 sm:gap-2 min-w-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-base sm:text-lg shrink-0">
              🧭
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <h1 className="text-xs sm:text-base font-extrabold text-white truncate min-w-0">
                  {trip ? trip.title : 'SONAR Reiseplaner'}
                </h1>
                <span className="shrink-0 text-[9px] sm:text-[10px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full border bg-cyan-500/15 text-cyan-200 border-cyan-500/40">
                  {guestLabel}
                </span>
              </div>
              {trip && (
                <p className="text-[10px] sm:text-[11px] text-gray-400 truncate">
                  {formatDateRange(trip.start_date, trip.end_date)}
                  {Object.keys(totals).length > 0
                    ? ` • ${Object.entries(totals)
                        .map(([curr, sum]) => formatMoney(sum, curr))
                        .join(' + ')}`
                    : ''}
                </p>
              )}
            </div>
          </div>

          <nav className="hidden sm:flex items-center gap-1 bg-gray-950 p-1 rounded-xl border border-gray-800 shrink-0">
            {navTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveView(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 ${
                  activeView === t.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                <span>{t.icon}</span>
                <span>{t.label}</span>
              </button>
            ))}
          </nav>

          <button
            type="button"
            onClick={loadSharedTrip}
            disabled={loading}
            aria-label="Reisedaten neu laden"
            className="px-2.5 sm:px-3 py-1.5 rounded-lg sm:rounded-xl bg-gray-800 hover:bg-gray-700 disabled:opacity-50 border border-gray-700 text-xs font-semibold text-gray-200 shrink-0"
          >
            {loading ? '...' : '↻'}
          </button>
        </div>
      </header>

      <main className="max-w-5xl w-full max-w-full min-w-0 mx-auto px-2.5 sm:px-6 py-3 sm:py-4 flex-1">
        {loading && !trip ? (
          <div className="p-8 sm:p-10 rounded-2xl sm:rounded-3xl bg-gray-900 border border-gray-800 text-center text-xs sm:text-sm text-gray-400">
            Reiseplan wird geladen...
          </div>
        ) : errorMsg && !trip ? (
          <div className="p-6 sm:p-8 rounded-2xl sm:rounded-3xl bg-gray-900 border border-red-500/40 text-center space-y-2.5">
            <div className="text-3xl">🔒</div>
            <h2 className="text-sm sm:text-base font-bold text-white">Reiselink nicht verfügbar</h2>
            <p className="text-xs text-red-200 break-words">{errorMsg}</p>
          </div>
        ) : (
          <>
            {docErrorMsg && (
              <div className="mb-2.5 p-2.5 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 text-[11px] flex items-center justify-between gap-2">
                <span className="min-w-0 break-words">⚠️ {docErrorMsg}</span>
                <button
                  type="button"
                  onClick={() => setDocErrorMsg('')}
                  className="shrink-0 text-red-300 hover:text-white font-bold"
                >
                  ✕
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

      {/* MOBILE BOTTOM-NAV FÜR GÄSTE (2 TABS, OHNE TECHNIK-MENÜ) */}
      <nav className="sm:hidden fixed bottom-0 left-0 right-0 w-full max-w-[100vw] z-40 bg-gray-900/95 backdrop-blur border-t border-gray-800 px-1.5 py-1.5 grid grid-cols-2 gap-1">
        {navTabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveView(t.id)}
            className={`min-w-0 py-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition-colors ${
              activeView === t.id
                ? 'bg-emerald-600/20 text-emerald-300'
                : 'text-gray-400'
            }`}
          >
            <span className="text-sm leading-none">{t.icon}</span>
            <span className="truncate max-w-full px-1">{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

// =============================================================================
// EXPORT-WRAPPER (?share= & STILLE OWNER-AUSNAHMEREGEL)
// =============================================================================

export default function TravelPlannerApp({ session, onExitTravel }) {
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
    return <SharedTripGuestView shareToken={shareToken} />;
  }

  return (
    <TravelAuthGate session={session} onExitTravel={onExitTravel}>
      {({ session: authedSession, roleRow, onSignOut }) => (
        <TravelWorkspace
          session={authedSession}
          roleRow={roleRow}
          onSignOut={onSignOut}
          onExitTravel={onExitTravel}
        />
      )}
    </TravelAuthGate>
  );
}
