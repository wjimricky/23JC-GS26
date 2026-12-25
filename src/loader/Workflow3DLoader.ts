/* ============================================================================
 * GROS GRAINS — GESTION & ÉPICES
 * Preloader plein écran (progression réelle) → Choix d'espace (Admin / Modérateur)
 * → Connexion vérifiée côté serveur (aucun mot de passe dans le code client).
 * ============================================================================ */

export type SpaceRole = 'admin' | 'moderator';

interface RoleServerStatus {
  configured: boolean;
  setupRequired: boolean;
  source: 'env' | 'store' | 'none';
}

interface AuthPermissions {
  role: SpaceRole;
  label: string;
  canManageUsers: boolean;
  canManageSettings: boolean;
  canViewFinances: boolean;
  canDeleteData: boolean;
  canResetSite: boolean;
  canOperateLots: boolean;
  canViewDashboard: boolean;
}

interface VerifiedSession {
  token: string;
  user: {username: string; role: SpaceRole};
  permissions: AuthPermissions;
  expiresAt: number;
}

type LoaderWin = Window & {
  __appLoaderStart?: number;
  __appLoaderReady?: boolean;
  __enterApp?: () => void;
  __hideAppLoader?: (force?: boolean) => void;
  __syncScrollLock?: () => void;
  __disposeAppLoader3D?: () => void;
  __authSession?: {
    getUser: () => VerifiedSession['user'] | null;
    getPermissions: () => AuthPermissions | null;
    isAuthenticated: () => boolean;
    authFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;
    logout: () => Promise<void>;
    openGate: () => void;
  };
};

interface TimelineStep {
  key: string;
  label: string;
  activeText: string;
  errorLabel: string;
}

/* ============================================================================
 * 0. MINI DESIGN SYSTEM (tokens, étapes, délais)
 * ============================================================================ */
const TIMELINE_STEPS: readonly TimelineStep[] = [
  {
    key: 'reception-paddy',
    label: 'Réception paddy',
    activeText: 'Initialisation de l’application…',
    errorLabel: 'Impossible d’initialiser le document.',
  },
  {
    key: 'decorticage',
    label: 'Décorticage',
    activeText: 'Chargement des polices et styles…',
    errorLabel: 'Échec du chargement des ressources visuelles.',
  },
  {
    key: 'reception',
    label: 'Réception',
    activeText: 'Vérification du service d’accès…',
    errorLabel: 'Le serveur d’authentification ne répond pas.',
  },
  {
    key: 'triage',
    label: 'Triage',
    activeText: 'Contrôle des services opérationnels…',
    errorLabel: 'Impossible de vérifier les services API.',
  },
  {
    key: 'entreposage',
    label: 'Entreposage',
    activeText: 'Préparation de l’espace de travail…',
    errorLabel: 'L’interface principale met trop de temps à se charger.',
  },
  {
    key: 'livraisons',
    label: 'Livraisons',
    activeText: 'Finalisation de la session…',
    errorLabel: 'Échec de la vérification finale.',
  },
];

const SPACE_META: Record<
  SpaceRole,
  {
    title: string;
    subtitle: string;
    cta: string;
    scope: string;
    setupHint: string;
  }
> = {
  admin: {
    title: 'Admin',
    subtitle: 'Gestion complète, utilisateurs, paramètres, finances.',
    cta: 'Accéder à l’espace Admin',
    scope: 'Accès complet vérifié côté serveur',
    setupHint: 'Configuration initiale requise',
  },
  moderator: {
    title: 'Modérateur',
    subtitle: 'Saisie et suivi des opérations.',
    cta: 'Accéder à l’espace Modérateur',
    scope: 'Accès opérationnel vérifié côté serveur',
    setupHint: 'Configuration initiale requise',
  },
};

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgIcon(paths: readonly string[], size = 20, strokeWidth = 1.8): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', String(strokeWidth));
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of paths) {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  }
  return svg;
}

