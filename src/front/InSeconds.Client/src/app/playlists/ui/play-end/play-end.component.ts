import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ScoreVerdict } from '../../../gameplay/domain/verdict';
import { countUp } from '../../../gameplay/ui/score-count/count-up';
import { ShareButtonComponent } from '../../../gameplay/ui/share-button/share-button.component';
import { trackBar } from '../../../gameplay/ui/track-results-list/track-bar';
import { TrackResultRow, TrackResultsListComponent } from '../../../gameplay/ui/track-results-list/track-results-list.component';
import { ButtonComponent } from '../../../ui/button/button.component';
import { formatOrdinal } from '../../../ui/format/ordinal';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';
import { enterHomeCard, fillBarsInTurn } from '../../../ui/motion/motion';
import { CreatorGroup, FastestFind, LinkStanding, PlayGroupChallenge, PlaylistProgress } from '../../domain/play';
import { PlaylistCoverComponent } from '../playlist-cover/playlist-cover.component';

/**
 * La fin d'une partie sur playlist : le cadre de la carte du résultat du Daily (tube ambre, « Ton score », gros score, mot du résultat, « sur 5 000 »),
 * la pochette et le nom de la playlist à droite, une barre par morceau (verte, rouge, moitié-moitié), la phrase du moment fort, puis « Envoyer mon
 * résultat », « Tirer 5 autres » (le créateur seulement) ou, pour un ami qui joue par le lien, « Jouer le défi du jour » (et, pour un invité, « Créer un compte pour garder tes parties »), puis « Retour à l'accueil ». Le détail des morceaux est ouvert d'office, sous les boutons. Ni
 * compte à rebours, ni série, ni statistiques des autres joueurs : ce défi ne compte pour rien d'autre. Les emojis ne servent qu'au texte partagé.
 *
 * L'entrée dure environ 1,6 s : la carte monte, le score compte, les barres se remplissent l'une après l'autre. Rien en mouvement réduit.
 */
