// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1e/8.1i: Technik- & Verwaltungs-Menü
// Datei: src/travel/TravelSettingsDrawer.jsx
// Zweck: Lagert alle technischen und administrativen Funktionen sauber von der
//        Startseite aus (Reisen-Wechsel, Google-Drive-Ordner & Auto-Cron,
//        JSON-Import, Reiselink für Alexander inkl. Widerruf, Mitreisende,
//        Owner-Rollenverwaltung & Konto/Abmelden) – inkl. Stufe 8.1i
//        UI-/CSS-Design-Feinschliff (100dvh, Surface-Stufen, border-white/10,
//        konzentrische Radien, oklch-Tags/Verläufe & Icon-Blur beim Kopieren)
// =============================================================================

import React, { useState } from 'react';
import { TRIP_STATUS_OPTIONS } from './travelApi';

// Schlanke Inline-Icons mit an Schriftgewicht angepasster Strichstärke (Regel 5)
function IconClose({ className = 'w-4 h-4', strokeWidth = 2.2 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function IconPlus({ className = 'w-3.5 h-3.5', strokeWidth = 2.5 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M12 5v14" />
      <path d="M5 12h14" />
    </svg>
  );
}

function IconCopy({ className = 'w-3.5 h-3.5', strokeWidth = 2.1 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

function IconCheck({ className = 'w-3.5 h-3.5', strokeWidth = 2.5 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

function IconArrowLeft({ className = 'w-3.5 h-3.5', strokeWidth = 2.2 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  );
}

function IconRefresh({ className = 'w-3.5 h-3.5', strokeWidth = 2.2 }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  );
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

export default function TravelSettingsDrawer({
  open,
  onClose,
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
  // Reiselink für Alexander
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
  const [copiedAlexUrl, setCopiedAlexUrl] = useState(false);

  if (!open) return null;

  const hasSelectedDriveSourceOutsideList = Boolean(
    driveSource?.drive_folder_id &&
      !driveFolders.some((f) => f.id === driveSource.drive_folder_id)
  );

  const navItems = [
    { id: 'trips', label: 'Reisen', icon: '🧳' },
    ...(isOwnerRole
      ? [{ id: 'drive', label: 'Drive & Import', icon: '☁️' }]
      : [{ id: 'drive', label: 'Import', icon: '📥' }]),
    { id: 'share', label: 'Teilen', icon: '🔗' },
    { id: 'account', label: 'Konto', icon: '⚙️' },
  ];

  const handleShareWithAlexClick = async () => {
    if (onShareWithAlex) {
      await onShareWithAlex();
    }
    if (alexGuestLink) {
      setCopiedAlexUrl(true);
      setTimeout(() => setCopiedAlexUrl(false), 2200);
    }
  };

  return (
    <div className="fixed inset-0 z-[950] h-[100dvh] w-full max-w-[100vw] bg-black/75 backdrop-blur-sm flex justify-end overflow-hidden">
      {/* Hintergrund-Klick schließt Drawer */}
      <div className="flex-1" onClick={onClose} />

      <aside className="w-full max-w-md h-[100dvh] max-h-[100dvh] sonar-travel-surface-1 border-l border-white/10 flex flex-col overflow-hidden min-w-0">
        {/* DRAWER HEADER (SURFACE LEVEL 0/1 ABGRENZUNG) */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-white/10 flex items-center justify-between gap-3 bg-[#0c111b] shrink-0 min-w-0">
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-white truncate">Menü & Technik</h2>
            <p className="text-[11px] text-gray-400 truncate">
              Reisen, Google Drive, JSON-Import, Teilen & Einstellungen
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Menü schließen"
            className="w-9 h-9 shrink-0 rounded-[10px] sonar-travel-surface-2 hover:bg-[#1d273b] border border-white/10 text-gray-200 flex items-center justify-center transition-colors"
          >
            <IconClose className="w-4 h-4" strokeWidth={2.2} />
          </button>
        </div>

        {/* UNTER-NAVIGATION IM MENÜ (KONZENTRISCH + 44PX TOUCH-HÖHE) */}
        <div className="px-3 sm:px-4 py-2.5 border-b border-white/10 bg-[#090d14]/70 grid grid-cols-4 gap-1.5 shrink-0">
          {navItems.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`min-w-0 min-h-[44px] py-1.5 px-1 rounded-[12px] text-[10px] sm:text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 border transition-colors ${
                section === tab.id
                  ? 'sonar-travel-tag-emerald'
                  : 'sonar-travel-surface-1 border-white/10 text-gray-400 hover:text-gray-100 hover:bg-[#161e2e]'
              }`}
            >
              <span className="text-sm leading-none">{tab.icon}</span>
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
                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-300 truncate">
                  Meine Reisen ({trips.length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCreateTrip();
                  }}
                  className="shrink-0 min-h-[36px] px-3 py-1.5 rounded-[10px] sonar-travel-btn-primary border border-white/15 text-xs font-bold text-white flex items-center gap-1.5 transition-all"
                >
                  <IconPlus className="w-3.5 h-3.5" strokeWidth={2.5} />
                  <span>Neue Reise</span>
                </button>
              </div>

              {selectedTrip && (
                <div className="p-3.5 rounded-[18px] sonar-travel-surface-2 border border-emerald-400/35 space-y-2.5 min-w-0">
                  <p className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">
                    Aktuelle Reise
                  </p>
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-white break-words">
                      {selectedTrip.title}
                    </p>
                    <p className="text-[11px] text-gray-400 mt-0.5 break-words">
                      {selectedTrip.destination ? `📍 ${selectedTrip.destination} • ` : ''}
                      🗓️ {formatDateRange(selectedTrip.start_date, selectedTrip.end_date)}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {canEditSelectedTrip && (
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenEditTrip(selectedTrip);
                        }}
                        className="min-h-[36px] px-3 py-1.5 rounded-[10px] sonar-travel-surface-3 hover:bg-[#25324a] border border-white/10 text-xs font-semibold text-gray-200 transition-colors"
                      >
                        ✏️ Bearbeiten
                      </button>
                    )}
                    {isSelectedTripOwner && (
                      <button
                        type="button"
                        onClick={() => onDeleteTrip(selectedTrip)}
                        className="min-h-[36px] px-3 py-1.5 rounded-[10px] sonar-travel-tag-red border hover:brightness-110 text-xs font-semibold transition-all"
                      >
                        🗑️ Löschen
                      </button>
                    )}
                  </div>
                </div>
              )}

              {tripsLoading ? (
                <p className="text-xs text-gray-400 text-center py-6">Reisen werden geladen...</p>
              ) : trips.length === 0 ? (
                <div className="p-5 rounded-[18px] bg-[#0c111b] border border-dashed border-white/15 text-center text-xs text-gray-400">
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
                            ? 'sonar-travel-surface-2 border-emerald-400/60'
                            : 'bg-[#0c111b] border-white/10 hover:bg-[#161e2e] hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-white leading-snug break-words min-w-0">
                            {trip.title}
                          </p>
                          <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full sonar-travel-surface-3 text-gray-200 border border-white/10">
                            {statusLabel}
                          </span>
                        </div>
                        {trip.destination && (
                          <p className="text-[11px] text-emerald-300 mt-0.5 truncate">
                            📍 {trip.destination}
                          </p>
                        )}
                        <div className="flex items-center justify-between gap-2 text-[11px] text-gray-400 mt-1">
                          <span className="truncate">
                            🗓️ {formatDateRange(trip.start_date, trip.end_date)}
                          </span>
                          {isShared && (
                            <span className="shrink-0 text-cyan-300 font-semibold">👥 Geteilt</span>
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
          {/* 2. GOOGLE DRIVE SYNC & JSON-IMPORT                              */}
          {/* =============================================================== */}
          {section === 'drive' && (
            <div className="space-y-4 min-w-0">
              {/* JSON-IMPORT (KONZENTRIK: AUSSEN 18px / PADDING 14px / INNEN 10px) */}
              <div className="p-3.5 sm:p-4 rounded-[18px] bg-[#0c111b] border border-white/10 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                  📥 JSON-Import
                </h3>
                <p className="text-[11px] text-gray-400 leading-relaxed">
                  Importiere ein fertiges Reise-JSON in eine neue Reise oder ergänze damit die aktuell gewählte Reise.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenImportModal();
                  }}
                  className="w-full min-h-[38px] py-2 px-3 rounded-[10px] sonar-travel-btn-cyan border border-white/15 text-xs font-bold text-white transition-all"
                >
                  JSON-Import öffnen
                </button>
              </div>

              {/* GOOGLE DRIVE ORDNER & AUTO-CRON (EXKLUSIV OWNER) */}
              {isOwnerRole && (
                <div className="p-3.5 sm:p-4 rounded-[18px] bg-[#0c111b] border border-emerald-400/30 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                        ☁️ Google-Drive-Ordner & Auto-Cron
                      </h3>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        {driveFolderMode === 'all'
                          ? `Alle Ordner geladen (${driveFolders.length}).`
                          : `Reise-Filter aktiv (${driveFolders.length} Ordner).`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onLoadDriveFolders('travel')}
                      disabled={driveFoldersLoading || driveSyncing}
                      className={`flex-1 min-h-[36px] py-1.5 px-2.5 rounded-[10px] border text-[11px] font-semibold transition-all ${
                        driveFolderMode === 'travel'
                          ? 'sonar-travel-tag-emerald'
                          : 'sonar-travel-surface-2 border-white/10 text-gray-300 hover:bg-[#1d273b]'
                      }`}
                    >
                      {driveFoldersLoading && driveFolderMode === 'travel' ? 'Lädt...' : 'Reise-Ordner'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onLoadDriveFolders('all')}
                      disabled={driveFoldersLoading || driveSyncing}
                      className={`flex-1 min-h-[36px] py-1.5 px-2.5 rounded-[10px] border text-[11px] font-semibold transition-all ${
                        driveFolderMode === 'all'
                          ? 'sonar-travel-tag-cyan'
                          : 'sonar-travel-surface-2 border-white/10 text-gray-300 hover:bg-[#1d273b]'
                      }`}
                    >
                      {driveFoldersLoading && driveFolderMode === 'all'
                        ? 'Lädt alle...'
                        : 'Alle Ordner laden'}
                    </button>
                  </div>

                  {!selectedTrip ? (
                    <p className="text-[11px] text-amber-300">
                      Bitte zuerst eine Reise auswählen oder anlegen.
                    </p>
                  ) : (
                    <>
                      <select
                        value={selectedDriveFolderId}
                        onChange={(e) => onChangeDriveFolderId(e.target.value)}
                        className="w-full px-3 py-2 rounded-[10px] sonar-travel-surface-2 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-400/60"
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

                      <label className="flex items-center gap-2 text-[11px] text-gray-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={driveAutoSyncEnabled}
                          onChange={(e) => onChangeDriveAutoSync(e.target.checked)}
                          className="rounded border-white/20 bg-[#101622] text-emerald-500 focus:ring-emerald-500"
                        />
                        <span>Automatischen Cron-Sync (stündlich) aktiv lassen</span>
                      </label>

                      <button
                        type="button"
                        onClick={onSyncDriveNow}
                        disabled={driveSyncing || !selectedDriveFolderId}
                        className="w-full min-h-[40px] py-2 px-3 rounded-[10px] sonar-travel-btn-primary border border-white/15 disabled:opacity-50 text-xs font-extrabold text-white flex items-center justify-center gap-2 transition-all"
                      >
                        <span
                          key={driveSyncing ? 'drive-syncing' : 'drive-idle'}
                          className={`sonar-icon-swap sonar-icon-swap-enter ${
                            driveSyncing ? 'animate-spin' : ''
                          }`}
                        >
                          <IconRefresh className="w-3.5 h-3.5" strokeWidth={2.3} />
                        </span>
                        <span>{driveSyncing ? 'Synchronisiere...' : 'Jetzt synchronisieren'}</span>
                      </button>

                      {driveSource && (
                        <div className="p-2.5 rounded-[10px] sonar-travel-surface-1 border border-white/10 text-[11px] text-gray-400 space-y-0.5">
                          <p className="break-words">
                            Quelle: <strong className="text-gray-200">{driveSource.drive_folder_name}</strong>
                          </p>
                          <p>
                            Status:{' '}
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
                              ? ` • ${formatDateTime(driveSource.last_synced_at)}`
                              : ''}
                          </p>
                        </div>
                      )}

                      {driveSource?.last_sync_error && (
                        <div className="p-2.5 rounded-[10px] sonar-travel-tag-red border text-[11px] break-words">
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
          {/* 3. TEILEN (ALEXANDER-LINK & MITREISENDE)                        */}
          {/* =============================================================== */}
          {section === 'share' && (
            <div className="space-y-4 min-w-0">
              {!selectedTrip ? (
                <div className="p-5 rounded-[18px] bg-[#0c111b] border border-dashed border-white/15 text-center text-xs text-gray-400">
                  Wähle zuerst eine Reise aus, um sie zu teilen.
                </div>
              ) : (
                <>
                  {/* REISELINK FÜR ALEXANDER (OHNE LOGIN, NUR LESEN) */}
                  {(isSelectedTripOwner || isOwnerRole) && (
                    <div className="p-3.5 sm:p-4 rounded-[18px] bg-[#0c111b] border border-cyan-400/30 space-y-3">
                      <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                          🔗 Direkt-Reiselink für Alexander
                        </h3>
                        <p className="text-[11px] text-gray-400 mt-0.5">
                          Login-frei, Nur-Lesen (inkl. Karte & Buchungsnummern) und jederzeit widerrufbar.
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={handleShareWithAlexClick}
                        disabled={alexLinkBusy}
                        className={`w-full min-h-[40px] py-2 px-3 rounded-[10px] border border-white/15 disabled:opacity-50 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 transition-all ${
                          copiedAlexUrl ? 'sonar-travel-btn-primary' : 'sonar-travel-btn-cyan'
                        }`}
                      >
                        <span
                          key={copiedAlexUrl ? 'alex-copied' : 'alex-copy'}
                          className="sonar-icon-swap sonar-icon-swap-enter"
                        >
                          {copiedAlexUrl ? (
                            <IconCheck className="w-3.5 h-3.5" strokeWidth={2.5} />
                          ) : (
                            <IconCopy className="w-3.5 h-3.5" strokeWidth={2.1} />
                          )}
                        </span>
                        <span>
                          {alexLinkBusy
                            ? 'Erstelle Link...'
                            : copiedAlexUrl
                            ? 'Reiselink für Alex kopiert'
                            : alexGuestLink
                            ? 'Reiselink für Alex kopieren'
                            : 'Reiselink mit Alex teilen'}
                        </span>
                      </button>

                      {alexGuestLink ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            readOnly
                            value={alexShareUrl}
                            onFocus={(e) => e.target.select()}
                            className="w-full px-3 py-2 rounded-[10px] sonar-travel-surface-2 border border-white/10 text-[11px] font-mono text-cyan-200 focus:outline-none focus:border-cyan-400/60"
                          />
                          <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap">
                            <span className="text-gray-400">
                              Status: <strong className="text-emerald-300">Aktiv</strong>
                              {alexGuestLink.last_accessed_at
                                ? ` • ${formatDateTime(alexGuestLink.last_accessed_at)}`
                                : ''}
                            </span>
                            <button
                              type="button"
                              onClick={onRevokeAlexLink}
                              disabled={alexLinkBusy}
                              className="px-2.5 py-1 rounded-[8px] sonar-travel-tag-red border hover:brightness-110 text-[11px] font-semibold transition-all"
                            >
                              Widerrufen
                            </button>
                          </div>
                        </div>
                      ) : (
                        <p className="text-[11px] text-gray-500">
                          Noch kein Direkt-Link aktiv.
                        </p>
                      )}
                    </div>
                  )}

                  {/* MITREISENDE MIT EIGENEM ACCOUNT (UUID) */}
                  <div className="p-3.5 sm:p-4 rounded-[18px] bg-[#0c111b] border border-white/10 space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-gray-300">
                      👥 Mitreisende mit Account ({shares.length})
                    </h3>

                    {isSelectedTripOwner && (
                      <form onSubmit={onAddShare} className="space-y-2">
                        <input
                          type="text"
                          value={shareUserId}
                          onChange={(e) => onChangeShareUserId(e.target.value)}
                          placeholder="User-UUID des Mitreisenden"
                          className="w-full px-3 py-2 rounded-[10px] sonar-travel-surface-2 border border-white/10 text-xs text-white font-mono placeholder:text-gray-500 focus:outline-none focus:border-cyan-400/60"
                          required
                        />
                        <div className="flex gap-2">
                          <select
                            value={sharePermission}
                            onChange={(e) => onChangeSharePermission(e.target.value)}
                            className="flex-1 min-w-0 px-3 py-2 rounded-[10px] sonar-travel-surface-2 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-400/60"
                          >
                            <option value="read">Nur Lesen</option>
                            <option value="edit">Bearbeiten</option>
                          </select>
                          <button
                            type="submit"
                            disabled={shareSaving}
                            className="shrink-0 min-h-[36px] px-3.5 py-2 rounded-[10px] sonar-travel-surface-3 hover:bg-[#25324a] border border-white/15 text-xs font-bold text-white transition-colors"
                          >
                            {shareSaving ? '...' : '+ Freigeben'}
                          </button>
                        </div>
                      </form>
                    )}

                    {sharesLoading ? (
                      <p className="text-xs text-gray-400">Lädt...</p>
                    ) : shares.length === 0 ? (
                      <p className="text-[11px] text-gray-500">
                        Keine weiteren Account-Freigaben aktiv.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {shares.map((share) => (
                          <div
                            key={share.id}
                            className="p-3 rounded-[12px] sonar-travel-surface-1 border border-white/10 space-y-2"
                          >
                            <p className="text-[11px] font-mono text-gray-200 break-all">
                              {share.shared_with_user_id === userId
                                ? 'Du (Mitreisender)'
                                : share.shared_with_user_id}
                            </p>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] text-cyan-300 font-semibold">
                                {share.permission === 'edit' ? 'Bearbeiten' : 'Nur Lesen'}
                              </span>
                              <div className="flex gap-1.5">
                                {isSelectedTripOwner && (
                                  <button
                                    type="button"
                                    onClick={() => onToggleSharePermission(share)}
                                    className="px-2.5 py-1 rounded-[8px] sonar-travel-surface-3 hover:bg-[#25324a] border border-white/10 text-[10px] font-semibold text-gray-200 transition-colors"
                                  >
                                    Ändern
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onRemoveShare(share)}
                                  className="px-2.5 py-1 rounded-[8px] sonar-travel-tag-red border hover:brightness-110 text-[10px] font-semibold transition-all"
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
          {/* 4. KONTO, ROLLEN & NAVIGATION                                   */}
          {/* =============================================================== */}
          {section === 'account' && (
            <div className="space-y-4 min-w-0">
              <div className="p-3.5 sm:p-4 rounded-[18px] bg-[#0c111b] border border-white/10 space-y-2.5">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-xs font-bold text-white truncate">
                    {session?.user?.email}
                  </span>
                  <span
                    className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${roleMeta.badgeClass}`}
                  >
                    {roleMeta.label}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400">
                  Reise-Kontingent:{' '}
                  <strong className="text-gray-200">
                    {ownActiveTripCount} / {roleRow?.max_trips === null ? '∞' : roleRow?.max_trips}
                  </strong>
                </p>
                <button
                  type="button"
                  onClick={onCopyUid}
                  className={`w-full min-h-[38px] py-2 px-3 rounded-[10px] border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                    copiedUid
                      ? 'sonar-travel-tag-emerald'
                      : 'sonar-travel-surface-2 hover:bg-[#1d273b] border-white/10 text-cyan-300'
                  }`}
                >
                  <span
                    key={copiedUid ? 'uid-copied' : 'uid-copy'}
                    className="sonar-icon-swap sonar-icon-swap-enter"
                  >
                    {copiedUid ? (
                      <IconCheck className="w-3.5 h-3.5" strokeWidth={2.5} />
                    ) : (
                      <IconCopy className="w-3.5 h-3.5" strokeWidth={2.1} />
                    )}
                  </span>
                  <span>{copiedUid ? 'Eigene UUID kopiert' : 'Meine User-UUID kopieren'}</span>
                </button>
              </div>

              {isOwnerRole && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRolesModal();
                  }}
                  className="w-full min-h-[40px] py-2.5 px-4 rounded-[12px] sonar-travel-tag-amber border hover:brightness-110 text-xs font-bold transition-all"
                >
                  🛡️ Rollenverwaltung (Owner)
                </button>
              )}

              <div className="space-y-2 pt-3 border-t border-white/10">
                {onExitTravel && (
                  <button
                    type="button"
                    onClick={onExitTravel}
                    className="w-full min-h-[40px] py-2.5 px-4 rounded-[12px] sonar-travel-surface-2 hover:bg-[#1d273b] border border-white/10 text-xs font-bold text-gray-200 flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <IconArrowLeft className="w-3.5 h-3.5" strokeWidth={2.2} />
                    <span>Zurück zu SONAR RADAR</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full min-h-[40px] py-2.5 px-4 rounded-[12px] sonar-travel-tag-red border hover:brightness-110 text-xs font-bold transition-all"
                >
                  Abmelden
                </button>
              </div>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
