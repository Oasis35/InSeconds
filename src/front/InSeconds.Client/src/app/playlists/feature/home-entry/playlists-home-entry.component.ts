import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { SessionStore } from '../../../core/session/session.store';
import { ButtonComponent } from '../../../ui/button/button.component';
import { PasteFieldComponent } from '../../../ui/paste-field/paste-field.component';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { startPlaylistsHeartbeat } from '../../data-access/playlists-heartbeat';
import { providePlaylistsApi } from '../../data-access/playlists.providers';
import { PLAYLIST_INPUT_MAX } from '../../domain/challenge';
import { MyPlaylist, relativeDays } from '../../domain/my-playlists';
import { PlaylistRowComponent, PlaylistRowState } from '../../ui/playlist-row/playlist-row.component';
import { PlaylistLauncher, launchMessageKey } from '../launch/playlist-launcher';

/** Le droit qui réserve le mode aux testeurs, le temps du lancement (`players.tester`). */
export const PLAYLISTS_TESTER_PERMISSION = 'players.tester';

/** Combien de playlists la tuile propose de rejouer : les plus récentes, les autres sont à « Toutes mes playlists ». */
export const HOME_RECENT_COUNT = 2;

/**
 * La tuile « Blind test maison » de l'accueil (entrée `HOME_MODE_ENTRIES`, après la carte amis, ou avant le pitch « Créer un groupe » d'un compte sans groupe une fois le défi fait). Sans playlist : le champ
 * pour coller un lien. Avec : « Tes playlists » (les deux dernières, un ▶ chacune) et la ligne « Ajouter une playlist », qui ouvre le champ sur place. Elle ne prend jamais la tête de l'accueil : le défi, puis son
 * résultat, gardent le seul focus. Sa place est gardée pendant la lecture de « Tes playlists ». Au lancement, elle ne s'affiche qu'aux testeurs. Elle embarque son propre client d'API (la tuile est chargée à la demande).
 */
