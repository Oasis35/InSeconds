import { DOCUMENT, NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, firstValueFrom, map } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { BrowserIdComponent } from '../../../account/feature/browser-id/browser-id.component';
import { ProfileStore } from '../../../account/data-access/profile.store';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { SessionStore } from '../../../core/session/session.store';
import { VersionService } from '../../../core/version/version.service';
import { AdminSectionCounts, adminPageOf, sectionOfPage } from '../../domain/admin-navigation';
import { AdminActionBar } from '../../data-access/admin-action-bar';
import { AdminCounts } from '../../data-access/admin-counts';
import { CandidateCount } from '../../data-access/candidate-count';
import { SourcesAttention } from '../../data-access/sources-attention';
import { AdminStatus } from '../../data-access/admin-status';
import { SystemStore } from '../../data-access/system.store';
import { AdminSearchStore } from '../../data-access/admin-search.store';
import { ModalService } from '../../../ui/modal/modal.service';
import { SearchPick, searchTarget } from '../../domain/admin-search';
import { AdminSearchDialog } from '../search/admin-search.dialog';
import { AdminActionBarComponent } from '../../ui/nav/admin-action-bar/admin-action-bar.component';
import { AdminBottomNavComponent } from '../../ui/nav/admin-bottom-nav/admin-bottom-nav.component';
import { AdminRailComponent } from '../../ui/nav/admin-rail/admin-rail.component';
import { AdminSegmentsComponent } from '../../ui/nav/admin-segments/admin-segments.component';
import { rememberTabScroll } from './tab-scroll-memory';
import { ButtonComponent } from '../../../ui/button/button.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';

/**
 * Coquille de l'admin (`/admin/**`) : l'accès, puis la navigation. L'admin n'est pas un mécanisme séparé : c'est un rôle sur le compte
 * du joueur (le même cookie, la même connexion par lien magique). Trois états, que l'API revérifie de toute façon à chaque requête :
 * - pas de compte connecté : invitation à se connecter (texte centré, bouton orange de la DA) ;
 * - compte sans le rôle : accès refusé ;
 * - admin : trois domaines (Pilotage, Contenu, Communauté), deux mises en page. Sur téléphone, une ligne en haut (le logo « IN// », lien
 *   vers le jeu, et la pastille d'état, qui ouvre la page Système), sous elle le contrôle segmenté des pages du domaine, et la barre du bas
 *   à trois entrées. Sur PC (`lg`), un rail fixe à gauche (le logo IN//SECONDS, les domaines et leurs pages, son pied : identifiant du navigateur et déconnexion) et le contenu, seul à défiler. Le panneau technique complet est la page Système, sur les deux mises en page.
 *   Chaque page garde sa position de défilement pendant la visite (`rememberTabScroll`).
 * Entre pages d'un même domaine l'adresse est remplacée ; changer de domaine l'empile, pour que le bouton Retour d'Android ne sorte pas
 * de l'admin. L'identifiant du navigateur est affiché dans tous les cas (repérer ses propres parties) ; pour un admin, il est avec la déconnexion
 * dans le pied du rail (PC, collé sous la liste) ou en bas de page (téléphone).
 * Une nouvelle version s'applique quand l'onglet passe en arrière-plan, sauf pendant une saisie (un champ de texte a le
 * focus) : elle attend alors le prochain changement de page.
 */

/** Les `<input>` qu'on ne remplit pas au clavier : leur focus n'est pas une saisie en cours. */
const NON_TEXT_INPUTS = new Set(['button', 'checkbox', 'radio', 'range', 'reset', 'submit', 'color', 'file', 'image']);

