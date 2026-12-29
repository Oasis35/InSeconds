import { ChangeDetectionStrategy, Component, ElementRef, Injector, Signal, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ModalService } from '../../../ui/modal/modal.service';
import { ErrorReportingService } from '../../errors/error-reporting.service';
import { InstallPromptService } from '../../pwa/install-prompt.service';
import { SessionStore } from '../../session/session.store';
import { BellBubbleComponent, BellBubbleData } from './bell-bubble.component';
import { BELL_NEWS, BELL_SETTINGS, BellPart } from './bell-parts';

/** Parties terminées avant que l'installation seule ne fasse apparaître la cloche : un nouveau joueur ne voit que « Commencer ». */
export const INSTALL_MIN_GAMES = 2;

/**
 * La cloche de l'en-tête de l'accueil. Grise au repos ; avec des nouvelles pas lues, elle passe en blanc, s'agite et porte leur nombre en violet ; un point ambre, sans bouger, dit que les notifications
 * ne sont pas activées. La toucher ouvre sa bulle : les nouvelles, puis l'interrupteur et l'installation de l'appli. Sans rien à y mettre (un visiteur qui
 * n'a encore rien démarré), elle n'existe pas.
 */
@Component({
  selector: 'app-header-bell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  host: { class: 'contents' },
  styles: `
    .ringing { transform-origin: 50% 8%; animation: ring 3s ease-in-out infinite; }
    @keyframes ring { 0%, 40%, 100% { transform: rotate(0); } 4% { transform: rotate(18deg); } 9% { transform: rotate(-16deg); } 14% { transform: rotate(12deg); } 19% { transform: rotate(-9deg); } 24% { transform: rotate(6deg); } 30% { transform: rotate(-3deg); } }
    @media (prefers-reduced-motion: reduce) { .ringing { animation: none; } }
    :host-context(.no-anim) .ringing { animation: none; }
  `,
  template: `
    @if (visible()) {
      <button #bell type="button" class="relative flex size-11 items-center justify-center cursor-pointer touch-manipulation" [class]="unread() > 0 ? 'text-(--text-hi)' : 'text-(--text-light)'" data-testid="home-bell" aria-haspopup="dialog" (click)="open()"
              [attr.aria-label]="(unread() > 0 ? 'shell.bell.openUnread' : 'shell.bell.title') | translate: { count: unread() }">
        <svg [class.ringing]="unread() > 0" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/></svg>
        @if (unread() > 0) {
          <span class="absolute right-0.5 top-0.5 min-w-[18px] rounded-full bg-(--color-violet) px-1 text-center text-xs font-bold leading-[18px] text-white" aria-hidden="true" data-testid="home-bell-count">{{ unread() }}</span>
        } @else if (invites()) {
          <span class="absolute right-2 top-2 size-2.5 rounded-full bg-(--color-accent-3)" aria-hidden="true" data-testid="home-bell-dot"></span>
        }
      </button>
    }
  `,
})
export class HeaderBellComponent {
  private readonly session = inject(SessionStore);
  private readonly install = inject(InstallPromptService);
  private readonly modal = inject(ModalService);
  private readonly translate = inject(TranslateService);
  private readonly reporting = inject(ErrorReportingService);
  private readonly injector = inject(Injector);
  private readonly bell = viewChild<ElementRef<HTMLElement>>('bell');

  /** Les parties terminées, celle du jour comprise ; `null` tant qu'on ne sait pas. */
  readonly gamesPlayed = input<number | null>(null);

  private readonly news = inject(BELL_NEWS).map(source => this.part(source));
  private readonly settings = this.part(inject(BELL_SETTINGS));

  private readonly loadedNews = computed(() => this.news.map(part => part()).filter(part => part !== null));
  /** Les listes à montrer : celles qui ont des lignes, sinon celle qui sait dire qu'il n'y en a pas. */
  private readonly lists = computed(() => {
    const parts = this.loadedNews();
    const filled = parts.filter(part => part.count() > 0);
    return (filled.length > 0 ? filled : parts.filter(part => part.showsEmpty)).map(part => part.list);
  });
  protected readonly unread = computed(() => this.loadedNews().reduce((sum, part) => sum + part.unread(), 0));
  protected readonly invites = computed(() => this.settings()?.invites(this.gamesPlayed() ?? 0) ?? false);
  protected readonly visible = computed(() => this.lists().length > 0 || this.settings()?.available() === true || (this.install.mode() !== null && (this.gamesPlayed() ?? 0) >= INSTALL_MIN_GAMES));

  constructor() {
    // Une partie chargée pour la première fois ou déjà là à l'arrivée sur l'accueil relit ses nouvelles.
    effect(() => {
      const parts = this.loadedNews();
      untracked(() => parts.forEach(part => part.refresh?.()));
    });
    effect(() => {
      const settings = this.settings();
      if (settings) untracked(() => settings.refresh());
    });
  }

  protected open(): void {
    const anchor = this.bell()?.nativeElement;
    if (!anchor) return;
    this.settings()?.opened();
    const data: BellBubbleData = { lists: this.lists, settings: this.settings };
    this.modal.openAnchored<void, BellBubbleData>(BellBubbleComponent, anchor, { data, ariaLabel: this.translate.instant('shell.bell.title') });
  }

  /** La partie d'un domaine : `null` sans fournisseur, sans le droit, ou tant que son code se charge. */
  private part<T>(source: BellPart<T> | null): Signal<T | null> {
    const loaded = signal<T | null>(null);
    if (!source) return loaded.asReadonly();
    let requested = false;
    effect(() => {
      if (requested || !this.allows(source.permission)) return;
      requested = true;
      source.load().then(
        type => loaded.set(this.injector.get(type)),
        () => this.reporting.report({ source: 'js', level: 'warning', message: 'HeaderBell: chargement impossible' }),
      );
    });
    return computed(() => (this.allows(source.permission) ? loaded() : null));
  }

  private allows(permission: string | null): boolean {
    return permission === null ? this.session.isKnown() : this.session.has(permission);
  }
}