@Component({
  selector: 'app-playlists-home-entry',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, NgTemplateOutlet, RouterLink, TranslatePipe, SecondsPipe, PasteFieldComponent, PlaylistRowComponent],
  providers: [providePlaylistsApi(), PlaylistLauncher],
  host: { class: 'block' },
  template: `
    @if (visible() && !loaded()) {
      <!-- La place de la tuile pendant la lecture de « Tes playlists » : ce qui la suit ne saute pas quand elle arrive. -->
      <div class="mt-3 min-h-56 rounded-(--radius-card) backdrop-blur" aria-hidden="true" style="background:var(--bg-surface);border:1px solid var(--border-medium)" data-testid="playlists-tile-placeholder"></div>
    } @else if (visible()) {
      <section class="mt-3 rounded-(--radius-card) border border-(--border-medium) p-[18px] backdrop-blur" style="background:var(--bg-surface)" data-testid="playlists-tile">
        @if (recent().length === 0) {
          <span class="text-sm text-(--text-muted)">{{ 'playlists.tile.label' | translate }}</span>
          <h2 class="mb-2 mt-2.5 font-(--font-display) text-2xl leading-tight text-(--text-hi)">{{ 'playlists.tile.title' | translate }}</h2>
          <p class="mb-4 text-[15px] leading-snug text-(--text-light)">
            {{ 'playlists.tile.bodyBefore' | translate }} <span class="whitespace-nowrap text-(--color-accent-2)">{{ 0.5 | appSeconds }}</span>{{ 'playlists.tile.bodyAfter' | translate }}
          </p>
          <ng-container *ngTemplateOutlet="linkForm" />
        } @else {
          <h2 class="font-(--font-display) text-2xl leading-tight text-(--text-hi)">{{ 'playlists.tile.titleMine' | translate }}</h2>
          <div class="mt-1.5" data-testid="playlists-tile-recent">
            @for (playlist of recent(); track playlist.code) {
              <app-playlist-row [title]="playlist.title" [coverUrl]="playlist.coverUrl" [kind]="playlist.kind" [ago]="agoOf(playlist)" [state]="stateOf(playlist)"
                                [announced]="playlist.announcedTracks" [truncatedAt]="playlist.truncatedAt" [outline]="true"
                                [seen]="playlist.seenTracks ?? 0" [playable]="playlist.playableTracks ?? null" [fresh]="playlist.newTracks ?? null" [locale]="locale()" (played)="replay(playlist)" />
            }
          </div>
          @if (adding()) {
            <div class="mt-2 border-t border-(--border-medium) pt-3">
              <ng-container *ngTemplateOutlet="linkForm" />
              <button type="button" class="mt-1 flex min-h-11 w-full items-center justify-center text-sm text-(--text-light) underline" data-testid="playlists-tile-cancel"
                      [disabled]="busy()" (click)="closeAdd()">{{ 'playlists.tile.cancel' | translate }}</button>
            </div>
          } @else {
            <button type="button" class="mt-0.5 flex min-h-[68px] w-full items-center gap-3 border-t border-(--border-medium) py-2 text-left" data-testid="playlists-tile-add" (click)="openAdd()">
              <span class="flex shrink-0 items-center justify-center rounded-(--radius-button) text-[28px] leading-none text-(--color-accent-3)" aria-hidden="true"
                    style="width:52px;height:52px;border:1.5px solid var(--color-accent-3);background:rgb(var(--rgb-accent-3) / 0.14)">+</span>
              <span class="min-w-0 flex-1">
                <span class="block text-base font-bold text-(--text-hi)">{{ 'playlists.tile.add' | translate }}</span>
                <span class="mt-0.5 block text-[13px] leading-snug text-(--text-muted)">{{ 'playlists.tile.addHint' | translate }}</span>
              </span>
            </button>
          }
          @if (all().length > recent().length) {
            <a routerLink="/playlists/new" class="flex min-h-11 items-center justify-center text-sm text-(--text-light) underline" data-testid="playlists-tile-all">
              {{ 'playlists.tile.all' | translate: { count: all().length } }}
            </a>
          }
        }
        @if (error(); as key) {
          @if (recent().length > 0 && !adding()) {
            <p class="mt-2 text-sm text-(--text-error)" role="alert" data-testid="playlists-tile-error">{{ key | translate }}</p>
          }
        }
      </section>
    }

    <ng-template #linkForm>
      <form class="flex flex-col gap-3" (submit)="$event.preventDefault(); create()">
        <app-paste-field [(value)]="text" testId="playlists-tile-input" [label]="'playlists.create.label' | translate" [placeholder]="'playlists.create.placeholder' | translate"
                         [maxLength]="maxLength" [disabled]="busy()" [invalid]="error() !== null" (valueChange)="error.set(null)" />
        @if (error(); as key) {
          <p class="-mt-1 text-sm text-(--text-error)" role="alert" data-testid="playlists-tile-error">{{ key | translate }}</p>
        }
        @if (text().trim() !== '' || busy()) {
          <button appButton type="submit" variant="accent" size="lg" [block]="true" [disabled]="busy()" data-testid="playlists-tile-submit">
            {{ (busy() ? 'playlists.create.submitting' : 'playlists.create.submit') | translate }}
          </button>
        }
      </form>
    </ng-template>
  `,
})
export class PlaylistsHomeEntryComponent {
  private readonly session = inject(SessionStore);
  private readonly api = inject(PlaylistsApi);
  private readonly launcher = inject(PlaylistLauncher);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly language = inject(LanguageService);
  private readonly field = viewChild(PasteFieldComponent);

