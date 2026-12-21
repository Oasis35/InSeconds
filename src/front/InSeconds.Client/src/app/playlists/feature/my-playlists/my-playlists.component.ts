import { firstValueFrom } from 'rxjs';
import { Router } from '@angular/router';
import { ChangeDetectionStrategy, Component, Injector, computed, effect, inject, input, linkedSignal, output, signal, untracked } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { ModalService } from '../../../ui/modal/modal.service';
import { GroupNews } from '../../data-access/group-news';
import { RepairMemory } from '../../data-access/repair-memory';
import { GroupAlert, GroupSeen, hasAnyNews, pendingAlerts } from '../../domain/group-alert';
import { ListView, MyPlaylist, PAGE_SIZE, RepairState, SEARCH_THRESHOLD, countIssues, filterPlaylists, staleAgo } from '../../domain/my-playlists';
import { CappedPlaylistData, CappedPlaylistSheetComponent } from '../../ui/capped-playlist-sheet/capped-playlist-sheet.component';
import { SentSilentChoice, SentSilentData, SentSilentSheetComponent } from '../../ui/sent-silent-sheet/sent-silent-sheet.component';
import { SilentTracksData, SilentTracksSheetComponent } from '../../ui/silent-tracks-sheet/silent-tracks-sheet.component';
import { PlaylistRowComponent, PlaylistRowState } from '../../ui/playlist-row/playlist-row.component';
import { GroupChallengesComponent } from '../group-challenges/group-challenges.component';
import { PlaylistLauncher } from '../launch/playlist-launcher';

/**
 * « Tes playlists » : les playlists déjà collées, pour rejouer dessus sans les recoller. ▶ demande un nouveau tirage (la playlist a pu changer depuis la
 * dernière partie : le serveur la relit) puis ouvre le jeu sur le premier morceau. Un refus de la source se retient sur l'appareil (« à réparer »).
 */
@Component({
  selector: 'app-my-playlists',
  imports: [TranslatePipe, PlaylistRowComponent, GroupChallengesComponent],
  providers: [PlaylistLauncher],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './my-playlists.component.html',
})
export class MyPlaylistsComponent {
  readonly playlists = input.required<readonly MyPlaylist[]>();
  /** Les défis de groupe du joueur : sans aucun, il n'y a pas d'onglet. */
  readonly alerts = input<readonly GroupAlert[]>([]);
  /** L'onglet ouvert à l'arrivée : « Playlists » par défaut, « Défis de groupe » quand on vient suivre un défi qu'on vient d'envoyer. */
  readonly initialTab = input<'playlists' | 'groups'>('playlists');
  /** Un défi envoyé vient d'être annulé : la page relit les défis. */
  readonly groupsChanged = output<void>();

