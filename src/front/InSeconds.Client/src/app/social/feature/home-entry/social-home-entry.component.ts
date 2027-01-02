import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { LanguageService } from '../../../core/i18n/language.service';
import { HOME_ENTRY_ORDER, HOME_ENTRY_PLACEMENT } from '../../../core/shell/home-mode-entries/home-mode-entries';
import { SessionStore } from '../../../core/session/session.store';
import { ShellChromeStore } from '../../../core/shell/shell-chrome.store';
import { GroupShare } from '../../data-access/group-share';
import { GroupsAnnounce } from '../../data-access/groups-announce';
import { LastGroup } from '../../data-access/last-group';
import { LastRank } from '../../data-access/last-rank';
import { SocialApi } from '../../data-access/social.api';
import { provideSocialApi } from '../../data-access/social.providers';
import { FriendsCardView, groupCardView } from '../../domain/friends-card';
import { Group, preferredGroupId } from '../../domain/group';
import { FriendsHomeCardComponent } from '../../ui/friends-home-card/friends-home-card.component';

/**
 * L'entrée des groupes sur l'accueil, chargée à la demande, pour les comptes : un compte sans groupe
 * y trouve qu'il peut en créer un, un membre voit son groupe (le dernier regardé, au classement ou ici, sinon le premier) et, dans plusieurs groupes, leurs
 * noms pour en changer (`select`, les scores du seul groupe choisi). Les scores du jour n'arrivent qu'une fois
 * son propre défi fini : c'est le serveur qui le décide (`todayRevealed`), la carte se relit quand le défi du jour se termine. Un invité n'a pas de carte : l'accueil lui propose le compte à part (tuile sous le défi). Une erreur ne montre
 * rien : la carte est un plus, jamais une panne de l'accueil.
 */
@Component({
  selector: 'app-social-home-entry',
  imports: [FriendsHomeCardComponent],
  providers: [provideSocialApi(), GroupShare],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block', '[style.order]': 'order()' },
  template: `
    @if (shownView(); as view) {
      <div class="pt-(--space-block)">
        <app-friends-home-card [view]="view" [lang]="lang()" [showNew]="announce.chip()" [groups]="groups()" [hold]="chrome.finale()"
          [inviteState]="inviteState()" (groupSelected)="select($event)" (autoAdvanced)="advance($event)" (stopped)="stopAdvance()" (invite)="invite($event)" />
      </div>
    } @else if (reserving() && view() === null) {
      <!-- La place de la carte pendant sa lecture : les cartes qui suivent ne sautent pas quand celle-ci arrive au-dessus. -->
      <div class="pt-(--space-block) min-h-59.5" aria-hidden="true" data-testid="friends-card-placeholder"></div>
    }
  `,
})
export class SocialHomeEntryComponent {
  private readonly session = inject(SessionStore);
  protected readonly chrome = inject(ShellChromeStore);
  private readonly api = inject(SocialApi);
  private readonly lastGroup = inject(LastGroup);
  private readonly lastRank = inject(LastRank);
  protected readonly announce = inject(GroupsAnnounce);
  private readonly language = inject(LanguageService);
  private readonly share = inject(GroupShare);
  protected readonly inviteState = computed<'idle' | 'copied' | 'failed'>(() => {
    if (this.share.copied()) return 'copied';
    return this.share.failed() ? 'failed' : 'idle';
  });

  private readonly placement = inject(HOME_ENTRY_PLACEMENT);
  protected readonly view = signal<FriendsCardView | null>(null);
  /**
   * Sa place parmi les cartes des modes. Le défi fait et aucun groupe : la carte n'est plus qu'un pitch « Créer un groupe », elle passe après la tuile des playlists
   * (CSS `order`, l'emplacement est une colonne : le pitch est un seul bouton, l'ordre de lecture reste correct). Sinon, la carte amis est la première (elle porte les scores).
   */
  protected readonly order = computed(() => (this.placement === 'rest' && this.view()?.kind === 'no_group' ? HOME_ENTRY_ORDER.groupsPitch : HOME_ENTRY_ORDER.friends));
  /** Les groupes du joueur : dès qu'il y en a plusieurs, la carte montre leurs noms. */
  protected readonly groups = signal<readonly Group[]>([]);
  /**
   * La carte amis, sauf pour un compte sans groupe tant que l'annonce des groupes est ouverte : elle dit déjà la même chose
   * (« Créer un groupe »), une seule tuile s'ajoute au défi. Fermée, la carte revient avec sa pastille « Nouveau ».
   */
  protected readonly shownView = computed(() => {
    const view = this.view();
    return view !== null && this.announce.card() && view.kind === 'no_group' ? null : view;
  });
  /** La carte d'un compte se lit (deux appels) : sa place est gardée, vide, tant qu'elle n'est pas là. */
  protected readonly reserving = signal(false);
  protected readonly lang = computed<'fr' | 'en'>(() => (this.language.current() === 'en' ? 'en' : 'fr'));
  private readonly card = viewChild(FriendsHomeCardComponent);
  private latest = 0;
  /** Les touchers de pastille : seul le dernier compte. */
  private selection = 0;
  /** Le groupe touché dont les scores arrivent, jamais montré avant : le chargement de la carte le suit au lieu de le défaire. */
  private chosen: number | null = null;
  /** Les cartes déjà lues depuis le dernier chargement : le défilement ne redemande pas un groupe à chaque tour. */
  private readonly seen = new Map<number, FriendsCardView>();
  /** Un toucher de la carte périme le passage automatique en cours de lecture. */
  private turn = 0;
  /** Les cartes posées par un chargement : une lecture de pastille commencée avant l'une d'elles est périmée. */
  private loaded = 0;

