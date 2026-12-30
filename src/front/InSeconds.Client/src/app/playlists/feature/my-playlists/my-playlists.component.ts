import { ChangeDetectionStrategy, Component, Injector, computed, effect, inject, input, linkedSignal, output, signal, untracked } from '@angular/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { firstValueFrom } from 'rxjs';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { ModalService } from '../../../ui/modal/modal.service';
import { GroupNews } from '../../data-access/group-news';
import { RepairMemory } from '../../data-access/repair-memory';
import { GroupAlert, GroupSeen, hasAnyNews, pendingAlerts } from '../../domain/group-alert';
import { ListView, MyPlaylist, PAGE_SIZE, RepairState, SEARCH_THRESHOLD, countIssues, filterPlaylists, staleAgo } from '../../domain/my-playlists';
import { PlaylistRowComponent, PlaylistRowState } from '../../ui/playlist-row/playlist-row.component';
import { GroupChallengesComponent } from '../group-challenges/group-challenges.component';
import { PlaylistLauncher, isSourceDown } from '../launch/playlist-launcher';
import { PlaylistImport } from '../../domain/imports';
import { PlaylistsApi, launchMessageKey } from '../../data-access/playlists.api';
import { PlaylistImportRowComponent } from '../../ui/playlist-import-row/playlist-import-row.component';
import { PlaylistInfoData, PlaylistInfoResult, PlaylistInfoSheetComponent } from '../playlist-info-sheet/playlist-info-sheet.component';

/**
 * « Tes playlists » : les playlists déjà collées, pour rejouer dessus sans les recoller. ▶ demande un nouveau tirage (la playlist a pu changer depuis la
 * dernière partie : le serveur la relit) puis ouvre le jeu sur le premier morceau. Un refus de la source se retient sur l'appareil (« à réparer »).
 */
@Component({
  selector: 'app-my-playlists',
  imports: [TranslatePipe, PlaylistRowComponent, PlaylistImportRowComponent, GroupChallengesComponent],
  providers: [PlaylistLauncher],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './my-playlists.component.html',
})
export class MyPlaylistsComponent {
  readonly playlists = input.required<readonly MyPlaylist[]>();
  /** Les playlists en préparation, au-dessus des autres. */
  readonly imports = input<readonly PlaylistImport[]>([]);
  /** Une préparation a été retirée, relancée ou demandée par un ▶ : la page relit la liste. */
  readonly importsChanged = output<void>();

  protected errorKeyOf(item: PlaylistImport): string {
    return errorMessageKey(item.errorCode);
  }
  /** Les défis de groupe du joueur : sans aucun, il n'y a pas d'onglet. */
  readonly alerts = input<readonly GroupAlert[]>([]);
  /** L'onglet ouvert à l'arrivée : « Playlists » par défaut, « Défis de groupe » quand on vient suivre un défi qu'on vient d'envoyer. */
  readonly initialTab = input<'playlists' | 'groups'>('playlists');
  /** Un défi envoyé vient d'être annulé : la page relit les défis. */
  readonly groupsChanged = output<void>();
  /** Une playlist vient d'être supprimée : la page relit la liste (la ligne a déjà disparu d'ici). */
  readonly deleted = output<void>();

  private readonly launcher = inject(PlaylistLauncher);
  private readonly modal = inject(ModalService);
  private readonly api = inject(PlaylistsApi);
  private readonly injector = inject(Injector);
  private readonly memory = inject(RepairMemory);
  private readonly language = inject(LanguageService);
  private readonly news = inject(GroupNews);

  /** L'onglet ouvert : celui demandé à l'arrivée (ou « Défis de groupe » quand le joueur n'a aucune playlist), ramené à « Playlists » sans défi ; le choix du joueur tient tant que l'un ou l'autre ne change pas. */
  protected readonly tab = linkedSignal<boolean, 'playlists' | 'groups'>({
    source: () => this.alerts().length > 0 && (this.initialTab() === 'groups' || (this.playlists().length === 0 && this.imports().length === 0)),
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

  /** Les codes des lignes que le joueur vient de supprimer : elles disparaissent tout de suite, sans attendre la relecture de la page. */
  private readonly removed = signal<ReadonlySet<string>>(new Set());
  private readonly live = computed(() => this.playlists().filter(p => !this.removed().has(p.code)));

  protected readonly issues = computed(() => countIssues(this.live(), this.repairs()));
  protected readonly searchable = computed(() => this.live().length > SEARCH_THRESHOLD);
  protected readonly filtered = computed(() => filterPlaylists(this.live(), this.repairs(), { view: this.view(), hideIssues: this.hideIssues(), query: this.query() }));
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

  /** La ligne (ou « ⋮ ») : la fiche de la playlist. Supprimée depuis la fiche, la ligne disparaît et la page relit la liste. */
  protected async explain(playlist: MyPlaylist): Promise<void> {
    const seen = playlist.seenTracks ?? 0;
    const total = playlist.currentPlayableTracks ?? playlist.playableTracks ?? playlist.announcedTracks;
    const ref = this.modal.openSheet<PlaylistInfoResult, PlaylistInfoData, PlaylistInfoSheetComponent>(PlaylistInfoSheetComponent, {
      data: { code: playlist.code, title: playlist.title, seen: new Intl.NumberFormat(this.locale()).format(seen), all: !!total && seen >= total, kind: playlist.kind },
      injector: this.injector,
    });
    if ((await firstValueFrom(ref.closed)) !== 'deleted') return;
    this.removed.update(codes => new Set(codes).add(playlist.code));
    this.deleted.emit();
  }

  /** « ✕ » : la préparation est abandonnée (ou l'échec oublié). */
  protected async removeImport(item: PlaylistImport): Promise<void> {
    this.error.set(null);
    if (!(await this.api.deleteImport(item.id))) this.error.set('playlists.create.failed');
    this.importsChanged.emit();
  }

  /** « ↻ » après un échec : la même playlist repart en file. */
  protected async retryImport(item: PlaylistImport): Promise<void> {
    this.error.set(null);
    const outcome = await this.api.startImport(item.link);
    if (outcome.kind !== 'ok') this.error.set(launchMessageKey(outcome.kind));
    this.importsChanged.emit();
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
        case 'queued':
          // La liste n'est plus gardée : la playlist repart en préparation, au-dessus des autres.
          this.repairs.set(this.memory.clear(playlist.code));
          this.importsChanged.emit();
          break;
        case 'playlist_not_found':
          this.repairs.set(this.memory.mark(playlist.code, 'gone'));
          break;
        default:
          if (isSourceDown(outcome.kind)) this.repairs.set(this.memory.mark(playlist.code, 'down'));
          else this.error.set(launchMessageKey(outcome.kind));
      }
    } finally {
      // Gardé jusqu'ici : le bouton reste en chargement (et un second clic sans effet) tant que la page de jeu n'est pas ouverte.
      this.loadingCode.set(null);
    }
  }
}
