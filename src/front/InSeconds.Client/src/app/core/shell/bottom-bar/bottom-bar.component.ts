import { isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, DOCUMENT, PLATFORM_ID, computed, effect, inject, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { filter, map } from 'rxjs';
import { SessionStore } from '../../session/session.store';
import { BarContributeSlotComponent } from '../bar-contribute-slot/bar-contribute-slot.component';
import { CHALLENGE_STATUS_SOURCES } from '../challenge-status';
import { ShellChromeStore } from '../shell-chrome.store';

/**
 * La barre du bas : Jouer (l’accueil : le jeu du jour), Groupes (`/ranking`), Historique et Profil (« Connexion » pour un invité),
 * avec « Contribuer » avant Profil pour un compte qui en a le droit (`BAR_CONTRIBUTE`). Pour tous les joueurs, sur l'accueil, le classement, l'historique, le profil et l'espace contributeur, et jamais pendant une manche.
 * « Jouer » respire en cyan tant que le défi du jour n'est pas joué. « Groupes » porte un point violet tant que l'annonce des groupes n'est pas passée par là (`ShellChromeStore.groupsNew`), et tant qu'un défi de groupe attend le joueur (`groupChallengePending`). Les liens légaux ne sont plus dans la barre : ils vivent sous la carte du défi.
 */
@Component({
  selector: 'app-bottom-bar',
  imports: [RouterLink, TranslatePipe, BarContributeSlotComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (visible()) {
      <div class="fixed inset-x-0 bottom-0 z-30" data-testid="bottom-bar" style="background:var(--bg-bar);backdrop-filter:var(--blur-tile);-webkit-backdrop-filter:var(--blur-tile);border-top:1px solid rgb(var(--rgb-text) / 0.14)">
        <nav class="flex w-full max-w-lg mx-auto" style="padding-bottom:env(safe-area-inset-bottom)" [attr.aria-label]="'shell.bar.label' | translate">
          @for (tab of tabs(); track tab.link) {
            @if (tab.id === 'account') { <app-bar-contribute-slot /> }
            <a [routerLink]="tab.link" [attr.data-testid]="'tab-' + tab.id" [attr.aria-current]="tab.active ? 'page' : null"
               class="bar-tab"
               [class.bar-tab--active]="tab.active">
              <span class="relative" aria-hidden="true">
                @if (tab.id === 'daily') {
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 5.5v13l11-6.5z"/></svg>
                  @if (chrome.hasChallengeLeft()) {
                    <span class="bar-pulse absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-(--color-accent-2)" data-testid="daily-pending"></span>
                  }
                } @else if (tab.id === 'account') {
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-4 4-5.5 7-5.5s6 1.5 7 5.5"/></svg>
                } @else if (tab.id === 'ranking') {
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><path d="M3 19c.6-3.4 3-5 6-5s5.4 1.6 6 5"/><circle cx="17" cy="9" r="2.4"/><path d="M16.5 14.2c2.6.1 4.1 1.5 4.5 4.3"/></svg>
                  @if (chrome.groupsNew() || chrome.groupChallengePending()) {
                    <span class="absolute -top-0.5 -right-1 h-2 w-2 rounded-full bg-(--color-violet)" data-testid="ranking-new"></span>
                  }
                } @else {
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l3 2"/></svg>
                }
              </span>
              <span>{{ tab.labelKey | translate }}</span>
              @if (tab.id === 'ranking' && (chrome.groupsNew() || chrome.groupChallengePending())) { <span class="sr-only">{{ 'shell.newBadge' | translate }}</span> }
            </a>
          }
        </nav>
      </div>
    }
  `,
  styles: `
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

  private readonly section = computed<'daily' | 'ranking' | 'history' | 'contribute' | 'account' | null>(() => {
    const path = this.url().split(/[?#]/)[0];
    // L'historique est la page du défi (`/history/daily`).
    if (/^\/history(\/|$)/.test(path)) return 'history';
    // Le classement entre amis ; la création d'un groupe et le lien d'invitation sont des écrans pleins, sans barre.
    if (path === '/ranking') return 'ranking';
    // L'espace contributeur : son onglet, qui s'allume seul, est fourni par le domaine.
    if (/^\/contribuer(\/|$)/.test(path)) return 'contribute';
    // Profil : l’écran du profil existant ; la connexion et le reste du compte sont des écrans pleins, sans barre.
    if (path === '/account/profile') return 'account';
    // L'accueil est la racine ; le défi (`/daily`) lui appartient.
    if (path === '/' || path === '/daily' || path.startsWith('/daily/')) return 'daily';
    return null;
  });

  protected readonly visible = computed(() => !this.chrome.immersive() && !this.chrome.finale() && this.section() !== null);

  /** Quatre entrées pour tous ; « Contribuer » s'y ajoute par son emplacement. */
  protected readonly tabs = computed(() => [
    { id: 'daily', link: '/', labelKey: 'shell.bar.daily', active: this.section() === 'daily' },
    { id: 'ranking', link: '/ranking', labelKey: 'shell.bar.ranking', active: this.section() === 'ranking' },
    { id: 'history', link: '/history', labelKey: 'shell.bar.history', active: this.section() === 'history' },
    this.session.isLinked()
      ? { id: 'account', link: '/account/profile', labelKey: 'shell.bar.account', active: this.section() === 'account' }
      : { id: 'account', link: '/account/login', labelKey: 'shell.bar.login', active: false },
  ]);

  constructor() {
    // Arrivé directement sur le classement ou l'historique, la page d'un défi n'a rien dit : on lit chaque défi déclaré par un mode, pour le point qui s'agite.
    // Sur l'accueil et la manche, le jeu du jour le dit lui-même : lire ici aussi ferait deux fois le même appel à l'ouverture.
    const sources = inject(CHALLENGE_STATUS_SOURCES);
    // Prérendu (construction) : pas de joueur, pas d'API.
    const asked = new Set<string>();
    const prerender = !isPlatformBrowser(inject(PLATFORM_ID));
    effect(() => {
      if (prerender) return;
      if (this.section() === 'daily') {
        // Le jeu du jour repart de zéro : quitté sans réponse, l'état est à relire même s'il l'avait déjà été.
        asked.clear();
        return;
      }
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
