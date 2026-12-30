// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1e: KI-Ziel- & Anreise-Entdecker
// Datei: src/travel/TravelAiExploreModal.jsx
// Zweck: Erkundet bestehende oder neue Zwischenziele (per Ortsname oder Tipp
//        auf die Karte): Kurzbeschreibung, 3–5 Highlights, Zug/Flug/Fähre-
//        Vergleich mit deterministischen Buchungs-Links sowie 1-Klick-Übernahme
//        als geplantes Zwischenziel inkl. Koordinaten & Highlights
// =============================================================================

import React, { useEffect, useMemo, useState } from 'react';
import { exploreTravelDestination } from './travelApi';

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
    <div className="fixed inset-0 z-[1000] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl max-h-[92vh] bg-gray-900 border-t sm:border border-gray-700 rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* HEADER */}
        <div className="px-5 py-4 border-b border-gray-800 flex items-center justify-between gap-3 shrink-0 bg-gradient-to-r from-gray-900 via-gray-900 to-cyan-950/30">
          <div>
            <h3 className="text-base font-extrabold text-white flex items-center gap-2">
              <span>✨</span>
              <span>Ziel, Anreise & Highlights erkunden</span>
            </h3>
            <p className="text-[11px] text-gray-400">
              Prüft Zug, Flug & Fähre mit Direktlinks zum Buchen plus Tipps vor Ort.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-gray-800 hover:bg-gray-700 text-gray-300 text-sm font-bold flex items-center justify-center"
          >
            ✕
          </button>
        </div>

        {/* BODY */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* SUCHFORMULAR */}
          <form
            onSubmit={handleSubmit}
            className="p-3.5 rounded-2xl bg-gray-950 border border-gray-800 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                  Zielort / Zwischenziel *
                </label>
                <input
                  type="text"
                  value={destinationInput}
                  onChange={(e) => setDestinationInput(e.target.value)}
                  placeholder="z. B. Kyoto, Miyajima, Kanazawa..."
                  className="w-full px-3 py-2 rounded-xl bg-gray-900 border border-gray-700 text-sm text-white focus:outline-none focus:border-cyan-500"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                  Startpunkt (vorheriges Ziel)
                </label>
                <input
                  type="text"
                  value={originInput}
                  onChange={(e) => setOriginInput(e.target.value)}
                  placeholder="z. B. Tokio"
                  className="w-full px-3 py-2 rounded-xl bg-gray-900 border border-gray-700 text-sm text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2.5">
              <div className="sm:w-44">
                <label className="block text-[11px] font-semibold text-gray-300 mb-1">
                  Datum (optional)
                </label>
                <input
                  type="date"
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-gray-900 border border-gray-700 text-xs text-white focus:outline-none focus:border-cyan-500"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="flex-1 py-2.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-xs font-extrabold text-white shadow transition-colors"
              >
                {loading
                  ? 'Analysiere Ziel & Verbindungen...'
                  : '✨ Verbindungen & Highlights abrufen'}
              </button>
            </div>
          </form>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-xs text-red-200">
              ⚠️ {errorMsg}
            </div>
          )}

          {loading && (
            <div className="p-8 rounded-2xl bg-gray-950/70 border border-gray-800 text-center space-y-2">
              <div className="text-2xl animate-bounce">🧭</div>
              <p className="text-xs font-semibold text-gray-300">
                Suche Zug-, Flug- & Fähr-Optionen sowie Highlights...
              </p>
            </div>
          )}

          {!loading && insights && (
            <div className="space-y-4">
              {/* KURZBESCHREIBUNG */}
              <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/40 to-gray-950 border border-emerald-500/30 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-lg font-extrabold text-white">
                      {insights.place_name}
                    </h4>
                    <p className="text-xs text-emerald-300">
                      {[insights.country, insights.best_duration ? `Empfohlen: ${insights.best_duration}` : '']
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
                          className="px-2.5 py-1 rounded-lg bg-gray-900 hover:bg-gray-800 border border-gray-700 text-[11px] font-bold text-cyan-300"
                        >
                          {lnk.label} ↗
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                {insights.short_description && (
                  <p className="text-xs sm:text-sm text-gray-200 leading-relaxed">
                    {insights.short_description}
                  </p>
                )}
              </div>

              {/* ANREISE-VERGLEICH: ZUG, FLUG, FÄHRE + BUCHUNGS-LINKS */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                  Wie kommt man hin? (Zug, Flug & Fähre)
                </h4>
                <div className="space-y-2.5">
                  {(insights.transport_options || []).map((opt, idx) => {
                    const meta = MODE_META[opt.mode] || { label: opt.mode, icon: '🧭' };
                    return (
                      <div
                        key={`${opt.mode}-${idx}`}
                        className={`p-3.5 rounded-2xl border space-y-2 ${
                          opt.recommended
                            ? 'bg-emerald-950/25 border-emerald-500/40'
                            : opt.available
                            ? 'bg-gray-950 border-gray-800'
                            : 'bg-gray-950/50 border-gray-800/60 opacity-65'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-lg">{meta.icon}</span>
                            <span className="text-xs sm:text-sm font-bold text-white">
                              {meta.label}
                            </span>
                            {opt.recommended && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                                Empfohlen
                              </span>
                            )}
                            {!opt.available && (
                              <span className="text-[10px] px-2 py-0.5 rounded-full bg-gray-800 text-gray-400">
                                Nicht üblich
                              </span>
                            )}
                          </div>
                          {opt.estimated_duration && (
                            <span className="text-xs font-bold text-cyan-300">
                              ⏱ {opt.estimated_duration}
                            </span>
                          )}
                        </div>

                        {opt.summary && (
                          <p className="text-xs text-gray-300 leading-relaxed">{opt.summary}</p>
                        )}
                        {opt.transfer_info && (
                          <p className="text-[11px] text-gray-400">Hinweis: {opt.transfer_info}</p>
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
                                  className="px-2.5 py-1.5 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/35 border border-cyan-500/40 text-[11px] font-bold text-cyan-200 transition-colors"
                                >
                                  {lnk.label} ↗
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
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">
                    Highlights zum Entdecken
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {insights.highlights.map((hl, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-2xl bg-gray-950 border border-gray-800 space-y-1"
                      >
                        <p className="text-xs font-bold text-white">{hl.title}</p>
                        {hl.description && (
                          <p className="text-[11px] text-gray-300 leading-relaxed">
                            {hl.description}
                          </p>
                        )}
                        {hl.tip && (
                          <p className="text-[11px] text-emerald-300/90 pt-0.5">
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
                <div className="p-4 rounded-2xl bg-gray-950 border border-emerald-500/30 space-y-3">
                  <p className="text-xs font-bold text-emerald-300">
                    In deine Reise übernehmen
                  </p>

                  {initialContext?.itemToAttach?.id && onAttachInsightsToItem && (
                    <button
                      type="button"
                      onClick={handleAttachToExisting}
                      disabled={saving}
                      className="w-full py-2.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-xs font-extrabold text-white shadow"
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
                      className="sm:w-56 px-3 py-2 rounded-xl bg-gray-900 border border-gray-700 text-xs text-white"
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
                      className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-xs font-extrabold text-white shadow"
                    >
                      {saving ? 'Speichert...' : '+ Als Zwischenziel in Route merken'}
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
