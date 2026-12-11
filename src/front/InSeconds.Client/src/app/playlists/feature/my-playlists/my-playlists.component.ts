import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { RepairMemory } from '../../data-access/repair-memory';
import { ListView, MyPlaylist, PAGE_SIZE, RepairState, SEARCH_THRESHOLD, countIssues, filterPlaylists, relativeDays } from '../../domain/my-playlists';
import { PlaylistRowComponent, PlaylistRowState } from '../../ui/playlist-row/playlist-row.component';

/**
 * « Tes playlists » : les playlists déjà collées, pour rejouer dessus sans les recoller. ▶ demande un nouveau tirage (la playlist a pu changer depuis la
 * dernière partie : le serveur la relit) puis ouvre le jeu sur le premier morceau. Un refus de la source se retient sur l'appareil (« à réparer »).
 */
@Component({
  selector: 'app-my-playlists',
  imports: [TranslatePipe, PlaylistRowComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './my-playlists.component.html',
})
export class MyPlaylistsComponent {
  readonly playlists = input.required<readonly MyPlaylist[]>();

  private readonly api = inject(PlaylistsApi);
  private readonly router = inject(Router);
  private readonly memory = inject(RepairMemory);
  private readonly language = inject(LanguageService);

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
    // Les défis purgés ne laissent pas de trace sur l'appareil.
    effect(() => {
      const codes = this.playlists().map(p => p.code);
      untracked(() => this.repairs.set(this.memory.prune(codes)));
    });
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
    return relativeDays(playlist.lastActivityAt, new Date(), this.language.current());
  }

  protected stateOf(playlist: MyPlaylist): PlaylistRowState {
    if (this.loadingCode() === playlist.code) return 'loading';
    return this.repairs()[playlist.code] ?? 'ready';
  }

  /** ▶ : un nouveau tirage sur la playlist, puis le jeu sur son premier morceau. */
  protected async play(playlist: MyPlaylist): Promise<void> {
    if (this.loadingCode() !== null) return;
    this.loadingCode.set(playlist.code);
    this.error.set(null);
    const outcome = await this.api.redraw(playlist.code);
    this.loadingCode.set(null);
    switch (outcome.kind) {
      case 'ok':
        this.repairs.set(this.memory.clear(playlist.code));
        await this.router.navigate(['/p', outcome.challenge.code], { state: { autoStart: true } });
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
  }
}