  private readonly launcher = inject(PlaylistLauncher);
  private readonly modal = inject(ModalService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly memory = inject(RepairMemory);
  private readonly language = inject(LanguageService);
  private readonly news = inject(GroupNews);

  /** L'onglet ouvert : celui demandé à l'arrivée (ou « Défis de groupe » quand le joueur n'a aucune playlist), ramené à « Playlists » sans défi ; le choix du joueur tient tant que l'un ou l'autre ne change pas. */
  protected readonly tab = linkedSignal<boolean, 'playlists' | 'groups'>({
    source: () => this.alerts().length > 0 && (this.initialTab() === 'groups' || this.playlists().length === 0),
    computation: wantsGroups => (wantsGroups ? 'groups' : 'playlists'),
  });
  /** Ce que le joueur avait vu avant d'ouvrir l'onglet « Défis de groupe » : le point violet des lignes se lit dessus. */
  protected readonly seenBefore = signal<GroupSeen>(this.news.seen());
  /** Combien de défis attendent le joueur (reçus, ouverts, pas joués) : la pastille violette de la puce « Défis de groupe ». */
  protected readonly toPlayCount = computed(() => pendingAlerts(this.alerts()).length);
  /** Du neuf sur un défi suivi depuis la dernière visite : un point cyan sur la puce « Défis de groupe ». */
  protected readonly groupNews = computed(() => hasAnyNews(this.alerts(), this.news.seen()));

  protected readonly repairs = signal<Record<string, RepairState>>(this.memory.read());
  protected readonly view = signal<ListView>('all');
  protected readonly hideIssues = signal(this.memory.issuesHidden());
  protected readonly query = signal('');
  protected readonly expanded = signal(false);
  /** Le code de la ligne dont le tirage est en cours (un seul à la fois). */
  protected readonly loadingCode = signal<string | null>(null);
  /** Le message d'un refus qui n'est pas un état de la ligne (limite, trop de demandes, panne). */
  protected readonly error = signal<string | null>(null);

  protected readonly issues = computed(() => countIssues(this.playlists(), this.repairs()));
  protected readonly searchable = computed(() => this.playlists().length > SEARCH_THRESHOLD);
  protected readonly filtered = computed(() => filterPlaylists(this.playlists(), this.repairs(), { view: this.view(), hideIssues: this.hideIssues(), query: this.query() }));
  protected readonly visible = computed(() => (this.expanded() || this.query() !== '' ? this.filtered() : this.filtered().slice(0, PAGE_SIZE)));
  protected readonly hidden = computed(() => this.filtered().length - this.visible().length);

  constructor() {
    // Ouvrir l'onglet « Défis de groupe » (au choix ou à l'arrivée par « Suivre le défi ») est la visite : on retient ce qui était vu avant, pour les points des lignes…
    effect(() => {
      if (this.tab() === 'groups') untracked(() => this.seenBefore.set(this.news.seen()));
    });
    // … puis tout ce qui est listé est vu, et le reste tant que l'onglet reste ouvert.
    effect(() => {
      const alerts = this.alerts();
      if (this.tab() === 'groups') untracked(() => this.news.markSeen(alerts));
    });
    // Les défis purgés ne laissent pas de trace sur l'appareil.
    effect(() => {
      const codes = this.playlists().map(p => p.code);
      untracked(() => this.repairs.set(this.memory.prune(codes)));
    });
  }

  protected setTab(tab: 'playlists' | 'groups'): void {
    this.tab.set(tab);
  }

  protected setView(view: ListView): void {
    this.view.set(view);
    this.expanded.set(false);
  }

  protected setHideIssues(hide: boolean): void {
    this.hideIssues.set(hide);
    if (hide) this.memory.hideIssues();
    else this.memory.showIssues();
  }

  protected agoOf(playlist: MyPlaylist): string {
    return staleAgo(playlist.lastActivityAt, new Date(), this.language.current());
  }

  protected readonly locale = computed(() => (this.language.current() === 'en' ? 'en-GB' : 'fr-FR'));

  protected stateOf(playlist: MyPlaylist): PlaylistRowState {
    if (this.loadingCode() === playlist.code) return 'loading';
    // Ce que le joueur a vu sur cet appareil prime ; sinon la dernière vérification du serveur.
    return this.repairs()[playlist.code] ?? (playlist.gone ? 'gone' : 'ready');
  }

  /** La pastille ⚠ : pourquoi seuls les premiers titres de cette playlist sont lus. */
  protected explain(playlist: MyPlaylist): void {
    if (playlist.announcedTracks === null || playlist.truncatedAt === null) return;
    this.modal.openSheet<void, CappedPlaylistData, CappedPlaylistSheetComponent>(CappedPlaylistSheetComponent, {
      data: { announced: new Intl.NumberFormat(this.locale()).format(playlist.announcedTracks), limit: new Intl.NumberFormat(this.locale()).format(playlist.truncatedAt) },
      injector: this.injector,
    });
  }

  /** Le crayon : la liste d'une playlist faite à la main. */
  protected edit(playlist: MyPlaylist): void {
    void this.router.navigate(['/playlists', playlist.code, 'edit']);
  }

  /** La pastille « titres sautés chez tes amis » : le panneau propose un nouveau tirage (et, pour une playlist à la main, de modifier la liste). */
  protected async explainSentSilent(playlist: MyPlaylist): Promise<void> {
    const count = playlist.sentSilentTracks ?? 0;
    if (count === 0) return;
    const ref = this.modal.openSheet<SentSilentChoice, SentSilentData, SentSilentSheetComponent>(SentSilentSheetComponent, {
      data: { count, hand: playlist.kind === 'hand' },
      injector: this.injector,
    });
    const choice = await firstValueFrom(ref.closed);
    if (choice === 'redraw') await this.play(playlist);
    else if (choice === 'edit') this.edit(playlist);
  }

  /** La pastille ambre : ces titres n'ont pas d'extrait, ils ne sont jamais tirés. */
  protected explainSilent(playlist: MyPlaylist): void {
    if (!playlist.silentTracks) return;
    this.modal.openSheet<void, SilentTracksData, SilentTracksSheetComponent>(SilentTracksSheetComponent, {
      data: { silent: new Intl.NumberFormat(this.locale()).format(playlist.silentTracks) },
      injector: this.injector,
    });
  }

  /** ▶ : un nouveau tirage sur la playlist, puis le jeu sur son premier morceau. */
  protected async play(playlist: MyPlaylist): Promise<void> {
    if (this.loadingCode() !== null) return;
    this.loadingCode.set(playlist.code);
    this.error.set(null);
    try {
      const outcome = await this.launcher.replay(playlist.code);
      switch (outcome.kind) {
        case 'started':
        case 'cancelled':
          this.repairs.set(this.memory.clear(playlist.code));
          break;
        case 'playlist_not_found':
          this.repairs.set(this.memory.mark(playlist.code, 'gone'));
          break;
        case 'deezer_unavailable':
        case 'spotify_unavailable':
          this.repairs.set(this.memory.mark(playlist.code, 'down'));
          break;
        case 'too_many_requests':
          this.error.set('errors.common.too_many_requests');
          break;
        case 'error':
          this.error.set('playlists.create.failed');
          break;
        default:
          this.error.set(`errors.playlists.${outcome.kind}`);
      }
    } finally {
      // Gardé jusqu'ici : le bouton reste en chargement (et un second clic sans effet) tant que la page de jeu n'est pas ouverte.
      this.loadingCode.set(null);
    }
  }
}