const ICONS = {
  brand: [
    'M12 21V9',
    'M12 9c-2.6 0-4.2-1.6-4.2-4.2C10.4 4.8 12 6.4 12 9z',
    'M12 9c2.6 0 4.2-1.6 4.2-4.2C13.6 4.8 12 6.4 12 9z',
    'M12 14c-2.6 0-4.2-1.6-4.2-4.2C10.4 9.8 12 11.4 12 14z',
    'M12 14c2.6 0 4.2-1.6 4.2-4.2C13.6 9.8 12 11.4 12 14z',
  ],
  admin: [
    'M12 3l7 3v6c0 4.8-3 8.1-7 9-4-.9-7-4.2-7-9V6l7-3z',
    'M9.2 12.2l2 2 3.8-4.2',
  ],
  moderator: [
    'M9 4h6a1 1 0 0 1 1 1v2H8V5a1 1 0 0 1 1-1z',
    'M8 6H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-2',
    'M8.5 12h7',
    'M8.5 16h4.5',
  ],
  arrowRight: ['M5 12h14', 'M13 6l6 6-6 6'],
  arrowLeft: ['M19 12H5', 'M11 18l-6-6 6-6'],
  alert: ['M12 9v4', 'M12 17h.01', 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z'],
  retry: ['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5'],
  eye: ['M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z'],
  eyeOff: [
    'M3 3l18 18',
    'M10.6 10.6a2 2 0 0 0 2.8 2.8',
    'M9.9 5.2A10.7 10.7 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.1 4.1',
    'M6.6 6.6C4 8.3 2 12 2 12s3.5 7 10 7a10.2 10.2 0 0 0 4.3-.9',
  ],
  sun: [
    'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
    'M12 2v2',
    'M12 20v2',
    'M4.9 4.9l1.4 1.4',
    'M17.7 17.7l1.4 1.4',
    'M2 12h2',
    'M20 12h2',
    'M6.3 17.7l-1.4 1.4',
    'M19.1 4.9l-1.4 1.4',
  ],
  moon: ['M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'],
  lock: [
    'M7 11V7a5 5 0 0 1 10 0v4',
    'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z',
  ],
} as const;

/* ============================================================================
 * 1. STYLES (plein écran, sans carte flottante sur le preloader, clair/sombre)
 * ============================================================================ */
function injectStyles(): void {
  const styleId = 'gg-gate-css';
  for (const oldId of ['iso-rice-loader-css', 'editorial-rice-loader-css', styleId]) {
    const old = document.getElementById(oldId);
    if (old) old.remove();
  }

  const css = `
#app-loader,
html[data-t="l"] #app-loader {
  /* Palette métier sobre (riz & épices), avec respect des variables live du site */
  --gs-bg: var(--bg, #F7F6F2);
  --gs-sf: var(--sf, #FFFFFF);
  --gs-sf-alt: var(--inp, #EFEDE6);
  --gs-bd: var(--ln, #DDD9CE);
  --gs-ink: var(--ink, #181A17);
  --gs-mut: var(--mut, #565A52);
  --gs-accent: var(--p, #1F5E45);
  --gs-accent-hv: color-mix(in srgb, var(--gs-accent) 88%, #000000);
  --gs-accent-soft: color-mix(in srgb, var(--gs-accent) 9%, var(--gs-sf));
  --gs-on: var(--on, #FFFFFF);
  --gs-ok: var(--ok, #166534);
  --gs-err: var(--no, #B42318);
  --gs-err-bg: color-mix(in srgb, var(--gs-err) 9%, var(--gs-sf));
  --gs-focus: color-mix(in srgb, var(--gs-accent) 26%, transparent);
  --gs-font: var(--font-family, "Schibsted Grotesk", system-ui, -apple-system, sans-serif);
  --gs-font-head: var(--heading-font, var(--gs-font));
  --gs-mono: "JetBrains Mono", ui-monospace, SFMono-Regular, monospace;
  --gs-ease: cubic-bezier(0.2, 0, 0, 1);

  position: fixed !important;
  inset: 0 !important;
  width: 100% !important;
  max-width: 100% !important;
  height: 100svh !important;
  height: 100dvh !important;
  z-index: 9999 !important;
  display: block !important;
  padding: 0 !important;
  margin: 0 !important;
  background: var(--gs-bg) !important;
  color: var(--gs-ink) !important;
  font-family: var(--gs-font) !important;
  overflow-x: hidden !important;
  overflow-y: auto !important;
  -webkit-overflow-scrolling: touch;
  transition: opacity 240ms var(--gs-ease), visibility 0s linear 240ms, background-color 180ms var(--gs-ease), color 180ms var(--gs-ease);
}

html[data-t="d"] #app-loader {
  --gs-bg: var(--bg, #111312);
  --gs-sf: var(--sf, #191C1A);
  --gs-sf-alt: var(--inp, #222624);
  --gs-bd: var(--ln, #2E3330);
  --gs-ink: var(--ink, #F1F2EE);
  --gs-mut: var(--mut, #A3A89F);
  --gs-accent: var(--p, #47A87D);
  --gs-accent-hv: color-mix(in srgb, var(--gs-accent) 88%, #FFFFFF);
  --gs-accent-soft: color-mix(in srgb, var(--gs-accent) 14%, var(--gs-sf));
  --gs-on: var(--on, #0D1511);
  --gs-ok: var(--ok, #4ADE80);
  --gs-err: var(--no, #F97066);
  --gs-err-bg: color-mix(in srgb, var(--gs-err) 14%, var(--gs-sf));
}

#app-loader.is-done {
  opacity: 0 !important;
  visibility: hidden !important;
  pointer-events: none !important;
}

#app-loader,
#app-loader *,
#app-loader *::before,
#app-loader *::after {
  box-sizing: border-box !important;
}

/* Masque les éventuels éléments méta cachés injectés dans index.html */
#app-loader > .apl-brand-meta,
#app-loader > .apl-top,
#app-loader > .apl-dock,
#app-loader > #apl-fade {
  display: none !important;
}

#app-loader > #apl-3d-stage {
  position: relative !important;
  inset: auto !important;
  width: 100% !important;
  min-height: 100% !important;
  height: auto !important;
  display: flex !important;
  flex-direction: column !important;
  pointer-events: auto !important;
  padding-top: max(16px, env(safe-area-inset-top));
  padding-right: max(16px, env(safe-area-inset-right));
  padding-bottom: max(24px, env(safe-area-inset-bottom));
  padding-left: max(16px, env(safe-area-inset-left));
}

/* En-tête sobre plein écran */
.gg-gate-top {
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--gs-bd);
}

.gg-brand {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  flex: 1 1 auto;
  min-width: 0;
}

.gg-brand-mark {
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  border-radius: var(--br-logo-r, 8px);
  background: var(--br-logo-bg, var(--gs-accent));
  color: var(--br-logo-fg, var(--gs-on));
  display: grid;
  place-items: center;
  overflow: hidden;
}

.gg-brand-mark img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.gg-brand-name {
  font-family: var(--gs-font-head);
  font-size: clamp(13.5px, 1.5vw, 15px);
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--gs-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.gg-theme-btn {
  flex: 0 0 auto;
  min-width: 44px;
  height: 44px;
  padding: 0 12px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  border-radius: 8px;
  border: 1px solid var(--gs-bd);
  background: var(--gs-sf);
  color: var(--gs-ink);
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 160ms var(--gs-ease), border-color 160ms var(--gs-ease), color 160ms var(--gs-ease);
}

.gg-theme-btn svg {
  flex: 0 0 auto;
}

.gg-theme-btn:hover {
  background: var(--gs-sf-alt);
  border-color: var(--gs-accent);
}

.gg-theme-lbl {
  display: inline;
}

/* Zone principale plein écran (sans carte flottante) */
.gg-gate-main {
  flex: 1 0 auto;
  width: 100%;
  max-width: 960px;
  min-width: 0;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: clamp(20px, 4vh, 36px) 0 clamp(16px, 3vh, 24px);
}

.gg-view {
  width: 100%;
  min-width: 0;
  animation: ggViewIn 220ms var(--gs-ease) both;
}

.gg-view[hidden] {
  display: none !important;
}

/* Focus clavier net */
#app-loader button:focus-visible,
#app-loader input:focus-visible {
  outline: 2px solid var(--gs-accent) !important;
  outline-offset: 2px !important;
  box-shadow: 0 0 0 4px var(--gs-focus) !important;
}

/* ── VUE 1 : PRELOADER PLEIN ÉCRAN (1 seul indicateur synchronisé) ───────── */
.gg-pre {
  display: flex;
  flex-direction: column;
  gap: 28px;
}

.gg-pre-head {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gg-pre-title {
  margin: 0;
  font-family: var(--gs-font-head);
  font-size: clamp(24px, 3.6vw, 34px);
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.15;
  color: var(--gs-ink);
  text-wrap: balance;
}

.gg-pre-sub {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.5;
  color: var(--gs-mut);
  max-width: 56ch;
}

/* Unique indicateur de progression : texte d'étape + % + barre 4 px */
.gg-progress-block {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.gg-progress-meta {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}

.gg-status-text {
  font-size: 14px;
  font-weight: 600;
  color: var(--gs-ink);
  min-height: 1.35em;
  transition: opacity 160ms var(--gs-ease);
}

.gg-status-text.is-ready {
  color: var(--gs-ok);
}

.gg-status-text.is-error {
  color: var(--gs-err);
}

.gg-pct {
  font-family: var(--gs-mono);
  font-size: 14px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--gs-ink);
  flex: 0 0 auto;
}

.gg-bar-track {
  position: relative;
  width: 100%;
  height: 4px;
  border-radius: 2px;
  background: var(--gs-bd);
  overflow: hidden;
}

.gg-bar-fill {
  display: block;
  width: 100%;
  height: 100%;
  background: var(--gs-accent);
  transform-origin: left center;
  transform: scaleX(0);
  transition: background-color 180ms var(--gs-ease);
  will-change: transform;
}

.gg-bar-track.is-ready .gg-bar-fill {
  background: var(--gs-ok);
}

.gg-bar-track.is-error .gg-bar-fill {
  background: var(--gs-err);
}

/* Timeline compacte de 6 étapes (états : terminée, en cours, à venir) */
.gg-timeline {
  list-style: none;
  margin: 0;
  padding: 4px 0 0;
  display: flex;
  flex-direction: column;
  gap: 0;
}

.gg-step {
  position: relative;
  display: grid;
  grid-template-columns: 20px minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  padding: 10px 0;
  font-size: 13.5px;
  line-height: 1.3;
  color: var(--gs-mut);
  transition: color 180ms var(--gs-ease);
}

.gg-step::before {
  content: "";
  position: absolute;
  left: 9.5px;
  top: 0;
  bottom: 0;
  width: 1px;
  background: var(--gs-bd);
}

.gg-step:first-child::before {
  top: 50%;
}

.gg-step:last-child::before {
  bottom: 50%;
}

.gg-step-node {
  position: relative;
  z-index: 1;
  width: 10px;
  height: 10px;
  margin: 0 auto;
  border-radius: 50%;
  background: var(--gs-bg);
  border: 1.5px solid var(--gs-bd);
  transition: background-color 180ms var(--gs-ease), border-color 180ms var(--gs-ease), transform 180ms var(--gs-ease);
}

.gg-step-label {
  min-width: 0;
  overflow-wrap: break-word;
}

.gg-step-state {
  font-size: 12px;
  font-weight: 500;
  color: var(--gs-mut);
  white-space: nowrap;
}

.gg-step.is-done {
  color: var(--gs-ink);
}

.gg-step.is-done .gg-step-node {
  background: var(--gs-ok);
  border-color: var(--gs-ok);
}

.gg-step.is-done .gg-step-state {
  color: var(--gs-ok);
}

.gg-step.is-active {
  color: var(--gs-ink);
  font-weight: 600;
}

.gg-step.is-active .gg-step-node {
  background: var(--gs-accent);
  border-color: var(--gs-accent);
  transform: scale(1.25);
  box-shadow: 0 0 0 4px var(--gs-focus);
}

.gg-step.is-active .gg-step-state {
  color: var(--gs-accent);
}

.gg-step.is-error {
  color: var(--gs-err);
  font-weight: 600;
}

.gg-step.is-error .gg-step-node {
  background: var(--gs-err);
  border-color: var(--gs-err);
  transform: scale(1.2);
}

.gg-step.is-error .gg-step-state {
  color: var(--gs-err);
}

/* Bloc d'erreur réel + bouton Réessayer */
.gg-error-box {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 16px;
  border-radius: 10px;
  border: 1px solid var(--gs-err);
  background: var(--gs-err-bg);
  color: var(--gs-err);
}

.gg-error-box[hidden] {
  display: none !important;
}

.gg-error-msg {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 14px;
  line-height: 1.45;
  color: var(--gs-ink);
}

.gg-error-msg svg {
  flex: 0 0 auto;
  color: var(--gs-err);
  margin-top: 1px;
}

/* ── VUE 2 : CHOIX D'ESPACE (Admin / Modérateur) ─────────────────────────── */
.gg-choice {
  display: flex;
  flex-direction: column;
  gap: 24px;
}

.gg-section-head {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.gg-section-title {
  margin: 0;
  font-family: var(--gs-font-head);
  font-size: clamp(24px, 3.6vw, 32px);
  font-weight: 600;
  letter-spacing: -0.025em;
  line-height: 1.15;
  color: var(--gs-ink);
  text-wrap: balance;
}

.gg-section-sub {
  margin: 0;
  font-size: 14.5px;
  line-height: 1.5;
  color: var(--gs-mut);
  max-width: 58ch;
}

.gg-space-grid {
  display: grid;
  grid-template-columns: 1fr;
  gap: 16px;
}

.gg-space-card {
  appearance: none;
  width: 100%;
  min-height: 148px;
  padding: 24px;
  border-radius: 12px;
  border: 1px solid var(--gs-bd);
  background: var(--gs-sf);
  color: var(--gs-ink);
  text-align: left;
  font: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 20px;
  transition: border-color 180ms var(--gs-ease), background-color 180ms var(--gs-ease), transform 180ms var(--gs-ease);
}

.gg-space-card:hover {
  border-color: var(--gs-accent);
  background: var(--gs-accent-soft);
  transform: translateY(-2px);
}

.gg-space-card:active {
  transform: translateY(0);
}

.gg-space-top {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.gg-space-icon {
  width: 44px;
  height: 44px;
  border-radius: 10px;
  background: var(--gs-sf-alt);
  color: var(--gs-accent);
  display: grid;
  place-items: center;
  flex: 0 0 auto;
}

.gg-space-title {
  margin: 0;
  font-family: var(--gs-font-head);
  font-size: 20px;
  font-weight: 600;
  letter-spacing: -0.015em;
  color: var(--gs-ink);
}

.gg-space-desc {
  margin: 0;
  font-size: 14px;
  line-height: 1.5;
  color: var(--gs-mut);
}

.gg-space-note {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--gs-accent);
}

.gg-space-foot {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--gs-accent);
  min-height: 24px;
}

.gg-space-foot svg {
  transition: transform 180ms var(--gs-ease);
}

.gg-space-card:hover .gg-space-foot svg {
  transform: translateX(3px);
}

/* ── VUE 3 : CONNEXION / CONFIGURATION INITIALE ──────────────────────────── */
.gg-login {
  display: flex;
  flex-direction: column;
  gap: 24px;
  max-width: 460px;
}

.gg-back-btn {
  align-self: flex-start;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 12px 0 8px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--gs-mut);
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: color 160ms var(--gs-ease), background-color 160ms var(--gs-ease);
}

.gg-back-btn:hover {
  color: var(--gs-ink);
  background: var(--gs-sf-alt);
}

.gg-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.gg-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.gg-label {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--gs-ink);
}

.gg-input-wrap {
  position: relative;
  display: flex;
  align-items: center;
}

.gg-input {
  width: 100%;
  min-height: 46px;
  padding: 10px 14px;
  border-radius: 8px;
  border: 1px solid var(--gs-bd);
  background: var(--gs-sf);
  color: var(--gs-ink);
  font: inherit;
  font-size: 15px;
  transition: border-color 160ms var(--gs-ease);
}

.gg-input.has-toggle {
  padding-right: 52px;
}

.gg-input:hover {
  border-color: color-mix(in srgb, var(--gs-ink) 30%, var(--gs-bd));
}

.gg-pw-toggle {
  position: absolute;
  right: 2px;
  width: 44px;
  height: 44px;
  display: inline-grid;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--gs-mut);
  cursor: pointer;
}

.gg-pw-toggle:hover {
  color: var(--gs-ink);
}

.gg-helper {
  font-size: 12.5px;
  line-height: 1.4;
  color: var(--gs-mut);
}

.gg-security-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--gs-mut);
  padding-top: 8px;
  border-top: 1px solid var(--gs-bd);
}

.gg-security-note svg {
  flex: 0 0 auto;
  margin-top: 2px;
  color: var(--gs-accent);
}

.gg-btn-primary {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 46px;
  padding: 0 22px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: var(--gs-accent);
  color: var(--gs-on);
  font: inherit;
  font-size: 14.5px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 160ms var(--gs-ease), opacity 160ms var(--gs-ease), transform 160ms var(--gs-ease);
}

.gg-btn-primary:hover:not(:disabled) {
  background: var(--gs-accent-hv);
  transform: translateY(-1px);
}

.gg-btn-primary:active:not(:disabled) {
  transform: translateY(0);
}

.gg-btn-primary:disabled {
  opacity: 0.65;
  cursor: wait;
}

.gg-btn-retry {
  align-self: flex-start;
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 0 18px;
  border-radius: 8px;
  border: 1px solid var(--gs-err);
  background: var(--gs-sf);
  color: var(--gs-err);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 160ms var(--gs-ease);
}

.gg-btn-retry:hover {
  background: var(--gs-err-bg);
}

.gg-gate-foot {
  width: 100%;
  max-width: 960px;
  margin: 0 auto;
  padding-top: 16px;
  border-top: 1px solid var(--gs-bd);
  font-size: 12.5px;
  color: var(--gs-mut);
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 8px;
}

.gg-sr-only {
  position: absolute !important;
  width: 1px !important;
  height: 1px !important;
  padding: 0 !important;
  margin: -1px !important;
  overflow: hidden !important;
  clip: rect(0, 0, 0, 0) !important;
  white-space: nowrap !important;
  border: 0 !important;
}

@keyframes ggViewIn {
  from { opacity: 0; transform: translateY(6px); }
  to   { opacity: 1; transform: translateY(0); }
}

/* ── MOBILE TRÈS ÉTROIT (320 px → 420 px) ─────────────────────────────────── */
@media (max-width: 420px) {
  .gg-theme-btn {
    width: 44px;
    padding: 0;
  }
  .gg-theme-lbl {
    display: none;
  }
  .gg-pre {
    gap: 20px;
  }
  .gg-pre-title,
  .gg-section-title {
    font-size: 22px;
  }
  .gg-pre-sub,
  .gg-section-sub {
    font-size: 13.5px;
  }
  .gg-step {
    padding: 8px 0;
    gap: 10px;
    font-size: 13px;
  }
  .gg-space-card {
    min-height: 132px;
    padding: 20px;
    gap: 14px;
  }
  .gg-gate-foot {
    font-size: 12px;
  }
}

/* ── PAYSAGE COMPACT (téléphones en paysage : hauteur <= 540 px) ─────────── */
@media (max-height: 540px) and (min-width: 520px) {
  #app-loader > #apl-3d-stage {
    padding-top: max(10px, env(safe-area-inset-top));
    padding-bottom: max(12px, env(safe-area-inset-bottom));
  }
  .gg-gate-top {
    padding-bottom: 10px;
  }
  .gg-gate-main {
    padding: 14px 0 12px;
  }
  .gg-pre {
    gap: 16px;
  }
  .gg-pre-title,
  .gg-section-title {
    font-size: 22px;
  }
  .gg-pre-sub,
  .gg-section-sub {
    font-size: 13px;
  }
  .gg-space-card {
    min-height: 140px;
    padding: 18px 20px;
    gap: 12px;
  }
  .gg-gate-foot {
    padding-top: 10px;
  }
}

/* ── TABLETTE & DESKTOP (>= 680 px) : timeline horizontale & 2 espaces côte à côte */
@media (min-width: 680px) {
  #app-loader > #apl-3d-stage {
    padding-top: max(24px, env(safe-area-inset-top));
    padding-right: max(32px, env(safe-area-inset-right));
    padding-bottom: max(28px, env(safe-area-inset-bottom));
    padding-left: max(32px, env(safe-area-inset-left));
  }

  .gg-pre {
    gap: 36px;
  }

  .gg-timeline {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 10px;
    padding-top: 8px;
    align-items: start;
  }

  .gg-step {
    grid-template-columns: minmax(0, 1fr);
    align-items: start;
    align-content: start;
    justify-items: start;
    gap: 8px;
    padding: 4px 0;
    font-size: 12.5px;
  }

  .gg-step::before {
    left: 5px;
    right: -15px;
    top: 8.5px;
    bottom: auto;
    width: auto;
    height: 1px;
  }

  .gg-step:first-child::before {
    top: 8.5px;
    left: 5px;
  }

  .gg-step:last-child::before {
    display: none;
  }

  .gg-step-node {
    margin: 0;
  }

  .gg-step-label {
    line-height: 1.3;
  }

  .gg-step-state {
    font-size: 11.5px;
  }

  .gg-space-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 20px;
  }

  .gg-space-card {
    min-height: 212px;
    padding: 26px;
  }
}

@media (min-width: 960px) {
  .gg-timeline {
    gap: 12px;
  }

  .gg-step {
    font-size: 13.5px;
  }

  .gg-step::before {
    right: -17px;
  }
}

@media (min-width: 1120px) {
  .gg-gate-top,
  .gg-gate-main,
  .gg-gate-foot {
    max-width: 1040px;
  }

  .gg-space-card {
    min-height: 244px;
    padding: 32px;
  }
}

/* Respect strict de prefers-reduced-motion */
@media (prefers-reduced-motion: reduce) {
  #app-loader,
  .gg-view,
  .gg-bar-fill,
  .gg-status-text,
  .gg-step,
  .gg-step-node,
  .gg-space-card,
  .gg-space-foot svg,
  .gg-btn-primary,
  .gg-btn-retry,
  .gg-back-btn,
  .gg-theme-btn,
  .gg-input {
    transition: none !important;
    animation: none !important;
  }
  .gg-space-card:hover,
  .gg-btn-primary:hover {
    transform: none !important;
  }
}
`;

  const el = document.createElement('style');
  el.id = styleId;
  el.textContent = css;
  document.head.appendChild(el);
}

/* ============================================================================
 * 2. UTILITAIRES DE CHARGEMENT RÉEL & APPELS API
 * ============================================================================ */
async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs = 8000,
): Promise<{ok: boolean; status: number; data: T}> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(init.headers || {}),
      },
    });
    const data = (await resp.json().catch(() => ({}))) as T;
    return {ok: resp.ok, status: resp.status, data};
  } finally {
    window.clearTimeout(timer);
  }
}

