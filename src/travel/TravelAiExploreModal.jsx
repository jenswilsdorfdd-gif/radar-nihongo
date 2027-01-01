// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1e/8.1i: KI-Ziel- & Anreise-Entdecker
// Datei: src/travel/TravelAiExploreModal.jsx
// Zweck: Erkundet bestehende oder neue Zwischenziele (per Ortsname oder
//        Station): Kurzbeschreibung, 3–5 Highlights, Zug/Flug/Fähre-Vergleich
//        mit deterministischen Buchungs-Links sowie 1-Klick-Übernahme als
//        geplantes Zwischenziel inkl. Koordinaten & Highlights – vollständig
//        auf TravelUiKit (Hell-/Dunkel-Modus, 4-Farben-System, 4 Button-
//        Varianten, einfarbige Line-SVG-Icons & 92dvh/100dvh)
// =============================================================================

import React, { useEffect, useMemo, useState } from 'react';
import { exploreTravelDestination } from './travelApi';
import { TravelIcon } from './TravelUiKit';

const MODE_META = {
  train: { label: 'Zug / Bahn', icon: 'train' },
  flight: { label: 'Flug', icon: 'flight' },
  ferry: { label: 'Fähre', icon: 'ferry' },
  car_rental: { label: 'Mietwagen / Straße', icon: 'car_rental' },
};

