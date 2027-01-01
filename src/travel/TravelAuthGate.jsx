// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1b/8.1i: Modulares Reiseplaner-Tool
// Datei: src/travel/TravelAuthGate.jsx
// Zweck: Passwortloses Magic-Link-Auth-Gate (1:1 wie Welcome.jsx) + 3-Rollen-
//        Weiche – vollständig auf TravelUiKit (Hell-/Dunkel-Modus, 4-Farben-
//        System, 4 Button-Varianten, einfarbige Line-SVG-Icons, 100dvh &
//        prefers-reduced-motion)
// =============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../supabaseClient';
import {
  ensureTravelRole,
  isTravelRoleActive,
  TRAVEL_ROLE_META,
} from './travelApi';
import { TravelThemeStyles, TravelIcon } from './TravelUiKit';

export default function TravelAuthGate({
  session,
  onExitTravel,
  theme = 'dark',
  onToggleTheme,
  children,
}) {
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
      <div
        data-theme={theme}
        className="rp-root min-h-[100dvh] w-full max-w-[100vw] overflow-x-hidden font-sans flex flex-col items-center justify-center p-3.5 sm:p-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
      >
        <TravelThemeStyles />

        <div className="w-full max-w-md rp-card rounded-[24px] p-5 sm:p-7 min-w-0">
          <div className="flex items-center justify-between gap-2 mb-6 min-w-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-[14px] rp-brand-orb flex items-center justify-center shrink-0">
                <TravelIcon name="compass" className="w-5 h-5" strokeWidth={2.1} />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-extrabold tracking-wide rp-text-1 truncate">
                  SONAR Reiseplaner
                </h1>
                <p className="text-[11px] sm:text-xs rp-text-3 truncate">
                  Passwortloser Magic-Link-Zugang
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onToggleTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  title={theme === 'dark' ? 'Zum hellen Modus wechseln' : 'Zum dunklen Modus wechseln'}
                  aria-label={theme === 'dark' ? 'Zum hellen Modus wechseln' : 'Zum dunklen Modus wechseln'}
                  className="rp-btn rp-btn-secondary rp-btn-icon"
                >
                  <span key={theme} className="rp-icon-swap">
                    <TravelIcon
                      name={theme === 'dark' ? 'sun' : 'moon'}
                      className="w-4 h-4"
                      strokeWidth={2}
                    />
                  </span>
                </button>
              )}

              {onExitTravel && (
                <button
                  type="button"
                  onClick={onExitTravel}
                  className="rp-btn rp-btn-secondary rp-btn-sm"
                >
                  <TravelIcon name="arrowLeft" className="w-3.5 h-3.5" strokeWidth={2.2} />
                  <span>RADAR</span>
                </button>
              )}
            </div>
          </div>

          {authError && (
            <div className="mb-4 p-3 rounded-[14px] rp-badge-danger border text-xs leading-relaxed flex items-start gap-2 break-words">
              <TravelIcon name="alert" className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2.1} />
              <span className="min-w-0 break-words">{authError}</span>
            </div>
          )}

          {linkSentTo ? (
            <div className="space-y-4">
              <div className="p-4 rounded-[16px] rp-card-inset rp-border-brand text-xs leading-relaxed space-y-2 break-words">
                <p className="font-bold rp-text-brand text-sm flex items-center gap-1.5">
                  <span className="rp-icon-swap">
                    <TravelIcon name="check" className="w-4 h-4" strokeWidth={2.5} />
                  </span>
                  <span>Magic-Link verschickt!</span>
                </p>
                <p className="rp-text-2">
                  Wir haben dir den Anmelde-Link an{' '}
                  <span className="font-semibold rp-text-1 break-all">{linkSentTo}</span> gesendet.
                </p>
                <p className="rp-text-2">
                  Öffne jetzt dein Postfach (auch Spam) und klicke in der E-Mail einfach auf{' '}
                  <strong className="rp-text-1">„SYSTEM BETRETEN“</strong> – du wirst direkt ohne Passwort eingeloggt.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={handleSendMagicLink}
                  className="rp-btn rp-btn-secondary rp-btn-md flex-1"
                >
                  <span
                    key={authLoading ? 'resend-loading' : 'resend-idle'}
                    className={`rp-icon-swap ${authLoading ? 'animate-spin' : ''}`}
                  >
                    <TravelIcon name="refresh" className="w-3.5 h-3.5" strokeWidth={2.2} />
                  </span>
                  <span>{authLoading ? 'Sende...' : 'Link erneut senden'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLinkSentTo('');
                    setAuthError('');
                  }}
                  className="rp-btn rp-btn-ghost rp-btn-md"
                >
                  Andere Mail
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSendMagicLink} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold rp-text-2 mb-1.5">
                  E-Mail-Adresse
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="deine@email.de"
                  className="rp-input"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={authLoading}
                className="rp-btn rp-btn-primary rp-btn-md w-full uppercase tracking-wider"
              >
                <span
                  key={authLoading ? 'auth-sending' : 'auth-idle'}
                  className={`rp-icon-swap ${authLoading ? 'animate-spin' : ''}`}
                >
                  <TravelIcon
                    name={authLoading ? 'refresh' : 'mail'}
                    className="w-3.5 h-3.5"
                    strokeWidth={2.2}
                  />
                </span>
                <span>{authLoading ? 'Sende Daten...' : 'Magic-Link anfordern'}</span>
              </button>
            </form>
          )}

          <p className="mt-5 text-[11px] rp-text-3 leading-relaxed text-center">
            100 % passwortlos wie im RADAR-Lernsystem: Bestehende Rollen werden automatisch erkannt, neue E-Mail-Adressen starten direkt mit eigenem, isoliertem Reisebereich (max. 3 aktive Reisen).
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
      <div
        data-theme={theme}
        className="rp-root min-h-[100dvh] w-full max-w-[100vw] overflow-x-hidden font-sans flex flex-col items-center justify-center p-6"
      >
        <TravelThemeStyles />
        <div className="w-12 h-12 rounded-[14px] rp-brand-orb flex items-center justify-center motion-safe:animate-pulse mb-4">
          <TravelIcon name="compass" className="w-6 h-6" strokeWidth={2} />
        </div>
        <p className="text-xs font-bold uppercase tracking-widest text-center rp-text-brand">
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
      <div
        data-theme={theme}
        className="rp-root min-h-[100dvh] w-full max-w-[100vw] overflow-x-hidden font-sans flex items-center justify-center p-3.5 sm:p-4"
      >
        <TravelThemeStyles />
        <div className="w-full max-w-md rp-card rp-border-danger rounded-[24px] p-5 sm:p-6 text-center space-y-4 min-w-0">
          <div className="w-11 h-11 mx-auto rounded-[12px] rp-badge-danger border flex items-center justify-center">
            <TravelIcon name="alert" className="w-5 h-5" strokeWidth={2.1} />
          </div>
          <h2 className="text-base sm:text-lg font-bold rp-text-danger">
            Zugangsprüfung fehlgeschlagen
          </h2>
          <p className="text-xs rp-text-2 leading-relaxed break-words">{roleError}</p>
          <div className="flex flex-wrap gap-2 justify-center pt-2">
            <button
              type="button"
              onClick={() => loadOrRegisterRole(session.user.id)}
              className="rp-btn rp-btn-primary rp-btn-sm"
            >
              <TravelIcon name="refresh" className="w-3.5 h-3.5" strokeWidth={2.2} />
              <span>Erneut prüfen</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="rp-btn rp-btn-secondary rp-btn-sm"
            >
              <TravelIcon name="logout" className="w-3.5 h-3.5" strokeWidth={2.1} />
              <span>Abmelden</span>
            </button>
            {onExitTravel && (
              <button
                type="button"
                onClick={onExitTravel}
                className="rp-btn rp-btn-ghost rp-btn-sm"
              >
                <TravelIcon name="arrowLeft" className="w-3.5 h-3.5" strokeWidth={2.2} />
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
      <div
        data-theme={theme}
        className="rp-root min-h-[100dvh] w-full max-w-[100vw] overflow-x-hidden font-sans flex items-center justify-center p-3.5 sm:p-4"
      >
        <TravelThemeStyles />
        <div className="w-full max-w-md rp-card rp-border-highlight rounded-[24px] p-5 sm:p-6 text-center space-y-4 min-w-0">
          <div className="w-11 h-11 mx-auto rounded-[12px] rp-badge-highlight border flex items-center justify-center">
            <TravelIcon name="lock" className="w-5 h-5" strokeWidth={2.1} />
          </div>
          <h2 className="text-base sm:text-lg font-bold rp-text-highlight">
            Reiseplaner-Zugang aktuell inaktiv
          </h2>
          <p className="text-xs rp-text-2 leading-relaxed break-words">
            Dein Konto (<span className="font-semibold rp-text-1 break-all">{session.user.email}</span>) hat aktuell die Rolle{' '}
            <span className="font-semibold rp-text-highlight">{meta.label}</span> mit Status{' '}
            <span className="font-semibold rp-text-highlight">{roleRow?.status || 'inaktiv'}</span>.
            {expiredAtText ? ` Ablaufzeitpunkt: ${expiredAtText}.` : ''}
          </p>
          <div className="flex flex-wrap gap-2 justify-center pt-2">
            <button
              type="button"
              onClick={handleSignOut}
              className="rp-btn rp-btn-secondary rp-btn-sm"
            >
              <TravelIcon name="logout" className="w-3.5 h-3.5" strokeWidth={2.1} />
              <span>Abmelden</span>
            </button>
            {onExitTravel && (
              <button
                type="button"
                onClick={onExitTravel}
                className="rp-btn rp-btn-primary rp-btn-sm"
              >
                <TravelIcon name="arrowLeft" className="w-3.5 h-3.5" strokeWidth={2.2} />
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