function waitDomReady(): Promise<void> {
  if (document.readyState !== 'loading') return Promise.resolve();
  return new Promise((resolve) => {
    document.addEventListener('DOMContentLoaded', () => resolve(), {once: true});
  });
}

function waitFontsReady(): Promise<void> {
  if (!('fonts' in document) || !document.fonts?.ready) return Promise.resolve();
  return Promise.race([
    document.fonts.ready.then(() => undefined),
    new Promise<void>((resolve) => window.setTimeout(resolve, 2500)),
  ]);
}

function waitAppHydrated(loaderEl: HTMLElement, win: LoaderWin, timeoutMs = 8000): Promise<void> {
  const isReady = () => {
    const mainEl = document.getElementById('m');
    return (
      win.__appLoaderReady === true ||
      loaderEl.dataset.ready === '1' ||
      Boolean(mainEl && mainEl.children.length > 0)
    );
  };
  if (isReady()) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const started = Date.now();
    const timer = window.setInterval(() => {
      if (isReady()) {
        window.clearInterval(timer);
        resolve();
      } else if (Date.now() - started >= timeoutMs) {
        window.clearInterval(timer);
        reject(new Error('Délai dépassé lors de la préparation de l’interface.'));
      }
    }, 60);
  });
}

function getCurrentThemeMode(): 'l' | 'd' {
  const dt = document.documentElement.dataset.t;
  if (dt === 'd' || dt === 'l') return dt;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'd' : 'l';
}

