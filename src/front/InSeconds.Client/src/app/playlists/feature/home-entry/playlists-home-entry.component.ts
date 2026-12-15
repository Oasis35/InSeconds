import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { SessionStore } from '../../../core/session/session.store';
import { ButtonComponent } from '../../../ui/button/button.component';
import { PasteFieldComponent } from '../../../ui/paste-field/paste-field.component';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { PlaylistsApi } from '../../data-access/playlists.api';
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
 * La tuile « Blind test maison » de l'accueil (entrée `HOME_MODE_ENTRIES`, après la carte amis) : coller le lien d'une playlist et jouer, ou rejouer l'une des deux
 * dernières sans rien recoller. Au lancement, elle ne s'affiche qu'aux testeurs. Elle embarque son propre client d'API (la tuile est chargée à la demande).
 */
@Component({
  selector: 'app-playlists-home-entry',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ButtonComponent, RouterLink, TranslatePipe, SecondsPipe, PasteFieldComponent, PlaylistRowComponent],
  providers: [providePlaylistsApi(), PlaylistLauncher],
  host: { class: 'block' },
  template: `
    @if (visible()) {
      <section class="mt-3 rounded-(--radius-card) border border-(--border-medium) bg-(--bg-surface) p-[18px] backdrop-blur" data-testid="playlists-tile">
        <div class="flex items-center justify-between">
          <span class="text-sm text-(--text-muted)">{{ 'playlists.tile.label' | translate }}</span>
          <span class="rounded-full border border-(--text-hi) px-2.5 py-0.5 text-xs text-(--text-hi)">{{ 'playlists.tile.badge' | translate }}</span>
        </div>
        <h2 class="mb-2 mt-2.5 font-(--font-display) text-2xl leading-tight text-(--text-hi)">{{ 'playlists.tile.title' | translate }}</h2>
        @if (recent().length === 0) {
          <p class="mb-4 text-[15px] leading-snug text-(--text-light)">
            {{ 'playlists.tile.bodyBefore' | translate }} <span class="whitespace-nowrap text-(--color-accent-2)">{{ 0.5 | appSeconds }}</span>{{ 'playlists.tile.bodyAfter' | translate }}
          </p>
        }
        <form class="flex flex-col gap-3" (submit)="$event.preventDefault(); create()">
          <app-paste-field [(value)]="text" testId="playlists-tile-input" [label]="'playlists.create.label' | translate" [placeholder]="'playlists.create.placeholder' | translate"
                           [maxLength]="maxLength" [disabled]="busy()" [invalid]="error() !== null" (valueChange)="error.set(null)" />
          @if (text().trim() !== '' || busy()) {
            <button appButton type="submit" variant="accent" size="lg" [block]="true" [disabled]="busy()" data-testid="playlists-tile-submit">
              {{ (busy() ? 'playlists.create.submitting' : 'playlists.create.submit') | translate }}
            </button>
          }
        </form>
        @if (error(); as key) {
          <p class="mt-2 text-sm text-(--text-error)" role="alert" data-testid="playlists-tile-error">{{ key | translate }}</p>
        }
        @if (recent().length > 0) {
          <div class="mt-3 border-t border-(--border-medium) pt-3" data-testid="playlists-tile-recent">
            <span class="block text-[13px] text-(--text-muted)">{{ 'playlists.tile.replay' | translate }}</span>
            @for (playlist of recent(); track playlist.code) {
              <app-playlist-row [title]="playlist.title" [coverUrl]="playlist.coverUrl" [kind]="playlist.kind" [ago]="agoOf(playlist)" [state]="stateOf(playlist)"
                                [announced]="playlist.announcedTracks" [truncatedAt]="playlist.truncatedAt"
                                [seen]="playlist.seenTracks ?? 0" [playable]="playlist.playableTracks ?? null" [fresh]="playlist.newTracks ?? null" [locale]="locale()" (played)="replay(playlist)" />
            }
            @if (all().length > recent().length) {
              <a routerLink="/playlists/new" class="flex min-h-11 items-center justify-center text-sm text-(--text-light) underline" data-testid="playlists-tile-all">
                {{ 'playlists.tile.all' | translate: { count: all().length } }}
              </a>
            }
          </div>
        }
      </section>
    }
  `,
})
export class PlaylistsHomeEntryComponent {
  private readonly session = inject(SessionStore);
  private readonly api = inject(PlaylistsApi);
  private readonly launcher = inject(PlaylistLauncher);
  private readonly router = inject(Router);
  private readonly language = inject(LanguageService);

  protected readonly visible = computed(() => this.session.has(PLAYLISTS_TESTER_PERMISSION));
  protected readonly maxLength = PLAYLIST_INPUT_MAX;
  protected readonly text = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** Les playlists déjà collées, la plus récemment active d'abord (vide tant que la lecture n'a pas répondu, ou si elle échoue : le champ suffit). */
  protected readonly all = signal<readonly MyPlaylist[]>([]);
  protected readonly recent = computed(() => this.all().slice(0, HOME_RECENT_COUNT));
  protected readonly locale = computed(() => (this.language.current() === 'en' ? 'en-GB' : 'fr-FR'));
  /** Le code de la ligne dont le tirage est en cours, et celles que la source a refusées pendant cette visite. */
  private readonly loadingCode = signal<string | null>(null);
  private readonly broken = signal<Record<string, PlaylistRowState>>({});

  constructor() {
    effect(() => {
      if (this.visible() && this.session.isLinked()) untracked(() => void this.load());
    });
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
    this.all.set(view?.playlists ?? []);
  }
}
