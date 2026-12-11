import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Le bilan de la conversion d'une playlist Spotify : « 82 / 100 retrouvés », une fine barre, et un « i » qui déplie l'explication pour ceux que ça intéresse (les morceaux
 * introuvables chez Deezer sont écartés ; au plafond de 100, Spotify ne rend rien de plus). Un chiffre, une forme, aucune phrase tant qu'on ne touche pas le « i ».
 */
@Component({
  selector: 'app-source-count',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block text-left' },
  template: `
    <div class="flex flex-col gap-2">
      <span class="flex items-center gap-1.5 text-[15px] tabular-nums whitespace-nowrap" style="color:var(--text-hi)" data-testid="source-count">
        {{ 'playlists.source.found' | translate: { found: found(), read: read() } }}
        <button type="button" class="relative inline-flex shrink-0 items-center justify-center rounded-full text-xs font-bold italic before:absolute before:-inset-2.5 before:content-['']"
                style="width:24px;height:24px;font-family:var(--font-display);background:var(--bg-surface-2)"
                [style.border]="open() ? '1px solid var(--text-hi)' : '1px solid var(--border-strong)'"
                [style.color]="open() ? 'var(--text-hi)' : 'var(--text-muted)'"
                [attr.aria-expanded]="open()" [attr.aria-label]="'playlists.source.explain' | translate" data-testid="source-info"
                (click)="open.set(!open())">i</button>
      </span>
      <div class="w-full overflow-hidden rounded-full" style="height:6px;background:var(--bg-surface-2);border:1px solid var(--border-medium)" aria-hidden="true">
        <div class="h-full" style="background:var(--color-accent-3)" [style.width.%]="percent()"></div>
      </div>
    </div>
    @if (open()) {
      <div class="mt-3 flex flex-col gap-1.5 rounded-(--radius-card) p-3 text-sm leading-snug" style="background:var(--bg-surface-2);border:1px solid var(--border-medium);color:var(--text-light)" data-testid="source-explain">
        <span>{{ 'playlists.source.convert' | translate }}</span>
        @if (capped()) {
          <span data-testid="source-cap">{{ 'playlists.source.cap' | translate }}</span>
        }
      </div>
    }
  `,
})
export class SourceCountComponent {
  /** Combien de morceaux ont été retrouvés chez Deezer avec un extrait. */
  readonly found = input.required<number>();
  /** Combien de morceaux Spotify a rendus. */
  readonly read = input.required<number>();
  /** Spotify a rendu son maximum : la playlist en a sans doute davantage. */
  readonly capped = input(false);

  protected readonly open = signal(false);
  protected readonly percent = computed(() => (this.read() > 0 ? Math.min(100, Math.round((this.found() / this.read()) * 100)) : 0));
}
