// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1b/8.1i: Modulares Reiseplaner-Tool
// Datei: src/travel/TravelAuthGate.jsx
// Zweck: Passwortloses Magic-Link-Auth-Gate (1:1 wie Welcome.jsx) + 3-Rollen-
//        Weiche – inkl. Stufe 8.1i UI-/CSS-Design-Feinschliff (100dvh,
//        autarke Dark-Mode-Surface-Stufen, border-white/10, konzentrische
//        Ecken, oklch-Verläufe/Status-Boxen & prefers-reduced-motion)
// =============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import {
  ensureTravelRole,
  isTravelRoleActive,
  TRAVEL_ROLE_META,
} from './travelApi';

// Autarke 8.1i-Design-Utilities für Auth- & Status-Screens (greifen bereits
// vor dem Mounten von TravelWorkspace)
const AUTH_GATE_UI_STYLES = `
  .sonar-auth-surface-0 {
    background-color: #090d14;
  }
  .sonar-auth-surface-1 {
    background-color: #101622;
  }
  .sonar-auth-surface-2 {
    background-color: #161e2e;
  }
  .sonar-auth-surface-3 {
    background-color: #1d273b;
  }
  .sonar-auth-brand-orb {
    background: rgba(16, 185, 129, 0.16);
    background: linear-gradient(135deg in oklch, oklch(0.68 0.16 162 / 0.26), oklch(0.66 0.14 215 / 0.16));
  }
  .sonar-auth-btn-primary {
    background: #059669;
    background: linear-gradient(135deg in oklch, oklch(0.62 0.16 162), oklch(0.58 0.14 205));
  }
  .sonar-auth-btn-primary:hover:not(:disabled) {
    background: #10b981;
    background: linear-gradient(135deg in oklch, oklch(0.67 0.16 162), oklch(0.63 0.14 205));
  }
  .sonar-auth-tag-emerald {
    background-color: rgba(16, 185, 129, 0.14);
    background-color: oklch(0.68 0.15 162 / 0.16);
    border-color: oklch(0.72 0.15 162 / 0.34);
    color: oklch(0.88 0.09 162);
  }
  .sonar-auth-tag-amber {
    background-color: rgba(245, 158, 11, 0.14);
    background-color: oklch(0.74 0.14 78 / 0.16);
    border-color: oklch(0.78 0.14 78 / 0.34);
    color: oklch(0.90 0.09 78);
  }
  .sonar-auth-tag-red {
    background-color: rgba(239, 68, 68, 0.14);
    background-color: oklch(0.64 0.18 25 / 0.16);
    border-color: oklch(0.68 0.18 25 / 0.36);
    color: oklch(0.89 0.09 25);
  }
  .sonar-auth-icon-swap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    animation: sonarAuthIconBlurIn 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  @keyframes sonarAuthIconBlurIn {
    from {
      opacity: 0;
      filter: blur(4px);
      transform: scale(0.88);
    }
    to {
      opacity: 1;
      filter: blur(0px);
      transform: scale(1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .sonar-auth-icon-swap {
      animation: none;
      filter: none;
      transform: none;
    }
  }
`;

// Schlanke Inline-Icons mit an Schriftgewicht angepasster Strichstärke (Regel 5)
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

