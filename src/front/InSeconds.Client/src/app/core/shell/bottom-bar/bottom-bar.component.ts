import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DOCUMENT, PLATFORM_ID, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, map } from 'rxjs';
import { SessionStore } from '../../session/session.store';
import { CHALLENGE_STATUS_SOURCES } from '../challenge-status';
import { ShellChromeStore } from '../shell-chrome.store';

/**
 * La barre du bas : Jouer (l’accueil : le jeu du jour et la carte Survie), Groupes (`/ranking`), Historique et Profil (« Connexion » pour un invité).
 * Pour tous les joueurs, sur l'accueil, sur Survie, sur le classement, l'historique et le profil, et jamais pendant une manche.
 * « Jouer » respire en cyan tant que le défi du jour n'est pas joué. « Groupes » porte un point violet tant que l'annonce des groupes n'est pas passée par là (`ShellChromeStore.groupsNew`). Les liens légaux ne sont plus dans la barre : ils vivent sous la carte Survie.
 */
@Component({
  selector: 'app-bottom-bar',
  imports: [RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <div class="fixed inset-x-0 bottom-0 z-30" data-testid="bottom-bar" style="background:var(--bg-bar);backdrop-filter:var(--blur-tile);-webkit-backdrop-filter:var(--blur-tile);border-top:1px solid rgb(var(--rgb-text) / 0.14)">
        <nav class="flex w-full max-w-lg mx-auto" style="padding-bottom:env(safe-area-inset-bottom)" [attr.aria-label]="'runs.v4.bar.label' | translate">
          @for (tab of tabs(); track tab.link) {
            <a [routerLink]="tab.link" [attr.data-testid]="'tab-' + tab.id" [attr.aria-current]="tab.active ? 'page' : null"
               class="bar-tab relative flex-1 flex flex-col items-center gap-0.5 py-2 text-xs touch-manipulation min-h-11"
               [class.bar-tab--active]="tab.active">
              <span class="relative" aria-hidden="true">
                @if (tab.id === 'daily') {
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 5.5v13l11-6.5z"/></svg>
                  @if (chrome.hasChallengeLeft()) {
                    <span class="bar-pulse absolute -top-0.5 -right-1 h-2 w-2 rounded-full" data-testid="daily-pending" style="background:var(--color-accent-2)"></span>
                  }
                } @else if (tab.id === 'account') {
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-4 4-5.5 7-5.5s6 1.5 7 5.5"/></svg>
                } @else if (tab.id === 'ranking') {
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3 19c.6-3.4 3-5 6-5s5.4 1.6 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.2c2.6.1 4.1 1.5 4.5 4.3"/></svg>
                  @if (chrome.groupsNew()) {
                    <span class="absolute -top-0.5 -right-1 h-2 w-2 rounded-full" data-testid="ranking-new" style="background:var(--color-violet)"></span>
                  }
                } @else {
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>
                }
              </span>
              <span>{{ tab.labelKey | translate }}</span>
              @if (tab.id === 'ranking' && chrome.groupsNew()) { <span class="sr-only">{{ 'shell.newBadge' | translate }}</span> }
            </a>
          }
        </nav>
      </div>
    }
  `,
  styles: `
    /* L'onglet allumé : cœur clair, trait au-dessus (le seul tube de la barre), les autres à 65 %. */
    .bar-tab { color: rgb(var(--rgb-text) / 0.65); }
    .bar-tab--active { color: var(--core-orange); text-shadow: 0 0 6px rgb(var(--rgb-accent-3) / 0.8); }
    .bar-tab--active::before {
      content: ''; position: absolute; top: -1px; left: 24%; right: 24%; height: 2.5px; border-radius: 0 0 2px 2px;
      background: var(--core-orange); box-shadow: 0 0 6px rgb(var(--rgb-accent-3)), 0 0 12px rgb(var(--rgb-accent-3) / 0.5);
    }
    .bar-tab--active svg { filter: drop-shadow(0 0 3px rgb(var(--rgb-accent-3) / 0.9)); }
    .bar-pulse { animation: bar-pulse 2.4s ease-in-out infinite; }
    @keyframes bar-pulse { 50% { opacity: .35; transform: scale(1.4); } }
    @media (prefers-reduced-motion: reduce) { .bar-pulse { animation: none; } }
  `,
})
export class BottomBarComponent {
  protected readonly chrome = inject(ShellChromeStore);
  private readonly session = inject(SessionStore);
  private readonly router = inject(Router);
  private readonly doc = inject(DOCUMENT);

  private readonly url = toSignal(
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), map(e => e.urlAfterRedirects)),
    { initialValue: this.router.url },
  );

  private readonly section = computed<'daily' | 'setlist' | 'ranking' | 'history' | 'account' | null>(() => {
    const path = this.url().split(/[?#]/)[0];
    // L'historique a une page par mode (`/history/daily`, `/history/survie`) et un seul onglet.
    if (/^\/history(\/|$)/.test(path)) return 'history';
    // Le classement entre amis ; la création d'un groupe et le lien d'invitation sont des écrans pleins, sans barre.
    if (path === '/ranking') return 'ranking';
    // Profil : l’écran du profil existant ; la connexion et le reste du compte sont des écrans pleins, sans barre.
    if (path === '/account/profile') return 'account';
    // L'accueil est la racine ; le défi (`/daily`) et la Setlist (`/survie`) lui appartiennent.
    if (path === '/' || path === '/daily' || path.startsWith('/daily/')) return 'daily';
    if (path === '/survie' || path.startsWith('/survie/')) return 'setlist';
    return null;
  });

  protected readonly visible = computed(() => !this.chrome.immersive() && this.section() !== null);

  /** Quatre entrées : Setlist n'a plus d'onglet (sa carte est sur l'accueil, qui reste allumé sur ses pages). */
  protected readonly tabs = computed(() => [
    { id: 'daily', link: '/', labelKey: 'runs.v4.bar.daily', active: this.section() === 'daily' || this.section() === 'setlist' },
    { id: 'ranking', link: '/ranking', labelKey: 'runs.v4.bar.ranking', active: this.section() === 'ranking' },
    { id: 'history', link: '/history', labelKey: 'runs.v4.bar.history', active: this.section() === 'history' },
    this.session.isLinked()
      ? { id: 'account', link: '/account/profile', labelKey: 'runs.v4.bar.account', active: this.section() === 'account' }
      : { id: 'account', link: '/account/login', labelKey: 'runs.v4.bar.login', active: false },
  ]);

  constructor() {
    // Arrivé directement sur Survie, le classement ou l'historique, la page d'un défi n'a rien dit : on lit chaque défi déclaré par un mode, pour le point qui s'agite.
    const sources = inject(CHALLENGE_STATUS_SOURCES);
    // Prérendu (construction) : pas de joueur, pas d'API.
    const asked = new Set<string>();
    const prerender = !isPlatformBrowser(inject(PLATFORM_ID));
    effect(() => {
      if (prerender) return;
      for (const source of sources) {
        if (this.chrome.challengePending(source.id) !== null || asked.has(source.id)) continue;
        asked.add(source.id);
        untracked(() => void source.load().then(pending => { if (this.chrome.challengePending(source.id) === null) this.chrome.setChallengePending(source.id, pending); }).catch(() => undefined));
      }
    });
    // La page réserve la place de la barre (règle `has-bottom-bar` de styles.scss).
    effect(onCleanup => {
      const root = this.doc.documentElement;
      if (this.visible()) root.classList.add('has-bottom-bar');
      onCleanup(() => root.classList.remove('has-bottom-bar'));
    });
  }
}
