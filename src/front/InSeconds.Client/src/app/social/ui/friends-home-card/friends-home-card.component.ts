import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { BlockTileComponent } from '../../../ui/block-tile/block-tile.component';
import { ButtonComponent } from '../../../ui/button/button.component';
import { climb, enterHomeCard } from '../../../ui/motion/motion';
import { motionReduced } from '../../../ui/motion/reduced-motion';
import { Group, avatarOf, initialOf } from '../../domain/group';
import { GroupLineComponent } from '../group-line/group-line.component';
import { FRIENDS_TOP_SIZE, FriendPresence, FriendsCardView, playedCountKey, playedPhrase } from '../../domain/friends-card';

/** Les segments de la barre d'une ligne du classement, et la longueur d'un balayage qui compte. */
const BAR_SEGMENTS = 14;
const SWIPE_DISTANCE = 40;
/** La carte du résultat se pose d'abord (score, flamme), puis la ligne du joueur monte ; en secondes. */
const CLIMB_DELAY = 1.1;

/**
 * La carte amis de l'accueil, sous la carte du défi, sans cadre. Une petite tuile violette (« joué 2/5 ») ouvre le bloc, à côté du nom du groupe et de « Julie et Max ont joué » ;
 * avec plusieurs groupes, leurs noms gardent leur ordre et le trait violet glisse de l'un à l'autre : le groupe suivant arrive quand il est plein (`autoAdvanced`, sans le mémoriser), on
 * passe aussi d'un doigt (balayage) ou en touchant un nom. Le défilement s'arrête pour de bon au premier toucher, et ne démarre pas en mouvement réduit. Le podium, au bout du titre, mène au classement du groupe, comme la liste.
 * Tant que le défi du jour reste à faire : trois lignes, le joueur puis ceux qui ont joué, barre éteinte et « ? ? ? », **jamais un score**. Défi fait : les trois premiers du jour, une barre
 * par joueur à la mesure du premier, la ligne du joueur en ambre. « Inviter » seulement quand il manque une ligne (moins de trois membres). Sans groupe : « Créer un groupe » ; on en crée un autre depuis l'écran Groupes.
 */
