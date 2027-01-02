// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1e–8.1j: Technik- & Verwaltungs-Menü
// Datei: src/travel/TravelSettingsDrawer.jsx
// Zweck: Lagert alle technischen und administrativen Funktionen sauber von der
//        Startseite aus (Reisen-Wechsel, Google-Drive-Ordner & Auto-Cron für
//        Owner, JSON-Import, allgemeiner Nur-Lesen-Reiselink für Mitreisende
//        inkl. Empfänger-Name & Widerruf, Account-Freigaben, Owner-Rollen-
//        verwaltung, Hell-/Dunkel-Modus & Konto/Abmelden) – vollständig auf
//        TravelUiKit (4-Farben-System, 4 Button-Varianten, einfarbige Icons)
// =============================================================================

import React, { useState } from 'react';
import { TRIP_STATUS_OPTIONS } from './travelApi';
import { TravelIcon } from './TravelUiKit';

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

export default function TravelSettingsDrawer({
  open,
  onClose,
  // Darstellung (Hell-/Dunkel-Modus)
  theme = 'dark',
  onToggleTheme,
  // Benutzer & Rolle
  session,
  roleRow,
  roleMeta,
  userId,
  isOwnerRole,
  ownActiveTripCount,
  copiedUid,
  onCopyUid,
  onOpenRolesModal,
  onExitTravel,
  onSignOut,
  // Reisen
  trips = [],
  tripsLoading = false,
  selectedTrip = null,
  selectedTripId = null,
  isSelectedTripOwner = false,
  canEditSelectedTrip = false,
  onSelectTrip,
  onOpenCreateTrip,
  onOpenEditTrip,
  onDeleteTrip,
  // JSON-Import
  onOpenImportModal,
  // Google Drive (Owner)
  driveFolders = [],
  driveFolderMode = 'travel',
  driveFoldersLoading = false,
  selectedDriveFolderId = '',
  onChangeDriveFolderId,
  driveAutoSyncEnabled = true,
  onChangeDriveAutoSync,
  driveSource = null,
  driveSyncing = false,
  onLoadDriveFolders,
  onSyncDriveNow,
  // Stufe 8.1j: Manueller Drive-Link (Variante B) & Lokaler Ordner-/Datei-Upload (Variante A)
  manualDriveFolderInput = '',
  onChangeManualDriveFolderInput,
  onSyncManualDriveLink,
  localUploading = false,
  localUploadProgress = '',
  onUploadLocalFiles,
  // Allgemeiner Nur-Lesen-Reiselink für Mitreisende (inkl. Abwärts-Aliase)
  guestLink = null,
  guestLinkLabel = 'Mitreisender',
  onChangeGuestLinkLabel,
  guestLinkBusy = false,
  guestShareUrl = '',
  onCreateOrCopyGuestLink,
  onRevokeGuestLink,
  alexGuestLink = null,
  alexLinkBusy = false,
  alexShareUrl = '',
  onShareWithAlex,
  onRevokeAlexLink,
  // Mitreisende (UUID-Freigaben)
  shares = [],
  sharesLoading = false,
  shareUserId = '',
  onChangeShareUserId,
  sharePermission = 'read',
  onChangeSharePermission,
  shareSaving = false,
  onAddShare,
  onToggleSharePermission,
  onRemoveShare,
}) {
  const [section, setSection] = useState('trips'); // 'trips' | 'drive' | 'share' | 'account'
  const [copiedGuestUrl, setCopiedGuestUrl] = useState(false);

  if (!open) return null;

  // Vereinheitlichte Props für den allgemeinen Nur-Lesen-Reiselink
  const activeGuestLink = guestLink || alexGuestLink;
  const isGuestLinkBusy = Boolean(guestLinkBusy || alexLinkBusy);
  const resolvedGuestShareUrl = guestShareUrl || alexShareUrl || '';
  const handleGuestLinkAction = onCreateOrCopyGuestLink || onShareWithAlex;
  const handleGuestLinkRevoke = onRevokeGuestLink || onRevokeAlexLink;

  const hasSelectedDriveSourceOutsideList = Boolean(
    driveSource?.drive_folder_id &&
      !driveFolders.some((f) => f.id === driveSource.drive_folder_id)
  );

  const navItems = [
    { id: 'trips', label: 'Reisen', icon: 'suitcase' },
    ...(isOwnerRole
      ? [{ id: 'drive', label: 'Drive & Import', icon: 'cloud' }]
      : [{ id: 'drive', label: 'Ordner & Import', icon: 'folder' }]),
    { id: 'share', label: 'Teilen', icon: 'share' },
    { id: 'account', label: 'Konto', icon: 'settings' },
  ];

  const handleCopyGuestLinkClick = async () => {
    if (handleGuestLinkAction) {
      await handleGuestLinkAction();
    }
    setCopiedGuestUrl(true);
    setTimeout(() => setCopiedGuestUrl(false), 2200);
  };

  return (
    <div className="fixed inset-0 z-[950] h-[100dvh] w-full max-w-[100vw] rp-backdrop backdrop-blur-sm flex justify-end overflow-hidden">
      {/* Hintergrund-Klick schließt Drawer */}
      <div className="flex-1" onClick={onClose} />

      <aside className="w-full max-w-md h-[100dvh] max-h-[100dvh] rp-surface-1 border-l rp-border flex flex-col overflow-hidden min-w-0">
        {/* DRAWER HEADER */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b rp-border flex items-center justify-between gap-3 rp-surface-0 shrink-0 min-w-0">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold rp-text-1 truncate">Menü & Einstellungen</h2>
            <p className="text-[11px] rp-text-3 truncate">
              {isOwnerRole
                ? 'Reisen, Ordner-Import, Google Drive, Teilen & Konto'
                : 'Reisen, Ordner-/Drive-Import, Teilen & Konto'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Menü schließen"
            className="rp-btn rp-btn-ghost rp-btn-icon shrink-0"
          >
            <TravelIcon name="close" className="w-4 h-4" strokeWidth={2.2} />
          </button>
        </div>

        {/* UNTER-NAVIGATION IM MENÜ (KONZENTRISCH + 44PX TOUCH-HÖHE) */}
        <div className="px-3 sm:px-4 py-2.5 border-b rp-border rp-surface-0 grid grid-cols-4 gap-1.5 shrink-0">
          {navItems.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`min-w-0 min-h-[44px] py-1.5 px-1 rounded-[10px] text-[10px] sm:text-[11px] font-bold flex flex-col items-center justify-center gap-1 border transition-colors ${
                section === tab.id
                  ? 'rp-badge-brand'
                  : 'rp-surface-1 rp-border rp-text-2 hover:rp-surface-2 hover:rp-text-1'
              }`}
            >
              <TravelIcon name={tab.icon} className="w-4 h-4" strokeWidth={2} />
              <span className="truncate max-w-full px-0.5">{tab.label}</span>
            </button>
          ))}
        </div>

        {/* SCROLLBARER INHALT (SAFE-AREA UNTEN) */}
        <div className="p-3.5 sm:p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto overflow-x-hidden space-y-4 flex-1 min-w-0">
          {/* =============================================================== */}
          {/* 1. REISEN VERWALTEN & WECHSELN                                  */}
          {/* =============================================================== */}
          {section === 'trips' && (
            <div className="space-y-4 min-w-0">
              <div className="flex items-center justify-between gap-2 min-w-0">
                <h3 className="text-xs font-bold uppercase tracking-wider rp-text-2 truncate">
                  Meine Reisen ({trips.length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCreateTrip();
                  }}
                  className="rp-btn rp-btn-primary rp-btn-sm shrink-0"
                >
                  <TravelIcon name="plus" className="w-3.5 h-3.5" strokeWidth={2.4} />
                  <span>Neue Reise</span>
                </button>
              </div>

              {selectedTrip && (
                <div className="p-3.5 rounded-[16px] rp-card rp-border-brand space-y-2.5 min-w-0">
                  <p className="text-[10px] uppercase tracking-wider rp-text-brand font-bold">
                    Aktuelle Reise
                  </p>
                  <div className="min-w-0 space-y-1">
                    <p className="text-sm font-extrabold rp-text-1 break-words">
                      {selectedTrip.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] rp-text-2">
                      {selectedTrip.destination && (
                        <span className="inline-flex items-center gap-1 min-w-0">
                          <TravelIcon name="pin" className="w-3.5 h-3.5 rp-text-brand" strokeWidth={2} />
                          <span className="truncate">{selectedTrip.destination}</span>
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <TravelIcon name="calendar" className="w-3.5 h-3.5 rp-text-3" strokeWidth={2} />
                        <span>{formatDateRange(selectedTrip.start_date, selectedTrip.end_date)}</span>
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {canEditSelectedTrip && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenEditTrip(selectedTrip);
                        }}
                        className="rp-btn rp-btn-secondary rp-btn-sm"
                      >
                        <TravelIcon name="edit" className="w-3.5 h-3.5" strokeWidth={2.1} />
                        <span>Bearbeiten</span>
                      </button>
                    )}
                    {isSelectedTripOwner && (
                      <button
                        type="button"
                        onClick={() => onDeleteTrip(selectedTrip)}
                        className="rp-btn rp-btn-danger rp-btn-sm"
                      >
                        <TravelIcon name="trash" className="w-3.5 h-3.5" strokeWidth={2.1} />
                        <span>Löschen</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {tripsLoading ? (
                <p className="text-xs rp-text-3 text-center py-6">Reisen werden geladen...</p>
              ) : trips.length === 0 ? (
                <div className="p-5 rounded-[16px] rp-card-inset border-dashed text-center text-xs rp-text-3">
                  Noch keine Reise vorhanden.
                </div>
              ) : (
                <div className="space-y-2">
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
                          onSelectTrip(trip.id);
                          onClose();
                        }}
                        className={`w-full max-w-full min-w-0 text-left p-3.5 rounded-[16px] border transition-colors ${
                          isSelected
                            ? 'rp-surface-2 rp-border-brand'
                            : 'rp-card-interactive'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <p className="text-xs sm:text-sm font-bold rp-text-1 leading-snug break-words min-w-0">
                            {trip.title}
                          </p>
                          <span className="rp-badge rp-badge-neutral shrink-0">
                            {statusLabel}
                          </span>
                        </div>
                        {trip.destination && (
                          <p className="text-[11px] rp-text-brand mt-1 flex items-center gap-1 truncate">
                            <TravelIcon name="pin" className="w-3 h-3" strokeWidth={2.1} />
                            <span className="truncate">{trip.destination}</span>
                          </p>
                        )}
                        <div className="flex items-center justify-between gap-2 text-[11px] rp-text-3 mt-1">
                          <span className="inline-flex items-center gap-1 truncate">
                            <TravelIcon name="calendar" className="w-3 h-3" strokeWidth={2} />
                            <span className="truncate">
                              {formatDateRange(trip.start_date, trip.end_date)}
                            </span>
                          </span>
                          {isShared && (
                            <span className="rp-badge rp-badge-marker shrink-0">
                              <TravelIcon name="users" className="w-3 h-3" strokeWidth={2.1} />
                              <span>Geteilt</span>
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* 2. LOKALER ORDNER-UPLOAD, GOOGLE DRIVE & JSON-IMPORT            */}
          {/* =============================================================== */}
          {section === 'drive' && (
            <div className="space-y-4 min-w-0">
              {/* VARIANTE A: LOKALER ORDNER / DATEIEN VOM EIGENEN GERÄT (ALLE NUTZER) */}
              {onUploadLocalFiles && (
                <div className="p-3.5 sm:p-4 rounded-[18px] rp-card-inset rp-border-brand space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider rp-text-brand flex items-center gap-1.5">
                    <TravelIcon name="folder" className="w-3.5 h-3.5" strokeWidth={2.2} />
                    <span>Lokaler Ordner & Buchungs-PDFs</span>
                  </h3>
                  <p className="text-[11px] rp-text-2 leading-relaxed">
                    Befülle die aktuelle Reise direkt aus einem Ordner vom Computer oder mit PDFs/Tickets vom Smartphone – Buchungs-PDFs haben bei Preisen automatisch Vorrang.
                  </p>

                  {!selectedTrip ? (
                    <p className="text-[11px] rp-text-highlight">
                      Bitte zuerst eine Reise auswählen oder anlegen.
                    </p>
                  ) : !canEditSelectedTrip ? (
                    <p className="text-[11px] rp-text-3">
                      Nur-Lesen-Reise – Datei-Upload ist nur mit Bearbeitungsrechten möglich.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <div className="grid grid-cols-2 gap-2">
                        <label
                          className={`rp-btn rp-btn-primary rp-btn-sm cursor-pointer ${
                            localUploading || driveSyncing ? 'opacity-60 pointer-events-none' : ''
                          }`}
                        >
                          <TravelIcon name="folder" className="w-3.5 h-3.5" strokeWidth={2.1} />
                          <span>Ordner wählen</span>
                          <input
                            type="file"
                            multiple
                            webkitdirectory=""
                            directory=""
                            disabled={localUploading || driveSyncing}
                            onChange={(e) => {
                              const picked = e.target.files;
                              if (picked && picked.length > 0) {
                                onUploadLocalFiles(picked);
                              }
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>

                        <label
                          className={`rp-btn rp-btn-secondary rp-btn-sm cursor-pointer ${
                            localUploading || driveSyncing ? 'opacity-60 pointer-events-none' : ''
                          }`}
                        >
                          <TravelIcon name="upload" className="w-3.5 h-3.5" strokeWidth={2.1} />
                          <span>Dateien wählen</span>
                          <input
                            type="file"
                            multiple
                            accept=".pdf,.png,.jpg,.jpeg,.webp,.heic,.csv,.txt,.md,.json"
                            disabled={localUploading || driveSyncing}
                            onChange={(e) => {
                              const picked = e.target.files;
                              if (picked && picked.length > 0) {
                                onUploadLocalFiles(picked);
                              }
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                        </label>
                      </div>

                      {localUploading && (
                        <p className="text-[11px] font-semibold rp-text-brand flex items-center gap-1.5">
                          <TravelIcon name="refresh" className="w-3.5 h-3.5 animate-spin" strokeWidth={2.2} />
                          <span>{localUploadProgress || 'Dateien werden eingelesen...'}</span>
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* VARIANTE B: MANUELLER GOOGLE-DRIVE-ORDNER-LINK (FÜR NICHT-OWNER) */}
              {!isOwnerRole && onSyncManualDriveLink && (
                <div className="p-3.5 sm:p-4 rounded-[18px] rp-card-inset space-y-3">
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold uppercase tracking-wider rp-text-1 flex items-center gap-1.5">
                      <TravelIcon name="cloud" className="w-3.5 h-3.5 rp-text-brand" strokeWidth={2.2} />
                      <span>Eigener Google-Drive-Ordner</span>
                    </h3>
                    <p className="text-[11px] rp-text-3 mt-0.5 leading-relaxed">
                      Füge den Link oder die ID deines eigenen freigegebenen Google-Drive-Ordners ein (Leserechte per Link erforderlich).
                    </p>
                  </div>

                  {!selectedTrip ? (
                    <p className="text-[11px] rp-text-highlight">
                      Bitte zuerst eine Reise auswählen oder anlegen.
                    </p>
                  ) : !canEditSelectedTrip ? (
                    <p className="text-[11px] rp-text-3">
                      Nur-Lesen-Reise – Ordner-Verknüpfung ist nur mit Bearbeitungsrechten möglich.
                    </p>
                  ) : (
                    <>
                      <input
                        type="text"
                        value={manualDriveFolderInput}
                        onChange={(e) =>
                          onChangeManualDriveFolderInput &&
                          onChangeManualDriveFolderInput(e.target.value)
                        }
                        placeholder="https://drive.google.com/drive/folders/... oder Ordner-ID"
                        className="rp-input rp-input-sm font-mono"
                      />

                      <label className="flex items-center gap-2 text-[11px] rp-text-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={driveAutoSyncEnabled}
                          onChange={(e) =>
                            onChangeDriveAutoSync && onChangeDriveAutoSync(e.target.checked)
                          }
                          className="rounded"
                        />
                        <span>Automatischen Sync für diesen Ordner aktiv lassen</span>
                      </label>

                      <button
                        type="button"
                        onClick={() => onSyncManualDriveLink()}
                        disabled={
                          driveSyncing ||
                          localUploading ||
                          !String(manualDriveFolderInput || '').trim()
                        }
                        className="rp-btn rp-btn-primary rp-btn-md w-full"
                      >
                        <span
                          key={driveSyncing ? 'manual-drive-syncing' : 'manual-drive-idle'}
                          className={`rp-icon-swap ${driveSyncing ? 'animate-spin' : ''}`}
                        >
                          <TravelIcon name="refresh" className="w-4 h-4" strokeWidth={2.2} />
                        </span>
                        <span>
                          {driveSyncing ? 'Synchronisiere...' : 'Drive-Ordner übernehmen'}
                        </span>
                      </button>

                      {driveSource && (
                        <div className="p-2.5 rounded-[10px] rp-card text-[11px] rp-text-3 space-y-0.5">
                          <p className="break-words">
                            Quelle:{' '}
                            <strong className="rp-text-1">{driveSource.drive_folder_name}</strong>
                          </p>
                          <p>
                            Status:{' '}
                            <strong
                              className={
                                driveSource.last_sync_status === 'error'
                                  ? 'rp-text-danger'
                                  : driveSource.last_sync_status === 'ok'
                                  ? 'rp-text-brand'
                                  : 'rp-text-marker'
                              }
                            >
                              {driveSource.last_sync_status}
                            </strong>
                            {driveSource.last_synced_at
                              ? ` • ${formatDateTime(driveSource.last_synced_at)}`
                              : ''}
                          </p>
                        </div>
                      )}

                      {driveSource?.last_sync_error && (
                        <div className="p-2.5 rounded-[10px] rp-badge-danger border text-[11px] break-words">
                          Letzter Sync-Fehler: {driveSource.last_sync_error}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* JSON-IMPORT (KONZENTRIK: AUSSEN 18px / PADDING 14px / INNEN 10px) */}
              <div className="p-3.5 sm:p-4 rounded-[18px] rp-card-inset space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider rp-text-marker flex items-center gap-1.5">
                  <TravelIcon name="upload" className="w-3.5 h-3.5" strokeWidth={2.2} />
                  <span>JSON-Import</span>
                </h3>
                <p className="text-[11px] rp-text-2 leading-relaxed">
                  Importiere ein fertiges Reise-JSON als neue Reise oder ergänze damit die aktuell gewählte Reise.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenImportModal();
                  }}
                  className="rp-btn rp-btn-secondary rp-btn-sm w-full"
                >
                  <TravelIcon name="upload" className="w-3.5 h-3.5 rp-text-marker" strokeWidth={2.1} />
                  <span>JSON-Import öffnen</span>
                </button>
              </div>

              {/* GOOGLE DRIVE ORDNER & AUTO-CRON (EXKLUSIV OWNER) */}
              {isOwnerRole && (
                <div className="p-3.5 sm:p-4 rounded-[18px] rp-card-inset rp-border-brand space-y-3">
                  <div className="min-w-0">
                    <h3 className="text-xs font-bold uppercase tracking-wider rp-text-brand flex items-center gap-1.5">
                      <TravelIcon name="cloud" className="w-3.5 h-3.5" strokeWidth={2.2} />
                      <span>Google-Drive-Ordner & Auto-Cron</span>
                    </h3>
                    <p className="text-[11px] rp-text-3 mt-0.5">
                      {driveFolderMode === 'all'
                        ? `Alle Ordner geladen (${driveFolders.length}).`
                        : `Reise-Filter aktiv (${driveFolders.length} Ordner).`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onLoadDriveFolders('travel')}
                      disabled={driveFoldersLoading || driveSyncing}
                      className={`rp-btn rp-btn-sm flex-1 ${
                        driveFolderMode === 'travel' ? 'rp-btn-primary' : 'rp-btn-secondary'
                      }`}
                    >
                      {driveFoldersLoading && driveFolderMode === 'travel' ? 'Lädt...' : 'Reise-Ordner'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onLoadDriveFolders('all')}
                      disabled={driveFoldersLoading || driveSyncing}
                      className={`rp-btn rp-btn-sm flex-1 ${
                        driveFolderMode === 'all' ? 'rp-btn-marker' : 'rp-btn-secondary'
                      }`}
                    >
                      {driveFoldersLoading && driveFolderMode === 'all'
                        ? 'Lädt alle...'
                        : 'Alle Ordner'}
                    </button>
                  </div>

                  {!selectedTrip ? (
                    <p className="text-[11px] rp-text-highlight">
                      Bitte zuerst eine Reise auswählen oder anlegen.
                    </p>
                  ) : (
                    <>
                      <select
                        value={selectedDriveFolderId}
                        onChange={(e) => onChangeDriveFolderId(e.target.value)}
                        className="rp-input rp-input-sm"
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

                      <label className="flex items-center gap-2 text-[11px] rp-text-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={driveAutoSyncEnabled}
                          onChange={(e) => onChangeDriveAutoSync(e.target.checked)}
                          className="rounded"
                        />
                        <span>Automatischen Cron-Sync (stündlich) aktiv lassen</span>
                      </label>

                      <button
                        type="button"
                        onClick={onSyncDriveNow}
                        disabled={driveSyncing || !selectedDriveFolderId}
                        className="rp-btn rp-btn-primary rp-btn-md w-full"
                      >
                        <span
                          key={driveSyncing ? 'drive-syncing' : 'drive-idle'}
                          className={`rp-icon-swap ${driveSyncing ? 'animate-spin' : ''}`}
                        >
                          <TravelIcon name="refresh" className="w-4 h-4" strokeWidth={2.2} />
                        </span>
                        <span>{driveSyncing ? 'Synchronisiere...' : 'Jetzt synchronisieren'}</span>
                      </button>

                      {driveSource && (
                        <div className="p-2.5 rounded-[10px] rp-card text-[11px] rp-text-3 space-y-0.5">
                          <p className="break-words">
                            Quelle:{' '}
                            <strong className="rp-text-1">{driveSource.drive_folder_name}</strong>
                          </p>
                          <p>
                            Status:{' '}
                            <strong
                              className={
                                driveSource.last_sync_status === 'error'
                                  ? 'rp-text-danger'
                                  : driveSource.last_sync_status === 'ok'
                                  ? 'rp-text-brand'
                                  : 'rp-text-marker'
                              }
                            >
                              {driveSource.last_sync_status}
                            </strong>
                            {driveSource.last_synced_at
                              ? ` • ${formatDateTime(driveSource.last_synced_at)}`
                              : ''}
                          </p>
                        </div>
                      )}

                      {driveSource?.last_sync_error && (
                        <div className="p-2.5 rounded-[10px] rp-badge-danger border text-[11px] break-words">
                          Letzter Sync-Fehler: {driveSource.last_sync_error}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* 3. TEILEN (ALLGEMEINER NUR-LESEN-LINK & MITREISENDE-ACCOUNTS)   */}
          {/* =============================================================== */}
          {section === 'share' && (
            <div className="space-y-4 min-w-0">
              {!selectedTrip ? (
                <div className="p-5 rounded-[16px] rp-card-inset border-dashed text-center text-xs rp-text-3">
                  Wähle zuerst eine Reise aus, um sie zu teilen.
                </div>
              ) : (
                <>
                  {/* ALLGEMEINER NUR-LESEN-REISELINK FÜR MITREISENDE */}
                  {(isSelectedTripOwner || isOwnerRole) && (
                    <div className="p-3.5 sm:p-4 rounded-[18px] rp-card-inset rp-border-marker space-y-3">
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider rp-text-marker flex items-center gap-1.5">
                          <TravelIcon name="share" className="w-3.5 h-3.5" strokeWidth={2.2} />
                          <span>Nur-Lesen-Reiselink für Mitreisende</span>
                        </h3>
                        <p className="text-[11px] rp-text-2 mt-0.5 leading-relaxed">
                          Login-freier Lesezugang für Stationen, Buchungsnummern und Belege – jederzeit widerrufbar.
                        </p>
                      </div>

                      {onChangeGuestLinkLabel && (
                        <div>
                          <label className="block text-[11px] font-semibold rp-text-2 mb-1">
                            Bezeichnung / Empfänger
                          </label>
                          <input
                            type="text"
                            value={guestLinkLabel}
                            onChange={(e) => onChangeGuestLinkLabel(e.target.value)}
                            placeholder="z. B. Mitreisender, Familie..."
                            className="rp-input rp-input-sm"
                          />
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={handleCopyGuestLinkClick}
                        disabled={isGuestLinkBusy}
                        className={`rp-btn rp-btn-md w-full ${
                          copiedGuestUrl ? 'rp-btn-primary' : 'rp-btn-secondary'
                        }`}
                      >
                        <span
                          key={copiedGuestUrl ? 'guest-copied' : 'guest-copy'}
                          className="rp-icon-swap"
                        >
                          <TravelIcon
                            name={copiedGuestUrl ? 'check' : 'copy'}
                            className="w-3.5 h-3.5"
                            strokeWidth={copiedGuestUrl ? 2.5 : 2.1}
                          />
                        </span>
                        <span>
                          {isGuestLinkBusy
                            ? 'Erstelle Link...'
                            : copiedGuestUrl
                            ? 'Reiselink kopiert'
                            : activeGuestLink
                            ? 'Reiselink kopieren'
                            : 'Nur-Lesen-Link erstellen & kopieren'}
                        </span>
                      </button>

                      {activeGuestLink ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            readOnly
                            value={resolvedGuestShareUrl}
                            onFocus={(e) => e.target.select()}
                            className="rp-input rp-input-sm font-mono rp-text-marker"
                          />
                          <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap">
                            <span className="rp-text-3">
                              Status: <strong className="rp-text-brand">Aktiv</strong>
                              {activeGuestLink.last_accessed_at
                                ? ` • ${formatDateTime(activeGuestLink.last_accessed_at)}`
                                : ''}
                            </span>
                            <button
                              type="button"
                              onClick={handleGuestLinkRevoke}
                              disabled={isGuestLinkBusy}
                              className="rp-btn rp-btn-danger h-8 px-2.5 text-[11px]"
                            >
                              Widerrufen
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] rp-text-3">
                          Noch kein Direkt-Link aktiv.
                        </p>
                      )}
                    </div>
                  )}

                  {/* MITREISENDE MIT EIGENEM ACCOUNT (UUID) */}
                  <div className="p-3.5 sm:p-4 rounded-[18px] rp-card-inset space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider rp-text-2 flex items-center gap-1.5">
                      <TravelIcon name="users" className="w-3.5 h-3.5" strokeWidth={2.1} />
                      <span>Mitreisende mit Account ({shares.length})</span>
                    </h3>

                    {isSelectedTripOwner && (
                      <form onSubmit={onAddShare} className="space-y-2">
                        <input
                          type="text"
                          value={shareUserId}
                          onChange={(e) => onChangeShareUserId(e.target.value)}
                          placeholder="User-UUID des Mitreisenden"
                          className="rp-input rp-input-sm font-mono"
                          required
                        />
                        <div className="flex gap-2">
                          <select
                            value={sharePermission}
                            onChange={(e) => onChangeSharePermission(e.target.value)}
                            className="rp-input rp-input-sm flex-1 min-w-0"
                          >
                            <option value="read">Nur Lesen</option>
                            <option value="edit">Bearbeiten</option>
                          </select>
                          <button
                            type="submit"
                            disabled={shareSaving}
                            className="rp-btn rp-btn-primary rp-btn-sm shrink-0"
                          >
                            <TravelIcon name="plus" className="w-3.5 h-3.5" strokeWidth={2.4} />
                            <span>{shareSaving ? '...' : 'Freigeben'}</span>
                          </button>
                        </div>
                      </form>
                    )}

                    {sharesLoading ? (
                      <p className="text-xs rp-text-3">Lädt...</p>
                    ) : shares.length === 0 ? (
                      <p className="text-[11px] rp-text-3">
                        Keine weiteren Account-Freigaben aktiv.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {shares.map((share) => (
                          <div
                            key={share.id}
                            className="p-3 rounded-[12px] rp-card space-y-2"
                          >
                            <p className="text-[11px] font-mono rp-text-1 break-all">
                              {share.shared_with_user_id === userId
                                ? 'Du (Mitreisender)'
                                : share.shared_with_user_id}
                            </p>
                            <div className="flex items-center justify-between gap-2">
                              <span className="rp-badge rp-badge-marker">
                                {share.permission === 'edit' ? 'Bearbeiten' : 'Nur Lesen'}
                              </span>
                              <div className="flex gap-1.5">
                                {isSelectedTripOwner && (
                                  <button
                                    type="button"
                                    onClick={() => onToggleSharePermission(share)}
                                    className="rp-btn rp-btn-secondary h-8 px-2.5 text-[11px]"
                                  >
                                    Ändern
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onRemoveShare(share)}
                                  className="rp-btn rp-btn-danger h-8 px-2.5 text-[11px]"
                                >
                                  Entfernen
                                </button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* 4. KONTO, DARSTELLUNG, ROLLEN & NAVIGATION                      */}
          {/* =============================================================== */}
          {section === 'account' && (
            <div className="space-y-4 min-w-0">
              <div className="p-3.5 sm:p-4 rounded-[18px] rp-card-inset space-y-2.5">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-xs font-bold rp-text-1 truncate">
                    {session?.user?.email}
                  </span>
                  <span className={`shrink-0 ${roleMeta?.badgeClass || 'rp-badge rp-badge-neutral'}`}>
                    {roleMeta?.label || roleRow?.role || 'Nutzer'}
                  </span>
                </div>
                <p className="text-[11px] rp-text-2">
                  Reise-Kontingent:{' '}
                  <strong className="rp-text-1">
                    {ownActiveTripCount} / {roleRow?.max_trips === null ? '∞' : roleRow?.max_trips}
                  </strong>
                </p>
                <button
                  type="button"
                  onClick={onCopyUid}
                  className={`rp-btn rp-btn-sm w-full ${
                    copiedUid ? 'rp-btn-primary' : 'rp-btn-secondary'
                  }`}
                >
                  <span
                    key={copiedUid ? 'uid-copied' : 'uid-copy'}
                    className="rp-icon-swap"
                  >
                    <TravelIcon
                      name={copiedUid ? 'check' : 'copy'}
                      className="w-3.5 h-3.5"
                      strokeWidth={copiedUid ? 2.5 : 2.1}
                    />
                  </span>
                  <span>{copiedUid ? 'Eigene UUID kopiert' : 'Meine User-UUID kopieren'}</span>
                </button>
              </div>

              {onToggleTheme && (
                <div className="p-3.5 rounded-[16px] rp-card-inset flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold rp-text-1">Darstellung</p>
                    <p className="text-[11px] rp-text-3">
                      {theme === 'dark' ? 'Dunkelmodus aktiv' : 'Hellmodus aktiv'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="rp-btn rp-btn-secondary rp-btn-sm shrink-0"
                  >
                    <span key={theme} className="rp-icon-swap">
                      <TravelIcon
                        name={theme === 'dark' ? 'sun' : 'moon'}
                        className="w-3.5 h-3.5"
                        strokeWidth={2.1}
                      />
                    </span>
                    <span>{theme === 'dark' ? 'Hell' : 'Dunkel'}</span>
                  </button>
                </div>
              )}

              {isOwnerRole && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRolesModal();
                  }}
                  className="rp-btn rp-btn-highlight rp-btn-md w-full"
                >
                  <TravelIcon name="shield" className="w-4 h-4" strokeWidth={2.1} />
                  <span>Rollenverwaltung (Owner)</span>
                </button>
              )}

              <div className="space-y-2 pt-3 border-t rp-border">
                {onExitTravel && (
                  <button
                    type="button"
                    onClick={onExitTravel}
                    className="rp-btn rp-btn-secondary rp-btn-md w-full"
                  >
                    <TravelIcon name="arrowLeft" className="w-4 h-4" strokeWidth={2.2} />
                    <span>Zurück zu SONAR RADAR</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onSignOut}
                  className="rp-btn rp-btn-danger rp-btn-md w-full"
                >
                  <TravelIcon name="logout" className="w-4 h-4" strokeWidth={2.1} />
                  <span>Abmelden</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