function IconMail({ className = 'w-3.5 h-3.5', strokeWidth = 2.2 }) {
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
      <rect width="20" height="16" x="2" y="4" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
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

function IconCheck({ className = 'w-4 h-4', strokeWidth = 2.5 }) {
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

export default function TravelAuthGate({ session, onExitTravel, children }) {
  const [email, setEmail] = useState('');
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState('');
  const [linkSentTo, setLinkSentTo] = useState('');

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

  // Passwortloser Magic-Link-Versand (identisch zu Welcome.jsx, mit Ziel /reiseplaner)
  const handleSendMagicLink = async (e) => {
    if (e) e.preventDefault();
    setAuthError('');

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Bitte eine gültige E-Mail-Adresse eingeben.');
      return;
    }

    setAuthLoading(true);
    try {
      const redirectUrl = `${window.location.origin}/reiseplaner`;

      const supabaseCall = supabase.auth.signInWithOtp({
        email: cleanEmail,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: redirectUrl,
        },
      });

      // 4-Sekunden-Notbremse analog zu Welcome.jsx
      const timeoutPromise = new Promise((resolve) =>
        setTimeout(() => resolve({ timeout: true }), 4000)
      );

      const result = await Promise.race([supabaseCall, timeoutPromise]);

      if (result && result.timeout) {
        setLinkSentTo(cleanEmail);
      } else if (result?.error) {
        setAuthError(result.error.message || 'Magic-Link konnte nicht gesendet werden.');
      } else {
        setLinkSentTo(cleanEmail);
      }
    } catch (err) {
      setAuthError(err.message || 'Magic-Link konnte nicht gesendet werden.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setRoleRow(null);
    setRoleError('');
    setLinkSentTo('');
  };

  // ---------------------------------------------------------------------------
  // 1. Nicht eingeloggt -> Passwortloser Magic-Link-Screen (wie Welcome.jsx)
  // ---------------------------------------------------------------------------
  if (!session?.user) {
    return (
      <div className="min-h-[100dvh] w-full max-w-[100vw] overflow-x-hidden sonar-auth-surface-0 text-gray-100 font-sans flex flex-col items-center justify-center p-3.5 sm:p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <style>{AUTH_GATE_UI_STYLES}</style>

        <div className="w-full max-w-md sonar-auth-surface-1 border border-white/10 rounded-[24px] p-5 sm:p-7 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-6 min-w-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] sonar-auth-brand-orb border border-white/15 flex items-center justify-center text-xl sm:text-2xl shrink-0">
                🧭
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-extrabold tracking-wide text-white truncate">
                  SONAR Reiseplaner
                </h1>
                <p className="text-[11px] sm:text-xs text-gray-400 truncate">
                  Passwortloser Magic-Link-Zugang
                </p>
              </div>
            </div>

            {onExitTravel && (
              <button
                type="button"
                onClick={onExitTravel}
                className="shrink-0 min-h-[36px] text-xs text-gray-300 hover:text-white sonar-auth-surface-2 hover:bg-[#1d273b] border border-white/10 rounded-[10px] px-2.5 sm:px-3 py-1.5 inline-flex items-center gap-1 transition-colors"
              >
                <IconArrowLeft className="w-3.5 h-3.5" strokeWidth={2.2} />
                <span>RADAR</span>
              </button>
            )}
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-[14px] sonar-auth-tag-red border text-xs leading-relaxed break-words">
              ⚠️ {authError}
            </div>
          )}

          {linkSentTo ? (
            <div className="space-y-4">
              <div className="p-4 rounded-[16px] sonar-auth-tag-emerald border text-xs leading-relaxed space-y-2 break-words">
                <p className="font-bold text-emerald-200 text-sm flex items-center gap-1.5">
                  <span className="sonar-auth-icon-swap">
                    <IconCheck className="w-4 h-4" strokeWidth={2.5} />
                  </span>
                  <span>Magic-Link verschickt!</span>
                </p>
                <p>
                  Wir haben dir den Anmelde-Link an{' '}
                  <span className="font-semibold text-white break-all">{linkSentTo}</span> gesendet.
                </p>
                <p className="text-emerald-100/90">
                  Öffne jetzt dein Postfach (auch Spam) und klicke in der E-Mail einfach auf{' '}
                  <strong className="text-white">„SYSTEM BETRETEN“</strong> – du wirst direkt ohne Passwort eingeloggt.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={handleSendMagicLink}
                  className="flex-1 min-h-[42px] py-2.5 px-3 rounded-[10px] sonar-auth-surface-2 hover:bg-[#1d273b] disabled:opacity-50 border border-white/10 text-xs font-semibold text-gray-200 flex items-center justify-center gap-1.5 transition-colors"
                >
                  <span
                    key={authLoading ? 'resend-loading' : 'resend-idle'}
                    className={`sonar-auth-icon-swap ${authLoading ? 'animate-spin' : ''}`}
                  >
                    <IconRefresh className="w-3.5 h-3.5" strokeWidth={2.2} />
                  </span>
                  <span>{authLoading ? 'Sende...' : 'Link erneut senden'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLinkSentTo('');
                    setAuthError('');
                  }}
                  className="min-h-[42px] px-4 py-2.5 rounded-[10px] sonar-auth-surface-2 hover:bg-[#1d273b] border border-white/10 text-xs font-semibold text-gray-300 transition-colors"
                >
                  Andere Mail
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSendMagicLink} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-gray-300 mb-1.5">
                  E-Mail-Adresse
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="deine@email.de"
                  className="w-full px-3.5 py-2.5 rounded-[10px] bg-[#0c111b] border border-white/10 text-sm text-white placeholder:text-gray-500 focus:outline-none focus:border-emerald-400/60 transition-colors"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="w-full min-h-[44px] py-3 px-4 rounded-[10px] sonar-auth-btn-primary border border-white/15 disabled:opacity-50 font-bold text-xs uppercase tracking-wider text-white flex items-center justify-center gap-2 transition-all"
              >
                <span
                  key={authLoading ? 'auth-sending' : 'auth-idle'}
                  className={`sonar-auth-icon-swap ${authLoading ? 'animate-spin' : ''}`}
                >
                  {authLoading ? (
                    <IconRefresh className="w-3.5 h-3.5" strokeWidth={2.3} />
                  ) : (
                    <IconMail className="w-3.5 h-3.5" strokeWidth={2.2} />
                  )}
                </span>
                <span>{authLoading ? 'Sende Daten...' : 'Magic-Link anfordern'}</span>
              </button>
            </form>
          )}

          <p className="mt-5 text-[11px] text-gray-400 leading-relaxed text-center">
            100 % passwortlos wie im RADAR-Lernsystem: Bestehende Rollen (Eigennutzung / Tester) werden automatisch erkannt, neue E-Mail-Adressen starten isoliert als Fremdnutzer (max. 3 aktive Reisen).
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
      <div className="min-h-[100dvh] w-full max-w-[100vw] overflow-x-hidden sonar-auth-surface-0 text-emerald-300 font-sans flex flex-col items-center justify-center p-6">
        <style>{AUTH_GATE_UI_STYLES}</style>
        <div className="w-12 h-12 rounded-[14px] border border-emerald-400/40 sonar-auth-brand-orb flex items-center justify-center text-2xl motion-safe:animate-pulse mb-4">
          🧭
        </div>
        <p className="text-xs font-bold uppercase tracking-widest text-center">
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
      <div className="min-h-[100dvh] w-full max-w-[100vw] overflow-x-hidden sonar-auth-surface-0 text-gray-100 font-sans flex items-center justify-center p-3.5 sm:p-4">
        <style>{AUTH_GATE_UI_STYLES}</style>
        <div className="w-full max-w-md sonar-auth-surface-1 border border-red-400/35 rounded-[24px] p-5 sm:p-6 text-center space-y-4 min-w-0">
          <div className="text-3xl">⚠️</div>
          <h2 className="text-base sm:text-lg font-bold text-red-300">
            Zugangsprüfung fehlgeschlagen
          </h2>
          <p className="text-xs text-gray-300 leading-relaxed break-words">{roleError}</p>
          <div className="flex flex-wrap gap-2 justify-center pt-2">
            <button
              type="button"
              onClick={() => loadOrRegisterRole(session.user.id)}
              className="min-h-[40px] px-4 py-2 rounded-[10px] sonar-auth-btn-primary border border-white/15 text-xs font-bold text-white transition-all"
            >
              Erneut prüfen
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[40px] px-4 py-2 rounded-[10px] sonar-auth-surface-2 hover:bg-[#1d273b] border border-white/10 text-xs font-semibold text-gray-200 transition-colors"
            >
              Abmelden
            </button>
            {onExitTravel && (
              <button
                type="button"
                onClick={onExitTravel}
                className="min-h-[40px] px-4 py-2 rounded-[10px] sonar-auth-surface-2 hover:bg-[#1d273b] border border-white/10 text-xs font-semibold text-gray-200 inline-flex items-center gap-1.5 transition-colors"
              >
                <IconArrowLeft className="w-3.5 h-3.5" strokeWidth={2.2} />
                <span>Zurück zu RADAR</span>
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
      <div className="min-h-[100dvh] w-full max-w-[100vw] overflow-x-hidden sonar-auth-surface-0 text-gray-100 font-sans flex items-center justify-center p-3.5 sm:p-4">
        <style>{AUTH_GATE_UI_STYLES}</style>
        <div className="w-full max-w-md sonar-auth-surface-1 border border-amber-400/35 rounded-[24px] p-5 sm:p-6 text-center space-y-4 min-w-0">
          <div className="text-3xl">🔒</div>
          <h2 className="text-base sm:text-lg font-bold text-amber-300">
            Reiseplaner-Zugang aktuell inaktiv
          </h2>
          <p className="text-xs text-gray-300 leading-relaxed break-words">
            Dein Konto (<span className="font-semibold text-white break-all">{session.user.email}</span>) hat aktuell die Rolle{' '}
            <span className="font-semibold text-amber-200">{meta.label}</span> mit Status{' '}
            <span className="font-semibold text-amber-200">{roleRow?.status || 'inaktiv'}</span>.
            {expiredAtText ? ` Ablaufzeitpunkt: ${expiredAtText}.` : ''}
          </p>
          <div className="flex flex-wrap gap-2 justify-center pt-2">
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[40px] px-4 py-2 rounded-[10px] sonar-auth-surface-2 hover:bg-[#1d273b] border border-white/10 text-xs font-semibold text-gray-200 transition-colors"
            >
              Abmelden
            </button>
            {onExitTravel && (
              <button
                type="button"
                onClick={onExitTravel}
                className="min-h-[40px] px-4 py-2 rounded-[10px] sonar-auth-btn-primary border border-white/15 text-xs font-bold text-white inline-flex items-center gap-1.5 transition-all"
              >
                <IconArrowLeft className="w-3.5 h-3.5" strokeWidth={2.2} />
                <span>Zurück zu RADAR</span>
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
