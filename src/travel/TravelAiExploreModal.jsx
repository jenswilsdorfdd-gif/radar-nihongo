// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1e/8.1i: KI-Ziel- & Anreise-Entdecker
// Datei: src/travel/TravelAiExploreModal.jsx
// Zweck: Erkundet bestehende oder neue Zwischenziele (per Ortsname oder Tipp
//        auf die Karte): Kurzbeschreibung, 3–5 Highlights, Zug/Flug/Fähre-
//        Vergleich mit deterministischen Buchungs-Links sowie 1-Klick-Übernahme
//        als geplantes Zwischenziel inkl. Koordinaten & Highlights – inkl.
//        Stufe 8.1i UI-/CSS-Design-Feinschliff (92dvh/100dvh, Surface-Stufen,
//        konzentrische Ecken, border-white/10 & oklch-Verläufe/Tags)
// =============================================================================

import React, { useEffect, useMemo, useState } from 'react';
import { exploreTravelDestination } from './travelApi';

const EXPLORE_MODAL_STYLES = `
  .sonar-travel-explore-header {
    background: linear-gradient(90deg, #161e2e 55%, rgba(8, 145, 178, 0.18));
    background: linear-gradient(90deg in oklch, oklch(0.24 0.03 255), oklch(0.46 0.10 212 / 0.28));
  }
  .sonar-travel-explore-hero {
    background: linear-gradient(135deg, rgba(6, 78, 59, 0.32), #0c111b 70%);
    background: linear-gradient(135deg in oklch, oklch(0.42 0.11 162 / 0.30), oklch(0.18 0.02 255) 72%);
  }
`;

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

function IconExternalLink({ className = 'w-3 h-3', strokeWidth = 2.2 }) {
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
      <path d="M7 17 17 7" />
      <path d="M7 7h10v10" />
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

function IconSearchSpark({ className = 'w-3.5 h-3.5', strokeWidth = 2.2 }) {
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
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </svg>
  );
}