@Component({
  selector: 'app-friends-home-card',
  imports: [TranslatePipe, RouterLink, ButtonComponent, BlockTileComponent, GroupLineComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  styles: `
    .swipe { touch-action: pan-y pinch-zoom; }
  `,
  template: `
    <section class="flex flex-col gap-(--space-inner)" [class.swipe]="groups().length > 1" data-testid="friends-card" [attr.data-kind]="view().kind"
      (pointerdown)="press($event)" (pointerup)="release($event)" (focusin)="stop()">
      @if (crew(); as crew) {
        <div class="flex items-center gap-3.5">
          <app-block-tile tone="others" [top]="'social.home.tilePlayed' | translate" [value]="crew.played + '/' + crew.total"
            [label]="playedCountKey(crew.played) | translate: { played: crew.played, members: crew.total }" data-testid="friends-card-tile" />
          <div class="min-w-0 flex-1">
            <!-- Les zones de toucher (44 px) dépassent de la ligne : le titre et sa phrase restent serrés contre la tuile. -->
            <div class="flex items-center gap-3">
              @if (groups().length > 1) {
                <!-- Les noms gardent leur ordre, coupés au bord ; le podium reste hors de la coupe, toujours atteignable. -->
                <div class="relative -my-3 -ml-1 flex min-w-0 flex-1 py-1 pl-1 items-center gap-4 overflow-hidden whitespace-nowrap" role="group" [attr.aria-label]="'social.home.groups' | translate" data-testid="friends-card-groups">
                  @for (group of groups(); track group.id) {
                    <button type="button" (click)="groupSelected.emit(group.id)" [attr.aria-pressed]="group.id === groupId()" [attr.data-testid]="'friends-card-group-' + group.id"
                      [attr.title]="group.name" class="flex min-h-11 min-w-11 max-w-[min(48vw,16rem)] shrink-0 items-center font-display font-extrabold leading-tight touch-manipulation"
                      [class]="group.id === groupId() ? 'text-xl text-(--text-hi)' : 'text-base text-(--text-muted)'">
                      <span class="block min-w-0 truncate pb-1" [attr.data-group-name]="group.id" data-testid="friends-card-name">{{ group.name }}</span>
                    </button>
                  }
                  <app-group-line [active]="groupId()" [turning]="turning()" (filled)="advance()" />
                </div>
                <h2 class="sr-only" data-testid="friends-card-title">{{ title() }}</h2>
              } @else {
                <h2 class="min-w-0 flex-1 line-clamp-2 break-words font-(--font-display) text-xl font-extrabold leading-tight text-(--text-hi)" [attr.title]="title()" data-testid="friends-card-title">{{ title() }}</h2>
              }
              <!-- Un podium : le classement de ce groupe-là, sans prendre la largeur de son nom. -->
              <a #ranking routerLink="/ranking" [queryParams]="rankingParams(crew.groupId)" data-testid="friends-card-ranking" [attr.aria-label]="rankingKey() | translate: { name: title() }" [attr.title]="rankingKey() | translate: { name: title() }"
                class="-my-2 -mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-full touch-manipulation text-(--color-violet)">
                <span class="flex h-8 w-8 min-[375px]:h-9 min-[375px]:w-9 items-center justify-center rounded-full" style="border:1px solid rgb(var(--rgb-violet) / 0.6);background:rgb(var(--rgb-violet) / 0.1)">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M9 20V6h6v14M9 11H3v9h18v-6h-6" /></svg>
                </span>
              </a>
            </div>
            <p class="text-sm leading-snug text-(--text-muted)" data-testid="friends-card-played">
              @if (crew.total <= 1) { {{ 'social.home.alone' | translate }} } @else { {{ names().key | translate: names().params }} }
            </p>
          </div>
        </div>

        @if (rows(); as rows) {
          <div class="flex flex-col">
            @if (rows.length === 0) {
              <p class="text-sm leading-snug text-(--text-light)" data-testid="friends-card-nobody">{{ 'social.home.nobodyFinished' | translate }}</p>
            } @else {
              <div class="relative">
                <!-- Les mêmes lignes avant et après le défi : la barre reste éteinte et le score « ? ? ? » tant que le joueur n'a pas fini. -->
                <ul class="flex flex-col" data-testid="friends-card-top">
                  @for (row of rows; track $index) {
                    <li class="flex min-h-11 items-center gap-3" data-testid="friends-card-row" [attr.data-me]="row.isMe ? 'true' : null" [attr.data-played]="row.played">
                      @if (row.rank !== null) {
                        <span class="w-5 shrink-0 text-center text-sm tabular-nums" [style.color]="row.isMe ? 'var(--color-accent-3)' : 'var(--text-muted)'">{{ row.rank }}</span>
                      }
                      <span class="flex items-center justify-center w-[30px] h-[30px] shrink-0 rounded-full text-[13px] font-bold" aria-hidden="true"
                        [style.background]="row.played ? row.color : 'transparent'" [style.color]="row.played ? 'var(--bg-page)' : 'var(--text-light)'"
                        [style.border]="row.played ? null : '1px solid ' + (row.isMe ? 'var(--color-accent-3)' : 'var(--border-neutral)')">{{ row.initial }}</span>
                      <!-- Sans rang, le nom prend sa place : la barre commence au même endroit avant et après. -->
                      <span class="shrink-0 truncate text-[15px] font-bold" [class]="row.rank === null ? 'w-24' : 'w-16'" [attr.aria-hidden]="row.presence ? 'true' : null" [style.color]="row.isMe ? 'var(--color-accent-3)' : 'var(--text-hi)'">
                        @if (row.isMe) { {{ 'social.ranking.me' | translate }} } @else { {{ row.pseudo }} }
                      </span>
                      <span class="flex h-2 min-w-0 flex-1 gap-0.5" aria-hidden="true">
                        @for (lit of row.bar; track $index) {
                          <i class="flex-1 rounded-[1px]" [style.background]="lit ? row.color : 'rgb(var(--rgb-text) / 0.08)'"></i>
                        }
                      </span>
                      @if (row.presence; as presence) {
                        <span class="w-12 text-right text-base font-bold" aria-hidden="true" style="font-family:var(--font-score)" [style.color]="row.played ? 'var(--text-hi)' : 'var(--text-muted)'"
                          data-testid="friends-card-hidden-score">{{ row.played ? '? ? ?' : '–' }}</span>
                        <span class="sr-only">{{ presence | translate: { name: row.pseudo } }}</span>
                      } @else {
                        <span class="w-12 text-right text-base font-bold tabular-nums" style="font-family:var(--font-score)" [style.color]="row.isMe ? 'var(--color-accent-3)' : 'var(--text-hi)'"
                          data-testid="friends-card-score">{{ row.score }}</span>
                      }
                    </li>
                  }
                </ul>
                <!-- Toucher la liste ouvre le même classement que le podium, seul des deux à se lire et à se tabuler. -->
                <button type="button" tabindex="-1" aria-hidden="true" class="absolute inset-0 w-full touch-manipulation" (click)="open(ranking, $event)" data-testid="friends-card-open"></button>
              </div>
            }
            @if (inviteRow()) {
              <button type="button" class="flex min-h-11 items-center gap-3 self-start whitespace-nowrap text-[15px] font-bold touch-manipulation text-(--text-muted)"
                [class.pl-8]="view().kind === 'revealed'"
                (click)="invite.emit(crew.groupId)" data-testid="friends-card-invite">
                <span aria-hidden="true" class="flex w-[30px] h-[30px] shrink-0 items-center justify-center rounded-full text-lg" style="border:1px dashed var(--color-violet);color:var(--color-violet)">+</span>
                {{ inviteKey() | translate }}
              </button>
            }
          </div>
        }
      } @else {
        <div>
          <div class="flex items-start justify-between gap-3">
            <h2 class="slash-title font-(--font-display) text-xl font-extrabold leading-tight text-(--text-hi)" style="--mk:var(--color-violet)">{{ 'social.empty.title' | translate }}</h2>
            @if (showNew()) {
              <span class="shrink-0 inline-flex items-center h-[22px] px-2 rounded-md text-xs font-bold" data-testid="friends-card-new"
                style="color:var(--color-violet);border:1px solid rgb(var(--rgb-violet) / 0.6);background:rgb(var(--rgb-violet) / 0.12)">{{ 'social.announce.chip' | translate }}</span>
            }
          </div>
          <p class="mt-1 text-sm leading-snug text-(--text-muted)">{{ 'social.empty.body' | translate }}</p>
        </div>
        <a appButton variant="accent" [block]="true" routerLink="/ranking/new" data-testid="friends-card-create">{{ 'social.empty.create' | translate }}</a>
      }
    </section>
  `,
})
export class FriendsHomeCardComponent {
  readonly view = input.required<FriendsCardView>();
  /** La langue des nombres (« 1 380 »). */
  readonly lang = input<'fr' | 'en'>('fr');
  /** La pastille « Nouveau » (l'annonce des groupes, carte fermée) : seulement pour un compte sans groupe. */
  readonly showNew = input(false);
  /** Les groupes du joueur : dès qu'il y en a plusieurs, leurs noms pour changer celui que la carte montre. */
  readonly groups = input<readonly Group[]>([]);
  /** Où en est le partage du lien du groupe (« Lien copié », « Copie impossible » quelques secondes), rendu par l'entrée qui le fait. */
  readonly inviteState = input<'idle' | 'copied' | 'failed'>('idle');
  /** Le défilement des groupes attend (la fin de partie se joue encore devant la page). */
  readonly hold = input(false);
  /** Le joueur touche « Inviter un ami » : le groupe en cours. À traiter dans le clic (le menu de partage refuse un appel après un `await`). */
  readonly invite = output<number>();
  /** Le joueur choisit un autre groupe (son nom ou un balayage). */
  readonly groupSelected = output<number>();
  /** Le trait sous le nom est plein : le groupe suivant arrive, sans devenir « le dernier regardé ». */
  readonly autoAdvanced = output<number>();
  /** Le premier toucher : le défilement s'arrête, un passage en cours de lecture est abandonné. */
  readonly stopped = output<void>();

  /** Le défilement tourne : plusieurs groupes, jamais touché, pas de mouvement réduit. */
  private readonly touched = signal(motionReduced());
  protected readonly turning = computed(() => !this.hold() && !this.touched() && this.groups().length > 1);
  private start: { x: number; y: number } | null = null;
  /** Le geste en cours était un balayage : le clic qui le suit à la souris n'ouvre rien. */
  private swiped = false;

  private readonly numbers = computed(() => new Intl.NumberFormat(this.lang()));

  protected readonly groupId = computed(() => {
    const view = this.view();
    return view.kind === 'pending' || view.kind === 'revealed' ? view.groupId : null;
  });

  /** Le groupe montré et ses membres ; `null` : aucun groupe. */
  protected readonly crew = computed(() => {
    const view = this.view();
    return view.kind === 'no_group' ? null : view;
  });

  /** Le groupe à `step` places de celui qu'on regarde, en boucle ; `null` avec un seul groupe. */
  private neighbour(step: 1 | -1): Group | null {
    const groups = this.groups();
    if (groups.length < 2) return null;
    const at = groups.findIndex(group => group.id === this.groupId());
    return groups[(at + step + groups.length) % groups.length];
  }

  /** « Julie a joué », « Julie et Max ont joué », « Julie, Max et 2 autres ont joué ». */
  protected readonly names = computed(() => playedPhrase(this.crew()?.members ?? []));
  protected readonly playedCountKey = playedCountKey;

  /** « Inviter » ne prend jamais de hauteur : seulement la ligne qui manque à un tout petit groupe. Ailleurs, il est sur l'écran Groupes. */
  protected readonly inviteRow = computed(() => (this.crew()?.total ?? 0) < FRIENDS_TOP_SIZE);
  protected readonly inviteKey = computed(() => {
    if (this.inviteState() === 'copied') return 'social.invite.copied';
    return this.inviteState() === 'failed' ? 'social.home.inviteFailed' : 'social.home.invite';
  });

  /** Les lignes : le haut du classement du jour, ou, défi à faire, le joueur puis ceux qui ont joué, **sans aucun score**. */
  protected readonly rows = computed((): readonly FriendRow[] | null => {
    const view = this.view();
    if (view.kind === 'no_group') return null;
    if (view.kind === 'pending')
      return view.members.slice(0, FRIENDS_TOP_SIZE).map(member => ({ ...rowOf(member, 0), rank: null, score: '', presence: presenceLabel(member) }));
    const numbers = this.numbers();
    // La barre se mesure au premier du classement : c'est lui qui la remplit.
    const best = Math.max(1, ...view.top.map(row => row.score ?? 0));
    return view.top.map(row => ({ ...rowOf(row, (row.score ?? 0) / best), rank: row.rank, score: row.score === null ? '' : numbers.format(row.score), presence: null }));
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    // Elle arrive juste après la carte du défi.
    afterNextRender(() => enterHomeCard(this.host.nativeElement, 0.06));
  }

  /**
   * Le défi vient d'être fini : la ligne du joueur part du bas de la liste et monte à sa place, les autres descendent d'un cran. Rien tant que le
   * classement n'est pas là, ni s'il reste dernier. La carte n'est amenée à l'écran que si le joueur n'y a pas encore touché.
   */
  climb(): void {
    if (this.view().kind !== 'revealed') return;
    const rows = Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-testid="friends-card-row"]'));
    const mine = rows.findIndex(row => row.dataset['me'] === 'true');
    if (mine < 0 || mine === rows.length - 1) return;
    // Le joueur a déjà la main (un toucher, un défilement) : la page ne bouge pas sous son doigt.
    let busy = false;
    const gestures = new AbortController();
    for (const gesture of ['pointerdown', 'wheel', 'keydown']) window.addEventListener(gesture, () => (busy = true), { signal: gestures.signal, passive: true });
    this.destroyRef.onDestroy(() => gestures.abort());
    climb(rows[mine], rows.slice(mine + 1), CLIMB_DELAY, () => {
      gestures.abort();
      if (!busy) this.host.nativeElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    });
  }

  protected stop(): void {
    if (this.touched()) return;
    this.touched.set(true);
    this.stopped.emit();
  }

  /** Le trait est plein. Si la lecture du groupe suivant échoue, elle est retentée à la fin du tour d'après. */
  protected advance(): void {
    const next = this.neighbour(1);
    if (this.turning() && next) this.autoAdvanced.emit(next.id);
  }

  protected press(event: PointerEvent): void {
    this.stop();
    this.swiped = false;
    this.start = { x: event.clientX, y: event.clientY };
  }

  /** Un balayage franc et plutôt horizontal : le groupe suivant (vers la gauche) ou le précédent. */
  protected release(event: PointerEvent): void {
    const start = this.start;
    this.start = null;
    if (!start || this.groups().length < 2) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(event.clientY - start.y)) return;
    this.swiped = true;
    const next = this.neighbour(dx < 0 ? 1 : -1);
    if (next) this.groupSelected.emit(next.id);
  }

  /** La liste touchée : suit le lien du podium. */
  protected open(ranking: HTMLAnchorElement, event: MouseEvent): void {
    // `detail` à 0 : le clavier ou une aide technique, jamais la suite d'un balayage.
    if (!this.swiped || event.detail === 0) ranking.click();
  }

  /** Le lien du classement ouvre le groupe ; une fois le défi fait, directement sur « Aujourd'hui », le classement que la carte résume. */
  protected rankingParams(groupId: number): Record<string, string | number> {
    return this.view().kind === 'revealed' ? { group: groupId, period: 'today' } : { group: groupId };
  }

  protected readonly rankingKey = computed(() => (this.view().kind === 'revealed' ? 'social.home.seeRankingToday' : 'social.home.seeGroup'));

  /** Le nom du groupe. */
  protected title(): string {
    const view = this.view();
    return view.kind === 'pending' || view.kind === 'revealed' ? view.name : '';
  }
}