const SAVE_CATEGORY_OPTIONS = [
  { value: 'activity', label: 'Zwischenziel / Etappe' },
  { value: 'hotel', label: 'Unterkunft / Stopp' },
  { value: 'train', label: 'Zug-Etappe' },
  { value: 'flight', label: 'Flug-Etappe' },
  { value: 'ferry', label: 'Fähr-Etappe' },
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
    <div className="fixed inset-0 z-[1000] h-[100dvh] w-full max-w-[100vw] rp-backdrop backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-hidden">
      <div className="w-full sm:max-w-2xl max-h-[92dvh] rp-card border-t sm:border rounded-t-[24px] sm:rounded-[24px] flex flex-col overflow-hidden min-w-0">
        {/* HEADER */}
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 rp-detail-head flex items-center justify-between gap-3 shrink-0 min-w-0">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold rp-text-1 flex items-center gap-2 min-w-0">
              <TravelIcon name="sparkles" className="w-4 h-4 rp-text-brand shrink-0" strokeWidth={2.1} />
              <span className="truncate">Ziel, Anreise & Highlights erkunden</span>
            </h3>
            <p className="text-[11px] rp-text-3 truncate mt-0.5">
              Prüft Zug, Flug & Fähre mit Direktlinks zum Buchen plus Tipps vor Ort.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Ziel-Entdecker schließen"
            className="rp-btn rp-btn-ghost rp-btn-icon shrink-0"
          >
            <TravelIcon name="close" className="w-4 h-4" strokeWidth={2.2} />
          </button>
        </div>

        {/* BODY (SAFE-AREA UNTEN FÜR MOBILE BOTTOM-SHEET) */}
        <div className="p-3.5 sm:p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] overflow-y-auto overflow-x-hidden space-y-4 flex-1 min-w-0">
          {/* SUCHFORMULAR (KONZENTRIK: AUSSEN 18px / PADDING 14px / INNEN 10px) */}
          <form
            onSubmit={handleSubmit}
            className="p-3.5 rounded-[18px] rp-card-inset space-y-3 min-w-0"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="min-w-0">
                <label className="block text-[11px] font-semibold rp-text-2 mb-1">
                  Zielort / Zwischenziel *
                </label>
                <input
                  type="text"
                  value={destinationInput}
                  onChange={(e) => setDestinationInput(e.target.value)}
                  placeholder="z. B. Kyoto, Miyajima, Kanazawa..."
                  className="rp-input"
                  required
                />
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-semibold rp-text-2 mb-1">
                  Startpunkt (vorheriges Ziel)
                </label>
                <input
                  type="text"
                  value={originInput}
                  onChange={(e) => setOriginInput(e.target.value)}
                  placeholder="z. B. Tokio"
                  className="rp-input"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
              <div className="sm:w-44 min-w-0">
                <label className="block text-[11px] font-semibold rp-text-2 mb-1">
                  Datum (optional)
                </label>
                <input
                  type="date"
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  className="rp-input rp-input-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="rp-btn rp-btn-primary rp-btn-md flex-1"
              >
                <span
                  key={loading ? 'explore-loading' : 'explore-idle'}
                  className={`rp-icon-swap ${loading ? 'animate-spin' : ''}`}
                >
                  <TravelIcon
                    name={loading ? 'refresh' : 'search'}
                    className="w-3.5 h-3.5"
                    strokeWidth={2.3}
                  />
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
            <div className="p-3 rounded-[14px] rp-badge-danger border text-xs flex items-start gap-2 break-words">
              <TravelIcon name="alert" className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2.1} />
              <span className="min-w-0 break-words">{errorMsg}</span>
            </div>
          )}

          {loading && (
            <div className="p-8 rounded-[18px] rp-card-inset text-center space-y-2.5">
              <div className="w-10 h-10 mx-auto rounded-[12px] rp-brand-orb flex items-center justify-center motion-safe:animate-pulse">
                <TravelIcon name="compass" className="w-5 h-5" strokeWidth={2} />
              </div>
              <p className="text-xs font-semibold rp-text-2">
                Suche Zug-, Flug- & Fähr-Optionen sowie Highlights...
              </p>
            </div>
          )}

          {!loading && insights && (
            <div className="space-y-4 min-w-0">
              {/* KURZBESCHREIBUNG */}
              <div className="p-3.5 sm:p-4 rounded-[18px] rp-card-inset rp-border-brand space-y-2.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <h4 className="text-base sm:text-lg font-extrabold rp-text-1 break-words">
                      {insights.place_name}
                    </h4>
                    <p className="text-xs rp-text-brand break-words">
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
                          className="rp-btn rp-btn-secondary h-8 px-2.5 text-[11px]"
                        >
                          <span>{lnk.label}</span>
                          <TravelIcon name="externalLink" className="w-3 h-3 rp-text-marker" strokeWidth={2.2} />
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                {insights.short_description && (
                  <p className="text-xs sm:text-sm rp-text-2 leading-relaxed break-words">
                    {insights.short_description}
                  </p>
                )}
              </div>

              {/* ANREISE-VERGLEICH: ZUG, FLUG, FÄHRE + BUCHUNGS-LINKS */}
              <div className="space-y-2 min-w-0">
                <h4 className="text-xs font-bold uppercase tracking-wider rp-text-3">
                  Wie kommt man hin? (Zug, Flug & Fähre)
                </h4>
                <div className="space-y-2.5">
                  {(insights.transport_options || []).map((opt, idx) => {
                    const meta = MODE_META[opt.mode] || { label: opt.mode, icon: 'compass' };
                    return (
                      <div
                        key={`${opt.mode}-${idx}`}
                        className={`p-3.5 rounded-[16px] border space-y-2 min-w-0 ${
                          opt.recommended
                            ? 'rp-card rp-border-brand'
                            : opt.available
                            ? 'rp-card-inset'
                            : 'rp-card-inset opacity-60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <TravelIcon
                              name={meta.icon}
                              className={`w-4 h-4 ${opt.recommended ? 'rp-text-brand' : 'rp-text-2'}`}
                              strokeWidth={2}
                            />
                            <span className="text-xs sm:text-sm font-bold rp-text-1">
                              {meta.label}
                            </span>
                            {opt.recommended && (
                              <span className="rp-badge rp-badge-brand">
                                Empfohlen
                              </span>
                            )}
                            {!opt.available && (
                              <span className="rp-badge rp-badge-neutral">
                                Nicht üblich
                              </span>
                            )}
                          </div>
                          {opt.estimated_duration && (
                            <span className="text-xs font-bold rp-text-marker inline-flex items-center gap-1 whitespace-nowrap">
                              <TravelIcon name="clock" className="w-3.5 h-3.5" strokeWidth={2.1} />
                              <span>{opt.estimated_duration}</span>
                            </span>
                          )}
                        </div>

                        {opt.summary && (
                          <p className="text-xs rp-text-2 leading-relaxed break-words">
                            {opt.summary}
                          </p>
                        )}
                        {opt.transfer_info && (
                          <p className="text-[11px] rp-text-3 break-words">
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
                                  className="rp-btn rp-btn-secondary rp-btn-sm"
                                >
                                  <span>{lnk.label}</span>
                                  <TravelIcon name="externalLink" className="w-3 h-3 rp-text-marker" strokeWidth={2.2} />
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
                  <h4 className="text-xs font-bold uppercase tracking-wider rp-text-3">
                    Highlights zum Entdecken
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {insights.highlights.map((hl, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-[16px] rp-card-inset space-y-1 min-w-0"
                      >
                        <p className="text-xs font-bold rp-text-1 break-words">{hl.title}</p>
                        {hl.description && (
                          <p className="text-[11px] rp-text-2 leading-relaxed break-words">
                            {hl.description}
                          </p>
                        )}
                        {hl.tip && (
                          <p className="text-[11px] rp-text-brand pt-0.5 flex items-start gap-1.5 break-words">
                            <TravelIcon name="info" className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={2} />
                            <span>{hl.tip}</span>
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 1-KLICK-ÜBERNAHME IN DIE ROUTE */}
              {canEdit && (
                <div className="p-3.5 sm:p-4 rounded-[18px] rp-card-inset rp-border-brand space-y-3 min-w-0">
                  <p className="text-xs font-bold rp-text-brand">
                    In deine Reise übernehmen
                  </p>

                  {initialContext?.itemToAttach?.id && onAttachInsightsToItem && (
                    <button
                      type="button"
                      onClick={handleAttachToExisting}
                      disabled={saving}
                      className="rp-btn rp-btn-secondary rp-btn-md w-full whitespace-normal text-center"
                    >
                      <TravelIcon name="save" className="w-3.5 h-3.5 rp-text-marker shrink-0" strokeWidth={2.1} />
                      <span>
                        {saving
                          ? 'Speichert...'
                          : `Kurzinfo & Highlights an „${initialContext.itemToAttach.title}“ speichern`}
                      </span>
                    </button>
                  )}

                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={saveCategory}
                      onChange={(e) => setSaveCategory(e.target.value)}
                      className="rp-input rp-input-sm sm:w-56"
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
                      className="rp-btn rp-btn-primary rp-btn-md flex-1"
                    >
                      <TravelIcon name="plus" className="w-3.5 h-3.5" strokeWidth={2.5} />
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
