import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { enterHomeCard } from '../../../ui/motion/motion';
import { motionReduced } from '../../../ui/motion/reduced-motion';
import { Group, avatarOf, initialOf } from '../../domain/group';
import { FriendPresence, FriendsCardView } from '../../domain/friends-card';

/** Les segments de la barre d'une ligne du classement, et la longueur d'un balayage qui compte. */
const BAR_SEGMENTS = 14;
const SWIPE_DISTANCE = 40;

/**
 * La carte amis de l'accueil, sous la carte du défi, sans cadre. Le titre est le nom du groupe, au « // » violet ; avec plusieurs groupes les voisins dépassent à sa droite et un
 * trait sous le nom avance : le groupe suivant arrive quand il est plein (`autoAdvance`, sans le mémoriser), on passe aussi d'un doigt (balayage) ou en touchant un nom. Le
 * défilement s'arrête pour de bon au premier toucher, et ne démarre pas en mouvement réduit. Tant que le défi du jour reste à faire : « Julie et Max ont joué » et une pastille
 * par membre, **jamais un score**. Défi fait : le haut du classement du jour, une barre par joueur à la mesure du premier, la ligne du joueur en ambre. Sous la liste, « Inviter »
 * (le groupe en cours) et « Tout le classement » (ou « Voir le groupe » avant le défi). Sans groupe : « Créer un groupe ». Le « + » qui crée un groupe (sous le maximum) suit le dernier nom.
 */
