import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { LiveCrowd, LivePlayer, RiderChanges, crowd, joinNames } from '../../domain/live-state';
import { LiveAvatarComponent } from '../live-avatar/live-avatar.component';

/** Au-delà, un dernier rond dit combien d'autres il y a : la rangée tient sur une ligne à 320 px. */
const MAX_AVATARS = 5;

/**
 * Qui est là : un rond par joueur (les amis de groupe en violet, d'abord), une phrase qui nomme les amis, et le reste en nombre dessous. Une arrivée ou un
 * départ remplace la phrase un instant ; tant qu'on cherche, elle dit quels amis ont répondu, et la ligne du dessous combien de réponses sont parties.
 */
@Component({
  selector: 'app-live-riders',
  imports: [TranslatePipe, LiveAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex min-w-0 flex-col items-center gap-2.5' },
  template: `
    @if (you() !== null || riders().length) {
      <div class="flex items-center justify-center gap-2" data-testid="live-avatars">
        @if (you(); as mine) {
          <app-live-avatar [you]="true" [filled]="mine === 'done'" />
        }
        @for (rider of shown(); track $index) {
          <app-live-avatar [name]="rider.name" [friend]="rider.friend" [filled]="rider.done" />
        }
      </div>
    }
    <div class="flex max-w-full flex-col gap-0.5 text-center text-[15px] text-(--text-muted)">
      <p class="line-clamp-2 break-words" [class.text-(--color-violet)]="line()?.who?.friends" aria-live="polite" data-testid="live-riders">
        @if (line(); as line) {
          {{ line.key | translate: { names: names(line.who.names) } }}
        }
      </p>
      @if (answers(); as count) {
        <p class="tabular-nums" data-testid="live-answers">{{ (count.count > 1 ? 'live.answersMany' : 'live.answersOne') | translate: { n: count.count, players: count.players } }}</p>
      } @else if (line()?.who?.rest; as rest) {
        <p data-testid="live-riders-rest">{{ (rest > 1 ? 'live.riders.restMany' : 'live.riders.restOne') | translate: { n: rest } }}</p>
      }
    </div>
  `,
})
export class LiveRidersComponent {
  private readonly translate = inject(TranslateService);

  readonly riders = input.required<readonly LivePlayer[]>();
  /** Le rond « Toi » : vide (il cherche) ou plein (prêt, ou réponse envoyée) ; `null` quand il n'est pas dans la partie. */
  readonly you = input<'searching' | 'done' | null>(null);
  /** Ce qui vient de changer, à annoncer ; `null` le reste du temps. */
  readonly news = input<RiderChanges | null>(null);
  /** Qui a répondu au morceau en cours, tant qu'on cherche encore. */
  readonly answered = input<readonly LivePlayer[]>([]);
  /** Combien de réponses sont parties, sur combien de joueurs. */
  readonly answers = input<{ readonly count: number; readonly players: number } | null>(null);
  /** La phrase au repos : « Avec toi : … », « … jouent » ou « … t'attendent » (pas encore rejoint ; rien ne se joue) ou « Jouée avec … » (partie finie). */
  readonly idle = input<'aboard' | 'playing' | 'ready' | 'playedWith'>('aboard');

  protected readonly shown = computed(() => {
    const answered = new Set(this.answered().map(p => p.pseudo));
    const riders = this.riders().map(({ pseudo, friend }) => ({ name: pseudo, friend, done: answered.has(pseudo) }));
    if (riders.length <= MAX_AVATARS) return riders;
    const hidden = riders.length - MAX_AVATARS + 1;
    return [...riders.slice(0, MAX_AVATARS - 1), { name: `+${hidden}`, friend: false, done: false }];
  });

  protected readonly line = computed((): Line | null => {
    const news = this.news();
    if (news?.joined.length) return event('joined', news.joined);
    if (news?.left.length) return event('left', news.left);
    // Les inconnus qui ont répondu se comptent dessous ; seuls les amis sont nommés.
    const friends = this.answered().filter(p => p.friend);
    if (friends.length) return event('answered', friends);
    if (this.answers()) return null;
    const who = crowd(this.riders());
    const idle = this.idle();
    if (idle === 'playing' || idle === 'ready') return who.names.length ? sentence(idle, who) : null;
    if (who.names.length) return { key: `live.riders.${idle}`, who };
    return idle === 'aboard' ? { key: 'live.riders.alone', who } : null;
  });

  protected names(names: readonly string[]): string {
    return joinNames(names, this.translate.getCurrentLang() ?? 'fr');
  }
}

interface Line {
  readonly key: string;
  readonly who: LiveCrowd;
}

const sentence = (verb: string, who: LiveCrowd): Line => ({ key: `live.riders.${verb}${who.names.length > 1 ? 'Many' : 'One'}`, who });

/** Ce qui vient de se passer ne nomme que les premiers concernés, sans compter le reste. */
const event = (verb: 'joined' | 'left' | 'answered', players: readonly LivePlayer[]): Line => sentence(verb, { ...crowd(players), rest: 0 });
