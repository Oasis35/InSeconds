import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, computed, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PointsPipe } from '../../../ui/format/points.pipe';
import { glide, land, pop } from '../../../ui/motion/motion';
import { BoardLine, shortBoard } from '../../domain/live-board';
import { LiveAvatarComponent } from '../live-avatar/live-avatar.component';
import { onArrival } from '../arrivals';

/**
 * Le classement de la partie, à côté du jeu (écran large) : une ligne par joueur du morceau, son total depuis que ce joueur-ci a commencé, et où il en est.
 * Une ligne qui change de place glisse jusqu'à la nouvelle ; un rond qui se remplit marque un temps fort.
 */
@Component({
  selector: 'app-live-board',
  imports: [TranslatePipe, PointsPipe, LiveAvatarComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <div class="flex items-baseline justify-between gap-x-3 pb-3">
      <h2 class="text-xl font-bold text-(--text-hi)" style="font-family:var(--font-display)">{{ 'live.boardTitle' | translate }}</h2>
      <p class="truncate text-[13px] tabular-nums xl:text-[15px] text-(--text-muted)" data-testid="live-board-count">
        {{ (final() || !answers() ? 'live.playersMany' : answers() === 1 ? 'live.answersOne' : 'live.answersMany') | translate: { n: final() || !answers() ? lines().length : answers(), players: lines().length } }}
      </p>
    </div>
    <ol class="flex flex-col gap-2.5 text-[15px]" [attr.aria-label]="'live.boardTitle' | translate" data-testid="live-others">
      @for (row of rows(); track row.key) {
        @if (row.line; as line) {
          <li class="relative flex items-center gap-2.5" [class.z-1]="line.you" [attr.data-row]="row.key" [attr.data-testid]="line.you ? 'live-you' : 'live-other'" [attr.data-state]="line.state">
            <span class="w-5.5 shrink-0 text-right font-semibold tabular-nums text-(--text-muted)" data-testid="live-rank">{{ line.rank }}</span>
            <app-live-avatar [name]="line.pseudo" [you]="line.you" [friend]="line.friend" [filled]="line.state !== 'searching'" [size]="36" />
            <span class="flex min-w-0 flex-1 flex-col text-left leading-tight">
              <b class="truncate text-(--text-hi)">{{ line.you ? ('live.you' | translate) : line.pseudo }}</b>
              @if (line.since > 1) {
                <span class="truncate text-[13px] text-(--text-muted)">{{ 'live.since' | translate: { n: line.since } }}</span>
              }
            </span>
            <span class="flex shrink-0 flex-col text-right leading-tight tabular-nums text-(--text-muted)">
              <b class="text-(--text-hi)" data-testid="live-points">{{ line.total | appPoints }}</b>
              @if (!final()) {
                @if (line.state === 'done') {
                  <span [class.text-(--color-accent-3)]="line.you" [attr.data-arrival]="row.key">+{{ line.gain | appPoints }}</span>
                } @else {
                  <span>{{ 'live.state.' + line.state | translate }}</span>
                }
              }
            </span>
          </li>
        } @else {
          <li class="pl-8 text-left text-(--text-muted)" data-testid="live-others-hidden">{{ 'live.others.hidden' | translate: { n: row.hidden } }}</li>
        }
      }
    </ol>
  `,
})
export class LiveBoardComponent {
  readonly lines = input.required<readonly BoardLine[]>();
  /** La partie est finie : les totaux seuls. */
  readonly final = input(false);

  protected readonly answers = computed(() => this.lines().filter(l => l.state !== 'searching').length);
  protected readonly rows = computed(() => shortBoard(this.lines()).map((row, i) =>
    ('hidden' in row ? { key: `hidden-${i}`, hidden: row.hidden, line: null } : { key: row.you ? 'you' : `p:${row.pseudo}`, hidden: 0, line: row })));

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    let before = new Map<string, { readonly top: number; readonly state: string }>();
    // `offsetTop` ignore le glissement en cours : c'est toujours la place définitive.
    afterRenderEffect(() => {
      this.rows();
      const after = new Map<string, { readonly top: number; readonly state: string }>();
      for (const row of host.querySelectorAll<HTMLElement>('[data-row]')) {
        const key = row.dataset['row']!;
        const state = row.dataset['state']!;
        const last = before.get(key);
        if (last && last.top !== row.offsetTop) glide(row, last.top - row.offsetTop);
        if (last?.state === 'searching' && state !== 'searching') pop(row.querySelector('app-live-avatar')!);
        after.set(key, { top: row.offsetTop, state });
      }
      before = after;
    });
    onArrival(() => [this.rows(), this.final()], gains => land(gains, 'below'));
  }
}