function applyThemeMode(mode: 'l' | 'd'): void {
  const root = document.documentElement;
  const st = root.style;
  const isDark = mode === 'd';

  // 1. Synchronise le bouton natif #th du site si son gestionnaire est prêt
  const nativeTh = document.getElementById('th') as HTMLButtonElement | null;
  if (nativeTh && typeof nativeTh.onclick === 'function') {
    const nativeIsDark = nativeTh.dataset.themeMode
      ? nativeTh.dataset.themeMode === 'dark'
      : root.dataset.t === 'd';
    if (nativeIsDark !== isDark) {
      nativeTh.click();
    }
  }

  // 2. Met à jour l'attribut racine + color-scheme
  root.dataset.t = mode;
  st.setProperty('color-scheme', isDark ? 'dark' : 'light');

  // 3. Recalcule ou nettoie les variables inline posées par le script de boot (gge-v1)
  try {
    const raw = window.localStorage.getItem('gge-v1');
    const parsed = raw ? (JSON.parse(raw) as {th?: Record<string, number>}) : null;
    if (parsed && parsed.th && typeof parsed.th === 'object') {
      const th = parsed.th;
      th.bl = isDark ? 10 : 96;
      if (typeof th.bh === 'number' && typeof th.bs === 'number') {
        const H = (h: number, s: number, l: number) => `hsl(${h} ${s}% ${l}%)`;
        const bg = H(th.bh, th.bs, th.bl);
        const sf = isDark
          ? H(th.bh, th.bs, Math.min(40, th.bl + 7))
          : H(th.bh, Math.min(th.bs, 30), Math.min(100, th.bl + (100 - th.bl) * 0.8));
        st.setProperty('--bg', bg);
        st.setProperty('--sf', sf);
        st.setProperty('--ink', isDark ? H(th.bh, 40, 94) : H(th.bh, 45, 14));
        st.setProperty('--mut', isDark ? H(th.bh, 25, 70) : H(th.bh, 14, 40));
      } else {
        st.removeProperty('--bg');
        st.removeProperty('--sf');
        st.removeProperty('--ink');
        st.removeProperty('--mut');
      }
      window.localStorage.setItem('gge-v1', JSON.stringify(parsed));
    } else {
      st.removeProperty('--bg');
      st.removeProperty('--sf');
      st.removeProperty('--ink');
      st.removeProperty('--mut');
    }
  } catch {
    st.removeProperty('--bg');
    st.removeProperty('--sf');
    st.removeProperty('--ink');
    st.removeProperty('--mut');
  }

  // 4. Aligne l'état ARIA du bouton natif #th
  if (nativeTh) {
    nativeTh.setAttribute('aria-pressed', String(isDark));
    nativeTh.dataset.themeMode = isDark ? 'dark' : 'light';
  }
}

/* ============================================================================
 * 3. POINT D'ENTRÉE PRINCIPAL
 * ============================================================================ */