  constructor() {
    effect(() => {
      // L'identité se lit au démarrage de l'app : avant, « pas de compte » ne veut encore rien dire.
      if (!this.session.loaded()) return;
      const linked = this.session.isLinked();
      // Le défi du jour qui se termine relit la carte : les scores du jour arrivent.
      this.chrome.challengesLeft();
      untracked(() => void this.load(linked));
    });
    // La fin de partie vient de s'achever devant cette page : la ligne du joueur monte, si le classement est déjà là.
    let playing = false;
    effect(() => {
      const ended = playing && !this.chrome.finale();
      playing = this.chrome.finale();
      if (ended) untracked(() => this.card()?.climb());
    });
  }

  private async load(linked: boolean): Promise<void> {
    const request = ++this.latest;
    // Une lecture de pastille commencée avant ce chargement (autre compte, déconnexion) est périmée.
    this.loaded++;
    if (!linked) {
      this.lastRank.clear();
      this.announce.setGroups([]);
      this.groups.set([]);
      this.view.set(null);
      this.reserving.set(false);
      return;
    }
    let view: FriendsCardView | null;
    let mine: readonly Group[] = [];
    let max = 0;
    if (this.view() === null) this.reserving.set(true);
    try {
      const mygroups = await this.api.myGroups();
      mine = mygroups.groups;
      max = mygroups.maxGroups;
      this.announce.setGroups(mine, max);
      const ids = mine.map(group => group.id);
      const groupId = preferredGroupId(ids, this.lastGroup.get());
      view = groupId === null ? { kind: 'no_group' } : groupCardView(await this.api.scores(groupId));
      // Une pastille touchée pendant cette lecture : on suit le dernier choix du joueur, pas celui d'avant, tant qu'il change.
      // Un échec de cette relecture garde la carte déjà lue (jamais de carte qui disparaît sous le doigt).
      let shownId = groupId;
      while (shownId !== null) {
        const wanted = preferredGroupId(ids, this.lastGroup.get());
        if (wanted === null || wanted === shownId) break;
        try {
          view = groupCardView(await this.api.scores(wanted));
          shownId = wanted;
        } catch {
          this.lastGroup.set(shownId);
          break;
        }
      }
    } catch {
      this.announce.setGroups('failed');
      view = null;
    }
    if (request !== this.latest) return;
    this.loaded++;
    this.seen.clear();
    this.groups.set(mine);
    this.view.set(view);
    this.reserving.set(false);
  }

  /** « Inviter un ami » : le lien du groupe en cours, par le partage du téléphone ou la copie. Lancé dans le clic, sans `await` avant. */
  protected invite(groupId: number): void {
    const group = this.groups().find(candidate => candidate.id === groupId);
    if (group) void this.share.invite(group);
  }

  /** Le défilement de la carte : le groupe suivant, sans devenir « le dernier regardé ». Un échec ne change rien. */
  protected async advance(groupId: number): Promise<void> {
    if (this.chosen !== null) return;
    const turn = ++this.turn;
    const loaded = this.loaded;
    let view = this.seen.get(groupId) ?? null;
    try {
      view ??= groupCardView(await this.api.scores(groupId));
    } catch {
      return;
    }
    if (view === null || turn !== this.turn || loaded !== this.loaded || this.chosen !== null) return;
    this.seen.set(groupId, view);
    this.view.set(view);
  }

  protected stopAdvance(): void {
    this.turn++;
  }

  /**
   * Une pastille touchée : les scores de ce groupe seulement (les autres ne se lisent pas), et il devient tout de suite celui que l'accueil et le
   * classement rouvrent, y compris pour un chargement de la carte en cours (le défi qui se termine). Plusieurs touchers de suite : le dernier
   * l'emporte. Un échec garde la carte telle qu'elle est, elle ne disparaît jamais sous le doigt.
   */
  protected async select(groupId: number): Promise<void> {
    const current = this.view();
    if (current === null || (current.kind !== 'pending' && current.kind !== 'revealed')) return;
    if ((this.chosen ?? current.groupId) === groupId) {
      this.lastGroup.set(groupId);
      return;
    }
    const request = ++this.selection;
    const loaded = this.loaded;
    this.chosen = groupId;
    this.lastGroup.set(groupId);
    let view: FriendsCardView | null = null;
    try {
      view = groupCardView(await this.api.scores(groupId));
    } catch {
      view = null;
    }
    if (request !== this.selection) return;
    this.chosen = null;
    // Un chargement a posé la carte entre-temps : il a suivi ce choix, sa carte est plus récente.
    if (loaded !== this.loaded) return;
    if (view !== null) {
      this.view.set(view);
      return;
    }
    // La carte reste sur le groupe d'avant, qui redevient aussi celui que l'accueil et le classement rouvrent.
    const shown = this.view();
    if (shown !== null && (shown.kind === 'pending' || shown.kind === 'revealed')) this.lastGroup.set(shown.groupId);
  }
}
