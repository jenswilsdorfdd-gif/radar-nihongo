// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1b: Modulares Reiseplaner-Tool
// Datei: src/travel/TravelAuthGate.jsx
// Zweck: Passwortloses E-Mail-OTP-Auth-, Self-Signup- & 3-Rollen-Gate für /reiseplaner
// =============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import {
  ensureTravelRole,
  isTravelRoleActive,
  TRAVEL_ROLE_META,
} from './travelApi';

export default function TravelAuthGate({ session, onExitTravel, children }) {
  const [step, setStep] = useState('email'); // 'email' | 'code'
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authInfo, setAuthInfo] = useState('');

  const [roleRow, setRoleRow] = useState(null);
  const [roleLoading, setRoleLoading] = useState(false);
  const [roleError, setRoleError] = useState('');

  const loadOrRegisterRole = useCallback(async (userId) => {
    if (!userId) {
      setRoleRow(null);
      setRoleError('');
      return;
    }

    setRoleLoading(true);
    setRoleError('');
    try {
      const resolvedRole = await ensureTravelRole(userId);
      setRoleRow(resolvedRole);
    } catch (err) {
      setRoleError(err.message || 'Rollenprüfung für den Reiseplaner fehlgeschlagen.');
    } finally {
      setRoleLoading(false);
    }
  }, []);

  useEffect(() => {
    if (session?.user?.id) {
      loadOrRegisterRole(session.user.id);
    } else {
      setRoleRow(null);
      setRoleError('');
    }
  }, [session?.user?.id, loadOrRegisterRole]);

  // Schritt 1: Einmal-Code (OTP) an E-Mail senden (ohne Passwort)
  const handleSendOtp = async (e) => {
    if (e) e.preventDefault();
    setAuthError('');
    setAuthInfo('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Bitte eine gültige E-Mail-Adresse eingeben.');
      return;
    }

    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
        },
      });
      if (error) throw error;

      setStep('code');
      setOtpCode('');
      setAuthInfo(
        `Wir haben einen Einmal-Code an ${cleanEmail} gesendet. Bitte gib den Code aus der E-Mail hier ein (alternativ funktioniert auch der enthaltene Anmelde-Link).`
      );
    } catch (err) {
      setAuthError(err.message || 'Einmal-Code konnte nicht gesendet werden.');
    } finally {
      setAuthLoading(false);
    }
  };

  // Schritt 2: Einmal-Code verifizieren
  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthInfo('');

    const cleanEmail = email.trim().toLowerCase();
    const cleanToken = otpCode.replace(/\s+/g, '').trim();

    if (!cleanToken || cleanToken.length < 6) {
      setAuthError('Bitte den vollständigen Code aus deiner E-Mail eingeben.');
      return;
    }

    setAuthLoading(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: 'email',
      });
      if (error) throw error;
      // Session-Wechsel wird automatisch über App.jsx (onAuthStateChange) übernommen
    } catch (err) {
      setAuthError(
        err.message || 'Der Code ist ungültig oder abgelaufen. Bitte fordere einen neuen Code an.'
      );
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setRoleRow(null);
    setRoleError('');
    setStep('email');
    setOtpCode('');
  };

  // ---------------------------------------------------------------------------
  // 1. Nicht eingeloggt -> Passwortloser E-Mail-OTP-Login für /reiseplaner
  // ---------------------------------------------------------------------------
  if (!session?.user) {
    return (
      <div className="min-h-screen w-full bg-gray-950 text-gray-100 flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md bg-gray-900 border border-gray-800 rounded-3xl shadow-2xl p-6 sm:p-8">
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-2xl">
                🧭
              </div>
              <div>
                <h1 className="text-lg font-extrabold tracking-wide text-white">
                  SONAR Reiseplaner
                </h1>
                <p className="text-xs text-gray-400">
                  Passwortloser Zugang per E-Mail-Code
                </p>
              </div>
            </div>

            {onExitTravel && (
              <button
                type="button"
                onClick={onExitTravel}
                className="text-xs text-gray-400 hover:text-white border border-gray-700 hover:border-gray-500 rounded-xl px-3 py-1.5 transition-colors"
              >
                ← RADAR
              </button>
            )}
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-200 text-xs leading-relaxed">
              {authError}
            </div>
          )}

          {authInfo && (
            <div className="mb-4 p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs leading-relaxed">
              {authInfo}
            </div>
          )}

          {step === 'email' ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  E-Mail-Adresse
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@beispiel.de"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-50 font-bold text-xs uppercase tracking-wider text-white shadow-lg transition-all"
              >
                {authLoading ? 'Code wird gesendet...' : 'Einmal-Code per E-Mail senden'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <div className="p-3 rounded-xl bg-gray-950 border border-gray-800 text-xs text-gray-300 flex items-center justify-between gap-2">
                <span className="truncate">{email.trim().toLowerCase()}</span>
                <button
                  type="button"
                  onClick={() => {
                    setStep('email');
                    setAuthError('');
                    setAuthInfo('');
                  }}
                  className="text-cyan-400 hover:text-cyan-300 font-semibold shrink-0"
                >
                  Ändern
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  Einmal-Code aus deiner E-Mail
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={10}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="z. B. 123456"
                  className="w-full px-3.5 py-3 rounded-xl bg-gray-950 border border-gray-700 text-center text-lg font-mono tracking-[0.3em] text-white placeholder-gray-600 focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-50 font-bold text-xs uppercase tracking-wider text-white shadow-lg transition-all"
              >
                {authLoading ? 'Code wird geprüft...' : 'Code bestätigen & einloggen'}
              </button>

              <button
                type="button"
                disabled={authLoading}
                onClick={handleSendOtp}
                className="w-full py-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 disabled:opacity-50 border border-gray-700 text-xs font-semibold text-gray-200 transition-colors"
              >
                Neuen Code anfordern
              </button>
            </form>
          )}

          <p className="mt-5 text-[11px] text-gray-400 leading-relaxed text-center">
            Kein Passwort nötig: Bestehende Rollen (Eigennutzung / Tester) werden automatisch erkannt, neue E-Mail-Adressen starten isoliert als Fremdnutzer (max. 3 aktive Reisen).
          </p>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 2. Eingeloggt -> Rolle wird geladen / Self-Signup läuft
  // ---------------------------------------------------------------------------
  if (roleLoading) {
    return (
      <div className="min-h-screen w-full bg-gray-950 text-emerald-400 flex flex-col items-center justify-center p-6">
        <div className="w-12 h-12 rounded-2xl border-2 border-emerald-500/50 bg-emerald-500/10 flex items-center justify-center text-2xl animate-pulse mb-4">
          🧭
        </div>
        <p className="text-xs font-bold uppercase tracking-widest">
          Reiseplaner-Zugang wird geprüft...
        </p>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 3. Fehler beim Laden der Rolle
  // ---------------------------------------------------------------------------
  if (roleError) {
    return (
      <div className="min-h-screen w-full bg-gray-950 text-gray-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-gray-900 border border-red-500/40 rounded-3xl p-6 text-center space-y-4">
          <div className="text-3xl">⚠️</div>
          <h2 className="text-lg font-bold text-red-300">Zugangsprüfung fehlgeschlagen</h2>
          <p className="text-xs text-gray-300 leading-relaxed">{roleError}</p>
          <div className="flex flex-wrap gap-2 justify-center pt-2">
            <button
              type="button"
              onClick={() => loadOrRegisterRole(session.user.id)}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
            >
              Erneut prüfen
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-xs font-semibold text-gray-200"
            >
              Abmelden
            </button>
            {onExitTravel && (
              <button
                type="button"
                onClick={onExitTravel}
                className="px-4 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-xs font-semibold text-gray-200"
              >
                ← Zurück zu RADAR
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 4. Rolle gesperrt oder abgelaufen
  // ---------------------------------------------------------------------------
  if (!roleRow || !isTravelRoleActive(roleRow)) {
    const meta = TRAVEL_ROLE_META[roleRow?.role] || { label: roleRow?.role || 'Unbekannt' };
    const expiredAtText = roleRow?.expires_at
      ? new Date(roleRow.expires_at).toLocaleString('de-DE')
      : null;

    return (
      <div className="min-h-screen w-full bg-gray-950 text-gray-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-gray-900 border border-amber-500/40 rounded-3xl p-6 text-center space-y-4">
          <div className="text-3xl">🔒</div>
          <h2 className="text-lg font-bold text-amber-300">
            Reiseplaner-Zugang aktuell inaktiv
          </h2>
          <p className="text-xs text-gray-300 leading-relaxed">
            Dein Konto (<span className="font-semibold text-white">{session.user.email}</span>) hat aktuell die Rolle{' '}
            <span className="font-semibold text-amber-200">{meta.label}</span> mit Status{' '}
            <span className="font-semibold text-amber-200">{roleRow?.status || 'inaktiv'}</span>.
            {expiredAtText ? ` Ablaufzeitpunkt: ${expiredAtText}.` : ''}
          </p>
          <div className="flex flex-wrap gap-2 justify-center pt-2">
            <button
              type="button"
              onClick={handleSignOut}
              className="px-4 py-2 rounded-xl bg-gray-800 hover:bg-gray-700 border border-gray-700 text-xs font-semibold text-gray-200"
            >
              Abmelden
            </button>
            {onExitTravel && (
              <button
                type="button"
                onClick={onExitTravel}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
              >
                ← Zurück zu RADAR
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // 5. Aktive Rolle -> Zugriff auf den Reiseplaner freigeben
  // ---------------------------------------------------------------------------
  return typeof children === 'function'
    ? children({
        session,
        roleRow,
        refreshRole: () => loadOrRegisterRole(session.user.id),
        onSignOut: handleSignOut,
      })
    : children;
}
