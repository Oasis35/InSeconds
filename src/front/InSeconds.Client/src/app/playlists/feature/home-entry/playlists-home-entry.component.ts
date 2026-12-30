import { ChangeDetectionStrategy, Component, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { ModalService } from '../../../ui/modal/modal.service';
import { BlockTileComponent } from '../../../ui/block-tile/block-tile.component';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { startPlaylistsHeartbeat } from '../../data-access/playlists-heartbeat';
import { providePlaylistsApi } from '../../data-access/playlists.providers';
import { MyPlaylist } from '../../domain/my-playlists';
import { PlaylistImport, isPending } from '../../domain/imports';
import { pollWhilePreparing } from '../../data-access/imports-polling';
import { PlaylistImportCardComponent } from '../../ui/playlist-import-card/playlist-import-card.component';
import { PlaylistRowState } from '../../ui/playlist-row/playlist-row.component';
import { PlaylistCoverCardComponent } from '../../ui/playlist-cover-card/playlist-cover-card.component';
import { AddPlaylistSheetComponent, AddPlaylistSheetData } from '../add-playlist-sheet/add-playlist-sheet.component';
import { PLAYLISTS_ACCESS } from '../../domain/access';
import { PlaylistLauncher, isSourceDown, launchMessageKey } from '../launch/playlist-launcher';

/** Combien de pochettes la bande montre : les plus récentes, la bande défile, « Voir tout » mène à toutes. */
export const HOME_RECENT_COUNT = 8;

/**
 * Où va « Ajouter » selon le nombre de pochettes de la bande : en rond au bout d'elle quand il s'y voit sans défiler, sinon sur la ligne du bas.
 * La section est un conteneur CSS : le rond tient dès qu'elle mesure `(n + 1) × 86 - 14` px (ronds de 72 px, écart de 14 px). Au-delà de quatre
 * pochettes, il ne tient sur aucun téléphone. Les classes sont écrites en entier pour que Tailwind les génère.
 */
const ADD_PLACES: Readonly<Record<number, { circle: string; line: string }>> = {
  1: { circle: '@min-[158px]:block', line: '@min-[158px]:hidden' },
  2: { circle: '@min-[244px]:block', line: '@min-[244px]:hidden' },
  3: { circle: '@min-[330px]:block', line: '@min-[330px]:hidden' },
  4: { circle: '@min-[416px]:block', line: '@min-[416px]:hidden' },
};

/**
 * La tuile « Blind test maison » de l'accueil (entrée `HOME_MODE_ENTRIES`, après la carte amis, ou avant le pitch « Créer un groupe » d'un compte sans groupe une fois le défi fait). Sans cadre. Sans playlist : cinq ronds « + »
 * (le premier nommé « Ajouter ») qui ouvrent le champ dans un panneau bas (`AddPlaylistSheetComponent`), où l'on trouve aussi la composition à la main. Avec : « Tes playlists », une bande de pochettes rondes (un toucher = ▶) finie par un rond « Ajouter » (le même panneau) quand il s'y voit sans défiler (sinon « Ajouter » est sur la ligne du bas), et « Voir tout » au bout du titre. La petite tuile compte les playlists à jouer. Elle ne prend jamais la tête de l'accueil : le défi, puis son
 * résultat, gardent le seul focus. Sa place est gardée pendant la lecture de « Tes playlists ». Elle ne s'affiche qu'aux comptes qui ont accès au mode (`PLAYLISTS_ACCESS`). Elle embarque son propre client d'API (la tuile est chargée à la demande).
 */
@Component({
  selector: 'app-playlists-home-entry',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, PlaylistCoverCardComponent, PlaylistImportCardComponent, BlockTileComponent],
  providers: [providePlaylistsApi(), PlaylistLauncher],
  host: { class: 'block' },
  template: `
    @if (visible() && !loaded()) {
      <!-- La place de la tuile (sans cadre, comme elle) pendant la lecture de « Tes playlists » : ce qui la suit ne saute pas quand elle arrive. -->
      <div class="mt-(--space-block) min-h-56" aria-hidden="true" data-testid="playlists-tile-placeholder"></div>
    } @else if (visible()) {
      <section class="@container mt-(--space-block)" data-testid="playlists-tile">
        <div class="flex items-center gap-3.5">
          @if (playable(); as count) { <app-block-tile [top]="'playlists.tile.toPlay' | translate" [value]="count" data-testid="playlists-tile-count" /> }
          <div class="min-w-0 flex-1">
            <div class="flex items-center justify-between gap-3">
              <h2 class="min-w-0 font-(--font-display) text-lg min-[360px]:text-xl font-extrabold leading-tight text-(--text-hi)" [class.slash-title]="playable() === 0">{{ (isEmpty() ? 'playlists.tile.title' : 'playlists.tile.titleMine') | translate }}</h2>
              @if (!isEmpty()) {
                <!-- La zone de toucher (44 px) dépasse de la ligne : le titre et sa phrase restent serrés contre la tuile. -->
                <a routerLink="/playlists/new" class="-my-2 flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap text-[15px] font-bold text-(--text-light) touch-manipulation" data-testid="playlists-tile-all"
                   [attr.aria-label]="'playlists.tile.all' | translate: { count: all().length + imports().length }">{{ 'common.seeAll' | translate }} <span aria-hidden="true">›</span></a>
              }
            </div>
            <p class="text-sm leading-snug text-(--text-muted)" [class.truncate]="!isEmpty()" data-testid="playlists-tile-line">{{ line().key | translate: line().params }}</p>
          </div>
        </div>
        @if (isEmpty()) {
          <!-- Cinq ronds à remplir, à la taille des pochettes : tous ouvrent le champ ; seul le premier est nommé (et le seul que lit un lecteur d'écran). -->
          <div class="-ml-1 -mr-5 mt-3.5 flex items-start gap-3.5 overflow-hidden py-1 pl-1" data-testid="playlists-tile-slots">
            @for (opacity of slots; track $index) {
              <button type="button" class="w-[72px] shrink-0 text-center touch-manipulation" [style.opacity]="opacity" [attr.data-testid]="$first ? 'playlists-tile-paste' : 'playlists-tile-slot'"
                      [attr.tabindex]="$first ? null : -1" [attr.aria-hidden]="$first ? null : 'true'" (click)="openAdd()">
                <span aria-hidden="true" class="flex size-[72px] items-center justify-center rounded-full border border-(--color-accent-3) text-4xl leading-none text-(--color-accent-3)"
                      [class.border-dashed]="!$first" [style.background]="$first ? 'rgb(var(--rgb-accent-3) / 0.14)' : 'rgb(var(--rgb-accent-3) / 0.05)'">+</span>
                @if ($first) {
                  <span class="mt-1.5 block text-[13px] font-bold leading-tight text-(--text-hi)">{{ 'playlists.tile.add' | translate }}</span>
                }
              </button>
            }
          </div>
        } @else {
          <!-- La bande de pochettes : elle déborde jusqu'au bord de l'écran (le défilement garde la place des ronds ▶ et des pastilles). -->
          <div class="-mx-5 mt-3.5 flex snap-x scroll-px-5 gap-3.5 overflow-x-auto px-5 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" data-testid="playlists-tile-recent">
            @for (item of imports(); track item.id) {
              <app-playlist-import-card [item]="item" />
            }
            @for (playlist of recent(); track playlist.code) {
              <app-playlist-cover-card [title]="playlist.title" [coverUrl]="playlist.coverUrl" [state]="stateOf(playlist)"
                                       [fresh]="playlist.newTracks ?? null" (played)="replay(playlist)" />
            }
            @if (addPlace(); as place) {
              <!-- « Ajouter » au bout de la bande, seulement quand il s'y voit sans défiler ; sinon c'est la ligne du bas qui le porte. -->
              <button type="button" class="hidden w-[72px] shrink-0 snap-start self-start text-center touch-manipulation" [class]="place.circle" data-testid="playlists-tile-add-circle" (click)="openAdd()">
                <span aria-hidden="true" class="flex size-[72px] items-center justify-center rounded-full border border-dashed border-(--color-accent-3) text-4xl leading-none text-(--color-accent-3)"
                      style="background:rgb(var(--rgb-accent-3) / 0.05)">+</span>
                <span class="mt-1.5 block text-[13px] font-bold leading-tight text-(--text-hi)">{{ 'playlists.tile.add' | translate }}</span>
              </button>
            }
          </div>
          <!-- « Ajouter » sous la bande quand elle ne le montre pas. -->
          <button type="button" class="mt-1 flex whitespace-nowrap min-h-11 items-center gap-3 text-[15px] font-bold text-(--text-muted) touch-manipulation" [class]="addPlace()?.line" data-testid="playlists-tile-add" (click)="openAdd()">
            <span aria-hidden="true" class="flex size-[30px] shrink-0 items-center justify-center rounded-full border border-dashed border-(--color-accent-3) text-lg text-(--color-accent-3)">+</span>
            {{ 'playlists.tile.add' | translate }}
          </button>
        }
        @if (error(); as key) {
          @if (!isEmpty()) {
            <p class="mt-2 text-sm text-(--text-error)" role="alert" data-testid="playlists-tile-error">{{ key | translate }}</p>
          }
        }
      </section>
    }
  `,
})
export class PlaylistsHomeEntryComponent {
  private readonly session = inject(SessionStore);
  private readonly api = inject(PlaylistsApi);
  private readonly launcher = inject(PlaylistLauncher);
  private readonly injector = inject(Injector);
  private readonly modal = inject(ModalService);

