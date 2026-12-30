import { firstValueFrom } from 'rxjs';
import { ChangeDetectionStrategy, Component, DestroyRef, Injector, computed, effect, inject, signal, untracked } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { SessionStore } from '../../../core/session/session.store';
import { ModalService } from '../../../ui/modal/modal.service';
import { BrandComponent } from '../../../ui/brand/brand.component';
import { ButtonComponent } from '../../../ui/button/button.component';
import { DecorBackgroundComponent } from '../../../ui/decor-background/decor-background.component';
import { ChallengeShare } from '../../data-access/challenge-share';
import { PlaylistsApi, launchMessageKey } from '../../data-access/playlists.api';
import { GroupNews } from '../../data-access/group-news';
import { startPlaylistsHeartbeat } from '../../data-access/playlists-heartbeat';
import { GroupAlert } from '../../domain/group-alert';
import { MyPlaylist, linkPlaceholderKey } from '../../domain/my-playlists';
import { PlaylistImport } from '../../domain/imports';
import { pollWhilePreparing } from '../../data-access/imports-polling';
import { MyPlaylistsComponent } from '../my-playlists/my-playlists.component';
import { CreatedChallenge, PLAYLIST_INPUT_MAX, isLooping, isTruncated } from '../../domain/challenge';
import { PlaylistLauncher } from '../launch/playlist-launcher';
import { ComposePlaylistComponent } from '../compose-playlist/compose-playlist.component';
import { PlayWarningComponent, PlayWarningData } from '../../ui/play-warning/play-warning.component';
import { PlaylistCoverComponent } from '../../ui/playlist-cover/playlist-cover.component';
import { PrepareProgressComponent } from '../../ui/prepare-progress/prepare-progress.component';

/**
 * La création d'un défi sur playlist (`/playlists/new`) : on colle le lien d'une playlist publique, le serveur en tire 5 morceaux et rend le
 * « défi prêt » (titre, image, « Envoyer à mes amis », « Tirer 5 autres »). Le serveur décide de tout : l'accès, la limite de défis, ce qu'est une
 * playlist valide. Le texte collé n'est jamais gardé ni remonté.
 */
/** Le délai avant de relire « Tes playlists » quand le serveur vient de lancer des vérifications silencieuses (une à la fois, 150 ms d'écart). */
const REFRESH_RELOAD_MS = 4000;

@Component({
  selector: 'app-new-challenge-page',
  imports: [TranslatePipe, RouterLink, DecorBackgroundComponent, BrandComponent, ButtonComponent, PlaylistCoverComponent, PrepareProgressComponent, ComposePlaylistComponent, MyPlaylistsComponent],
  providers: [ChallengeShare, PlaylistLauncher],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './new-challenge.page.html',
})
export class NewChallengePage {
  protected readonly session = inject(SessionStore);
  /** La recherche des versions jouables (playlist sans assez de titres jouables), tant qu'elle court. */
  protected readonly preparing = computed(() => this.launcher.preparing());
  protected readonly share = inject(ChallengeShare);
  private readonly api = inject(PlaylistsApi);
  private readonly launcher = inject(PlaylistLauncher);
  private readonly router = inject(Router);
  private readonly news = inject(GroupNews);
  /** « Suivre le défi » de la fin de partie arrive sur l'onglet « Défis de groupe » (`?vue=defis`) ; toute autre arrivée, sur « Playlists ». */
  protected readonly initialTab: 'playlists' | 'groups' = inject(ActivatedRoute).snapshot.queryParamMap.get('vue') === 'defis' ? 'groups' : 'playlists';
  private readonly modal = inject(ModalService);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  /** Les défis dont l'avertissement a déjà été montré : une fois par défi, pas à chaque tap. */
  private readonly warned = new Set<string>();

  /** Une playlist Apple Music peut être ajoutée (interrupteur de l'admin) : la puce et le champ le disent. */
  private readonly appleMusicOpen = signal(false);
  protected readonly services = computed(() => ['Deezer', 'Spotify', ...(this.appleMusicOpen() ? ['Apple Music'] : [])]);
  /** « Tirer 5 autres » a remis la playlist en préparation : le formulaire revenu le dit. */
  protected readonly redrawQueued = signal(false);
  protected readonly placeholder = computed(() => linkPlaceholderKey(this.appleMusicOpen()));

  protected readonly maxLength = PLAYLIST_INPUT_MAX;
  protected readonly text = signal('');
  /** « Lecture de la playlist… » : une création ou un nouveau tirage est en cours (le serveur lit Deezer). */
  protected readonly busy = signal(false);
  /** La clé de traduction du refus de la dernière demande, `null` sans refus. */
  protected readonly error = signal<string | null>(null);
  /** Le défi prêt ; `null` tant que le formulaire est affiché. */
  protected readonly challenge = signal<CreatedChallenge | null>(this.router.getCurrentNavigation()?.extras.state?.['challenge'] ?? null);
  /** « Compose-la à la main » : l'écran de composition remplace le champ du lien. */
  protected readonly composing = signal(this.router.getCurrentNavigation()?.extras.state?.['compose'] === true);
  /** Les playlists déjà collées : `'loading'` pendant la lecture, vide si le compte n'en a pas (ou si la lecture échoue : le formulaire suffit). */
  protected readonly hub = signal<readonly MyPlaylist[] | 'loading'>('loading');
  /** Les playlists en préparation. */
  protected readonly hubImports = signal<readonly PlaylistImport[]>([]);
  /** Les défis de groupe du joueur (ouverts, envoyés, terminés depuis moins de 7 jours) ; vide si la lecture échoue : pas d'onglet. */
  protected readonly groupAlerts = signal<readonly GroupAlert[]>([]);
  protected readonly hubPlaylists = computed(() => { const hub = this.hub(); return hub === 'loading' ? [] : hub; });
  protected readonly looping = computed(() => {
    const current = this.challenge();
    return current !== null && isLooping(current);
  });