@Component({
  selector: 'app-play-end',
  imports: [TranslatePipe, RouterLink, ButtonComponent, ShareButtonComponent, TrackResultsListComponent, PlaylistCoverComponent, PointsPipe, SecondsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <section class="rounded-(--radius-card) p-5 flex flex-col gap-4 tube-amber" style="background:var(--bg-surface);backdrop-filter:var(--blur-tile)" data-testid="play-ended">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h1 class="text-[13px] font-normal" style="font-family:var(--font-body);color:var(--text-muted)">{{ 'playlists.end.yourScore' | translate }}</h1>
          <p class="tabular-nums whitespace-nowrap" data-testid="play-total"
            style="font-family:var(--font-score);font-size:clamp(2.4rem, 12vw, 3rem);font-weight:900;line-height:0.95;letter-spacing:-0.02em;color:var(--text-hi)">{{ display() | appPoints }}</p>
          @if (maxScore() || verdict()) {
            <p class="flex flex-wrap items-baseline gap-x-2 mt-1.5 text-[13px]" style="color:var(--text-muted)">
              @if (verdict(); as word) {
                <span class="text-[15px] font-semibold" style="color:var(--text-hi)" data-testid="play-verdict">{{ 'gameplay.result.verdict.' + word | translate }}</span>
              }
              @if (maxScore(); as max) {
                <span class="tabular-nums" data-testid="play-score-max">{{ 'gameplay.result.outOf' | translate: { max: (max | appPoints) } }}</span>
              }
            </p>
          }
        </div>
        <div class="shrink-0 flex flex-col items-end gap-2 text-right">
          <app-playlist-cover [url]="coverUrl()" [size]="84" align="end" />
          <p class="text-[15px] font-semibold break-words" style="color:var(--text-hi);max-width:6.5rem;line-height:1.2" data-testid="play-end-title">{{ title() }}</p>
        </div>
      </div>
      <div class="flex gap-1.5" role="img" [attr.aria-label]="'playlists.end.tracks' | translate: { count: rows().length }">
        @for (row of rows(); track row.position) {
          <span class="flex-1 h-2.5 rounded-full" [style.background]="bar(row)" data-testid="play-bar" data-motion="score-bar"></span>
        }
      </div>
      @if (fastest(); as f) {
        <p class="text-sm leading-relaxed" style="color:var(--text-light)" data-testid="play-highlight">
          <b style="color:var(--text-hi)">{{ f.artist }}</b>{{ 'playlists.end.foundIn' | translate }}<span style="color:var(--color-accent-2)">{{ f.seconds | appSeconds }}</span>{{ 'playlists.end.foundAfter' | translate }}
        </p>
      }
      @if (standingPips().length > 1) {
        <div class="flex flex-col items-center gap-2" data-testid="play-standing">
          <p class="text-[22px] tabular-nums" style="font-family:var(--font-display);color:var(--text-hi)" data-testid="play-standing-text">{{ 'playlists.end.standing' | translate: { rank: rankText(), total: standing()!.total } }}</p>
          <ul class="flex flex-wrap justify-center gap-1.5" aria-hidden="true">
            @for (pip of standingPips(); track $index) {
              <li class="h-[18px] w-[18px] rounded-full" [style.background]="pip === 'me' ? 'var(--color-accent-3)' : 'transparent'" [style.border]="pip === 'me' ? 'none' : '1px solid var(--border-neutral)'"></li>
            }
          </ul>
          @if (!canRedraw() && creatorScore() !== null) {
            <p class="text-sm" style="color:var(--text-light)" data-testid="play-creator-score">{{ (creatorPseudo() ? 'playlists.end.creatorScoreBy' : 'playlists.end.creatorScore') | translate: { pseudo: creatorPseudo() } }} <b style="color:var(--text-hi)">{{ creatorScore()! | appPoints }}</b></p>
          }
        </div>
      }
      @if (groupChallenge()?.ranking; as ranking) {
        <section class="flex flex-col gap-2 text-left" data-testid="play-group-ranking">
          <h2 class="flex items-center gap-2 text-sm" style="color:var(--text-light)">
            <span class="h-2 w-2 rounded-full" aria-hidden="true" style="background:var(--color-violet)"></span>
            {{ 'playlists.end.groupRanking' | translate: { group: groupChallenge()!.groupName } }}
          </h2>
          <ol class="flex flex-col gap-1.5">
            @for (row of ranking; track $index) {
              <li class="flex items-center gap-3 text-[15px]" [style.color]="row.isMe ? 'var(--text-hi)' : 'var(--text-light)'" data-testid="play-group-row">
                <span class="w-6 tabular-nums" style="color:var(--text-muted)">{{ row.rank }}</span>
                <span class="min-w-0 flex-1 truncate" [style.font-weight]="row.isMe ? 600 : 400">{{ row.pseudo }}</span>
                <b class="tabular-nums" style="color:var(--text-hi)">{{ row.score | appPoints }}</b>
              </li>
            }
          </ol>
        </section>
      }
      <div class="flex flex-col gap-2.5">
        <app-share-button [copied]="shareCopied()" [failed]="shareFailed()" labelKey="playlists.end.send" copiedKey="playlists.end.copied" failedKey="playlists.end.failed" (share)="share.emit()" />
        @if (canRedraw() && groups().length > 0) {
          @if (groups().length === 1) {
            @let group = groups()[0];
            @if (group.proposed) {
              <p class="text-center text-sm" style="color:var(--text-light)" data-testid="play-group-sent">{{ 'playlists.end.groupSent' | translate: { group: group.name } }}</p>
            } @else {
              <button appButton type="button" variant="secondary" [block]="true" [disabled]="groupSend() === 'sending' || group.busy" (click)="challengeGroup.emit(group.groupId)" data-testid="play-group-challenge">
                {{ 'playlists.end.groupOne' | translate: { group: group.name } }}
              </button>
              @if (group.busy) {
                <p class="text-center text-sm" style="color:var(--text-light)" data-testid="play-group-busy">{{ 'playlists.end.groupBusy' | translate: { group: group.name } }}</p>
              }
            }
          } @else {
            <button appButton type="button" variant="secondary" [block]="true" [disabled]="groupSend() === 'sending'" (click)="pickGroup.emit()" data-testid="play-group-pick">
              {{ 'playlists.end.groupMany' | translate }}
            </button>
          }
          @if (anyProposed()) {
            <a routerLink="/playlists/new" [queryParams]="{ vue: 'defis' }" appButton variant="neutral" [block]="true" data-testid="play-group-follow">{{ 'playlists.end.groupFollow' | translate }}</a>
          }
          @if (groupSend() === 'failed') {
            <p class="text-center text-sm" style="color:var(--text-error)" role="alert" data-testid="play-group-error">{{ 'playlists.end.groupFailed' | translate }}</p>
          }
        }
        @if (canRedraw()) {
          @if (silentCount() > 0) {
            <p class="text-center text-sm leading-snug" style="color:var(--color-warn)" data-testid="play-silent">{{ (silentCount() === 1 ? 'playlists.end.silentOne' : 'playlists.end.silentMany') | translate: { count: silentCount() } }}</p>
          }
          @if (progress(); as p) {
            <div class="flex flex-col gap-2 text-center" data-testid="play-progress">
              <p class="text-sm leading-snug" style="color:var(--text-light)">
                {{ title() }} : <b style="color:var(--text-hi)">{{ seenText() }}</b> {{ 'playlists.end.seen' | translate }}@if (recordText(); as record) { · {{ 'playlists.end.record' | translate }} <b style="color:var(--text-hi)" data-testid="play-record">{{ record }}</b> }
              </p>
              @if (seenPercent(); as percent) {
                <span class="block h-1 w-full overflow-hidden rounded-full" style="background:var(--border-medium)" aria-hidden="true">
                  <span class="block h-full rounded-full" style="background:var(--color-accent-3)" [style.width.%]="percent"></span>
                </span>
              }
            </div>
          }
          <button appButton type="button" variant="neutral" [block]="true" [disabled]="redrawing()" (click)="redraw.emit()" data-testid="play-redraw">
            {{ (redrawing() ? 'playlists.ready.redrawing' : progress() ? 'playlists.end.again' : 'playlists.ready.redraw') | translate }}
          </button>
          @if (redrawFailed()) {
            <p class="text-sm" style="color:var(--text-error)" role="alert" data-testid="play-redraw-error">{{ 'playlists.end.redrawFailed' | translate }}</p>
          }
        }
      </div>
      @if (!canRedraw()) {
        <div class="flex flex-col gap-1">
          <a appButton variant="neutral" [block]="true" routerLink="/" data-testid="play-daily">{{ 'playlists.end.daily' | translate }}</a>
          @if (accountNudge()) {
            <a routerLink="/account/login" class="inline-flex min-h-11 items-center justify-center text-sm underline" style="color:var(--text-light)" data-testid="play-account">{{ 'playlists.end.account' | translate }}</a>
          }
        </div>
      }
      @if (canRedraw()) {
        <a routerLink="/" class="inline-flex items-center justify-center w-full text-sm underline py-1" style="color:var(--text-muted)" data-testid="play-home">{{ 'playlists.play.home' | translate }}</a>
      }
      <div class="-mx-5" style="border-top:1px solid var(--border-medium)" data-testid="play-detail">
        <app-track-results-list [rows]="rows()" [lang]="lang()" />
      </div>
    </section>
  `,
})
export class PlayEndComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  readonly title = input.required<string>();
  readonly coverUrl = input<string | null>(null);
  readonly score = input.required<number>();
  /** Le maximum du défi (« sur 5 000 ») et le mot du résultat ; vides tant que le défi n'est pas connu. */
  readonly maxScore = input<number | null>(null);
  readonly verdict = input<ScoreVerdict | null>(null);
  readonly rows = input.required<readonly TrackResultRow[]>();
  readonly fastest = input<FastestFind | null>(null);
  /** Le joueur est le créateur : « Tirer 5 autres » lui est ouvert. */
  readonly canRedraw = input(false);
  /** Combien de morceaux du défi n'avaient plus d'extrait et ont été passés (le créateur en est averti, jamais un ami). */
  readonly silentCount = input(0);
  /** Un invité qui finit un défi qui n'est pas le sien : « Créer un compte pour garder tes parties » sous « Jouer le défi du jour ». */
  readonly accountNudge = input(false);
  /** Où en est le créateur sur la playlist (morceaux vus, meilleur score avant cette partie) ; `null` pour un ami ou sans donnée. */
  readonly progress = input<PlaylistProgress | null>(null);
  /** Le score de cette partie compte pour le record : une partie finie, pas une partie abandonnée (le serveur ne retient que les parties terminées). */
  readonly countsForRecord = input(true);
  /** La place de cette partie parmi celles du lien (anonyme) ; `null` : rien à dire (partie abandonnée ou pas encore de place). */
  readonly standing = input<LinkStanding | null>(null);
  /** Le score du créateur sur son lien, pour un ami ; `null` s'il n'a pas fini. */
  readonly creatorScore = input<number | null>(null);
  /** Le pseudo du créateur, qui signe son score (« Léa : 4 100 ») ; `null` : « Le créateur ». */
  readonly creatorPseudo = input<string | null>(null);
  /** Le défi de groupe d'un membre (classement avec pseudos, une fois sa partie terminée) ; `null` pour tout autre spectateur. */
  readonly groupChallenge = input<PlayGroupChallenge | null>(null);
  /** Les groupes du créateur (lus en fin de partie) : « Défier Les Bleus » pour un seul, « Défier un groupe » pour plusieurs ; vide : pas de bouton. */
  readonly groups = input<readonly CreatorGroup[]>([]);
  /** Un défi vient d'être lancé à un des groupes du créateur : « Suivre le défi » mène à l'onglet « Défis de groupe » de « Tes playlists ». */
  protected readonly anyProposed = computed(() => this.groups().some(group => group.proposed));
  readonly groupSend = input<'idle' | 'sending' | 'busy' | 'failed'>('idle');
  readonly redrawing = input(false);
  readonly redrawFailed = input(false);
  readonly shareCopied = input(false);
  readonly shareFailed = input(false);
  readonly lang = input<'fr' | 'en'>('fr');
  /** La partie vient de se finir : l'entrée est animée (pas quand on rouvre le lien d'une partie déjà finie). */
  readonly animate = input(true);
  readonly share = output<void>();
  /** Défier le seul groupe du créateur. */
  readonly challengeGroup = output<number>();
  /** Plusieurs groupes : la page ouvre la feuille « Défier quel groupe ? ». */
  readonly pickGroup = output<void>();
  readonly redraw = output<void>();

  protected readonly bar = trackBar;
  protected readonly rankText = computed(() => formatOrdinal(this.standing()?.rank ?? 1, this.lang()));
  /** Une pastille par partie terminée du lien (dix au plus) : la sienne en ambre, les autres en contour ; elle est à la place du rang, vers la gauche. */
  protected readonly standingPips = computed<readonly ('me' | 'other')[]>(() => {
    const s = this.standing();
    if (!s) return [];
    const shown = Math.min(s.total, 10);
    const mine = Math.min(s.rank, shown) - 1;
    return Array.from({ length: shown }, (_, i) => (i === mine ? 'me' : 'other'));
  });
  private readonly numbers = computed(() => new Intl.NumberFormat(this.lang() === 'en' ? 'en-GB' : 'fr-FR'));
  /** « 50 / 87 » quand la taille de la playlist est connue, sinon « 50 ». */
  protected readonly seenText = computed(() => {
    const p = this.progress();
    if (!p) return '';
    return p.playableTracks && p.playableTracks > 0
      ? `${this.numbers().format(Math.min(p.seenTracks, p.playableTracks))} / ${this.numbers().format(p.playableTracks)}`
      : this.numbers().format(p.seenTracks);
  });
  protected readonly seenPercent = computed(() => {
    const p = this.progress();
    return p?.playableTracks && p.playableTracks > 0 && p.seenTracks > 0 ? Math.min(100, Math.round((p.seenTracks / p.playableTracks) * 100)) : null;
  });
  /** Le record du créateur sur cette playlist : le plus grand de ses parties d'avant et de celle qu'il vient de faire ; vide tant qu'il n'a rien marqué. */
  protected readonly recordText = computed(() => {
    const best = Math.max(this.progress()?.previousBest ?? 0, this.countsForRecord() ? this.score() : 0);
    return best > 0 ? this.numbers().format(best) : null;
  });
  /** Le score en train de monter ; `null` tant que rien ne compte (la valeur finale, ou 0 juste avant l'animation). */
  private readonly shown = signal<number | null>(null);
  protected readonly display = computed(() => this.shown() ?? (this.animate() ? 0 : this.score()));

  constructor() {
    afterNextRender(() => {
      if (!this.animate()) return;
      enterHomeCard(this.host.nativeElement);
      fillBarsInTurn(Array.from(this.host.nativeElement.querySelectorAll<HTMLElement>('[data-motion="score-bar"]')), 0.6);
      countUp(this.score(), value => this.shown.set(value), 900);
    });
  }
}