  protected readonly visible = computed(() => this.session.has(PLAYLISTS_ACCESS));
  /** Les ronds à remplir de la tuile sans playlist, de plus en plus pâles. */
  protected readonly slots = [1, 0.75, 0.6, 0.45, 0.3];
  protected readonly error = signal<string | null>(null);
  /** Les playlists déjà collées, la plus récemment active d'abord (vide tant que la lecture n'a pas répondu, ou si elle échoue : le champ suffit). */
  protected readonly all = signal<readonly MyPlaylist[]>([]);
  protected readonly recent = computed(() => this.all().slice(0, HOME_RECENT_COUNT));
  /** Les playlists en préparation, en tête de la bande. */
  protected readonly imports = signal<readonly PlaylistImport[]>([]);
  private readonly appleMusicOpen = signal(false);
  protected readonly isEmpty = computed(() => this.recent().length === 0 && this.imports().length === 0);
  /** Le chiffre de la petite tuile : ses playlists, sans celles que la source ne retrouve plus. */
  protected readonly playable = computed(() => this.all().filter(playlist => !playlist.gone).length);
  /** La phrase sous le titre : la playlist la plus récemment active (jouée ou ajoutée, le serveur ne dit pas lequel) ; sans playlist, l'invitation à en ajouter une. */
  protected readonly line = computed(() => {
    const preparing = [...this.imports()].reverse().find(isPending);
    if (preparing) return { key: 'playlists.import.tileLine', params: { title: preparing.title } };
    const latest = this.recent()[0];
    const failed = this.imports().at(0);
    if (!latest && failed) return { key: 'playlists.import.tileFailed', params: { title: failed.title } };
    if (!latest) return { key: 'playlists.tile.emptyBody', params: {} };
    return { key: 'playlists.tile.latest', params: { title: latest.title } };
  });
  /** Les classes du rond « Ajouter » et de sa ligne (`null` : trop de pochettes, la ligne seule). */
  protected readonly addPlace = computed(() => ADD_PLACES[this.recent().length + this.imports().length] ?? null);
  /** La lecture de « Tes playlists » a répondu (réussie ou non) : avant, la tuile garde sa place, vide, pour que ce qui la suit ne saute pas quand elle arrive. */
  protected readonly loaded = signal(false);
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
      if (this.visible() && this.session.isLinked() && this.loadingCode() === null) void this.load();
    });
    pollWhilePreparing(this.imports, () => this.api.imports(), () => void this.load());
  }

  /** « Ajouter » (ou un rond de la tuile sans playlist) : le champ du lien s'ouvre dans un panneau bas, avec le client d'API et le lanceur de la tuile. */
  protected openAdd(): void {
    this.error.set(null);
    const ref = this.modal.openSheet<'queued', AddPlaylistSheetData, AddPlaylistSheetComponent>(AddPlaylistSheetComponent, { data: { offerCompose: this.isEmpty(), appleMusicOpen: this.appleMusicOpen() }, injector: this.injector });
    ref.closed.subscribe(result => {
      if (result === 'queued') void this.load();
    });
  }

  protected stateOf(playlist: MyPlaylist): PlaylistRowState {
    if (this.loadingCode() === playlist.code) return 'loading';
    return this.broken()[playlist.code] ?? (playlist.gone ? 'gone' : 'ready');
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
        case 'queued':
          // La liste n'est plus gardée : la playlist repart en préparation, en tête de la bande.
          this.broken.update(({ [playlist.code]: _, ...rest }) => rest);
          await this.load();
          break;
        default:
          if (isSourceDown(result.kind)) this.broken.update(b => ({ ...b, [playlist.code]: 'down' }));
          else this.error.set(launchMessageKey(result.kind));
      }
    } finally {
      this.loadingCode.set(null);
    }
  }

  private async load(): Promise<void> {
    const view = await this.api.mine();
    // Une relecture qui échoue (le battement) garde la liste affichée ; seule la première lecture retombe sur le champ.
    if (view !== null || !this.loaded()) {
      this.all.set(view?.playlists ?? []);
      this.imports.set(view?.imports ?? []);
      this.appleMusicOpen.set(view?.appleMusicOpen ?? false);
    }
    this.loaded.set(true);
  }
}
