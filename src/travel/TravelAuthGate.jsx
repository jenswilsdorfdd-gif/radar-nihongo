// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1b: Modulares Reiseplaner-Tool
// Datei: src/travel/TravelAuthGate.jsx
// Zweck: Eigenständiges Auth-, Self-Signup- & 3-Rollen-Gate für /reiseplaner
// =============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import {
  ensureTravelRole,
  isTravelRoleActive,
  TRAVEL_ROLE_META,
} from './travelApi';

export default function TravelAuthGate({ session, onExitTravel, children }) {
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    setAuthError('');
    setAuthInfo('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setAuthError('Bitte E-Mail-Adresse und Passwort eingeben.');
      return;
    }
    if (authMode === 'signup' && password.length < 6) {
      setAuthError('Das Passwort muss mindestens 6 Zeichen lang sein.');
      return;
    }

    setAuthLoading(true);
    try {
      if (authMode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
        });
        if (error) throw error;

        if (!data?.session) {
          setAuthInfo(
            'Registrierung erfolgreich! Bitte bestätige kurz deine E-Mail-Adresse über den Link im Postfach und melde dich danach hier an.'
          );
          setAuthMode('login');
        }
      }
    } catch (err) {
      setAuthError(err.message || 'Anmeldung fehlgeschlagen.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setRoleRow(null);
    setRoleError('');
  };

  // ---------------------------------------------------------------------------
  // 1. Nicht eingeloggt -> Login / Self-Signup-Screen für /reiseplaner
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
                  Modulares RADAR-Reise-Tool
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

          <div className="grid grid-cols-2 gap-2 bg-gray-950 p-1 rounded-xl border border-gray-800 mb-6">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
              }}
              className={`py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all ${
                authMode === 'login'
                  ? 'bg-emerald-600 text-white shadow'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              Anmelden
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                setAuthError('');
              }}
              className={`py-2 text-xs font-bold uppercase tracking-wider rounded-lg transition-all ${
                authMode === 'signup'
                  ? 'bg-cyan-600 text-white shadow'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              Neu registrieren
            </button>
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

          <form onSubmit={handleAuthSubmit} className="space-y-4">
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

            <div>
              <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                Passwort
              </label>
              <input
                type="password"
                autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl bg-gray-950 border border-gray-700 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-emerald-500"
                required
              />
            </div>

            <button
              type="submit"
              disabled={authLoading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 disabled:opacity-50 font-bold text-xs uppercase tracking-wider text-white shadow-lg transition-all"
            >
              {authLoading
                ? 'Bitte warten...'
                : authMode === 'login'
                ? 'In den Reiseplaner einloggen'
                : 'Kostenlos als Fremdnutzer starten'}
            </button>
          </form>

          <p className="mt-5 text-[11px] text-gray-400 leading-relaxed text-center">
            {authMode === 'signup'
              ? 'Neue Konten werden automatisch und isoliert mit der Rolle „Fremdnutzer“ (bis zu 3 aktive Reisen) freigeschaltet.'
              : 'Nutze dein bestehendes RADAR-Konto oder registriere dich neu für den Reiseplaner.'}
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