  constructor() {
    effect(() => {
      if (this.session.isLinked()) untracked(() => void this.loadHub());
    });
    pollWhilePreparing(this.hubImports, () => this.api.imports(), () => void this.loadHub());
    // Tant que le joueur est là, la liste se relit toute seule : le serveur vérifie ses playlists à chaque relecture, et ce qu'il a changé chez Deezer apparaît ici.
    startPlaylistsHeartbeat(() => {
      if (this.session.isLinked() && this.challenge() === null && !this.busy()) void this.loadHub();
    });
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
      case 'queued':
        // En préparation : le champ se vide et la ligne apparaît dans « Tes playlists ».
        this.text.set('');
        await this.loadHub();
        break;
      case 'ready':
        // Un défi qui mérite un coup d'œil (petite playlist, ou très longue) passe par « Défi prêt », où cela se lit.
        this.share.reset();
        this.challenge.set(result.challenge);
        break;
      default:
        this.error.set(launchMessageKey(result.kind));
    }
  }

  /** Une playlist composée à la main a donné son défi : on arrive sur le défi prêt, comme après un lien collé. */
  protected composed(created: CreatedChallenge): void {
    this.share.reset();
    this.composing.set(false);
    this.error.set(null);
    this.challenge.set(created);
  }

  /** « Tirer 5 autres » : un nouveau lien sur la même playlist. */
  protected async redraw(): Promise<void> {
    const current = this.challenge();
    if (this.busy() || current === null) return;
    this.busy.set(true);
    this.error.set(null);
    const outcome = await this.api.redraw(current.code);
    this.busy.set(false);
    if (outcome.kind === 'ok') {
      this.share.reset();
      this.challenge.set(outcome.challenge);
    } else if (outcome.kind === 'queued') {
      // La liste n'est plus gardée : la playlist se prépare, on la retrouve dans « Tes playlists ».
      this.another();
      this.redrawQueued.set(true);
    } else {
      this.error.set(launchMessageKey(outcome.kind));
    }
  }

  /** « Ajoute une autre playlist pour varier » : retour au formulaire, avec un champ vide. */
  protected another(): void {
    void this.loadHub();
    this.challenge.set(null);
    this.text.set('');
    this.error.set(null);
  }

  /** « Jouer » : une playlist plus longue que ce qu'on en lit prévient une fois le créateur, qui joue quand même ou en choisit une autre. */
  protected async play(current: CreatedChallenge): Promise<void> {
    if (isTruncated(current) && !this.warned.has(current.code)) {
      this.warned.add(current.code);
      const ref = this.modal.open<boolean, PlayWarningData, PlayWarningComponent>(PlayWarningComponent, {
        data: { announced: current.truncatedFrom, limit: current.truncatedAt },
        injector: this.injector,
      });
      const play = await firstValueFrom(ref.closed);
      if (play === false) {
        this.another();
        return;
      }
      if (play !== true) return;
    }
    await this.launcher.open(current.code);
  }

  protected send(current: CreatedChallenge): void {
    void this.share.send(current);
  }

  private hubRequest = 0;

  /** Un défi envoyé vient d'être annulé : on relit les défis tout de suite. */
  protected reloadGroups(): void {
    void this.loadHub();
  }

  /** Une playlist vient d'être supprimée : on relit la liste (et les défis de groupe, que la suppression a pu annuler). */
  protected reloadPlaylists(): void {
    void this.loadHub();
  }

  private async loadHub(): Promise<void> {
    const request = ++this.hubRequest;
    const [view, alerts] = await Promise.all([this.api.mine(), this.api.groupChallenges()]);
    if (request !== this.hubRequest) return;
    // Même règle que pour les playlists : une relecture qui échoue garde ce qui est affiché.
    if (alerts !== null) {
      this.groupAlerts.set(alerts);
      this.news.sync(alerts);
    }
    // Une relecture qui échoue (le battement) garde la liste affichée ; seule la première lecture retombe sur le formulaire.
    if (view !== null || this.hub() === 'loading') {
      this.hub.set(view?.playlists ?? []);
      this.hubImports.set(view?.imports ?? []);
      this.appleMusicOpen.set(view?.appleMusicOpen ?? false);
    }
    // Le serveur vérifie en silence les playlists pas revues depuis un moment : on relit la liste une fois, le temps qu'il ait fini.
    if (view !== null && view.refreshing > 0 && !this.reloadedAfterRefresh) {
      this.reloadedAfterRefresh = true;
      const timer = setTimeout(() => void this.loadHub(), REFRESH_RELOAD_MS);
      this.destroyRef.onDestroy(() => clearTimeout(timer));
    }
  }

  private reloadedAfterRefresh = false;
}