@Component({
  selector: 'app-friends-home-card',
  imports: [TranslatePipe, RouterLink, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  styles: `
    .turn-fill { transform-origin: left; animation: turn-fill 6s linear forwards; }
    @keyframes turn-fill { from { transform: scaleX(0); } to { transform: scaleX(1); } }
    :host-context(.no-anim) .turn-fill { animation: none; }
    .swipe { touch-action: pan-y pinch-zoom; }
  `,
  template: `
    <section class="flex flex-col gap-2.5" [class.swipe]="ordered().length > 1" data-testid="friends-card" [attr.data-kind]="view().kind"
      (pointerdown)="press($event)" (pointerup)="release($event)" (focusin)="stop()">
      @switch (view().kind) {
        @case ('no_group') {
          <div class="flex items-start justify-between gap-3">
            <h2 class="slash-title font-(--font-display) text-[17px] font-extrabold leading-tight text-(--text-hi)" style="--mk:var(--color-violet)">{{ 'social.empty.title' | translate }}</h2>
            @if (showNew()) {
              <span class="shrink-0 inline-flex items-center h-[22px] px-2 rounded-md text-xs font-bold" data-testid="friends-card-new"
                style="color:var(--color-violet);border:1px solid rgb(var(--rgb-violet) / 0.6);background:rgb(var(--rgb-violet) / 0.12)">{{ 'social.announce.chip' | translate }}</span>
            }
          </div>
          <p class="text-sm leading-snug text-(--text-light)">{{ 'social.empty.body' | translate }}</p>
          <a appButton variant="accent" [block]="true" routerLink="/ranking/new" data-testid="friends-card-create">{{ 'social.empty.create' | translate }}</a>
        }
        @default {
          @if (showTabs()) {
            <div class="flex items-center gap-[18px] whitespace-nowrap" [class.-mr-5]="!canCreate()" role="group" [attr.aria-label]="'social.home.groups' | translate" data-testid="friends-card-groups">
              <!-- Les noms sont coupés au bord ; le « + » reste hors de la coupe, toujours atteignable. -->
              <div class="-my-1 -ml-1 flex min-w-0 items-baseline gap-[18px] overflow-x-clip py-1 pl-1">
              @for (group of ordered(); track group.id) {
                <button type="button" (click)="groupSelected.emit(group.id)" [attr.aria-pressed]="group.id === groupId()" [attr.data-testid]="'friends-card-group-' + group.id"
                  [attr.title]="group.name" class="relative min-h-11 max-w-[min(70vw,20rem)] shrink-0 pb-2 font-(--font-display) font-extrabold leading-tight touch-manipulation"
                  [class]="group.id === groupId() ? 'text-[22px] text-(--text-hi)' : 'text-base text-(--text-muted) opacity-70'">
                  <span class="block truncate" [class.slash-title]="group.id === groupId()" style="--mk:var(--color-violet)">{{ group.name }}</span>
                  @if (group.id === groupId() && ordered().length > 1) {
                    <span class="absolute inset-x-0 bottom-0.5 block h-[3px] overflow-hidden rounded-sm" style="background:rgb(var(--rgb-text) / 0.22)" aria-hidden="true">
                      <span class="block h-full" style="background:var(--color-violet)" [class.turn-fill]="turning()" data-testid="friends-card-turn" (animationend)="advance($event)"></span>
                    </span>
                  }
                </button>
              }
              </div>
              @if (canCreate()) {
                <a routerLink="/ranking/new" data-testid="friends-card-new-group" [attr.aria-label]="'social.home.newGroup' | translate" [attr.title]="'social.home.newGroup' | translate"
                  class="inline-flex shrink-0 items-center justify-center self-center min-h-11 min-w-11 text-xl leading-none touch-manipulation text-(--text-light)"
                 ><span aria-hidden="true" class="inline-flex items-center justify-center w-7 h-7 rounded-full" style="border:1px dashed var(--border-neutral)">+</span></a>
              }
            </div>
            <h2 class="sr-only" data-testid="friends-card-title">{{ title() }}</h2>
          } @else {
            <h2 class="slash-title min-w-0 break-words font-(--font-display) text-[22px] font-extrabold leading-tight text-(--text-hi)" style="--mk:var(--color-violet)" data-testid="friends-card-title">{{ title() }}</h2>
          }

          @if (pending(); as pending) {
            <p class="text-sm leading-snug text-(--text-muted)" data-testid="friends-card-played">
              @if (pending.total <= 1) {
                {{ 'social.home.alone' | translate }}
              } @else if (pending.played === 0) {
                {{ 'social.scores.playedNone' | translate }}
              } @else {
                {{ names().key | translate: names().params }}
              }
            </p>
            @if (pending.total > 1) {
              <!-- Une pastille par membre : pleine (violet, les autres joueurs) s'il a fini son défi, éteinte sinon ; celle du joueur en contour ambre. -->
              <ul class="flex flex-wrap gap-2.5" data-testid="friends-card-members">
                @for (member of members(); track $index) {
                  <li class="flex items-center justify-center w-9 h-9 rounded-full text-[13px] font-bold" data-testid="friends-card-member"
                    [attr.data-played]="member.played" [attr.data-me]="member.isMe ? 'true' : null" [attr.title]="member.isMe ? null : member.pseudo"
                    [style.background]="member.played ? 'var(--avatar-' + member.avatar + ')' : 'transparent'"
                    [style.color]="member.played ? 'var(--bg-page)' : 'var(--text-muted)'"
                    [style.border]="member.isMe ? '1px solid var(--color-accent-3)' : member.played ? null : '1px solid var(--border-neutral)'">
                    <span aria-hidden="true">{{ member.initial }}</span>
                    <span class="sr-only">{{ member.label | translate: { name: member.pseudo } }}</span>
                  </li>
                }
              </ul>
            }
          }

          @if (rows(); as rows) {
            @if (rows.length === 0) {
              <p class="text-sm leading-snug text-(--text-light)" data-testid="friends-card-nobody">{{ 'social.home.nobodyFinished' | translate }}</p>
            } @else {
              <ol class="flex flex-col" data-testid="friends-card-top">
                @for (row of rows; track $index) {
                  <li class="flex min-h-11 items-center gap-3" data-testid="friends-card-row" [attr.data-me]="row.isMe ? 'true' : null">
                    <span class="w-5 shrink-0 text-center text-sm tabular-nums" [style.color]="row.isMe ? 'var(--color-accent-3)' : 'var(--text-muted)'">{{ row.rank }}</span>
                    <span class="flex items-center justify-center w-[30px] h-[30px] shrink-0 rounded-full text-[13px] font-bold" aria-hidden="true"
                      [style.background]="row.isMe ? 'var(--color-accent-3)' : 'var(--avatar-' + row.avatar + ')'" style="color:var(--bg-page)">{{ row.initial }}</span>
                    <span class="w-16 shrink-0 truncate text-[15px] font-bold" [style.color]="row.isMe ? 'var(--color-accent-3)' : 'var(--text-hi)'">
                      @if (row.isMe) { {{ 'social.ranking.me' | translate }} } @else { {{ row.pseudo }} }
                    </span>
                    <span class="flex h-2 min-w-0 flex-1 gap-0.5" aria-hidden="true">
                      @for (lit of row.bar; track $index) {
                        <i class="flex-1 rounded-[1px]" [style.background]="lit ? (row.isMe ? 'var(--color-accent-3)' : 'var(--avatar-' + row.avatar + ')') : 'rgb(var(--rgb-text) / 0.08)'"></i>
                      }
                    </span>
                    <span class="w-12 text-right text-base font-bold tabular-nums" style="font-family:var(--font-score)" [style.color]="row.isMe ? 'var(--color-accent-3)' : 'var(--text-hi)'"
                      data-testid="friends-card-score">{{ row.score }}</span>
                  </li>
                }
              </ol>
            }
          }

          @if (groupId(); as id) {
            <div class="flex flex-wrap items-center justify-between gap-x-3">
              <!-- « Inviter » : un rond en pointillé et son mot, plus discret qu'un bouton (hors appButton) ; le même partage que la page des classements. -->
              <button type="button" class="flex min-h-11 items-center gap-2.5 whitespace-nowrap text-[15px] font-bold touch-manipulation text-(--text-muted)" (click)="invite.emit(id)" data-testid="friends-card-invite">
                <span aria-hidden="true" class="flex w-[30px] h-[30px] shrink-0 items-center justify-center rounded-full text-lg" style="border:1px dashed var(--color-violet);color:var(--color-violet)">+</span>
                @if (inviteState() === 'copied') { {{ 'social.invite.copied' | translate }} }
                @else if (inviteState() === 'failed') { {{ 'social.invite.failed' | translate }} }
                @else { {{ 'social.home.invite' | translate }} }
              </button>
              <a routerLink="/ranking" [queryParams]="rankingParams(id)" data-testid="friends-card-ranking"
                class="ml-auto inline-flex items-center gap-2 min-h-11 whitespace-nowrap text-[15px] font-bold touch-manipulation text-(--text-hi)">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M10 6h11M10 12h11M10 18h11M4 5v3M3.5 12H5M3.5 18H5"/></svg>
                {{ (view().kind === 'revealed' ? 'social.home.seeRankingToday' : 'social.home.seeGroup') | translate }} <span aria-hidden="true">›</span>
              </a>
            </div>
          }
        }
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
  /** Les groupes du joueur : dès qu'il y en a plusieurs, une pastille chacun pour changer celui que la carte montre. */
  readonly groups = input<readonly Group[]>([]);
  /** Un membre qui n'a pas atteint le nombre maximal de groupes : la pastille « + » (créer un groupe) à la fin de la rangée. */
  readonly canCreate = input(false);
  /** Où en est le partage du lien du groupe (« Lien copié », « Copie impossible » quelques secondes), rendu par l'entrée qui le fait. */
  readonly inviteState = input<'idle' | 'copied' | 'failed'>('idle');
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
  protected readonly turning = computed(() => !this.touched() && this.ordered().length > 1);
  private start: { x: number; y: number } | null = null;

  private readonly numbers = computed(() => new Intl.NumberFormat(this.lang()));

  /** La rangée de pastilles : dans plusieurs groupes, ou dans un seul s'il peut en créer un autre. */
  protected readonly showTabs = computed(() => this.groups().length > 1 || (this.groups().length > 0 && this.canCreate()));

  protected readonly groupId = computed(() => {
    const view = this.view();
    return view.kind === 'pending' || view.kind === 'revealed' ? view.groupId : null;
  });

  protected readonly pending = computed(() => {
    const view = this.view();
    return view.kind === 'pending' ? view : null;
  });

  /** Les noms en tête de la carte : le groupe qu'on regarde d'abord, puis les suivants (leurs noms dépassent à droite). */
  protected readonly ordered = computed(() => {
    const groups = this.groups();
    const at = groups.findIndex(group => group.id === this.groupId());
    return at <= 0 ? groups : [...groups.slice(at), ...groups.slice(0, at)];
  });

  /** « Julie a joué », « Julie et Max ont joué », « Julie, Max et 2 autres ont joué ». */
  protected readonly names = computed(() => {
    const played = (this.pending()?.members ?? []).filter(member => member.played).map(member => member.pseudo);
    if (played.length === 1) return { key: 'social.home.playedOne', params: { a: played[0] } };
    if (played.length === 2) return { key: 'social.home.playedTwo', params: { a: played[0], b: played[1] } };
    const count = played.length - 2;
    return { key: count === 1 ? 'social.home.playedOneMore' : 'social.home.playedMany', params: { a: played[0], b: played[1], count } };
  });

  protected readonly members = computed(() =>
    (this.pending()?.members ?? []).map(member => ({ ...member, initial: initialOf(member.pseudo), avatar: avatarOf(member.pseudo), label: presenceLabel(member) })));

  protected readonly rows = computed(() => {
    const view = this.view();
    if (view.kind !== 'revealed') return null;
    const numbers = this.numbers();
    // La barre se mesure au premier du classement : c'est lui qui la remplit.
    const best = Math.max(1, ...view.top.map(row => row.score ?? 0));
    return view.top.map(row => ({
      bar: Array.from({ length: BAR_SEGMENTS }, (_, at) => at < Math.round(((row.score ?? 0) / best) * BAR_SEGMENTS)),
      rank: row.rank, pseudo: row.pseudo, isMe: row.isMe, initial: initialOf(row.pseudo), avatar: avatarOf(row.pseudo),
      score: row.score === null ? '' : numbers.format(row.score),
    }));
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    // Elle arrive juste après la carte du défi.
    afterNextRender(() => enterHomeCard(this.host.nativeElement, 0.06));
  }

  protected stop(): void {
    if (this.touched()) return;
    this.touched.set(true);
    this.stopped.emit();
  }

  protected advance(event: AnimationEvent): void {
    const next = this.ordered()[1];
    if (!this.turning() || !next) return;
    this.autoAdvanced.emit(next.id);
    // Le trait repart : si la lecture du groupe suivant échoue, elle est retentée à la fin du tour d'après.
    const bar = event.target as HTMLElement;
    bar.style.animation = 'none';
    // Lire la géométrie oblige le navigateur à prendre en compte l'arrêt avant la relance.
    bar.getBoundingClientRect();
    bar.style.animation = '';
  }

  protected press(event: PointerEvent): void {
    this.stop();
    this.start = { x: event.clientX, y: event.clientY };
  }

  /** Un balayage franc et plutôt horizontal : le groupe suivant (vers la gauche) ou le précédent. */
  protected release(event: PointerEvent): void {
    const start = this.start;
    this.start = null;
    const list = this.ordered();
    if (!start || list.length < 2) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(event.clientY - start.y)) return;
    this.groupSelected.emit(list[dx < 0 ? 1 : list.length - 1].id);
  }

  /** Le lien du classement ouvre le groupe ; une fois le défi fait, directement sur « Aujourd'hui », le classement que la carte résume. */
  protected rankingParams(groupId: number): Record<string, string | number> {
    return this.view().kind === 'revealed' ? { group: groupId, period: 'today' } : { group: groupId };
  }

  /** Le nom du groupe. */
  protected title(): string {
    const view = this.view();
    return view.kind === 'pending' || view.kind === 'revealed' ? view.name : '';
  }
}

/** Ce qu'un lecteur d'écran dit d'une pastille : une phrase accordée par cas (« Léa a joué », « Tu n'as pas encore joué »). */
function presenceLabel(member: FriendPresence): string {
  if (member.isMe) return member.played ? 'social.home.mePlayed' : 'social.home.meWaiting';
  return member.played ? 'social.home.memberPlayed' : 'social.home.memberWaiting';
}