export function mountWorkflow3DLoader(): void {
  const win = window as LoaderWin;
  const loaderEl = document.getElementById('app-loader');
  const stageEl = document.getElementById('apl-3d-stage');
  if (!loaderEl || !stageEl) return;
  const rootLoader: HTMLElement = loaderEl;

  // Récupère le logo et le nom configurés par le script de marque d'index.html
  const existingBrandText = loaderEl.querySelector('.apl-txt strong')?.textContent?.trim();
  const brandTitle = existingBrandText || 'Gros Grains — Gestion & Épices';
  const existingCustomImg = loaderEl.querySelector<HTMLImageElement>('.apl-mark img');
  const customLogoSrc = existingCustomImg?.getAttribute('src') || '';

  injectStyles();

  let activeSession: VerifiedSession | null = null;
  let roleStatuses: Record<SpaceRole, RoleServerStatus> = {
    admin: {configured: false, setupRequired: true, source: 'none'},
    moderator: {configured: false, setupRequired: true, source: 'none'},
  };
  let selectedRole: SpaceRole = 'admin';
  let disposed = false;
  let viewTimer = 0;
  let animRaf = 0;
  let holdTimer = 0;
  let hideTimer = 0;
  let canCloseLoader = false;

  const nowFn = () =>
    typeof window.performance?.now === 'function' ? window.performance.now() : Date.now();

  const finishHideLoader = () => {
    if (!canCloseLoader) return;
    if (rootLoader.dataset.done === '1') return;
    rootLoader.dataset.done = '1';
    rootLoader.setAttribute('aria-busy', 'false');
    if (animRaf) {
      window.cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
    if (holdTimer) {
      window.clearTimeout(holdTimer);
      holdTimer = 0;
    }
    if (hideTimer) {
      window.clearTimeout(hideTimer);
      hideTimer = 0;
    }
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        rootLoader.classList.add('is-done');
        if (typeof win.__syncScrollLock === 'function') win.__syncScrollLock();
        hideTimer = window.setTimeout(() => {
          hideTimer = 0;
          rootLoader.hidden = true;
          if (typeof win.__disposeAppLoader3D === 'function') win.__disposeAppLoader3D();
          if (typeof win.__syncScrollLock === 'function') win.__syncScrollLock();
        }, 280);
      });
    });
  };

  // Aucun appel externe ne peut fermer le loader avant la fin des 3 conditions.
  win.__enterApp = () => {
    if (!canCloseLoader) {
      win.__appLoaderReady = true;
      if (rootLoader.dataset.done !== '1') rootLoader.dataset.ready = '1';
      return;
    }
    finishHideLoader();
  };
  win.__hideAppLoader = (force?: boolean) => {
    win.__appLoaderReady = true;
    if (rootLoader.dataset.done !== '1') rootLoader.dataset.ready = '1';
    if (force === true && canCloseLoader) {
      finishHideLoader();
    }
  };

  // Exposition d'accès en mémoire uniquement (aucun jeton dans localStorage/sessionStorage)
  const authFetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const headers = new Headers(init.headers || {});
    if (activeSession?.token) {
      headers.set('Authorization', `Bearer ${activeSession.token}`);
    }
    return fetch(input, {...init, headers});
  };

  const syncHeaderUserDisplay = (session: VerifiedSession) => {
    const nameEl = document.getElementById('bun');
    const roleEl = document.getElementById('bur');
    if (nameEl) nameEl.textContent = session.user.username;
    if (roleEl) roleEl.textContent = session.permissions.label;
  };

  const openGateView = (view: 'preloader' | 'choice' | 'login') => {
    loaderEl.hidden = false;
    loaderEl.dataset.done = '0';
    loaderEl.classList.remove('is-done');
    showView(view);
  };

  win.__authSession = {
    getUser: () => (activeSession ? {...activeSession.user} : null),
    getPermissions: () => (activeSession ? {...activeSession.permissions} : null),
    isAuthenticated: () => Boolean(activeSession && activeSession.expiresAt > Date.now()),
    authFetch,
    logout: async () => {
      if (activeSession?.token) {
        await authFetch('/api/auth/logout', {method: 'POST'}).catch(() => undefined);
      }
      activeSession = null;
      openGateView('choice');
    },
    openGate: () => openGateView('choice'),
  };

  /* ── CONSTRUCTION DU DOM SÛR (createElement / textContent) ─────────────── */
  stageEl.innerHTML = '';

  // En-tête sobre
  const top = document.createElement('header');
  top.className = 'gg-gate-top';

  const brand = document.createElement('div');
  brand.className = 'gg-brand';
  const mark = document.createElement('span');
  mark.className = 'gg-brand-mark';
  if (customLogoSrc && (/^(https?:|\/|data:image\/)/i).test(customLogoSrc)) {
    const img = document.createElement('img');
    img.src = customLogoSrc;
    img.alt = '';
    img.referrerPolicy = 'no-referrer';
    mark.appendChild(img);
  } else {
    mark.appendChild(createSvgIcon(ICONS.brand, 20, 1.9));
  }
  const brandName = document.createElement('span');
  brandName.className = 'gg-brand-name';
  brandName.textContent = brandTitle;
  brand.append(mark, brandName);

  const themeBtn = document.createElement('button');
  themeBtn.type = 'button';
  themeBtn.className = 'gg-theme-btn';
  const syncThemeBtn = () => {
    const mode = getCurrentThemeMode();
    const isDark = mode === 'd';
    themeBtn.textContent = '';
    themeBtn.appendChild(createSvgIcon(isDark ? ICONS.sun : ICONS.moon, 17, 1.9));
    const lbl = document.createElement('span');
    lbl.className = 'gg-theme-lbl';
    lbl.textContent = isDark ? 'Clair' : 'Sombre';
    themeBtn.appendChild(lbl);
    themeBtn.setAttribute('aria-pressed', String(isDark));
    themeBtn.setAttribute(
      'aria-label',
      isDark ? 'Passer en mode clair' : 'Passer en mode sombre',
    );
    themeBtn.title = isDark ? 'Passer en mode clair' : 'Passer en mode sombre';
  };
  syncThemeBtn();
  themeBtn.addEventListener('click', () => {
    applyThemeMode(getCurrentThemeMode() === 'd' ? 'l' : 'd');
    syncThemeBtn();
  });
  // Reste synchronisé si le thème est changé depuis l'en-tête principal
  const themeObserver = new MutationObserver(() => syncThemeBtn());
  themeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-t'],
  });
  top.append(brand, themeBtn);

  // Conteneur central plein écran
  const main = document.createElement('div');
  main.className = 'gg-gate-main';

  /* ── VUE 1 : PRELOADER ─────────────────────────────────────────────────── */
  const preView = document.createElement('section');
  preView.className = 'gg-view gg-pre';
  preView.setAttribute('aria-label', 'Chargement de l’application');

  const preHead = document.createElement('div');
  preHead.className = 'gg-pre-head';
  const preTitle = document.createElement('h1');
  preTitle.className = 'gg-pre-title';
  preTitle.textContent = 'Préparation de votre espace';
  const preSub = document.createElement('p');
  preSub.className = 'gg-pre-sub';
  preSub.textContent = 'Vérification des ressources et du service d’accès avant ouverture.';
  preHead.append(preTitle, preSub);

  const progBlock = document.createElement('div');
  progBlock.className = 'gg-progress-block';
  const progMeta = document.createElement('div');
  progMeta.className = 'gg-progress-meta';
  const statusTextEl = document.createElement('span');
  statusTextEl.className = 'gg-status-text';
  statusTextEl.setAttribute('role', 'status');
  statusTextEl.setAttribute('aria-live', 'polite');
  statusTextEl.textContent = TIMELINE_STEPS[0].activeText;
  const pctEl = document.createElement('span');
  pctEl.className = 'gg-pct';
  pctEl.textContent = '0 %';
  progMeta.append(statusTextEl, pctEl);

  const barTrack = document.createElement('div');
  barTrack.className = 'gg-bar-track';
  barTrack.setAttribute('role', 'progressbar');
  barTrack.setAttribute('aria-label', 'Progression du chargement');
  barTrack.setAttribute('aria-valuemin', '0');
  barTrack.setAttribute('aria-valuemax', '100');
  barTrack.setAttribute('aria-valuenow', '0');
  const barFill = document.createElement('i');
  barFill.className = 'gg-bar-fill';
  barTrack.appendChild(barFill);
  progBlock.append(progMeta, barTrack);

  // Timeline compacte (6 étapes, états distincts)
  const timelineList = document.createElement('ol');
  timelineList.className = 'gg-timeline';
  timelineList.setAttribute('aria-label', 'Étapes de préparation');
  const stepItems = TIMELINE_STEPS.map((step) => {
    const li = document.createElement('li');
    li.className = 'gg-step';
    const node = document.createElement('span');
    node.className = 'gg-step-node';
    node.setAttribute('aria-hidden', 'true');
    const lbl = document.createElement('span');
    lbl.className = 'gg-step-label';
    lbl.textContent = step.label;
    const stateEl = document.createElement('span');
    stateEl.className = 'gg-step-state';
    stateEl.textContent = 'À venir';
    li.append(node, lbl, stateEl);
    timelineList.appendChild(li);
    return {li, stateEl};
  });

  // Erreur réelle + bouton Réessayer
  const errorBox = document.createElement('div');
  errorBox.className = 'gg-error-box';
  errorBox.setAttribute('role', 'alert');
  errorBox.hidden = true;
  const errorMsgWrap = document.createElement('div');
  errorMsgWrap.className = 'gg-error-msg';
  errorMsgWrap.appendChild(createSvgIcon(ICONS.alert, 18, 2));
  const errorMsgText = document.createElement('span');
  errorMsgWrap.appendChild(errorMsgText);
  const retryBtn = document.createElement('button');
  retryBtn.type = 'button';
  retryBtn.className = 'gg-btn-retry';
  retryBtn.append(createSvgIcon(ICONS.retry, 16, 2), document.createTextNode('Réessayer'));
  errorBox.append(errorMsgWrap, retryBtn);

  preView.append(preHead, progBlock, timelineList, errorBox);

  /* ── VUE 2 : CHOIX D'ESPACE (Admin / Modérateur) ───────────────────────── */
  const choiceView = document.createElement('section');
  choiceView.className = 'gg-view gg-choice';
  choiceView.hidden = true;
  choiceView.setAttribute('aria-labelledby', 'gg-choice-title');

  const choiceHead = document.createElement('div');
  choiceHead.className = 'gg-section-head';
  const choiceTitle = document.createElement('h1');
  choiceTitle.id = 'gg-choice-title';
  choiceTitle.className = 'gg-section-title';
  choiceTitle.textContent = 'Choisissez votre espace';
  const choiceSub = document.createElement('p');
  choiceSub.className = 'gg-section-sub';
  choiceSub.textContent =
    'Sélectionnez le profil correspondant à vos responsabilités pour vous connecter.';
  choiceHead.append(choiceTitle, choiceSub);

  const spaceGrid = document.createElement('div');
  spaceGrid.className = 'gg-space-grid';
  const spaceButtons: Record<SpaceRole, {btn: HTMLButtonElement; note: HTMLSpanElement}> = {} as Record<
    SpaceRole,
    {btn: HTMLButtonElement; note: HTMLSpanElement}
  >;

  (['admin', 'moderator'] as const).forEach((role) => {
    const meta = SPACE_META[role];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gg-space-card';
    btn.dataset.spaceRole = role;

    const cardTop = document.createElement('div');
    cardTop.className = 'gg-space-top';
    const iconBox = document.createElement('span');
    iconBox.className = 'gg-space-icon';
    iconBox.appendChild(createSvgIcon(role === 'admin' ? ICONS.admin : ICONS.moderator, 22, 1.8));
    const titleEl = document.createElement('h2');
    titleEl.className = 'gg-space-title';
    titleEl.textContent = meta.title;
    const descEl = document.createElement('p');
    descEl.className = 'gg-space-desc';
    descEl.textContent = meta.subtitle;
    const noteEl = document.createElement('span');
    noteEl.className = 'gg-space-note';
    noteEl.hidden = true;
    noteEl.textContent = meta.setupHint;
    cardTop.append(iconBox, titleEl, descEl, noteEl);

    const cardFoot = document.createElement('span');
    cardFoot.className = 'gg-space-foot';
    cardFoot.append(document.createTextNode(meta.cta), createSvgIcon(ICONS.arrowRight, 16, 2));

    btn.append(cardTop, cardFoot);
    btn.addEventListener('click', () => {
      selectedRole = role;
      configureLoginView();
      showView('login');
      window.setTimeout(() => userInput.focus(), 40);
    });

    spaceGrid.appendChild(btn);
    spaceButtons[role] = {btn, note: noteEl};
  });

  // Navigation clavier par flèches entre Admin et Modérateur
  spaceGrid.addEventListener('keydown', (ev) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ev.key)) return;
    ev.preventDefault();
    const targetRole: SpaceRole =
      document.activeElement === spaceButtons.admin.btn ? 'moderator' : 'admin';
    spaceButtons[targetRole].btn.focus();
  });

  choiceView.append(choiceHead, spaceGrid);

  /* ── VUE 3 : CONNEXION / CONFIGURATION INITIALE ────────────────────────── */
  const loginView = document.createElement('section');
  loginView.className = 'gg-view gg-login';
  loginView.hidden = true;
  loginView.setAttribute('aria-labelledby', 'gg-login-title');

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'gg-back-btn';
  backBtn.append(createSvgIcon(ICONS.arrowLeft, 16, 2), document.createTextNode('Retour au choix d’espace'));
  backBtn.addEventListener('click', () => {
    loginErrBox.hidden = true;
    passInput.value = '';
    confirmInput.value = '';
    showView('choice');
    window.setTimeout(() => spaceButtons[selectedRole].btn.focus(), 40);
  });

  const loginHead = document.createElement('div');
  loginHead.className = 'gg-section-head';
  const loginTitle = document.createElement('h1');
  loginTitle.id = 'gg-login-title';
  loginTitle.className = 'gg-section-title';
  const loginSub = document.createElement('p');
  loginSub.className = 'gg-section-sub';
  loginHead.append(loginTitle, loginSub);

  const loginErrBox = document.createElement('div');
  loginErrBox.className = 'gg-error-box';
  loginErrBox.setAttribute('role', 'alert');
  loginErrBox.hidden = true;
  const loginErrWrap = document.createElement('div');
  loginErrWrap.className = 'gg-error-msg';
  loginErrWrap.appendChild(createSvgIcon(ICONS.alert, 18, 2));
  const loginErrText = document.createElement('span');
  loginErrWrap.appendChild(loginErrText);
  loginErrBox.appendChild(loginErrWrap);

  const form = document.createElement('form');
  form.className = 'gg-form';
  form.noValidate = true;

  const userField = document.createElement('div');
  userField.className = 'gg-field';
  const userLabel = document.createElement('label');
  userLabel.className = 'gg-label';
  userLabel.htmlFor = 'gg-auth-user';
  userLabel.textContent = 'Identifiant';
  const userInput = document.createElement('input');
  userInput.id = 'gg-auth-user';
  userInput.name = 'username';
  userInput.type = 'text';
  userInput.className = 'gg-input';
  userInput.autocomplete = 'username';
  userInput.required = true;
  userInput.maxLength = 64;
  userField.append(userLabel, userInput);

  const passField = document.createElement('div');
  passField.className = 'gg-field';
  const passLabel = document.createElement('label');
  passLabel.className = 'gg-label';
  passLabel.htmlFor = 'gg-auth-pass';
  passLabel.textContent = 'Mot de passe';
  const passWrap = document.createElement('div');
  passWrap.className = 'gg-input-wrap';
  const passInput = document.createElement('input');
  passInput.id = 'gg-auth-pass';
  passInput.name = 'password';
  passInput.type = 'password';
  passInput.className = 'gg-input has-toggle';
  passInput.autocomplete = 'current-password';
  passInput.required = true;
  passInput.maxLength = 128;

  const pwToggle = document.createElement('button');
  pwToggle.type = 'button';
  pwToggle.className = 'gg-pw-toggle';
  let pwVisible = false;
  const syncPwToggle = () => {
    passInput.type = pwVisible ? 'text' : 'password';
    pwToggle.textContent = '';
    pwToggle.appendChild(createSvgIcon(pwVisible ? ICONS.eyeOff : ICONS.eye, 18, 1.8));
    pwToggle.setAttribute(
      'aria-label',
      pwVisible ? 'Masquer le mot de passe' : 'Afficher le mot de passe',
    );
  };
  syncPwToggle();
  pwToggle.addEventListener('click', () => {
    pwVisible = !pwVisible;
    syncPwToggle();
    passInput.focus();
  });
  passWrap.append(passInput, pwToggle);
  const passHelper = document.createElement('span');
  passHelper.className = 'gg-helper';
  passHelper.textContent = 'Minimum 8 caractères.';
  passField.append(passLabel, passWrap, passHelper);

  const confirmField = document.createElement('div');
  confirmField.className = 'gg-field';
  const confirmLabel = document.createElement('label');
  confirmLabel.className = 'gg-label';
  confirmLabel.htmlFor = 'gg-auth-confirm';
  confirmLabel.textContent = 'Confirmer le mot de passe';
  const confirmInput = document.createElement('input');
  confirmInput.id = 'gg-auth-confirm';
  confirmInput.name = 'confirmPassword';
  confirmInput.type = 'password';
  confirmInput.className = 'gg-input';
  confirmInput.autocomplete = 'new-password';
  confirmInput.maxLength = 128;
  confirmField.append(confirmLabel, confirmInput);

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'gg-btn-primary';
  submitBtn.textContent = 'Se connecter';

  const securityNote = document.createElement('div');
  securityNote.className = 'gg-security-note';
  securityNote.append(
    createSvgIcon(ICONS.lock, 15, 1.8),
    document.createTextNode(
      'Les identifiants et les droits d’accès sont vérifiés côté serveur. Aucun mot de passe n’est enregistré dans le navigateur.',
    ),
  );

  form.append(userField, passField, confirmField, submitBtn, securityNote);
  loginView.append(backBtn, loginHead, loginErrBox, form);

  // Raccourci Escape pour revenir de la connexion au choix d'espace
  loginView.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      backBtn.click();
    }
  });

  main.append(preView, choiceView, loginView);

  // Pied de page minimal
  const foot = document.createElement('footer');
  foot.className = 'gg-gate-foot';
  const footLeft = document.createElement('span');
  footLeft.textContent = 'Gros Grains — Gestion & Épices';
  const footRight = document.createElement('span');
  footRight.textContent = 'Accès sécurisé par rôle';
  foot.append(footLeft, footRight);

  stageEl.append(top, main, foot);

  /* ── GESTION DES VUES ──────────────────────────────────────────────────── */
  function showView(view: 'preloader' | 'choice' | 'login'): void {
    preView.hidden = view !== 'preloader';
    choiceView.hidden = view !== 'choice';
    loginView.hidden = view !== 'login';
    if (view === 'choice') {
      (['admin', 'moderator'] as const).forEach((r) => {
        spaceButtons[r].note.hidden = !roleStatuses[r].setupRequired;
      });
    }
  }

  function showLoginError(message: string): void {
    loginErrText.textContent = message;
    loginErrBox.hidden = false;
  }

  function configureLoginView(): void {
    const meta = SPACE_META[selectedRole];
    const isSetup = roleStatuses[selectedRole].setupRequired;
    loginErrBox.hidden = true;
    pwVisible = false;
    syncPwToggle();
    passInput.value = '';
    confirmInput.value = '';
    userInput.value = '';

    if (isSetup) {
      loginTitle.textContent = `Configurer l’espace ${meta.title}`;
      loginSub.textContent =
        'Aucun mot de passe serveur n’est encore défini pour ce profil. Créez le premier accès (haché côté serveur).';
      passInput.autocomplete = 'new-password';
      passHelper.hidden = false;
      confirmField.hidden = false;
      confirmInput.required = true;
      submitBtn.textContent = 'Créer l’accès et entrer';
    } else {
      loginTitle.textContent = `Connexion — ${meta.title}`;
      loginSub.textContent = meta.subtitle;
      passInput.autocomplete = 'current-password';
      passHelper.hidden = true;
      confirmField.hidden = true;
      confirmInput.required = false;
      submitBtn.textContent = 'Se connecter';
    }
  }

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    loginErrBox.hidden = true;

    const username = userInput.value.trim();
    const password = passInput.value;
    const isSetup = roleStatuses[selectedRole].setupRequired;

    if (!username || !password) {
      showLoginError('Veuillez saisir votre identifiant et votre mot de passe.');
      return;
    }
    if (isSetup) {
      if (password.trim().length < 8) {
        showLoginError('Choisissez un mot de passe d’au moins 8 caractères.');
        return;
      }
      if (password !== confirmInput.value) {
        showLoginError('Les deux mots de passe ne correspondent pas.');
        return;
      }
    }

    submitBtn.disabled = true;
    const prevLabel = submitBtn.textContent || 'Se connecter';
    submitBtn.textContent = isSetup ? 'Création en cours…' : 'Vérification…';

    try {
      const endpoint = isSetup ? '/api/auth/setup' : '/api/auth/login';
      const resp = await fetchJsonWithTimeout<{
        ok?: boolean;
        error?: string;
        setupRequired?: boolean;
        token?: string;
        user?: VerifiedSession['user'];
        permissions?: AuthPermissions;
        expiresAt?: number;
      }>(endpoint, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({role: selectedRole, username, password}),
      });

      if (!resp.ok || !resp.data.ok || !resp.data.token || !resp.data.user || !resp.data.permissions) {
        if (resp.data.setupRequired) {
          roleStatuses[selectedRole] = {configured: false, setupRequired: true, source: 'none'};
          configureLoginView();
        }
        showLoginError(resp.data.error || 'Connexion refusée par le serveur.');
        return;
      }

      // Vérifie les droits côté serveur via le jeton Bearer recién émis
      const permCheck = await fetchJsonWithTimeout<{
        ok?: boolean;
        role?: SpaceRole;
        permissions?: AuthPermissions;
      }>('/api/auth/permissions', {
        headers: {Authorization: `Bearer ${resp.data.token}`},
      });

      if (!permCheck.ok || !permCheck.data.ok || !permCheck.data.permissions) {
        showLoginError('Impossible de vérifier vos droits auprès du serveur.');
        return;
      }

      activeSession = {
        token: resp.data.token,
        user: resp.data.user,
        permissions: permCheck.data.permissions,
        expiresAt: Number(resp.data.expiresAt || Date.now() + 8 * 3600 * 1000),
      };
      roleStatuses[selectedRole] = {
        configured: true,
        setupRequired: false,
        source: roleStatuses[selectedRole].source === 'env' ? 'env' : 'store',
      };
      syncHeaderUserDisplay(activeSession);

      // Fermeture fluide du gate pour révéler l'application
      passInput.value = '';
      confirmInput.value = '';
      if (typeof win.__enterApp === 'function') {
        win.__enterApp();
      } else {
        loaderEl.dataset.done = '1';
        loaderEl.classList.add('is-done');
        window.setTimeout(() => {
          loaderEl.hidden = true;
        }, 250);
      }
    } catch {
      showLoginError('Le serveur est inaccessible. Vérifiez la connexion et réessayez.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = prevLabel;
    }
  });

  /* ── EXÉCUTION DU PRELOADER (3,5 s min + chargement réel + 100 % animé) ─── */
  const MIN_LOADER_MS = 3500;
  const READY_HOLD_MS = 450;

  function renderVisualProgress(
    ratio: number,
    completedCount: number,
    activeIdx: number,
    failed = false,
    msg?: string,
  ): void {
    const total = TIMELINE_STEPS.length;
    const clamped = Math.max(0, Math.min(1, ratio));
    const pct = Math.round(clamped * 100);
    const isComplete = !failed && completedCount >= total && pct >= 100;

    barFill.style.transform = `scaleX(${clamped.toFixed(4)})`;
    barTrack.setAttribute('aria-valuenow', String(pct));
    barTrack.classList.toggle('is-ready', isComplete);
    barTrack.classList.toggle('is-error', failed);
    pctEl.textContent = `${pct} %`;

    statusTextEl.classList.toggle('is-ready', isComplete);
    statusTextEl.classList.toggle('is-error', failed);

    if (failed) {
      statusTextEl.textContent = msg || 'Erreur de chargement';
    } else if (isComplete) {
      statusTextEl.textContent = 'Espace prêt';
    } else {
      statusTextEl.textContent = TIMELINE_STEPS[Math.min(activeIdx, total - 1)].activeText;
    }

    stepItems.forEach((item, i) => {
      item.li.classList.remove('is-done', 'is-active', 'is-error');
      item.li.removeAttribute('aria-current');
      if (failed && i === activeIdx) {
        item.li.classList.add('is-error');
        item.stateEl.textContent = 'Erreur';
      } else if (i < completedCount) {
        item.li.classList.add('is-done');
        item.stateEl.textContent = 'Terminée';
      } else if (!failed && i === activeIdx) {
        item.li.classList.add('is-active');
        item.li.setAttribute('aria-current', 'step');
        item.stateEl.textContent = 'En cours';
      } else {
        item.stateEl.textContent = 'À venir';
      }
    });
  }

  let running = false;
  async function runRealLoad(isRetry = false): Promise<void> {
    if (running || disposed) return;
    running = true;
    canCloseLoader = false;
    if (animRaf) {
      window.cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
    if (holdTimer) {
      window.clearTimeout(holdTimer);
      holdTimer = 0;
    }
    if (viewTimer) {
      window.clearTimeout(viewTimer);
      viewTimer = 0;
    }

    errorBox.hidden = true;
    showView('preloader');
    rootLoader.hidden = false;
    rootLoader.dataset.done = '0';
    rootLoader.classList.remove('is-done');
    rootLoader.setAttribute('aria-busy', 'true');

    const total = TIMELINE_STEPS.length;
    const startMs =
      !isRetry && typeof win.__appLoaderStart === 'number' && Number.isFinite(win.__appLoaderStart)
        ? win.__appLoaderStart
        : nowFn();

    let realCompletedCount = 0;
    let realAllDone = false;
    let loadFailed = false;
    let failedIdx = -1;
    let displayedRatio = 0;

    renderVisualProgress(0, 0, 0, false);

    // Lance la progression visuelle fluide en parallèle du chargement réel
    const animPromise = new Promise<void>((resolve) => {
      const tick = () => {
        if (disposed || loadFailed) {
          animRaf = 0;
          resolve();
          return;
        }
        const elapsed = Math.max(0, nowFn() - startMs);
        const timeRatio = Math.min(1, elapsed / MIN_LOADER_MS);

        if (realAllDone) {
          // Si le chargement réel a pris plus de 3,5 s, termine aussitôt à 100 % sans délai inutile
          displayedRatio = timeRatio >= 1 ? 1 : Math.max(displayedRatio, timeRatio);
          const timeDoneSteps = Math.floor(displayedRatio * total);
          const shownDone = displayedRatio >= 1 ? total : Math.min(total - 1, timeDoneSteps);
          const shownActive = Math.min(shownDone, total - 1);
          renderVisualProgress(displayedRatio, shownDone, shownActive, false);

          if (elapsed >= MIN_LOADER_MS && displayedRatio >= 1) {
            animRaf = 0;
            resolve();
            return;
          }
        } else {
          // Tant que le chargement réel n'est pas terminé : jamais 100 %, et seulement les étapes réellement terminées
          const capBeforeDone = Math.min(0.96, (realCompletedCount + 0.8) / total);
          const target = Math.min(timeRatio, capBeforeDone);
          displayedRatio = Math.max(displayedRatio, target);
          const timeDoneSteps = Math.floor(displayedRatio * total);
          const shownDone = Math.min(realCompletedCount, timeDoneSteps, total - 1);
          const shownActive = Math.min(Math.min(realCompletedCount, shownDone), total - 1);
          renderVisualProgress(displayedRatio, shownDone, shownActive, false);
        }

        animRaf = window.requestAnimationFrame(tick);
      };
      animRaf = window.requestAnimationFrame(tick);
    });

    const tasks: Array<() => Promise<void>> = [
      // 1. Réception paddy : initialisation du DOM
      () => waitDomReady(),
      // 2. Décorticage : chargement des polices
      () => waitFontsReady(),
      // 3. Réception : vérification réelle du service d'authentification serveur
      async () => {
        const res = await fetchJsonWithTimeout<{
          ok?: boolean;
          roles?: Record<SpaceRole, RoleServerStatus>;
        }>('/api/auth/status');
        if (!res.ok || !res.data?.ok || !res.data.roles) {
          throw new Error(TIMELINE_STEPS[2].errorLabel);
        }
        roleStatuses = res.data.roles;
      },
      // 4. Triage : vérification de disponibilité de l'API métier
      async () => {
        const res = await fetchJsonWithTimeout<{ok?: boolean}>('/api/sms/status');
        if (!res.ok || !res.data?.ok) {
          throw new Error(TIMELINE_STEPS[3].errorLabel);
        }
      },
      // 5. Entreposage : hydratation réelle de l'interface principale
      () => waitAppHydrated(rootLoader, win),
      // 6. Livraisons : vérification d'une éventuelle session mémoire existante
      async () => {
        if (activeSession?.token) {
          const me = await fetchJsonWithTimeout<{ok?: boolean}>('/api/auth/me', {
            headers: {Authorization: `Bearer ${activeSession.token}`},
          });
          if (!me.ok) activeSession = null;
        }
      },
    ];

    try {
      for (let i = 0; i < tasks.length; i++) {
        if (disposed) return;
        failedIdx = i;
        await tasks[i]();
        realCompletedCount = i + 1;
      }
      realAllDone = true;

      // Attend que les 3 conditions soient remplies :
      // 1) >= 3,5 s écoulées, 2) chargement réel terminé, 3) animation à 100 % et toutes les étapes « Terminée »
      await animPromise;
      if (disposed || loadFailed) return;

      renderVisualProgress(1, total, total - 1, false);
      win.__appLoaderReady = true;
      rootLoader.dataset.ready = '1';
      rootLoader.setAttribute('aria-busy', 'false');

      // Accès rapide pour la conception : désactive l'écran de mot de passe obligatoire au démarrage.
      // Passer REQUIRE_PASSWORD_GATE à true pour réactiver la demande de connexion serveur.
      const REQUIRE_PASSWORD_GATE = false;
      if (!REQUIRE_PASSWORD_GATE) {
        holdTimer = window.setTimeout(() => {
          holdTimer = 0;
          if (disposed) return;
          canCloseLoader = true;
          finishHideLoader();
        }, READY_HOLD_MS);
        return;
      }

      // Transition courte vers l'écran de choix d'espace (laisse lire « 100 % · Espace prêt »)
      viewTimer = window.setTimeout(() => {
        viewTimer = 0;
        if (disposed) return;
        canCloseLoader = true;
        showView('choice');
        spaceButtons.admin.btn.focus();
      }, READY_HOLD_MS);
    } catch (err) {
      loadFailed = true;
      if (animRaf) {
        window.cancelAnimationFrame(animRaf);
        animRaf = 0;
      }
      const idx = Math.max(0, failedIdx);
      const message =
        err instanceof Error && err.message ? err.message : TIMELINE_STEPS[idx].errorLabel;
      renderVisualProgress(Math.min(displayedRatio, idx / total), idx, idx, true, 'Échec du chargement');
      errorMsgText.textContent = message;
      errorBox.hidden = false;
      rootLoader.setAttribute('aria-busy', 'false');
      retryBtn.focus();
    } finally {
      running = false;
    }
  }

  retryBtn.addEventListener('click', () => {
    void runRealLoad(true);
  });

  // Lance le chargement réel immédiatement
  void runRealLoad(false);

  win.__disposeAppLoader3D = () => {
    // Garde l'instance prête pour une réouverture après déconnexion ; annule juste les timers en cours.
    if (viewTimer) {
      window.clearTimeout(viewTimer);
      viewTimer = 0;
    }
    if (holdTimer) {
      window.clearTimeout(holdTimer);
      holdTimer = 0;
    }
    if (hideTimer) {
      window.clearTimeout(hideTimer);
      hideTimer = 0;
    }
    if (animRaf) {
      window.cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
    disposed = false;
  };
}