function IconRefresh({ className = 'w-3.5 h-3.5', strokeWidth = 2.3 }) {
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

const MODE_META = {
  train: { label: 'Zug / Bahn', icon: '🚆' },
  flight: { label: 'Flug', icon: '✈️' },
  ferry: { label: 'Fähre', icon: '⛴️' },
  car_rental: { label: 'Mietwagen / Straße', icon: '🚗' },
};

const SAVE_CATEGORY_OPTIONS = [
  { value: 'activity', label: '📍 Zwischenziel / Etappe' },
  { value: 'hotel', label: '🏨 Unterkunft / Stopp' },
  { value: 'train', label: '🚆 Zug-Etappe' },
  { value: 'flight', label: '✈️ Flug-Etappe' },
  { value: 'ferry', label: '⛴️ Fähr-Etappe' },
];

export default function TravelAiExploreModal({
  open,
  onClose,
  trip,
  items = [],
  initialContext = null,
  canEdit = false,
  onSaveAsItem,
  onAttachInsightsToItem,
}) {
  const defaultOrigin = useMemo(() => {
    if (initialContext?.origin) return initialContext.origin;
    const active = (items || []).filter((it) => it.booking_status !== 'cancelled');
    for (let i = active.length - 1; i >= 0; i -= 1) {
      const loc = active[i]?.location_to || active[i]?.geo_label;
      if (loc) return loc;
    }
    return '';
  }, [items, initialContext]);

  const [destinationInput, setDestinationInput] = useState('');
  const [originInput, setOriginInput] = useState('');
  const [dateInput, setDateInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState(null);
  const [saveCategory, setSaveCategory] = useState('activity');
  const [saving, setSaving] = useState(false);

  const runExplore = async ({
    destination = '',
    origin = '',
    travel_date = '',
    lat = null,
    lng = null,
  }) => {
    setLoading(true);
    setErrorMsg('');
    try {
      const data = await exploreTravelDestination({
        destination,
        origin,
        travel_date,
        trip_destination: trip?.destination || '',
        lat,
        lng,
      });
      setResult(data);
      if (data?.insights?.place_name) {
        setDestinationInput(data.insights.place_name);
      }
    } catch (err) {
      setErrorMsg(err?.message || 'Ziel konnte nicht analysiert werden.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setErrorMsg('');
    setResult(null);
    setSaveCategory('activity');

    const initDest = initialContext?.destination || '';
    const initOrig = initialContext?.origin || defaultOrigin || '';
    const initDate = trip?.start_date || '';
    setDestinationInput(initDest);
    setOriginInput(initOrig);
    setDateInput(initDate);

    const hasCoords =
      initialContext?.lat !== null &&
      initialContext?.lat !== undefined &&
      initialContext?.lng !== null &&
      initialContext?.lng !== undefined;

    if (initDest || hasCoords) {
      runExplore({
        destination: initDest,
        origin: initOrig,
        travel_date: initDate,
        lat: hasCoords ? initialContext.lat : null,
        lng: hasCoords ? initialContext.lng : null,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialContext]);

  if (!open) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!destinationInput.trim()) {
      setErrorMsg('Bitte gib ein Ziel oder einen Ort ein.');
      return;
    }
    runExplore({
      destination: destinationInput.trim(),
      origin: originInput.trim(),
      travel_date: dateInput.trim(),
    });
  };

  const handleSaveNewStop = async () => {
    if (!result?.insights || !onSaveAsItem || !trip?.id) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const ins = result.insights;
      const place = ins.place_name || destinationInput.trim();
      const startsAt = dateInput ? `${dateInput}T09:00` : '';
      const titlePrefix =
        saveCategory === 'train'
          ? `Zug nach ${place}`
          : saveCategory === 'flight'
          ? `Flug nach ${place}`
          : saveCategory === 'ferry'
          ? `Fähre nach ${place}`
          : saveCategory === 'hotel'
          ? `Unterkunft in ${place}`
          : `Zwischenziel: ${place}`;

      await onSaveAsItem({
        trip_id: trip.id,
        category: saveCategory,
        title: titlePrefix,
        location_from: originInput.trim() || null,
        location_to: place,
        starts_at: startsAt || null,
        booking_status: 'planned',
        cost_currency: trip.currency || 'EUR',
        notes: ins.short_description || null,
        lat: result.lat ?? null,
        lng: result.lng ?? null,
        geo_label: result.geo_label || place,
        ai_insights: ins,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err?.message || 'Zwischenziel konnte nicht gespeichert werden.');
    } finally {
      setSaving(false);
    }
  };

  const handleAttachToExisting = async () => {
    if (!initialContext?.itemToAttach?.id || !result?.insights || !onAttachInsightsToItem) {
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      await onAttachInsightsToItem(initialContext.itemToAttach.id, {
        ai_insights: result.insights,
        lat: initialContext.itemToAttach.lat ?? result.lat ?? null,
        lng: initialContext.itemToAttach.lng ?? result.lng ?? null,
        geo_label: initialContext.itemToAttach.geo_label || result.geo_label || null,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err?.message || 'Highlights konnten nicht gespeichert werden.');
    } finally {
      setSaving(false);
    }
  };

  const insights = result?.insights || null;

  return (
    <div className="fixed inset-0 z-[1000] h-[100dvh] w-full max-w-[100vw] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden">
      <style>{EXPLORE_MODAL_STYLES}</style>

      <div className="w-full sm:max-w-2xl max-h-[92dvh] sonar-travel-surface-2 border-t sm:border border-white/15 rounded-t-[24px] sm:rounded-[24px] flex flex-col overflow-hidden min-w-0">
        {/* HEADER (OKLCH-VERLAUF + KONZENTRISCHER CLOSE-BUTTON) */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0 sonar-travel-explore-header min-w-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-white flex items-center gap-1.5 min-w-0">
              <span className="shrink-0">✨</span>
              <span className="truncate">Ziel, Anreise & Highlights erkunden</span>
            </h3>
            <p className="text-[11px] text-gray-400 truncate">
              Prüft Zug, Flug & Fähre mit Direktlinks zum Buchen plus Tipps vor Ort.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Ziel-Entdecker schließen"
            className="w-9 h-9 shrink-0 rounded-[10px] sonar-travel-surface-3 hover:bg-[#25324a] border border-white/10 text-gray-200 flex items-center justify-center transition-colors"
          >
            <IconClose className="w-4 h-4" strokeWidth={2.2} />
          </button>
        </div>

        {/* BODY (SAFE-AREA UNTEN FÜR MOBILE BOTTOM-SHEET) */}
        <div className="p-3.5 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto overflow-x-hidden space-y-4 flex-1 min-w-0">
          {/* SUCHFORMULAR (KONZENTRIK: AUSSEN 18px / PADDING 14px / INNEN 10px) */}
          <form
            onSubmit={handleSubmit}
            className="p-3.5 rounded-[18px] bg-[#0c111b] border border-white/10 space-y-3 min-w-0"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                  Zielort / Zwischenziel *
                </label>
                <input
                  type="text"
                  value={destinationInput}
                  onChange={(e) => setDestinationInput(e.target.value)}
                  placeholder="z. B. Kyoto, Miyajima, Kanazawa..."
                  className="w-full px-3 py-2 rounded-[10px] sonar-travel-surface-2 border border-white/10 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-cyan-400/60 transition-colors"
                  required
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                  Startpunkt (vorheriges Ziel)
                </label>
                <input
                  type="text"
                  value={originInput}
                  onChange={(e) => setOriginInput(e.target.value)}
                  placeholder="z. B. Tokio"
                  className="w-full px-3 py-2 rounded-[10px] sonar-travel-surface-2 border border-white/10 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-cyan-400/60 transition-colors"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
              <div className="sm:w-44 min-w-0">
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                  Datum (optional)
                </label>
                <input
                  type="date"
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-[10px] sonar-travel-surface-2 border border-white/10 text-xs text-white focus:outline-none focus:border-cyan-400/60 transition-colors"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 min-h-[40px] py-2 px-4 rounded-[10px] sonar-travel-btn-cyan border border-white/15 disabled:opacity-50 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 transition-all"
              >
                <span
                  key={loading ? 'explore-loading' : 'explore-idle'}
                  className={`sonar-icon-swap sonar-icon-swap-enter ${
                    loading ? 'animate-spin' : ''
                  }`}
                >
                  {loading ? (
                    <IconRefresh className="w-3.5 h-3.5" strokeWidth={2.3} />
                  ) : (
                    <IconSearchSpark className="w-3.5 h-3.5" strokeWidth={2.3} />
                  )}
                </span>
                <span>
                  {loading
                    ? 'Analysiere Ziel & Verbindungen...'
                    : 'Verbindungen & Highlights abrufen'}
                </span>
              </button>
            </div>
          </form>

          {errorMsg && (
            <div className="p-3 rounded-[14px] sonar-travel-tag-red border text-xs break-words">
              ⚠️ {errorMsg}
            </div>
          )}

          {loading && (
            <div className="p-8 rounded-[18px] bg-[#0c111b] border border-white/10 text-center space-y-2">
              <div className="text-2xl motion-safe:animate-bounce">🧭</div>
              <p className="text-xs font-semibold text-gray-300">
                Suche Zug-, Flug- & Fähr-Optionen sowie Highlights...
              </p>
            </div>
          )}

          {!loading && insights && (
            <div className="space-y-4 min-w-0">
              {/* KURZBESCHREIBUNG (OKLCH-HERO-VERLAUF) */}
              <div className="p-3.5 sm:p-4 rounded-[18px] sonar-travel-explore-hero border border-emerald-400/30 space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <h4 className="text-base sm:text-lg font-extrabold text-white break-words">
                      {insights.place_name}
                    </h4>
                    <p className="text-xs text-emerald-300 break-words">
                      {[
                        insights.country,
                        insights.best_duration ? `Empfohlen: ${insights.best_duration}` : '',
                      ]
                        .filter(Boolean)
                        .join(' • ')}
                    </p>
                  </div>

                  {Array.isArray(insights.quick_links) && insights.quick_links.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {insights.quick_links.map((lnk, idx) => (
                        <a
                          key={idx}
                          href={lnk.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1 rounded-[8px] sonar-travel-surface-2 hover:bg-[#1d273b] border border-white/10 text-[11px] font-bold text-cyan-300 inline-flex items-center gap-1 transition-colors"
                        >
                          <span>{lnk.label}</span>
                          <IconExternalLink className="w-3 h-3" strokeWidth={2.3} />
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                {insights.short_description && (
                  <p className="text-xs sm:text-sm text-gray-200 leading-relaxed break-words">
                    {insights.short_description}
                  </p>
                )}
              </div>

              {/* ANREISE-VERGLEICH: ZUG, FLUG, FÄHRE + BUCHUNGS-LINKS */}
              <div className="space-y-2 min-w-0">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                  Wie kommt man hin? (Zug, Flug & Fähre)
                </h4>
                <div className="space-y-2.5">
                  {(insights.transport_options || []).map((opt, idx) => {
                    const meta = MODE_META[opt.mode] || { label: opt.mode, icon: '🧭' };
                    return (
                      <div
                        key={`${opt.mode}-${idx}`}
                        className={`p-3.5 rounded-[16px] border space-y-2 min-w-0 ${
                          opt.recommended
                            ? 'sonar-travel-surface-1 border-emerald-400/40'
                            : opt.available
                            ? 'bg-[#0c111b] border-white/10'
                            : 'bg-[#0c111b]/60 border-white/5 opacity-65'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <span className="text-lg shrink-0">{meta.icon}</span>
                            <span className="text-xs sm:text-sm font-bold text-white">
                              {meta.label}
                            </span>
                            {opt.recommended && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full border sonar-travel-tag-emerald">
                                Empfohlen
                              </span>
                            )}
                            {!opt.available && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full sonar-travel-surface-3 border border-white/10 text-gray-400">
                                Nicht üblich
                              </span>
                            )}
                          </div>
                          {opt.estimated_duration && (
                            <span className="text-xs font-bold text-cyan-300 whitespace-nowrap">
                              ⏱ {opt.estimated_duration}
                            </span>
                          )}
                        </div>

                        {opt.summary && (
                          <p className="text-xs text-gray-300 leading-relaxed break-words">
                            {opt.summary}
                          </p>
                        )}
                        {opt.transfer_info && (
                          <p className="text-[11px] text-gray-400 break-words">
                            Hinweis: {opt.transfer_info}
                          </p>
                        )}

                        {opt.available &&
                          Array.isArray(opt.booking_links) &&
                          opt.booking_links.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              {opt.booking_links.map((lnk, bIdx) => (
                                <a
                                  key={bIdx}
                                  href={lnk.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1.5 rounded-[10px] sonar-travel-tag-cyan hover:brightness-110 border text-[11px] font-bold inline-flex items-center gap-1 transition-all"
                                >
                                  <span>{lnk.label}</span>
                                  <IconExternalLink className="w-3 h-3" strokeWidth={2.3} />
                                </a>
                              ))}
                            </div>
                          )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* HIGHLIGHTS ZUM ENTDECKEN */}
              {Array.isArray(insights.highlights) && insights.highlights.length > 0 && (
                <div className="space-y-2 min-w-0">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                    Highlights zum Entdecken
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {insights.highlights.map((hl, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-[16px] bg-[#0c111b] border border-white/10 space-y-1 min-w-0"
                      >
                        <p className="text-xs font-bold text-white break-words">{hl.title}</p>
                        {hl.description && (
                          <p className="text-[11px] text-gray-300 leading-relaxed break-words">
                            {hl.description}
                          </p>
                        )}
                        {hl.tip && (
                          <p className="text-[11px] text-emerald-300/90 pt-0.5 break-words">
                            💡 {hl.tip}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 1-KLICK-ÜBERNAHME IN DIE ROUTE */}
              {canEdit && (
                <div className="p-3.5 sm:p-4 rounded-[18px] bg-[#0c111b] border border-emerald-400/30 space-y-3 min-w-0">
                  <p className="text-xs font-bold text-emerald-300">
                    In deine Reise übernehmen
                  </p>

                  {initialContext?.itemToAttach?.id && onAttachInsightsToItem && (
                    <button
                      type="button"
                      onClick={handleAttachToExisting}
                      disabled={saving}
                      className="w-full min-h-[40px] py-2 px-4 rounded-[10px] sonar-travel-btn-cyan border border-white/15 disabled:opacity-50 text-xs font-extrabold text-white transition-all break-words"
                    >
                      {saving
                        ? 'Speichert...'
                        : `💾 Kurzinfo & Highlights an „${initialContext.itemToAttach.title}“ speichern`}
                    </button>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={saveCategory}
                      onChange={(e) => setSaveCategory(e.target.value)}
                      className="sm:w-56 px-3 py-2 rounded-[10px] sonar-travel-surface-2 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-400/60"
                    >
                      {SAVE_CATEGORY_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleSaveNewStop}
                      disabled={saving}
                      className="flex-1 min-h-[40px] py-2 px-4 rounded-[10px] sonar-travel-btn-primary border border-white/15 disabled:opacity-50 text-xs font-extrabold text-white flex items-center justify-center gap-1.5 transition-all"
                    >
                      <IconPlus className="w-3.5 h-3.5" strokeWidth={2.5} />
                      <span>{saving ? 'Speichert...' : 'Als Zwischenziel in Route merken'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
