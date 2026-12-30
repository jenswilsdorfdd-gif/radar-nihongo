// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1b/8.1c: Modulares Reiseplaner-Tool
// Datei: src/travel/TravelPlannerApp.jsx
// Zweck: Haupt-Workspace für /reiseplaner (Reisen, Baustein-Timeline, Kosten,
//        JSON-Import, Mitreisenden-Freigaben, Owner-Rollenverwaltung,
//        Google-Drive-Ordner-Sync inkl. Reise-Filter & "Alle Ordner laden",
//        stille Owner-Ausnahmeregel & widerrufbarer Nur-Lesen-Link für Alexander)
// =============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '../supabaseClient';
import TravelAuthGate from './TravelAuthGate';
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
      currency: currency.toUpperCase(),
    }).format(num);
  } catch {
    return `${num.toFixed(2)} ${currency}`;
  }
}

function suggestTitleFromDriveFolder(folderName) {
  return String(folderName || '')
    .replace(/\s*\(Geteilt\)\s*$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function TravelWorkspace({ session, roleRow, onSignOut, onExitTravel }) {
  const userId = session.user.id;
  const isOwnerRole = roleRow?.role === 'owner';
  const roleMeta = TRAVEL_ROLE_META[roleRow?.role] || {
    label: roleRow?.role || 'Nutzer',
    badgeClass: 'bg-gray-700/40 text-gray-200 border-gray-600',
  };

  // --- REISEN & AUSWAHL ---
  const [trips, setTrips] = useState([]);
  const [tripsLoading, setTripsLoading] = useState(true);
  const [selectedTripId, setSelectedTripId] = useState(null);
  const [activeSubTab, setActiveSubTab] = useState('timeline'); // 'timeline' | 'shares'

  // --- BAUSTEINE & FREIGABEN ---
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
  const [importTargetMode, setImportTargetMode] = useState('new'); // 'new' | 'current'
  const [importSaving, setImportSaving] = useState(false);

  const [rolesModalOpen, setRolesModalOpen] = useState(false);
  const [allRoles, setAllRoles] = useState([]);
  const [rolesLoading, setRolesLoading] = useState(false);
  const [roleForm, setRoleForm] = useState(EMPTY_ROLE_FORM);
  const [roleSaving, setRoleSaving] = useState(false);

  // --- STUFE 8.1c: GOOGLE-DRIVE-ORDNER & AUTO-CRON (EXKLUSIV OWNER) ---
  const [driveFolders, setDriveFolders] = useState([]);
  const [driveFolderMode, setDriveFolderMode] = useState('travel'); // 'travel' | 'all'
  const [driveFoldersLoading, setDriveFoldersLoading] = useState(false);
  const [selectedDriveFolderId, setSelectedDriveFolderId] = useState('');
  const [driveAutoSyncEnabled, setDriveAutoSyncEnabled] = useState(true);
  const [driveSource, setDriveSource] = useState(null);
  const [driveSyncing, setDriveSyncing] = useState(false);

  const showSuccess = (msg) => {
    setBannerError('');
    setBannerSuccess(msg);
    setTimeout(() => {
      setBannerSuccess((prev) => (prev === msg ? '' : prev));
    }, 4500);
  };

  const showError = (msg) => {
    setBannerSuccess('');
    setBannerError(msg);
  };

  // --- REISEN LADEN ---
  const loadTrips = useCallback(async () => {
    setTripsLoading(true);
    try {
      const data = await listTrips();
      setTrips(data);
      setSelectedTripId((prev) => {
        if (prev && data.some((t) => t.id === prev)) return prev;
        return data[0]?.id || null;
      });
    } catch (err) {
      showError(err.message);
    } finally {
      setTripsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTrips();
  }, [loadTrips]);

  const selectedTrip = useMemo(
    () => trips.find((t) => t.id === selectedTripId) || null,
    [trips, selectedTripId]
  );

  const isSelectedTripOwner = Boolean(selectedTrip && selectedTrip.user_id === userId);

  const ownActiveTripCount = useMemo(
    () => trips.filter((t) => t.user_id === userId && t.status !== 'archived').length,
    [trips, userId]
  );

  // --- BAUSTEINE & FREIGABEN FÜR GEWÄHLTE REISE LADEN ---
  const loadTripDetails = useCallback(async (tripId) => {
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
    } catch (err) {
      showError(err.message);
    } finally {
      setItemsLoading(false);
      setSharesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTripDetails(selectedTripId);
  }, [selectedTripId, loadTripDetails]);

  // --- STUFE 8.1c: DRIVE-QUELLE & ORDNERLISTE (EXKLUSIV OWNER) ---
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
    [isOwnerRole]
  );

  useEffect(() => {
    if (!isOwnerRole) return;
    loadDriveSourceForTrip(selectedTripId);
  }, [isOwnerRole, selectedTripId, loadDriveSourceForTrip]);

  // --- STUFE 8.1d: WIDERRUFBARER NUR-LESEN-LINK FÜR ALEXANDER (OHNE LOGIN) ---
  const buildGuestShareUrl = useCallback((token) => {
    if (!token) return '';
    return `${window.location.origin}${window.location.pathname}?share=${encodeURIComponent(
      token
    )}`;
  }, []);

  const loadAlexGuestLink = useCallback(
    async (tripId) => {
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
    },
    []
  );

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
          ? 'Reiselink für Alexander erstellt & in die Zwischenablage kopiert (Nur Lesen, ohne Login).'
          : 'Reiselink für Alexander ist aktiv – du kannst ihn im Tab „Mitreisende“ kopieren.'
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

  useEffect(() => {
    if (!isOwnerRole) return;
    loadDriveFolders('travel');
  }, [isOwnerRole, loadDriveFolders]);

  const handleSyncDriveNow = async () => {
    if (!isOwnerRole || !selectedTrip || !selectedDriveFolderId) return;
    const folderObj = driveFolders.find((f) => f.id === selectedDriveFolderId);
    setDriveSyncing(true);
    try {
      const { data, error } = await supabase.functions.invoke('travel-drive-sync', {
        body: {
          action: 'sync_trip',
          trip_id: selectedTrip.id,
          drive_folder_id: selectedDriveFolderId,
          drive_folder_name:
            folderObj?.name || driveSource?.drive_folder_name || selectedDriveFolderId,
          auto_sync_enabled: driveAutoSyncEnabled,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      await Promise.all([
        loadTrips(),
        loadDriveSourceForTrip(selectedTrip.id),
        loadTripDetails(selectedTrip.id),
      ]);
      const res = data?.result || {};
      const metaHint = res.trip_meta_update?.updated ? ' (Reisedaten aktualisiert)' : '';
      showSuccess(
        `Drive-Sync erfolgreich: ${res.synced_files ?? 0} Dateien geprüft, ${
          res.upserted_items ?? 0
        } Bausteine aktualisiert${metaHint}.`
      );
    } catch (err) {
      showError(err?.message || 'Google-Drive-Sync fehlgeschlagen.');
      await loadDriveSourceForTrip(selectedTrip.id);
    } finally {
      setDriveSyncing(false);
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
              } Bausteine übernommen.`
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
    if (!window.confirm(`Reise „${trip.title}“ inklusive aller Bausteine wirklich löschen?`)) {
      return;
    }
    try {
      await deleteTrip(trip.id);
      showSuccess('Reise gelöscht.');
      await loadTrips();
    } catch (err) {
      showError(err.message);
    }
  };

  // --- BAUSTEIN ANLEGEN / BEARBEITEN / LÖSCHEN ---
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
    });
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    if (!selectedTrip) return;
    if (!itemForm.title.trim()) {
      showError('Bitte einen Titel für den Baustein eingeben.');
      return;
    }
    setItemSaving(true);
    try {
      if (editingItemId) {
        await updateTripItem(editingItemId, itemForm);
        showSuccess('Baustein aktualisiert.');
      } else {
        await createTripItem({
          ...itemForm,
          trip_id: selectedTrip.id,
        });
        showSuccess('Baustein hinzugefügt.');
      }
      setItemModalOpen(false);
      await loadTripDetails(selectedTrip.id);
    } catch (err) {
      showError(err.message);
    } finally {
      setItemSaving(false);
    }
  };

  const handleDeleteItem = async (item) => {
    if (!window.confirm(`Baustein „${item.title}“ wirklich löschen?`)) return;
    try {
      await deleteTripItem(item.id);
      showSuccess('Baustein gelöscht.');
      await loadTripDetails(selectedTripId);
    } catch (err) {
      showError(err.message);
    }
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
      showSuccess(`Berechtigung auf „${nextPerm === 'edit' ? 'Bearbeiten' : 'Nur Lesen'}“ geändert.`);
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
      showSuccess(`JSON-Import erfolgreich: ${result.importedCount} Bausteine übernommen.`);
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

  const hasSelectedDriveSourceOutsideList = Boolean(
    driveSource?.drive_folder_id &&
      !driveFolders.some((f) => f.id === driveSource.drive_folder_id)
  );

  return (
    <div className="min-h-screen w-full bg-gray-950 text-gray-100 font-sans flex flex-col">
      {/* TOPBAR */}
      <header className="sticky top-0 z-30 bg-gray-900/95 backdrop-blur border-b border-gray-800 px-4 sm:px-6 py-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-xl">
              🧭
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-lg font-extrabold tracking-wide text-white">
                  SONAR Reiseplaner
                </h1>
                <span
                  className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${roleMeta.badgeClass}`}
                >
                  {roleMeta.label}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-gray-400 flex-wrap">
                <span>{session.user.email}</span>
                <span>•</span>
                <span>
                  Kontingent:{' '}
                  <strong className="text-gray-200">
                    {ownActiveTripCount} / {roleRow.max_trips === null ? '∞' : roleRow.max_trips}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={handleCopyUid}
                  title="Eigene User-UUID für Mitreisenden-Freigaben kopieren"
                  className="text-cyan-400 hover:text-cyan-300 underline underline-offset-2"
                >
                  {copiedUid ? 'UUID kopiert ✓' : 'Meine UUID kopieren'}
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => {
                setImportTargetMode(selectedTrip && canEditSelectedTrip ? 'current' : 'new');
                setImportModalOpen(true);
              }}
              className="px-3 py-1.5 rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-xs font-semibold text-cyan-300 transition-colors"
            >
              📥 JSON-Import
            </button>

            {isOwnerRole && (
              <button
                type="button"
                onClick={openRolesModal}
                className="px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-semibold text-amber-300 transition-colors"
              >
                🛡️ Rollen (Owner)
              </button>
            )}

            {onExitTravel && (
              <button
                type="button"
                onClick={onExitTravel}
                className="px-3 py-1.5 rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-xs font-semibold text-gray-200 transition-colors"
              >
                ← RADAR
              </button>
            )}

            <button
              type="button"
              onClick={onSignOut}
              className="px-3 py-1.5 rounded-xl bg-gray-800 hover:bg-red-900/50 border border-gray-700 hover:border-red-500/40 text-xs font-semibold text-gray-300 hover:text-red-200 transition-colors"
            >
              Abmelden
            </button>
          </div>
        </div>
      </header>

      {/* STATUS-BANNER */}
      {(bannerError || bannerSuccess) && (
        <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 pt-4">
          {bannerError && (
            <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 text-xs flex items-center justify-between gap-3">
              <span>⚠️ {bannerError}</span>
              <button
                type="button"
                onClick={() => setBannerError('')}
                className="text-red-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>
          )}
          {bannerSuccess && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs flex items-center justify-between gap-3">
              <span>✅ {bannerSuccess}</span>
              <button
                type="button"
                onClick={() => setBannerSuccess('')}
                className="text-emerald-300 hover:text-white font-bold"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      {/* HAUPTBEREICH */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex-1 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LINKE SPALTE: REISEN-LISTE */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-gray-300">
              Meine Reisen ({trips.length})
            </h2>
            <button
              type="button"
              onClick={openCreateTripModal}
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow transition-colors"
            >
              + Neue Reise
            </button>
          </div>

          {tripsLoading ? (
            <div className="p-6 rounded-2xl bg-gray-900 border border-gray-800 text-center text-xs text-gray-400">
              Reisen werden geladen...
            </div>
          ) : trips.length === 0 ? (
            <div className="p-6 rounded-2xl bg-gray-900 border border-dashed border-gray-700 text-center space-y-3">
              <div className="text-3xl">🌍</div>
              <p className="text-sm font-semibold text-gray-200">Noch keine Reise angelegt</p>
              <p className="text-xs text-gray-400 leading-relaxed">
                Starte deine erste Reiseplanung oder importiere direkt ein bestehendes Reise-JSON.
              </p>
              <button
                type="button"
                onClick={openCreateTripModal}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
              >
                Erste Reise anlegen
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {trips.map((trip) => {
                const isSelected = trip.id === selectedTripId;
                const isShared = trip.user_id !== userId;
                const statusLabel =
                  TRIP_STATUS_OPTIONS.find((s) => s.value === trip.status)?.label || trip.status;

                return (
                  <button
                    key={trip.id}
                    type="button"
                    onClick={() => {
                      setSelectedTripId(trip.id);
                      setActiveSubTab('timeline');
                    }}
                    className={`w-full text-left p-4 rounded-2xl border transition-all ${
                      isSelected
                        ? 'bg-gray-900 border-emerald-500/70 shadow-lg shadow-emerald-950/30'
                        : 'bg-gray-900/60 border-gray-800 hover:border-gray-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <h3 className="text-sm font-bold text-white leading-snug">{trip.title}</h3>
                      <span className="shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-gray-800 text-gray-300 border border-gray-700">
                        {statusLabel}
                      </span>
                    </div>
                    {trip.destination && (
                      <p className="text-xs text-emerald-300 mb-1">📍 {trip.destination}</p>
                    )}
                    <div className="flex items-center justify-between text-[11px] text-gray-400">
                      <span>🗓️ {formatDateRange(trip.start_date, trip.end_date)}</span>
                      {isShared && (
                        <span className="text-cyan-300 font-semibold">👥 Geteilt</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* RECHTE SPALTE: REISE-DETAIL */}
        <section className="lg:col-span-8">
          {!selectedTrip ? (
            <div className="h-full min-h-[320px] rounded-3xl bg-gray-900/50 border border-gray-800 flex flex-col items-center justify-center p-8 text-center">
              <div className="text-4xl mb-3">🧳</div>
              <p className="text-sm font-semibold text-gray-300">
                Wähle links eine Reise aus oder lege eine neue an.
              </p>
            </div>
          ) : (
            <div className="rounded-3xl bg-gray-900 border border-gray-800 overflow-hidden shadow-xl">
              {/* REISE-HEADER */}
              <div className="p-5 sm:p-6 border-b border-gray-800 bg-gradient-to-r from-gray-900 via-gray-900 to-emerald-950/30">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <h2 className="text-xl font-extrabold text-white">{selectedTrip.title}</h2>
                      {!isSelectedTripOwner && (
                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                          {canEditSelectedTrip ? 'Geteilt (Bearbeiten)' : 'Geteilt (Nur Lesen)'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-xs text-gray-400 flex-wrap">
                      {selectedTrip.destination && <span>📍 {selectedTrip.destination}</span>}
                      <span>🗓️ {formatDateRange(selectedTrip.start_date, selectedTrip.end_date)}</span>
                      <span>💱 {selectedTrip.currency}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    {(isSelectedTripOwner || isOwnerRole) && (
                      <button
                        type="button"
                        onClick={handleShareWithAlex}
                        disabled={alexLinkBusy}
                        className="px-3 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 disabled:opacity-50 border border-cyan-500/40 text-xs font-bold text-cyan-200 transition-colors"
                      >
                        {alexLinkBusy ? 'Erstelle Link...' : '🔗 Reiselink mit Alex teilen'}
                      </button>
                    )}
                    {canEditSelectedTrip && (
                      <button
                        type="button"
                        onClick={() => openEditTripModal(selectedTrip)}
                        className="px-3 py-1.5 rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-xs font-semibold text-gray-200"
                      >
                        ✏️ Reise bearbeiten
                      </button>
                    )}
                    {isSelectedTripOwner && (
                      <button
                        type="button"
                        onClick={() => handleDeleteTrip(selectedTrip)}
                        className="px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-xs font-semibold text-red-300"
                      >
                        🗑️ Löschen
                      </button>
                    )}
                  </div>
                </div>

                {/* KOSTEN-KPI-ZEILE */}
                <div className="mt-4 pt-4 border-t border-gray-800/80 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-gray-400">Bausteine:</span>
                    <span className="text-xs font-bold text-white bg-gray-800 px-2.5 py-1 rounded-lg">
                      {items.length}
                    </span>
                    <span className="text-xs text-gray-400 ml-2">Gesamtkosten (ohne Storno):</span>
                    {Object.keys(tripTotals).length === 0 ? (
                      <span className="text-xs font-semibold text-gray-500">0,00 {selectedTrip.currency}</span>
                    ) : (
                      Object.entries(tripTotals).map(([curr, sum]) => (
                        <span
                          key={curr}
                          className="text-xs font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 rounded-lg"
                        >
                          {formatMoney(sum, curr)}
                        </span>
                      ))
                    )}
                  </div>

                  {/* SUB-TABS */}
                  <div className="flex items-center gap-1 bg-gray-950 p-1 rounded-xl border border-gray-800">
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('timeline')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        activeSubTab === 'timeline'
                          ? 'bg-emerald-600 text-white'
                          : 'text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      🗓️ Bausteine ({items.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSubTab('shares')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                        activeSubTab === 'shares'
                          ? 'bg-cyan-600 text-white'
                          : 'text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      👥 Mitreisende ({shares.length})
                    </button>
                  </div>
                </div>
              </div>

              {/* TAB 1: TIMELINE / BAUSTEINE */}
              {activeSubTab === 'timeline' && (
                <div className="p-5 sm:p-6 space-y-4">
                  {/* STUFE 8.1c: GOOGLE-DRIVE-ORDNER & AUTO-CRON (EXKLUSIV OWNER) */}
                  {isOwnerRole && (
                    <div className="p-4 rounded-2xl bg-gray-950/90 border border-emerald-500/30 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                            Google-Drive-Ordner & Auto-Cron
                          </h3>
                          <p className="text-[11px] text-gray-400">
                            {driveFolderMode === 'all'
                              ? `Alle Google-Drive-Ordner geladen (${driveFolders.length} Ordner).`
                              : `Reise- & Urlaubs-Filter aktiv (${driveFolders.length} passende Ordner).`}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => loadDriveFolders('travel')}
                            disabled={driveFoldersLoading || driveSyncing}
                            className={`px-2.5 py-1 rounded-lg disabled:opacity-50 border text-[11px] font-semibold transition-colors ${
                              driveFolderMode === 'travel'
                                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200 hover:bg-emerald-500/30'
                                : 'bg-gray-800 hover:bg-gray-700 border-gray-700 text-gray-200'
                            }`}
                          >
                            {driveFoldersLoading && driveFolderMode === 'travel'
                              ? 'Lädt...'
                              : 'Reise-Ordner'}
                          </button>
                          <button
                            type="button"
                            onClick={() => loadDriveFolders('all')}
                            disabled={driveFoldersLoading || driveSyncing}
                            className={`px-2.5 py-1 rounded-lg disabled:opacity-50 border text-[11px] font-semibold transition-colors ${
                              driveFolderMode === 'all'
                                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200 hover:bg-cyan-500/30'
                                : 'bg-gray-800 hover:bg-gray-700 border-gray-700 text-gray-200'
                            }`}
                          >
                            {driveFoldersLoading && driveFolderMode === 'all'
                              ? 'Lädt alle...'
                              : 'Alle Ordner laden'}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                        <div className="sm:col-span-8">
                          <select
                            value={selectedDriveFolderId}
                            onChange={(e) => setSelectedDriveFolderId(e.target.value)}
                            className="w-full px-3 py-2 rounded-xl bg-gray-900 border border-gray-700 text-xs text-white focus:outline-none focus:border-emerald-500"
                          >
                            <option value="">Google-Drive-Ordner auswählen...</option>
                            {hasSelectedDriveSourceOutsideList && (
                              <option value={driveSource.drive_folder_id}>
                                {driveSource.drive_folder_name} (Aktuell verknüpft)
                              </option>
                            )}
                            {driveFolders.map((folder) => (
                              <option key={folder.id} value={folder.id}>
                                {folder.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-4">
                          <button
                            type="button"
                            onClick={handleSyncDriveNow}
                            disabled={driveSyncing || !selectedDriveFolderId}
                            className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-bold text-white shadow transition-colors"
                          >
                            {driveSyncing ? 'Synchronisiere...' : 'Jetzt synchronisieren'}
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <label className="flex items-center gap-2 text-gray-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={driveAutoSyncEnabled}
                            onChange={(e) => setDriveAutoSyncEnabled(e.target.checked)}
                            className="rounded border-gray-600 bg-gray-900 text-emerald-500 focus:ring-emerald-500"
                          />
                          <span>Automatischen Cron-Sync für diesen Ordner aktiv lassen</span>
                        </label>

                        {driveSource && (
                          <div className="text-gray-400">
                            Quelle:{' '}
                            <strong className="text-gray-200">{driveSource.drive_folder_name}</strong>{' '}
                            • Status:{' '}
                            <strong
                              className={
                                driveSource.last_sync_status === 'error'
                                  ? 'text-red-300'
                                  : driveSource.last_sync_status === 'ok'
                                  ? 'text-emerald-300'
                                  : 'text-cyan-300'
                              }
                            >
                              {driveSource.last_sync_status}
                            </strong>
                            {driveSource.last_synced_at
                              ? ` • Stand: ${formatDateTime(driveSource.last_synced_at)}`
                              : ''}
                          </div>
                        )}
                      </div>

                      {driveSource?.last_sync_error && (
                        <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-[11px] text-red-200">
                          Letzter Sync-Fehler: {driveSource.last_sync_error}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                      Chronologische Reise-Bausteine
                    </h3>
                    {canEditSelectedTrip && (
                      <button
                        type="button"
                        onClick={openCreateItemModal}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow"
                      >
                        + Baustein hinzufügen
                      </button>
                    )}
                  </div>

                  {itemsLoading ? (
                    <p className="text-xs text-gray-400 py-8 text-center">Bausteine werden geladen...</p>
                  ) : items.length === 0 ? (
                    <div className="p-8 rounded-2xl bg-gray-950/60 border border-dashed border-gray-800 text-center space-y-2">
                      <p className="text-sm font-semibold text-gray-300">Noch keine Bausteine vorhanden</p>
                      <p className="text-xs text-gray-500">
                        Ergänze Flüge, Züge, Mietwagen, Hotels, Aktivitäten oder Ausgaben.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {items.map((item) => {
                        const catMeta = ITEM_CATEGORY_OPTIONS.find((c) => c.value === item.category) || {
                          label: item.category,
                          icon: '🧳',
                        };
                        const statusMeta = BOOKING_STATUS_OPTIONS.find(
                          (s) => s.value === item.booking_status
                        ) || { label: item.booking_status };
                        const startText = formatDateTime(item.starts_at);
                        const endText = formatDateTime(item.ends_at);

                        return (
                          <div
                            key={item.id}
                            className={`p-4 rounded-2xl bg-gray-950/80 border transition-all ${
                              item.booking_status === 'cancelled'
                                ? 'border-red-900/50 opacity-65'
                                : 'border-gray-800 hover:border-gray-700'
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="flex items-start gap-3">
                                <div className="w-10 h-10 rounded-xl bg-gray-900 border border-gray-800 flex items-center justify-center text-lg shrink-0">
                                  {catMeta.icon}
                                </div>
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-[11px] font-bold uppercase text-emerald-400">
                                      {catMeta.label}
                                    </span>
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-800 text-gray-300 border border-gray-700">
                                      {statusMeta.label}
                                    </span>
                                    {item.booking_ref && (
                                      <span className="text-[11px] font-mono text-cyan-300 bg-cyan-950/60 px-2 py-0.5 rounded border border-cyan-800/50">
                                        Ref: {item.booking_ref}
                                      </span>
                                    )}
                                  </div>
                                  <h4 className="text-sm font-bold text-white mt-1">{item.title}</h4>
                                  <div className="text-xs text-gray-400 mt-1 space-y-0.5">
                                    {item.provider && <p>Anbieter: {item.provider}</p>}
                                    {(item.location_from || item.location_to) && (
                                      <p>
                                        Route: {item.location_from || '—'} → {item.location_to || '—'}
                                      </p>
                                    )}
                                    {(startText || endText) && (
                                      <p>
                                        Zeit: {startText || '—'}
                                        {endText ? ` bis ${endText}` : ''}
                                      </p>
                                    )}
                                    {item.notes && (
                                      <p className="text-gray-300 pt-1 whitespace-pre-line">{item.notes}</p>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-col items-end gap-2">
                                {item.cost_amount !== null && item.cost_amount !== undefined && (
                                  <span className="text-sm font-extrabold text-emerald-300">
                                    {formatMoney(item.cost_amount, item.cost_currency)}
                                  </span>
                                )}
                                {canEditSelectedTrip && (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => openEditItemModal(item)}
                                      className="px-2.5 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-[11px] font-semibold text-gray-200"
                                    >
                                      Bearbeiten
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteItem(item)}
                                      className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-[11px] font-semibold text-red-300"
                                    >
                                      Löschen
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: MITREISENDE / FREIGABEN */}
              {activeSubTab === 'shares' && (
                <div className="p-5 sm:p-6 space-y-5">
                  {(isSelectedTripOwner || isOwnerRole) && (
                    <div className="p-4 rounded-2xl bg-gray-950/90 border border-cyan-500/30 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                            Direkt-Reiselink für Alexander (Nur Lesen, ohne Login)
                          </h3>
                          <p className="text-[11px] text-gray-400">
                            Kein Account und kein Login-Stress – zeigt ausschließlich diese Reise im Nur-Lesen-Modus und ist jederzeit widerrufbar.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleShareWithAlex}
                          disabled={alexLinkBusy}
                          className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-xs font-bold text-white shadow transition-colors"
                        >
                          {alexLinkBusy
                            ? 'Lädt...'
                            : alexGuestLink
                            ? '🔗 Link kopieren'
                            : '🔗 Reiselink mit Alex teilen'}
                        </button>
                      </div>

                      {alexGuestLink ? (
                        <div className="space-y-2">
                          <div className="flex flex-col sm:flex-row gap-2">
                            <input
                              type="text"
                              readOnly
                              value={buildGuestShareUrl(alexGuestLink.token)}
                              onFocus={(e) => e.target.select()}
                              className="flex-1 px-3 py-2 rounded-xl bg-gray-900 border border-gray-700 text-[11px] font-mono text-cyan-200"
                            />
                            <button
                              type="button"
                              onClick={handleRevokeAlexLink}
                              disabled={alexLinkBusy}
                              className="px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 disabled:opacity-50 border border-red-500/40 text-xs font-semibold text-red-300"
                            >
                              Link widerrufen
                            </button>
                          </div>
                          <p className="text-[11px] text-gray-400">
                            Status: <strong className="text-emerald-300">Aktiv</strong>
                            {alexGuestLink.last_accessed_at
                              ? ` • Zuletzt geöffnet: ${formatDateTime(alexGuestLink.last_accessed_at)}`
                              : ' • Noch nicht geöffnet'}
                          </p>
                        </div>
                      ) : (
                        <p className="text-[11px] text-gray-500">
                          Aktuell ist kein Direkt-Link für diese Reise aktiv.
                        </p>
                      )}
                    </div>
                  )}

                  {isSelectedTripOwner && (
                    <form
                      onSubmit={handleAddShare}
                      className="p-4 rounded-2xl bg-gray-950 border border-gray-800 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                    >
                      <div className="sm:col-span-6">
                        <label className="block text-xs font-semibold text-gray-300 mb-1">
                          User-UUID des Mitreisenden
                        </label>
                        <input
                          type="text"
                          value={shareUserId}
                          onChange={(e) => setShareUserId(e.target.value)}
                          placeholder="z. B. 123e4567-e89b-12d3-a456-426614174000"
                          className="w-full px-3 py-2 rounded-xl bg-gray-900 border border-gray-700 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                          required
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="block text-xs font-semibold text-gray-300 mb-1">
                          Recht
                        </label>
                        <select
                          value={sharePermission}
                          onChange={(e) => setSharePermission(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-gray-900 border border-gray-700 text-xs text-white focus:outline-none focus:border-cyan-500"
                        >
                          <option value="read">Nur Lesen</option>
                          <option value="edit">Bearbeiten</option>
                        </select>
                      </div>
                      <div className="sm:col-span-3">
                        <button
                          type="submit"
                          disabled={shareSaving}
                          className="w-full py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-xs font-bold text-white"
                        >
                          {shareSaving ? 'Speichert...' : '+ Freigeben'}
                        </button>
                      </div>
                    </form>
                  )}

                  {sharesLoading ? (
                    <p className="text-xs text-gray-400 py-6 text-center">Freigaben werden geladen...</p>
                  ) : shares.length === 0 ? (
                    <div className="p-6 rounded-2xl bg-gray-950/60 border border-dashed border-gray-800 text-center text-xs text-gray-400">
                      Diese Reise ist aktuell nur für dich sichtbar.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {shares.map((share) => (
                        <div
                          key={share.id}
                          className="p-3.5 rounded-2xl bg-gray-950 border border-gray-800 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div>
                            <p className="text-xs font-mono text-gray-200">
                              {share.shared_with_user_id === userId
                                ? 'Du (Mitreisender)'
                                : share.shared_with_user_id}
                            </p>
                            <p className="text-[11px] text-gray-400 mt-0.5">
                              Berechtigung:{' '}
                              <strong className="text-cyan-300">
                                {share.permission === 'edit' ? 'Bearbeiten' : 'Nur Lesen'}
                              </strong>{' '}
                              • Status: {share.status}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            {isSelectedTripOwner && (
                              <button
                                type="button"
                                onClick={() => handleToggleSharePermission(share)}
                                className="px-2.5 py-1 rounded-lg bg-gray-800 hover:bg-gray-700 text-[11px] font-semibold text-gray-200"
                              >
                                Auf {share.permission === 'edit' ? 'Nur Lesen' : 'Bearbeiten'} stellen
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleRemoveShare(share)}
                              className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-[11px] font-semibold text-red-300"
                            >
                              {share.shared_with_user_id === userId ? 'Reise verlassen' : 'Entfernen'}
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </main>

      {/* ===================================================================== */}
      {/* MODAL: REISE ANLEGEN / BEARBEITEN                                     */}
      {/* ===================================================================== */}
      {tripModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-gray-900 border border-gray-700 rounded-3xl p-6 shadow-2xl">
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
                        Start-/Enddatum, Ziel und Bausteine werden beim Speichern automatisch aus den Dokumenten im Ordner gezogen.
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
      {/* MODAL: BAUSTEIN ANLEGEN / BEARBEITEN                                  */}
      {/* ===================================================================== */}
      {itemModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl bg-gray-900 border border-gray-700 rounded-3xl p-6 shadow-2xl my-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-extrabold text-white">
                {editingItemId ? 'Reise-Baustein bearbeiten' : 'Neuen Baustein hinzufügen'}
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
                    placeholder="Airline, Bahn, Hotel, Vermieter"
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
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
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
      {/* MODAL: OWNER ROLLEN-VERWALTUNG (3-ROLLEN-STEUERUNG)                   */}
      {/* ===================================================================== */}
      {rolesModalOpen && isOwnerRole && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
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
                  placeholder="z. B. Beta-Tester Januar"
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

function SharedTripGuestView({ shareToken }) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [guestLabel, setGuestLabel] = useState('Gast');
  const [trip, setTrip] = useState(null);
  const [items, setItems] = useState([]);

  const loadSharedTrip = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const { data, error } = await supabase.functions.invoke('travel-drive-sync', {
        body: { action: 'get_shared_trip', share_token: shareToken },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      if (!data?.trip) throw new Error('Reisedaten konnten nicht geladen werden.');
      setGuestLabel(data.label || 'Gast');
      setTrip(data.trip);
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setTrip(null);
      setItems([]);
      setErrorMsg(
        err?.message || 'Dieser Reiselink ist ungültig oder wurde widerrufen.'
      );
    } finally {
      setLoading(false);
    }
  }, [shareToken]);

  useEffect(() => {
    loadSharedTrip();
  }, [loadSharedTrip]);

  const totals = useMemo(() => calculateTripTotals(items), [items]);
  const statusLabel =
    TRIP_STATUS_OPTIONS.find((s) => s.value === trip?.status)?.label || trip?.status;

  return (
    <div className="min-h-screen w-full bg-gray-950 text-gray-100 font-sans flex flex-col">
      <header className="sticky top-0 z-30 bg-gray-900/95 backdrop-blur border-b border-gray-800 px-4 sm:px-6 py-3">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-xl">
              🧭
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-lg font-extrabold tracking-wide text-white">
                  SONAR Reiseplaner
                </h1>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full border bg-cyan-500/15 text-cyan-200 border-cyan-500/40">
                  Nur Lesen • {guestLabel}
                </span>
              </div>
              <p className="text-[11px] text-gray-400">
                Geteilte Reiseansicht (automatisch aktuell, kein Login nötig)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadSharedTrip}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl bg-gray-800 hover:bg-gray-700 disabled:opacity-50 border border-gray-700 text-xs font-semibold text-gray-200 transition-colors"
          >
            {loading ? 'Aktualisiert...' : '↻ Aktualisieren'}
          </button>
        </div>
      </header>

      <main className="max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 flex-1">
        {loading ? (
          <div className="p-10 rounded-3xl bg-gray-900 border border-gray-800 text-center text-sm text-gray-400">
            Reiseplan wird geladen...
          </div>
        ) : errorMsg ? (
          <div className="p-8 rounded-3xl bg-gray-900 border border-red-500/40 text-center space-y-3">
            <div className="text-3xl">🔒</div>
            <h2 className="text-base font-bold text-white">Reiselink nicht verfügbar</h2>
            <p className="text-xs text-red-200">{errorMsg}</p>
          </div>
        ) : (
          <div className="rounded-3xl bg-gray-900 border border-gray-800 overflow-hidden shadow-xl">
            <div className="p-5 sm:p-6 border-b border-gray-800 bg-gradient-to-r from-gray-900 via-gray-900 to-emerald-950/30">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <h2 className="text-xl font-extrabold text-white">{trip.title}</h2>
                    {statusLabel && (
                      <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-gray-800 text-gray-300 border border-gray-700">
                        {statusLabel}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-gray-400 flex-wrap">
                    {trip.destination && <span>📍 {trip.destination}</span>}
                    <span>🗓️ {formatDateRange(trip.start_date, trip.end_date)}</span>
                    <span>💱 {trip.currency}</span>
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-gray-800/80 flex flex-wrap items-center gap-2">
                <span className="text-xs text-gray-400">Bausteine:</span>
                <span className="text-xs font-bold text-white bg-gray-800 px-2.5 py-1 rounded-lg">
                  {items.length}
                </span>
                <span className="text-xs text-gray-400 ml-2">Gesamtkosten (ohne Storno):</span>
                {Object.keys(totals).length === 0 ? (
                  <span className="text-xs font-semibold text-gray-500">
                    0,00 {trip.currency}
                  </span>
                ) : (
                  Object.entries(totals).map(([curr, sum]) => (
                    <span
                      key={curr}
                      className="text-xs font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 rounded-lg"
                    >
                      {formatMoney(sum, curr)}
                    </span>
                  ))
                )}
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                Chronologische Reise-Bausteine
              </h3>

              {items.length === 0 ? (
                <div className="p-8 rounded-2xl bg-gray-950/60 border border-dashed border-gray-800 text-center text-xs text-gray-400">
                  Aktuell sind noch keine Bausteine eingetragen.
                </div>
              ) : (
                items.map((item) => {
                  const catMeta = ITEM_CATEGORY_OPTIONS.find((c) => c.value === item.category) || {
                    label: item.category,
                    icon: '🧳',
                  };
                  const itemStatusMeta = BOOKING_STATUS_OPTIONS.find(
                    (s) => s.value === item.booking_status
                  ) || { label: item.booking_status };
                  const startText = formatDateTime(item.starts_at);
                  const endText = formatDateTime(item.ends_at);

                  return (
                    <div
                      key={item.id}
                      className={`p-4 rounded-2xl bg-gray-950/80 border ${
                        item.booking_status === 'cancelled'
                          ? 'border-red-900/50 opacity-65'
                          : 'border-gray-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 rounded-xl bg-gray-900 border border-gray-800 flex items-center justify-center text-lg shrink-0">
                            {catMeta.icon}
                          </div>
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-[11px] font-bold uppercase text-emerald-400">
                                {catMeta.label}
                              </span>
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-800 text-gray-300 border border-gray-700">
                                {itemStatusMeta.label}
                              </span>
                              {item.booking_ref && (
                                <span className="text-[11px] font-mono text-cyan-300 bg-cyan-950/60 px-2 py-0.5 rounded border border-cyan-800/50">
                                  Ref: {item.booking_ref}
                                </span>
                              )}
                            </div>
                            <h4 className="text-sm font-bold text-white mt-1">{item.title}</h4>
                            <div className="text-xs text-gray-400 mt-1 space-y-0.5">
                              {item.provider && <p>Anbieter: {item.provider}</p>}
                              {(item.location_from || item.location_to) && (
                                <p>
                                  Route: {item.location_from || '—'} → {item.location_to || '—'}
                                </p>
                              )}
                              {(startText || endText) && (
                                <p>
                                  Zeit: {startText || '—'}
                                  {endText ? ` bis ${endText}` : ''}
                                </p>
                              )}
                              {item.notes && (
                                <p className="text-gray-300 pt-1 whitespace-pre-line">{item.notes}</p>
                              )}
                            </div>
                          </div>
                        </div>

                        {item.cost_amount !== null && item.cost_amount !== undefined && (
                          <span className="text-sm font-extrabold text-emerald-300">
                            {formatMoney(item.cost_amount, item.cost_currency)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function TravelPlannerApp({ session, onExitTravel }) {
  // Login-freier Direkt-Lese-Link (?share=<token>, z. B. für Alexander)
  const shareToken = useMemo(() => {
    try {
      return (new URLSearchParams(window.location.search).get('share') || '').trim();
    } catch {
      return '';
    }
  }, []);

  // Stille Owner-Ausnahmeregel: Kein Umbau des bestehenden Magic-Link-Systems.
  // Einmaliger Aufruf mit ?owner_key=... speichert den Schlüssel lokal, bereinigt
  // die URL und erneuert abgelaufene Owner-Sitzungen automatisch im Hintergrund.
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
