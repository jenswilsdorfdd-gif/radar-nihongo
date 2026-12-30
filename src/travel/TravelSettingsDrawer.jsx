// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1e: Technik- & Verwaltungs-Menü
// Datei: src/travel/TravelSettingsDrawer.jsx
// Zweck: Lagert alle technischen und administrativen Funktionen sauber von der
//        Startseite aus (Reisen-Wechsel, Google-Drive-Ordner & Auto-Cron,
//        JSON-Import, Reiselink für Alexander inkl. Widerruf, Mitreisende,
//        Owner-Rollenverwaltung & Konto/Abmelden)
// =============================================================================

import React, { useState } from 'react';
import { TRIP_STATUS_OPTIONS } from './travelApi';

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

  if (!open) return null;

  const hasSelectedDriveSourceOutsideList = Boolean(
    driveSource?.drive_folder_id &&
      !driveFolders.some((f) => f.id === driveSource.drive_folder_id)
  );

  const navItems = [
    { id: 'trips', label: 'Reisen', icon: '🧳' },
    ...(isOwnerRole ? [{ id: 'drive', label: 'Drive & Import', icon: '☁️' }] : [{ id: 'drive', label: 'Import', icon: '📥' }]),
    { id: 'share', label: 'Teilen', icon: '🔗' },
    { id: 'account', label: 'Konto', icon: '⚙️' },
  ];

  return (
    <div className="fixed inset-0 z-[950] bg-black/75 backdrop-blur-sm flex justify-end">
      {/* Hintergrund-Klick schließt Drawer */}
      <div className="flex-1" onClick={onClose} />

      <aside className="w-full max-w-md h-full bg-gray-900 border-l border-gray-800 shadow-2xl flex flex-col overflow-hidden">
        {/* DRAWER HEADER */}
        <div className="px-5 py-4 border-b border-gray-800 flex items-center justify-between gap-3 bg-gray-950/80 shrink-0">
          <div>
            <h2 className="text-base font-extrabold text-white">Menü & Technik</h2>
            <p className="text-[11px] text-gray-400">
              Reisen, Google Drive, JSON-Import, Teilen & Einstellungen
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Menü schließen"
            className="w-9 h-9 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-200 text-sm font-bold flex items-center justify-center"
          >
            ✕
          </button>
        </div>

        {/* UNTER-NAVIGATION IM MENÜ */}
        <div className="px-4 py-2.5 border-b border-gray-800 bg-gray-950/50 grid grid-cols-4 gap-1.5 shrink-0">
          {navItems.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`py-2 px-1.5 rounded-xl text-[11px] font-bold flex flex-col items-center gap-0.5 border transition-colors ${
                section === tab.id
                  ? 'bg-emerald-600/20 border-emerald-500/50 text-emerald-200'
                  : 'bg-gray-900 border-gray-800 text-gray-400 hover:text-gray-200'
              }`}
            >
              <span className="text-sm">{tab.icon}</span>
              <span className="truncate max-w-full">{tab.label}</span>
            </button>
          ))}
        </div>

        {/* SCROLLBARER INHALT */}
        <div className="p-4 overflow-y-auto space-y-5 flex-1">
          {/* =============================================================== */}
          {/* 1. REISEN VERWALTEN & WECHSELN                                  */}
          {/* =============================================================== */}
          {section === 'trips' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-gray-300">
                  Meine Reisen ({trips.length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenCreateTrip();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow"
                >
                  + Neue Reise
                </button>
              </div>

              {selectedTrip && (
                <div className="p-3.5 rounded-2xl bg-gray-950 border border-emerald-500/30 space-y-2.5">
                  <p className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">
                    Aktuelle Reise
                  </p>
                  <div>
                    <p className="text-sm font-extrabold text-white">{selectedTrip.title}</p>
                    <p className="text-[11px] text-gray-400 mt-0.5">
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
                        className="px-3 py-1.5 rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-xs font-semibold text-gray-200"
                      >
                        ✏️ Bearbeiten
                      </button>
                    )}
                    {isSelectedTripOwner && (
                      <button
                        type="button"
                        onClick={() => onDeleteTrip(selectedTrip)}
                        className="px-3 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-xs font-semibold text-red-300"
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
                <div className="p-5 rounded-2xl bg-gray-950 border border-dashed border-gray-800 text-center text-xs text-gray-400">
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
                        className={`w-full text-left p-3.5 rounded-2xl border transition-all ${
                          isSelected
                            ? 'bg-emerald-950/35 border-emerald-500/70'
                            : 'bg-gray-950/70 border-gray-800 hover:border-gray-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs sm:text-sm font-bold text-white leading-snug">
                            {trip.title}
                          </p>
                          <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-gray-800 text-gray-300 border border-gray-700">
                            {statusLabel}
                          </span>
                        </div>
                        {trip.destination && (
                          <p className="text-[11px] text-emerald-300 mt-0.5">📍 {trip.destination}</p>
                        )}
                        <div className="flex items-center justify-between text-[11px] text-gray-400 mt-1">
                          <span>🗓️ {formatDateRange(trip.start_date, trip.end_date)}</span>
                          {isShared && <span className="text-cyan-300 font-semibold">👥 Geteilt</span>}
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
            <div className="space-y-4">
              {/* JSON-IMPORT */}
              <div className="p-4 rounded-2xl bg-gray-950 border border-gray-800 space-y-2.5">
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
                  className="w-full py-2 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-xs font-bold text-white shadow"
                >
                  JSON-Import öffnen
                </button>
              </div>

              {/* GOOGLE DRIVE ORDNER & AUTO-CRON (EXKLUSIV OWNER) */}
              {isOwnerRole && (
                <div className="p-4 rounded-2xl bg-gray-950 border border-emerald-500/30 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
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
                      className={`flex-1 py-1.5 px-2.5 rounded-xl border text-[11px] font-semibold ${
                        driveFolderMode === 'travel'
                          ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                          : 'bg-gray-900 border-gray-700 text-gray-300 hover:bg-gray-800'
                      }`}
                    >
                      {driveFoldersLoading && driveFolderMode === 'travel' ? 'Lädt...' : 'Reise-Ordner'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onLoadDriveFolders('all')}
                      disabled={driveFoldersLoading || driveSyncing}
                      className={`flex-1 py-1.5 px-2.5 rounded-xl border text-[11px] font-semibold ${
                        driveFolderMode === 'all'
                          ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                          : 'bg-gray-900 border-gray-700 text-gray-300 hover:bg-gray-800'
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

                      <label className="flex items-center gap-2 text-[11px] text-gray-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={driveAutoSyncEnabled}
                          onChange={(e) => onChangeDriveAutoSync(e.target.checked)}
                          className="rounded border-gray-600 bg-gray-900 text-emerald-500 focus:ring-emerald-500"
                        />
                        <span>Automatischen Cron-Sync (stündlich) aktiv lassen</span>
                      </label>

                      <button
                        type="button"
                        onClick={onSyncDriveNow}
                        disabled={driveSyncing || !selectedDriveFolderId}
                        className="w-full py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-extrabold text-white shadow"
                      >
                        {driveSyncing ? 'Synchronisiere...' : 'Jetzt synchronisieren'}
                      </button>

                      {driveSource && (
                        <div className="p-2.5 rounded-xl bg-gray-900 border border-gray-800 text-[11px] text-gray-400 space-y-0.5">
                          <p>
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
                        <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/30 text-[11px] text-red-200">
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
            <div className="space-y-4">
              {!selectedTrip ? (
                <div className="p-5 rounded-2xl bg-gray-950 border border-dashed border-gray-800 text-center text-xs text-gray-400">
                  Wähle zuerst eine Reise aus, um sie zu teilen.
                </div>
              ) : (
                <>
                  {/* REISELINK FÜR ALEXANDER (OHNE LOGIN, NUR LESEN) */}
                  {(isSelectedTripOwner || isOwnerRole) && (
                    <div className="p-4 rounded-2xl bg-gray-950 border border-cyan-500/30 space-y-3">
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
                        onClick={onShareWithAlex}
                        disabled={alexLinkBusy}
                        className="w-full py-2.5 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-xs font-extrabold text-white shadow"
                      >
                        {alexLinkBusy
                          ? 'Erstelle Link...'
                          : alexGuestLink
                          ? '🔗 Reiselink für Alex kopieren'
                          : '🔗 Reiselink mit Alex teilen'}
                      </button>

                      {alexGuestLink ? (
                        <div className="space-y-2">
                          <input
                            type="text"
                            readOnly
                            value={alexShareUrl}
                            onFocus={(e) => e.target.select()}
                            className="w-full px-3 py-2 rounded-xl bg-gray-900 border border-gray-700 text-[11px] font-mono text-cyan-200"
                          />
                          <div className="flex items-center justify-between gap-2 text-[11px]">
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
                              className="px-2.5 py-1 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-[11px] font-semibold text-red-300"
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
                  <div className="p-4 rounded-2xl bg-gray-950 border border-gray-800 space-y-3">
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
                          className="w-full px-3 py-2 rounded-xl bg-gray-900 border border-gray-700 text-xs text-white font-mono focus:outline-none focus:border-cyan-500"
                          required
                        />
                        <div className="flex gap-2">
                          <select
                            value={sharePermission}
                            onChange={(e) => onChangeSharePermission(e.target.value)}
                            className="flex-1 px-3 py-2 rounded-xl bg-gray-900 border border-gray-700 text-xs text-white"
                          >
                            <option value="read">Nur Lesen</option>
                            <option value="edit">Bearbeiten</option>
                          </select>
                          <button
                            type="submit"
                            disabled={shareSaving}
                            className="px-4 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-xs font-bold text-white"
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
                            className="p-3 rounded-xl bg-gray-900 border border-gray-800 space-y-2"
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
                                    className="px-2 py-1 rounded-lg bg-gray-800 text-[10px] font-semibold text-gray-200"
                                  >
                                    Ändern
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onRemoveShare(share)}
                                  className="px-2 py-1 rounded-lg bg-red-500/15 text-[10px] font-semibold text-red-300"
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
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-gray-950 border border-gray-800 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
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
                  className="w-full py-2 px-3 rounded-xl bg-gray-900 hover:bg-gray-800 border border-gray-700 text-xs font-semibold text-cyan-300"
                >
                  {copiedUid ? 'Eigene UUID kopiert ✓' : 'Meine User-UUID kopieren'}
                </button>
              </div>

              {isOwnerRole && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenRolesModal();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-bold text-amber-300"
                >
                  🛡️ Rollenverwaltung (Owner)
                </button>
              )}

              <div className="space-y-2 pt-2 border-t border-gray-800">
                {onExitTravel && (
                  <button
                    type="button"
                    onClick={onExitTravel}
                    className="w-full py-2.5 px-4 rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-xs font-bold text-gray-200"
                  >
                    ← Zurück zu SONAR RADAR
                  </button>
                )}

                <button
                  type="button"
                  onClick={onSignOut}
                  className="w-full py-2.5 px-4 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-xs font-bold text-red-300"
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