/** Une ligne de la carte. `presence` : la phrase du lecteur d'écran tant que les scores sont cachés, `null` une fois le classement montré. */
interface FriendRow {
  readonly pseudo: string;
  readonly isMe: boolean;
  readonly played: boolean;
  readonly initial: string;
  readonly color: string;
  readonly bar: readonly boolean[];
  readonly rank: number | null;
  readonly score: string;
  readonly presence: string | null;
}

function rowOf({ pseudo, isMe, played }: FriendPresence, share: number): Omit<FriendRow, 'rank' | 'score' | 'presence'> {
  return {
    pseudo, isMe, played, initial: initialOf(pseudo), color: isMe ? 'var(--color-accent-3)' : `var(--avatar-${avatarOf(pseudo)})`,
    bar: Array.from({ length: BAR_SEGMENTS }, (_, at) => at < Math.round(share * BAR_SEGMENTS)),
  };
}

/** Ce qu'un lecteur d'écran dit d'une ligne sans score : une phrase accordée par cas (« Léa a joué », « Tu n'as pas encore joué »). */
function presenceLabel(member: FriendPresence): string {
  if (member.isMe) return member.played ? 'social.home.mePlayed' : 'social.home.meWaiting';
  return member.played ? 'social.home.memberPlayed' : 'social.home.memberWaiting';
}
