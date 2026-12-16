import { DOCUMENT } from '@angular/common';
import { DestroyRef, inject } from '@angular/core';

/** Le battement de l'écran des playlists : une relecture de « Tes playlists » toutes les 60 s, qui met en file la vérification légère des playlists pas revues depuis 45 s. */
export const PLAYLISTS_HEARTBEAT_MS = 60_000;

/** Sans interaction depuis ce délai, le battement s'arrête (un onglet oublié ouvert ne sonde pas Deezer) ; la prochaine interaction le relance par une relecture. */
export const PLAYLISTS_HEARTBEAT_IDLE_MS = 10 * 60_000;

/** Une relecture déjà faite il y a moins que ça ne se refait pas pour un retour sur l'onglet ou une reprise d'activité. */
const MIN_GAP_MS = 15_000;

const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'scroll'] as const;

/**
 * Relance `tick` tant que le joueur est là : toutes les `intervalMs` quand l'onglet est visible et qu'il a touché l'écran depuis moins de `idleMs`, tout de suite au retour sur
 * l'onglet et à la première interaction après une pause. S'arrête avec le composant (à appeler dans un contexte d'injection, le constructeur d'un composant).
 * C'est ce qui fait voir « le joueur modifie sa playlist, la modification apparaît dans le jeu » sans attendre le ▶ : le serveur vérifie, relit à côté et le tirage suivant en profite.
 */
export function startPlaylistsHeartbeat(tick: () => void, intervalMs = PLAYLISTS_HEARTBEAT_MS, idleMs = PLAYLISTS_HEARTBEAT_IDLE_MS): void {
  const doc = inject(DOCUMENT);
  const win = doc.defaultView;
  if (win === null) return;
  let lastTick = Date.now();
  let lastActivity = Date.now();

  const run = (): void => {
    lastTick = Date.now();
    tick();
  };
  const visible = (): boolean => doc.visibilityState === 'visible';
  const idle = (): boolean => Date.now() - lastActivity >= idleMs;

  const timer = win.setInterval(() => {
    if (visible() && !idle()) run();
  }, intervalMs);

  const onActivity = (): void => {
    const wasIdle = idle();
    lastActivity = Date.now();
    // Une reprise après une pause : on relit tout de suite, sans attendre le prochain battement.
    if (wasIdle && visible() && Date.now() - lastTick >= MIN_GAP_MS) run();
  };
  const onVisibility = (): void => {
    if (visible() && Date.now() - lastTick >= MIN_GAP_MS) run();
  };

  for (const name of ACTIVITY_EVENTS) doc.addEventListener(name, onActivity, { passive: true, capture: true });
  doc.addEventListener('visibilitychange', onVisibility);

  inject(DestroyRef).onDestroy(() => {
    win.clearInterval(timer);
    for (const name of ACTIVITY_EVENTS) doc.removeEventListener(name, onActivity, { capture: true });
    doc.removeEventListener('visibilitychange', onVisibility);
  });
}