  protected readonly visible = computed(() => this.session.has(PLAYLISTS_TESTER_PERMISSION));
  protected readonly maxLength = PLAYLIST_INPUT_MAX;
  protected readonly text = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Le champ du lien est ouvert sous les playlists (un toucher sur « Ajouter une playlist ») ; sans playlist, il est toujours là. */
  protected readonly adding = signal(false);
  /** Les playlists déjà collées, la plus récemment active d'abord (vide tant que la lecture n'a pas répondu, ou si elle échoue : le champ suffit). */
  protected readonly all = signal<readonly MyPlaylist[]>([]);
  protected readonly recent = computed(() => this.all().slice(0, HOME_RECENT_COUNT));
  /** La lecture de « Tes playlists » a répondu (réussie ou non) : avant, la tuile garde sa place, vide, pour que ce qui la suit ne saute pas quand elle arrive. */
  protected readonly loaded = signal(false);
  protected readonly locale = computed(() => (this.language.current() === 'en' ? 'en-GB' : 'fr-FR'));
  /** Le code de la ligne dont le tirage est en cours, et celles que la source a refusées pendant cette visite. */
  private readonly loadingCode = signal<string | null>(null);
  private readonly broken = signal<Record<string, PlaylistRowState>>({});

  constructor() {
    effect(() => {
      if (this.visible() && this.session.isLinked()) untracked(() => void this.load());
      // Pas de lecture à attendre (aucun compte lié) : le cadre vide ne reste jamais.
      else untracked(() => this.loaded.set(true));
    });
    // Tant que le joueur est sur l'accueil, la tuile se relit toute seule : les playlists qu'il modifie chez Deezer y apparaissent (« +N nouveaux titres »), prêtes avant son ▶.
    startPlaylistsHeartbeat(() => {
      if (this.visible() && this.session.isLinked() && this.loadingCode() === null && !this.busy()) void this.load();
    });
  }

  /** « Ajouter une playlist » : le champ s'ouvre à la place de la ligne, rempli si le presse-papiers contient déjà un lien (sinon il prend le focus). */
  protected openAdd(): void {
    this.adding.set(true);
    afterNextRender(() => void this.field()?.paste(true), { injector: this.injector });
  }

  protected closeAdd(): void {
    this.adding.set(false);
    this.text.set('');
    this.error.set(null);
  }

  protected agoOf(playlist: MyPlaylist): string {
    return relativeDays(playlist.lastActivityAt, new Date(), this.language.current());
  }

  protected stateOf(playlist: MyPlaylist): PlaylistRowState {
    if (this.loadingCode() === playlist.code) return 'loading';
    return this.broken()[playlist.code] ?? (playlist.gone ? 'gone' : 'ready');
  }

  protected async create(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    const result = await this.launcher.create(this.text());
    this.busy.set(false);
    switch (result.kind) {
      case 'started':
      case 'cancelled':
        break;
      case 'ready':
        // Un défi qui demande un choix avant de jouer (petite playlist, peu de morceaux retrouvés, très longue) : l'écran du défi prêt s'en charge.
        await this.router.navigate(['/playlists/new'], { state: { challenge: result.challenge } });
        break;
      default:
        this.error.set(launchMessageKey(result.kind));
    }
  }

  protected async replay(playlist: MyPlaylist): Promise<void> {
    if (this.loadingCode() !== null) return;
    this.loadingCode.set(playlist.code);
    this.error.set(null);
    try {
      const result = await this.launcher.replay(playlist.code);
      switch (result.kind) {
        case 'started':
        case 'cancelled':
          this.broken.update(({ [playlist.code]: _, ...rest }) => rest);
          break;
        case 'playlist_not_found':
          this.broken.update(b => ({ ...b, [playlist.code]: 'gone' }));
          break;
        case 'deezer_unavailable':
        case 'spotify_unavailable':
          this.broken.update(b => ({ ...b, [playlist.code]: 'down' }));
          break;
        default:
          this.error.set(launchMessageKey(result.kind));
      }
    } finally {
      this.loadingCode.set(null);
    }
  }

  private async load(): Promise<void> {
    const view = await this.api.mine();
    // Une relecture qui échoue (le battement) garde la liste affichée ; seule la première lecture retombe sur le champ.
    if (view !== null || !this.loaded()) this.all.set(view?.playlists ?? []);
    this.loaded.set(true);
  }
}