@Component({
  selector: 'app-admin-shell-page',
  imports: [
    RouterOutlet, RouterLink, NgTemplateOutlet, TranslatePipe, BrowserIdComponent, DecorBackgroundComponent, ButtonComponent,
    AdminBottomNavComponent, AdminRailComponent, AdminSegmentsComponent, AdminActionBarComponent,
  ],
  providers: [ProfileStore, SystemStore, AdminSearchStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(focusin)': 'editing.set(isTextField($event.target))',
    '(focusout)': 'onFocusOut($event)',
    '(document:visibilitychange)': 'onVisibilityChange()',
    '(document:keydown)': 'onKeydown($event)',
  },
  template: `
    <main class="da-bg relative min-h-app" [class.admin-with-bottom-nav]="session.loaded() && session.isAdmin() && !wide()" style="color:var(--text-body)">
      <app-decor-background />

        <!-- Pied de menu : l'identifiant du navigateur (repérer ses propres parties) et la déconnexion ; collé sous la liste du rail sur PC, en bas de page sur téléphone. -->
        <ng-template #sessionFooter>
          <div class="flex flex-col px-3 pt-3 lg:pt-1.5" style="border-top:1px solid var(--border-subtle)" data-testid="admin-session-footer">
            <app-browser-id labelKey="admin.system.browser" [spread]="true" />
            <button type="button" (click)="profile.logout()" [disabled]="profile.logoutStatus() === 'pending'" data-testid="admin-logout"
              class="self-start min-h-11 lg:min-h-7 text-xs transition-colors hover:text-(--text-hi)" style="color:var(--text-muted)">
              {{ 'admin.logout' | translate }}
            </button>
          </div>
        </ng-template>
      @if (session.loaded()) {
        @if (!session.isLinked()) {
          <section class="relative w-full max-w-2xl mx-auto px-4 pt-16 flex flex-col items-center gap-3 text-center" data-testid="admin-gate">
            <h2 class="text-lg font-semibold" style="color:var(--text-hi)">{{ 'admin.notLoggedIn' | translate }}</h2>
            <p class="text-sm" style="color:var(--text-muted)">{{ 'admin.notLoggedInBody' | translate }}</p>
            <a appButton routerLink="/account/login" class="mt-2">{{ 'admin.goToLogin' | translate }}</a>
            <div class="pt-4"><app-browser-id /></div>
          </section>
        } @else if (!session.isAdmin()) {
          <section class="relative w-full max-w-2xl mx-auto px-4 pt-16 flex flex-col items-center gap-3 text-center" data-testid="admin-gate">
            <h2 class="text-lg font-semibold" style="color:var(--text-hi)">{{ 'admin.accessDenied' | translate }}</h2>
            <p class="text-sm" style="color:var(--text-muted)">{{ 'admin.accessDeniedBody' | translate }}</p>
            <a appButton routerLink="/" class="mt-2">{{ 'admin.backToGame' | translate }}</a>
            <div class="pt-4"><app-browser-id /></div>
          </section>
        } @else {
          <!-- Une seule sortie de routeur, pour les deux mises en page : changer de largeur ne recrée pas la page (ses filtres restent). -->
          <div class="relative" [class.flex]="wide()" [class.items-start]="wide()">
            @if (wide()) {
              <!-- PC : le rail fixe à gauche (il défile seul s'il dépasse la fenêtre). -->
              <aside class="sticky-below-banner h-app w-56 shrink-0 overflow-y-auto" style="border-right:1px solid var(--border-subtle)" data-testid="admin-aside">
                <app-admin-rail [activeDomain]="domain()?.id ?? null" [page]="page()" [counts]="sectionCounts()" [systemAlerts]="railAlerts()" [attention]="attention()" (searchRequested)="openSearch()">
                  <ng-container *ngTemplateOutlet="sessionFooter" />
                </app-admin-rail>
              </aside>
            } @else {
              <!-- Téléphone : une seule ligne en haut, le contrôle segmenté du domaine dessous, la barre des domaines en bas. -->
            <header class="relative px-4 pt-3 pb-2 max-w-2xl mx-auto">
              <div class="flex items-center justify-between gap-2">
                <a routerLink="/" [attr.aria-label]="'admin.backToGame' | translate" [title]="'admin.backToGame' | translate"
                  class="shrink-0 min-h-11 inline-flex items-center font-extrabold uppercase text-base tracking-[0.14em] px-1" style="font-family:var(--font-display);color:var(--text-hi)">IN<span class="brand-slash">//</span></a>
                <button type="button" (click)="openSearch()" data-testid="search-open" [attr.aria-label]="'admin.search.open' | translate" [title]="'admin.search.open' | translate"
                  class="ml-auto shrink-0 inline-flex items-center justify-center min-h-11 min-w-11" style="color:var(--text-light)">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
                </button>
                <a routerLink="/admin/systeme" [replaceUrl]="domain()?.id === 'pilotage'" data-testid="status-pill"
                  [attr.aria-label]="(system.alerts() > 0 ? 'admin.system.statusAlerts' : 'admin.system.statusOk') | translate: { count: system.alerts() }"
                  class="shrink-0 inline-flex items-center gap-1.5 min-h-11 px-3 text-xs" [style.color]="system.alerts() > 0 ? 'var(--text-error)' : 'var(--text-light)'">
                  <span aria-hidden="true" [style.color]="system.alerts() > 0 ? 'var(--text-error)' : 'var(--color-success)'">●</span>
                  @if (system.alerts() > 0) { <span aria-hidden="true">{{ 'admin.system.alerts' | translate: { count: system.alerts() } }}</span> }
                </a>
              </div>
              <!-- Une sélection dans la page remplace le contrôle segmenté par ses actions groupées. -->
              @if (actionBar.state(); as bar) {
                <div class="pt-1">
                  <app-admin-action-bar [count]="bar.count" [actions]="bar.actions" (cleared)="bar.clear()" (actionRun)="actionBar.run($event)" />
                </div>
              } @else if (domain(); as current) {
                <div class="pt-1"><app-admin-segments [domain]="current" [page]="page()" [counts]="sectionCounts()" [attention]="attention()" /></div>
              }
            </header>
            }
            <div [class]="wide() ? 'min-w-0 flex-1 px-6 pt-4 pb-10' : 'relative w-full max-w-2xl mx-auto px-4 pt-2 pb-4'">
              @if (wide() && actionBar.state(); as bar) {
                <!-- PC : pas de contrôle segmenté, la barre contextuelle se colle en haut du contenu. -->
                <div class="sticky-below-banner z-10 pb-3">
                  <app-admin-action-bar [count]="bar.count" [actions]="bar.actions" (cleared)="bar.clear()" (actionRun)="actionBar.run($event)" />
                </div>
              }
              <router-outlet />
              @if (!wide()) {
                <div class="pt-8"><ng-container *ngTemplateOutlet="sessionFooter" /></div>
              }
            </div>
            @if (!wide()) {
              <app-admin-bottom-nav [active]="domain()?.id ?? null" />
            }
          </div>
        }
      }
    </main>
  `,
  styles: `
    /* Place pour la barre du bas fixe du téléphone, sous le contenu. */
    .admin-with-bottom-nav { padding-bottom: calc(5rem + env(safe-area-inset-bottom)); }
  `,
})
export class AdminShellPage {
  protected readonly session = inject(SessionStore);
  protected readonly profile = inject(ProfileStore);
  private readonly counts = inject(AdminCounts);
  private readonly candidateCount = inject(CandidateCount);
  private readonly sourcesAttention = inject(SourcesAttention);
  /** La barre d'action contextuelle que la page ouverte pose quand elle a une sélection. */
  protected readonly actionBar = inject(AdminActionBar);
  private readonly status = inject(AdminStatus);
  private readonly router = inject(Router);
  private readonly modal = inject(ModalService);
  /** La recherche est ouverte : Ctrl+K ou « / » n'en empile pas une seconde. */
  private searchOpen = false;
  private readonly injector = inject(Injector);
  /** L'adresse courante, pour allumer le domaine et la page ouverts. */
  private readonly url = toSignal(
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), map(e => e.urlAfterRedirects)),
    { initialValue: this.router.url },
  );
  private readonly document = inject(DOCUMENT);
  /** L'état technique (déploiement, santé, tâches, CI), lu une fois l'admin reconnu : la pastille, le résumé du rail et la page Système. */
  protected readonly system = inject(SystemStore);
  /** PC : le rail à gauche ; téléphone : la ligne du haut et la barre du bas. Une seule mise en page est rendue. */
  protected readonly wide = inject(WIDE_SCREEN);
  /** Un champ de texte de l'admin a le focus : une nouvelle version attend le prochain changement de page. */
  protected readonly editing = signal(false);

  private readonly active = computed(() => sectionOfPage(adminPageOf(this.url())));
  /** Le domaine de la page ouverte ; `null` hors de la navigation (l'adresse est en cours de redirection). */
  protected readonly domain = computed(() => this.active()?.domain ?? null);
  /** La page ouverte sous `/admin` (un segment du domaine) ; `null` hors de la navigation. */
  protected readonly page = computed(() => (this.active() ? adminPageOf(this.url()) : null));
  /** Les pages qui demandent un coup d'œil : « Sources » quand une playlist n'a jamais été lue (faux tant qu'on ne le sait pas). */
  protected readonly attention = computed(() => (this.counts.sourcesAttention() === true ? ['sources'] : []));
  /** Les alertes pour la pastille du rail ; `null` tant que l'état de l'API et les tâches ne sont pas lus (pas de faux « tout va bien »). */
  protected readonly railAlerts = computed(() => (this.system.info() !== null && this.system.jobs() !== null ? this.system.alerts() : null));
  protected readonly sectionCounts = computed<AdminSectionCounts>(() => ({ candidates: this.counts.candidates() }));

  constructor() {
    inject(VersionService).allowReload(() => (this.editing() ? 'navigation' : 'background'), inject(DestroyRef));
    // L'état technique ne se lit qu'une fois l'admin reconnu : ses routes répondraient 403 à un autre compte.
    let loaded = false;
    effect(() => {
      if (!this.session.isAdmin() || loaded) return;
      loaded = true;
      untracked(() => void this.loadSystem());
    });
    // Le domaine Contenu s'ouvre : le compte « À valider » se lit en silence, sans attendre l'ouverture du sas (qui le relit ensuite).
    effect(() => {
      if (!this.session.isAdmin() || this.domain()?.id !== 'contenu' || this.counts.candidates() !== null) return;
      untracked(() => void this.candidateCount.load());
    });
    // Idem pour le point du bouton « Sources » (une lecture silencieuse de l'écran Sources, une fois par compte).
    effect(() => {
      if (!this.session.isAdmin() || this.domain()?.id !== 'contenu' || this.counts.sourcesAttention() !== null) return;
      untracked(() => void this.sourcesAttention.load());
    });
    rememberTabScroll();
  }

  /** Ouvre la recherche globale ; le choix mène à la page du résultat, feuille de détail ouverte (l'adresse s'empile : Retour revient où l'on était). */
  protected async openSearch(): Promise<void> {
    if (!this.session.isAdmin() || this.searchOpen) return;
    this.searchOpen = true;
    const ref = this.modal.open<SearchPick | undefined>(AdminSearchDialog, { injector: this.injector, maxWidth: '32rem' });
    const pick = await firstValueFrom(ref.closed);
    this.searchOpen = false;
    if (!pick) return;
    const target = searchTarget(pick);
    await this.router.navigate([...target.commands], { queryParams: target.queryParams });
  }

  /** Ctrl+K ou Cmd+K ouvre la recherche (PC) ; « / » aussi hors d'un champ de texte. */
  protected onKeydown(event: KeyboardEvent): void {
    if (!this.wide() || event.defaultPrevented) return;
    const combo = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
    const slash = event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !this.isTextField(event.target);
    if (!combo && !slash) return;
    event.preventDefault();
    void this.openSearch();
  }

  /** De retour sur l'onglet : l'état technique est relu (un admin laisse souvent l'onglet ouvert d'un jour à l'autre). */
  protected onVisibilityChange(): void {
    if (this.document.visibilityState === 'visible' && this.session.isAdmin()) void this.loadSystem();
  }

  /** Lit l'état technique, puis dit au bouton « Admin » de l'en-tête ce qu'il en est : en sortant de l'admin, son témoin est à jour sans relire. */
  private async loadSystem(): Promise<void> {
    await this.system.load();
    // Une lecture de l'état ou des tâches en échec ferait un faux « 0 alerte » : le témoin garde alors ce qu'il avait.
    if (!this.system.readFailed()) this.status.report(this.system.alerts());
  }

  /** La fenêtre qui perd le focus (barre d'adresse, autre onglet) n'est pas la fin de la saisie : le champ le garde au retour. */
  protected onFocusOut(event: FocusEvent): void {
    if (event.relatedTarget === null && !this.document.hasFocus()) return;
    this.editing.set(this.isTextField(event.relatedTarget));
  }

  protected isTextField(target: EventTarget | null): boolean {
    if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
    if (target instanceof HTMLInputElement) return !NON_TEXT_INPUTS.has(target.type);
    return target instanceof HTMLElement && target.isContentEditable;
  }
}
