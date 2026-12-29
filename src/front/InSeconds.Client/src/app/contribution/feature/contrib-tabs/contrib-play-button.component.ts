import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/** Le rond ▶ / ⏸ de l'écoute d'un extrait, commun à « Proposer » et à « À voter » (cyan : le son). */
@Component({
  selector: 'app-contrib-play-button',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="contrib-play" [class.is-large]="large()" [attr.data-testid]="testId()" [disabled]="disabled()"
            [attr.aria-label]="(playing() ? 'contribution.proposer.pause' : 'contribution.proposer.listen') | translate"
            [attr.aria-pressed]="playing()" (click)="pressed.emit()">
      @if (playing()) {
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>
      } @else {
        <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/></svg>
      }
    </button>
  `,
  styles: `
    :host { display: contents; }
    .contrib-play {
      display: flex; align-items: center; justify-content: center; width: 2.75rem; height: 2.75rem; flex-shrink: 0; border-radius: 9999px;
      border: 1px solid var(--color-accent-2); color: var(--color-accent-2); background: transparent; touch-action: manipulation;
    }
    .contrib-play.is-large { width: 7rem; height: 7rem; border-width: 2px; }
    .contrib-play.is-large svg { width: 2.5rem; height: 2.5rem; }
    .contrib-play:disabled { opacity: 0.45; cursor: not-allowed; }
    .contrib-play:focus-visible { outline: 2px solid var(--color-accent-3); outline-offset: 2px; }
  `,
})
export class ContribPlayButtonComponent {
  readonly playing = input(false);
  readonly large = input(false);
  readonly testId = input('');
  readonly disabled = input(false);
  readonly pressed = output<void>();
}
