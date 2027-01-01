// =============================================================================
// SONAR_RADAR (radar-nihongo) – Stufe 8.1i: Zentrales UI-Kit, Theme & Icon-Set
// Datei: src/travel/TravelUiKit.jsx
// Zweck: Einheitliches Design-Fundament für alle /reiseplaner-Ansichten:
//        - Hell-/Dunkel-Modus (Light & Dark Theme via CSS-Tokens + localStorage)
//        - Reduziertes 4-Farben-System (Neutral, Hauptfarbe Brand/Emerald,
//          Markerfarbe Stahlblau/Cyan, Highlightfarbe Amber)
//        - Einheitliches 4-Varianten-Button-System (primary, secondary, ghost,
//          danger) mit einheitlichen Höhen & konzentrischen Radien
//        - Einfarbige, stilisierte Line-SVG-Icons (0 bunte Emojis, 0 npm-Deps)
//        - Subtiler Icon-Blur-Übergang mit prefers-reduced-motion & Scroll-Fade
// =============================================================================

import React, { useEffect, useState, useCallback } from 'react';

const THEME_STORAGE_KEY = 'sonar_travel_theme_v1';

export function useTravelTheme() {
  const [theme, setTheme] = useState(() => {
    if (typeof window === 'undefined') return 'dark';
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
      if (
        window.matchMedia &&
        window.matchMedia('(prefers-color-scheme: light)').matches
      ) {
        return 'light';
      }
    } catch {
      // Fallback auf Dark Mode
    }
    return 'dark';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignorieren
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  return { theme, setTheme, toggleTheme };
}

export const TRAVEL_THEME_CSS = `
  /* ========================================================================= */
  /* LAYOUT-STABILITÄT: VERHINDERT BREITEN-SPRINGEN BEIM TAB-WECHSEL           */
  /* (Hebt Vite-Standard body{display:flex} / #root Shrink-Wrap gezielt auf)   */
  /* ========================================================================= */
  @media (min-width: 640px) {
    html:has(.rp-root) {
      scrollbar-gutter: stable;
    }
  }
  body:has(.rp-root) {
    display: block;
    width: 100%;
    max-width: 100%;
    margin: 0;
  }
  #root:has(.rp-root) {
    display: block;
    width: 100%;
    max-width: 100%;
    margin: 0;
    padding: 0;
    text-align: left;
  }
  div:has(.rp-root) {
    width: 100%;
    max-width: 100%;
  }

  /* ========================================================================= */
  /* FARBSYSTEM: 2 HAUPTFARBEN (NEUTRAL + BRAND), 1 MARKER, 1 HIGHLIGHT        */
  /* ========================================================================= */
  .rp-root {
    width: 100%;
    min-width: 100%;
    --rp-bg-0: #090d14;
    --rp-bg-1: #101622;
    --rp-bg-2: #161f30;
    --rp-bg-3: #1f2a40;
    --rp-bg-header: rgba(16, 22, 34, 0.94);
    --rp-bg-input: #0b1019;
    --rp-bg-backdrop: rgba(3, 6, 12, 0.76);

    --rp-text-1: #f3f6fb;
    --rp-text-2: #b8c2d4;
    --rp-text-3: #8390a8;

    --rp-border: rgba(255, 255, 255, 0.10);
    --rp-border-strong: rgba(255, 255, 255, 0.18);

    /* Hauptfarbe 2: Brand (gedecktes SONAR-Emerald in oklch + Hex-Fallback) */
    --rp-brand: #10946d;
    --rp-brand-solid: oklch(0.60 0.13 166);
    --rp-brand-hover: oklch(0.65 0.13 166);
    --rp-brand-grad: linear-gradient(135deg in oklch, oklch(0.60 0.13 166), oklch(0.55 0.12 182));
    --rp-brand-grad-hover: linear-gradient(135deg in oklch, oklch(0.65 0.13 166), oklch(0.60 0.12 182));
    --rp-brand-soft: oklch(0.62 0.13 166 / 0.15);
    --rp-brand-border: oklch(0.68 0.13 166 / 0.38);
    --rp-brand-text: oklch(0.84 0.10 166);
    --rp-brand-on: #ffffff;

    /* Markerfarbe: Stahlblau / Cyan (Buchungsnummern, aktive Links & Fokus) */
    --rp-marker-soft: oklch(0.68 0.10 225 / 0.14);
    --rp-marker-border: oklch(0.72 0.10 225 / 0.36);
    --rp-marker-text: oklch(0.85 0.08 225);

    /* Highlightfarbe: Amber (Sync-Schutz, Offline-Hinweis, Sortier-Modus) */
    --rp-highlight-soft: oklch(0.74 0.13 78 / 0.15);
    --rp-highlight-border: oklch(0.78 0.13 78 / 0.38);
    --rp-highlight-text: oklch(0.88 0.09 78);

    /* Destruktive Aktionen & Fehler (gedecktes Rot, sparsam) */
    --rp-danger-soft: oklch(0.63 0.16 24 / 0.14);
    --rp-danger-border: oklch(0.68 0.16 24 / 0.36);
    --rp-danger-text: oklch(0.86 0.10 24);

    color-scheme: dark;
    background-color: var(--rp-bg-0);
    color: var(--rp-text-1);
  }

  .rp-root[data-theme="light"] {
    --rp-bg-0: #f3f5f8;
    --rp-bg-1: #ffffff;
    --rp-bg-2: #edf1f6;
    --rp-bg-3: #e2e8f0;
    --rp-bg-header: rgba(255, 255, 255, 0.94);
    --rp-bg-input: #f7f9fc;
    --rp-bg-backdrop: rgba(15, 23, 42, 0.45);

    --rp-text-1: #0f172a;
    --rp-text-2: #475569;
    --rp-text-3: #64748b;

    --rp-border: rgba(15, 23, 42, 0.10);
    --rp-border-strong: rgba(15, 23, 42, 0.18);

    --rp-brand: #0c7f5d;
    --rp-brand-solid: oklch(0.53 0.13 166);
    --rp-brand-hover: oklch(0.48 0.13 166);
    --rp-brand-grad: linear-gradient(135deg in oklch, oklch(0.54 0.13 166), oklch(0.49 0.12 182));
    --rp-brand-grad-hover: linear-gradient(135deg in oklch, oklch(0.49 0.13 166), oklch(0.44 0.12 182));
    --rp-brand-soft: oklch(0.55 0.13 166 / 0.11);
    --rp-brand-border: oklch(0.52 0.13 166 / 0.32);
    --rp-brand-text: oklch(0.42 0.12 166);
    --rp-brand-on: #ffffff;

    --rp-marker-soft: oklch(0.55 0.11 225 / 0.10);
    --rp-marker-border: oklch(0.52 0.11 225 / 0.30);
    --rp-marker-text: oklch(0.42 0.11 225);

    --rp-highlight-soft: oklch(0.68 0.14 75 / 0.13);
    --rp-highlight-border: oklch(0.62 0.14 75 / 0.36);
    --rp-highlight-text: oklch(0.47 0.12 68);

    --rp-danger-soft: oklch(0.58 0.17 24 / 0.10);
    --rp-danger-border: oklch(0.55 0.17 24 / 0.32);
    --rp-danger-text: oklch(0.48 0.16 24);

    color-scheme: light;
    background-color: var(--rp-bg-0);
    color: var(--rp-text-1);
  }

  /* ========================================================================= */
  /* FLÄCHEN, TEXTE & RAHMEN                                                   */
  /* ========================================================================= */
  .rp-surface-0 { background-color: var(--rp-bg-0); }
  .rp-surface-1 { background-color: var(--rp-bg-1); }
  .rp-surface-2 { background-color: var(--rp-bg-2); }
  .rp-surface-3 { background-color: var(--rp-bg-3); }
  .rp-header-bar {
    background-color: var(--rp-bg-header);
    border-color: var(--rp-border);
  }
  .rp-backdrop { background-color: var(--rp-bg-backdrop); }

  .rp-text-1 { color: var(--rp-text-1); }
  .rp-text-2 { color: var(--rp-text-2); }
  .rp-text-3 { color: var(--rp-text-3); }
  .rp-text-brand { color: var(--rp-brand-text); }
  .rp-text-marker { color: var(--rp-marker-text); }
  .rp-text-highlight { color: var(--rp-highlight-text); }
  .rp-text-danger { color: var(--rp-danger-text); }

  .rp-border { border-color: var(--rp-border); }
  .rp-border-strong { border-color: var(--rp-border-strong); }
  .rp-border-brand { border-color: var(--rp-brand-border); }
  .rp-border-marker { border-color: var(--rp-marker-border); }
  .rp-border-highlight { border-color: var(--rp-highlight-border); }
  .rp-border-danger { border-color: var(--rp-danger-border); }

  .rp-brand-orb {
    background: var(--rp-brand-soft);
    border: 1px solid var(--rp-brand-border);
    color: var(--rp-brand-text);
  }

  .rp-detail-head {
    background: linear-gradient(90deg, var(--rp-brand-soft), var(--rp-bg-1) 70%);
    border-bottom: 1px solid var(--rp-border);
  }
  .rp-detail-head-locked {
    background: linear-gradient(90deg, var(--rp-highlight-soft), var(--rp-bg-1) 70%);
    border-bottom: 1px solid var(--rp-border);
  }

  /* ========================================================================= */
  /* EINHEITLICHES BUTTON-SYSTEM (STRIKT 4 VARIANTEN + 2 GRÖSSEN)              */
  /* ========================================================================= */
  .rp-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.375rem;
    border-radius: 10px;
    border: 1px solid transparent;
    font-size: 0.75rem;
    font-weight: 700;
    line-height: 1.15;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease, opacity 150ms ease, filter 150ms ease;
  }
  .rp-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }
  .rp-btn:focus-visible {
    outline: 2px solid var(--rp-marker-text);
    outline-offset: 2px;
  }

  .rp-btn-sm {
    min-height: 36px;
    padding: 0.45rem 0.75rem;
  }
  .rp-btn-md {
    min-height: 44px;
    padding: 0.625rem 1rem;
  }
  .rp-btn-icon {
    min-width: 36px;
    height: 36px;
    padding: 0;
  }
  .rp-btn-icon-md {
    min-width: 44px;
    height: 44px;
    padding: 0;
  }
  /* Utility-Vorrang trotz nachgelagertem <style>-Tag (CSS-Kaskade mit Tailwind) */
  .rp-btn.whitespace-normal {
    white-space: normal;
  }
  .rp-btn.text-\\[11px\\] {
    font-size: 11px;
  }
  .rp-btn.p-0 {
    padding: 0;
  }
  @media (min-width: 640px) {
    .rp-btn-icon.sm\\:w-auto {
      width: auto;
    }
    .rp-btn-icon.sm\\:px-3 {
      padding-left: 0.75rem;
      padding-right: 0.75rem;
    }
    .rp-input.sm\\:w-56 {
      width: 14rem;
    }
  }

  /* Variante 1: Primary (Hauptfarbe Brand) */
  .rp-btn-primary {
    background: var(--rp-brand);
    background: var(--rp-brand-grad);
    border-color: var(--rp-brand-border);
    color: var(--rp-brand-on);
  }
  .rp-btn-primary:hover:not(:disabled) {
    background: var(--rp-brand-hover);
    background: var(--rp-brand-grad-hover);
  }

  /* Variante 2: Secondary (Neutrale Fläche + dezenter Rahmen) */
  .rp-btn-secondary {
    background-color: var(--rp-bg-2);
    border-color: var(--rp-border);
    color: var(--rp-text-1);
  }
  .rp-btn-secondary:hover:not(:disabled) {
    background-color: var(--rp-bg-3);
    border-color: var(--rp-border-strong);
  }

  /* Variante 3: Ghost (Transparent – Schließen, dezente Inline-Aktionen) */
  .rp-btn-ghost {
    background-color: transparent;
    border-color: transparent;
    color: var(--rp-text-2);
  }
  .rp-btn-ghost:hover:not(:disabled) {
    background-color: var(--rp-bg-2);
    color: var(--rp-text-1);
  }

  /* Variante 4: Danger (Löschen / Widerrufen / Abmelden) */
  .rp-btn-danger {
    background-color: var(--rp-danger-soft);
    border-color: var(--rp-danger-border);
    color: var(--rp-danger-text);
  }
  .rp-btn-danger:hover:not(:disabled) {
    filter: brightness(1.08);
  }

  /* Zustandserweiterungen für aktive Marker-/Highlight-Schalter */
  .rp-btn-marker {
    background-color: var(--rp-marker-soft);
    border-color: var(--rp-marker-border);
    color: var(--rp-marker-text);
  }
  .rp-btn-marker:hover:not(:disabled) {
    filter: brightness(1.08);
  }
  .rp-btn-highlight {
    background-color: var(--rp-highlight-soft);
    border-color: var(--rp-highlight-border);
    color: var(--rp-highlight-text);
  }
  .rp-btn-highlight:hover:not(:disabled) {
    filter: brightness(1.08);
  }

  /* ========================================================================= */
  /* FILTER-PILLS, BADGES & INPUTS                                             */
  /* ========================================================================= */
  .rp-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 34px;
    padding: 0.35rem 0.7rem;
    border-radius: 9999px;
    border: 1px solid var(--rp-border);
    background-color: var(--rp-bg-1);
    color: var(--rp-text-2);
    font-size: 0.75rem;
    font-weight: 700;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
  }
  .rp-pill:hover:not(:disabled) {
    background-color: var(--rp-bg-2);
    color: var(--rp-text-1);
  }
  .rp-pill-active {
    background: var(--rp-brand);
    background: var(--rp-brand-grad);
    border-color: var(--rp-brand-border);
    color: var(--rp-brand-on);
  }
  .rp-pill-active:hover:not(:disabled) {
    background: var(--rp-brand-grad-hover);
    color: var(--rp-brand-on);
  }

  .rp-badge {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.125rem 0.45rem;
    border-radius: 6px;
    border: 1px solid var(--rp-border);
    font-size: 0.65rem;
    font-weight: 700;
    line-height: 1.25;
    white-space: nowrap;
  }
  .rp-badge-neutral {
    background-color: var(--rp-bg-2);
    border-color: var(--rp-border);
    color: var(--rp-text-2);
  }
  .rp-badge-brand {
    background-color: var(--rp-brand-soft);
    border-color: var(--rp-brand-border);
    color: var(--rp-brand-text);
  }
  .rp-badge-marker {
    background-color: var(--rp-marker-soft);
    border-color: var(--rp-marker-border);
    color: var(--rp-marker-text);
  }
  .rp-badge-highlight {
    background-color: var(--rp-highlight-soft);
    border-color: var(--rp-highlight-border);
    color: var(--rp-highlight-text);
  }
  .rp-badge-danger {
    background-color: var(--rp-danger-soft);
    border-color: var(--rp-danger-border);
    color: var(--rp-danger-text);
  }

  .rp-input {
    width: 100%;
    padding: 0.55rem 0.75rem;
    border-radius: 10px;
    background-color: var(--rp-bg-input);
    border: 1px solid var(--rp-border);
    color: var(--rp-text-1);
    font-size: 0.875rem;
    transition: border-color 150ms ease, background-color 150ms ease;
  }
  .rp-input-sm {
    padding: 0.45rem 0.65rem;
    font-size: 0.75rem;
  }
  .rp-input::placeholder {
    color: var(--rp-text-3);
  }
  .rp-input:focus {
    outline: none;
    border-color: var(--rp-brand-border);
  }

  /* Karten & Interaktion */
  .rp-card {
    background-color: var(--rp-bg-1);
    border: 1px solid var(--rp-border);
  }
  .rp-card-interactive {
    background-color: var(--rp-bg-1);
    border: 1px solid var(--rp-border);
    transition: background-color 150ms ease, border-color 150ms ease;
  }
  .rp-card-interactive:hover {
    background-color: var(--rp-bg-2);
    border-color: var(--rp-border-strong);
  }
  .rp-card-inset {
    background-color: var(--rp-bg-input);
    border: 1px solid var(--rp-border);
  }

  /* Konsistente Container-Breite über alle Tabs hinweg (kein Springen) */
  .rp-root .max-w-5xl {
    width: 100%;
    max-width: 64rem;
  }

  /* Weiche Scroll-Kanten (Regel 6) */
  .rp-no-scrollbar {
    scrollbar-width: none;
    -ms-overflow-style: none;
  }
  .rp-no-scrollbar::-webkit-scrollbar {
    display: none;
  }
  .rp-scroll-fade-x {
    -webkit-mask-image: linear-gradient(to right, transparent 0, #000 10px, #000 calc(100% - 10px), transparent 100%);
    mask-image: linear-gradient(to right, transparent 0, #000 10px, #000 calc(100% - 10px), transparent 100%);
  }
  @media (min-width: 640px) {
    .rp-scroll-fade-x {
      -webkit-mask-image: none;
      mask-image: none;
    }
  }

  /* Icon-Wechsel mit subtiler Unschärfe (Regel 7 + prefers-reduced-motion) */
  .rp-icon-swap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    animation: rpIconBlurIn 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }
  @keyframes rpIconBlurIn {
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
    .rp-icon-swap {
      animation: none;
      filter: none;
      transform: none;
    }
  }
`;

export function TravelThemeStyles() {
  return <style>{TRAVEL_THEME_CSS}</style>;
}

// =============================================================================
// EINFARBIGE STILISIERTE LINE-SVG-ICONS (0 BUNTE EMOJIS)
// =============================================================================

export function TravelIcon({
  name,
  className = 'w-4 h-4',
  strokeWidth = 2,
}) {
  const common = {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
    className: `${className} shrink-0`,
  };

  switch (name) {
    case 'compass':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
        </svg>
      );
    case 'pin':
      return (
        <svg {...common}>
          <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="3" />
        </svg>
      );
    case 'ticket':
      return (
        <svg {...common}>
          <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
          <path d="M13 5v2" />
          <path d="M13 17v2" />
          <path d="M13 11v2" />
        </svg>
      );
    case 'sparkles':
      return (
        <svg {...common}>
          <path d="M12 3 9.8 9.2 3.5 11.5l6.3 2.3L12 20l2.2-6.2 6.3-2.3-6.3-2.3Z" />
          <path d="M19 3v4" />
          <path d="M21 5h-4" />
        </svg>
      );
    case 'menu':
      return (
        <svg {...common}>
          <path d="M4 7h16" />
          <path d="M4 12h16" />
          <path d="M4 17h16" />
        </svg>
      );
    case 'close':
      return (
        <svg {...common}>
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      );
    case 'chevronDown':
      return (
        <svg {...common}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      );
    case 'chevronRight':
      return (
        <svg {...common}>
          <path d="m9 18 6-6-6-6" />
        </svg>
      );
    case 'arrowLeft':
      return (
        <svg {...common}>
          <path d="m12 19-7-7 7-7" />
          <path d="M19 12H5" />
        </svg>
      );
    case 'arrowUp':
      return (
        <svg {...common}>
          <path d="m18 15-6-6-6 6" />
        </svg>
      );
    case 'arrowDown':
      return (
        <svg {...common}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      );
    case 'sun':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2" />
          <path d="M12 20v2" />
          <path d="m4.93 4.93 1.41 1.41" />
          <path d="m17.66 17.66 1.41 1.41" />
          <path d="M2 12h2" />
          <path d="M20 12h2" />
          <path d="m6.34 17.66-1.41 1.41" />
          <path d="m19.07 4.93-1.41 1.41" />
        </svg>
      );
    case 'moon':
      return (
        <svg {...common}>
          <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
        </svg>
      );
    case 'refresh':
      return (
        <svg {...common}>
          <path d="M21 12a9 9 0 1 1-2.64-6.36" />
          <path d="M21 3v6h-6" />
        </svg>
      );
    case 'plus':
      return (
        <svg {...common}>
          <path d="M12 5v14" />
          <path d="M5 12h14" />
        </svg>
      );
    case 'flight':
      return (
        <svg {...common}>
          <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2Z" />
        </svg>
      );
    case 'train':
      return (
        <svg {...common}>
          <rect x="5" y="3" width="14" height="14" rx="3" />
          <path d="M5 11h14" />
          <path d="M9 17 7 21" />
          <path d="M15 17 17 21" />
          <circle cx="9" cy="14" r="0.8" fill="currentColor" />
          <circle cx="15" cy="14" r="0.8" fill="currentColor" />
        </svg>
      );
    case 'ferry':
      return (
        <svg {...common}>
          <path d="M2 20c2-1 4-1 6 0s4 1 6 0 4-1 6 0" />
          <path d="M4 16 3 11h18l-1 5" />
          <path d="M7 11V6h10v5" />
          <path d="M10 6V4h4v2" />
        </svg>
      );
    case 'hotel':
      return (
        <svg {...common}>
          <path d="M3 7v11" />
          <path d="M21 18v-5a3 3 0 0 0-3-3H3" />
          <path d="M3 14h18" />
          <circle cx="7.5" cy="10.5" r="1.5" />
        </svg>
      );
    case 'car_rental':
      return (
        <svg {...common}>
          <path d="M5 14 7 8h10l2 6" />
          <rect x="3" y="14" width="18" height="4" rx="1.5" />
          <circle cx="7" cy="18" r="1.5" />
          <circle cx="17" cy="18" r="1.5" />
        </svg>
      );
    case 'suitcase':
      return (
        <svg {...common}>
          <rect x="4" y="7" width="16" height="13" rx="2" />
          <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
          <path d="M4 12h16" />
        </svg>
      );
    case 'file':
      return (
        <svg {...common}>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
          <path d="M14 2v6h6" />
          <path d="M8 13h8" />
          <path d="M8 17h5" />
        </svg>
      );
    case 'qr':
      return (
        <svg {...common}>
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <path d="M14 14h3v3" />
          <path d="M20 14v6h-6" />
        </svg>
      );
    case 'idCard':
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="9" cy="11" r="2" />
          <path d="M6.5 16c.6-1.2 1.5-1.8 2.5-1.8s1.9.6 2.5 1.8" />
          <path d="M14 10h4" />
          <path d="M14 14h3" />
        </svg>
      );
    case 'table':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 10h18" />
          <path d="M9 4v16" />
        </svg>
      );
    case 'folder':
      return (
        <svg {...common}>
          <path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
        </svg>
      );
    case 'cloud':
      return (
        <svg {...common}>
          <path d="M17.5 19H7a4 4 0 0 1-.5-7.97A5.5 5.5 0 0 1 17.2 9.5a3.5 3.5 0 0 1 .3 9.5Z" />
        </svg>
      );
    case 'wifiOff':
      return (
        <svg {...common}>
          <path d="M2 2 22 22" />
          <path d="M8.5 16.5a5 5 0 0 1 7 0" />
          <path d="M5 12.5a10 10 0 0 1 5.17-2.39" />
          <path d="M12 20h.01" />
        </svg>
      );
    case 'save':
      return (
        <svg {...common}>
          <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" />
          <path d="M17 21v-8H7v8" />
          <path d="M7 3v5h8" />
        </svg>
      );
    case 'lock':
      return (
        <svg {...common}>
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
      );
    case 'unlock':
      return (
        <svg {...common}>
          <rect x="4" y="11" width="16" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 7.6-1.7" />
        </svg>
      );
    case 'copy':
      return (
        <svg {...common}>
          <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
          <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
        </svg>
      );
    case 'check':
      return (
        <svg {...common}>
          <path d="M20 6 9 17l-5-5" />
        </svg>
      );
    case 'edit':
      return (
        <svg {...common}>
          <path d="M12 20h9" />
          <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
        </svg>
      );
    case 'trash':
      return (
        <svg {...common}>
          <path d="M3 6h18" />
          <path d="M8 6V4h8v2" />
          <path d="M6 6l1 14a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-14" />
          <path d="M10 11v6" />
          <path d="M14 11v6" />
        </svg>
      );
    case 'map':
      return (
        <svg {...common}>
          <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21 3 6" />
          <path d="M9 3v15" />
          <path d="M15 6v15" />
        </svg>
      );
    case 'externalLink':
      return (
        <svg {...common}>
          <path d="M7 17 17 7" />
          <path d="M7 7h10v10" />
        </svg>
      );
    case 'share':
      return (
        <svg {...common}>
          <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
          <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
        </svg>
      );
    case 'users':
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3" />
          <path d="M3 19a6 6 0 0 1 12 0" />
          <circle cx="17" cy="9" r="2.5" />
          <path d="M17 14.5a4.5 4.5 0 0 1 4 4.5" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...common}>
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
        </svg>
      );
    case 'settings':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
        </svg>
      );
    case 'search':
      return (
        <svg {...common}>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      );
    case 'grip':
      return (
        <svg {...common}>
          <circle cx="9" cy="6" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="15" cy="6" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="9" cy="12" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="15" cy="12" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="9" cy="18" r="1.2" fill="currentColor" stroke="none" />
          <circle cx="15" cy="18" r="1.2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'sort':
      return (
        <svg {...common}>
          <path d="m7 15 5 5 5-5" />
          <path d="m7 9 5-5 5 5" />
        </svg>
      );
    case 'reset':
      return (
        <svg {...common}>
          <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
          <path d="M3 3v5h5" />
        </svg>
      );
    case 'alert':
      return (
        <svg {...common}>
          <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
          <path d="M12 9v4" />
          <path d="M12 17h.01" />
        </svg>
      );
    case 'info':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 16v-4" />
          <path d="M12 8h.01" />
        </svg>
      );
    case 'mail':
      return (
        <svg {...common}>
          <rect width="20" height="16" x="2" y="4" rx="2" />
          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        </svg>
      );
    case 'logout':
      return (
        <svg {...common}>
          <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
          <path d="m16 17 5-5-5-5" />
          <path d="M21 12H9" />
        </svg>
      );
    case 'calendar':
      return (
        <svg {...common}>
          <rect x="3" y="4" width="18" height="18" rx="2" />
          <path d="M16 2v4" />
          <path d="M8 2v4" />
          <path d="M3 10h18" />
        </svg>
      );
    case 'clock':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case 'upload':
      return (
        <svg {...common}>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <path d="m17 8-5-5-5 5" />
          <path d="M12 3v12" />
        </svg>
      );
    default:
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4" />
        </svg>
      );
  }
}

export function CategoryIcon({ category, className = 'w-4 h-4', strokeWidth = 2 }) {
  const map = {
    all: 'compass',
    flight: 'flight',
    train: 'train',
    ferry: 'ferry',
    hotel: 'hotel',
    car_rental: 'car_rental',
    activity: 'pin',
  };
  return (
    <TravelIcon
      name={map[category] || 'suitcase'}
      className={className}
      strokeWidth={strokeWidth}
    />
  );
}

export function DocIcon({ category, className = 'w-4 h-4', strokeWidth = 2 }) {
  const map = {
    qr: 'qr',
    identity: 'idCard',
    airport_id: 'idCard',
    flight: 'flight',
    train: 'train',
    ferry: 'ferry',
    car_rental: 'car_rental',
    hotel: 'hotel',
    planning: 'table',
    all: 'folder',
  };
  return (
    <TravelIcon
      name={map[category] || 'file'}
      className={className}
      strokeWidth={strokeWidth}
    />
  );
}
