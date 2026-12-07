import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { SecondsPipe } from '../../../ui/format/seconds.pipe';

type HintButtonState = 'locked' | 'available' | 'taken' | 'exhausted';

/**
 * Le bouton d'indice du défi : une ampoule ronde dans le coin de la carte du lecteur (emplacement `roundHint` de la manche). Son badge dit
 * le stock **du défi entier** (pas du morceau) ; avant le premier seuil d'écoute il dit à partir de quand l'indice s'ouvre (« 1 s »). Quatre états :
 * pas encore (grisé, rien à toucher), disponible (contour clair, un toucher demande l'indice), pris (ampoule allumée : l'indice se lit sous la carte,
 * le bouton n'a plus rien à donner), plus d'indice (stock vide, grisé). Action sans sens propre : contour neutre, jamais la couleur d'un état
 * juste ou faux. Aucun calcul de règle ici : le serveur tient le niveau et le stock, le bouton ne fait que les montrer.
 */
@Component({
  selector: 'app-hint-button',
  imports: [TranslatePipe, SecondsPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let label = labelKey() | translate: { level: ('daily.hint.level.' + levelOffered() | translate), seconds: (firstSeconds() ?? 0 | appSeconds), remaining: remaining(), total: perChallenge() };
    <button type="button" class="relative grid place-items-center rounded-full touch-manipulation transition active:scale-95 disabled:active:scale-100"
      style="width:44px;height:44px;background:var(--bg-surface);border-width:1.5px;border-style:solid"
      [style.border-color]="state() === 'available' || state() === 'taken' ? 'var(--border-strong)' : 'var(--border-medium)'"
      [style.color]="state() === 'available' || state() === 'taken' ? 'var(--text-hi)' : 'var(--text-muted)'"
      [attr.data-testid]="testId()" [attr.data-state]="state()"
      [disabled]="state() !== 'available' || loading()" [attr.aria-busy]="loading()"
      [attr.aria-label]="label" [attr.title]="label" (click)="take.emit()">
      <svg width="22" height="22" [style.opacity]="state() === 'locked' || state() === 'exhausted' ? 0.7 : 1" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
        [attr.fill]="state() === 'taken' ? 'currentColor' : 'none'">
        <path d="M9 16a5 5 0 1 1 6 0a3.5 3.5 0 0 0 -1 3a2 2 0 0 1 -4 0a3.5 3.5 0 0 0 -1 -3" /><path d="M9.7 17h4.6" />
      </svg>
      <span class="absolute grid place-items-center rounded-full text-xs font-bold tabular-nums" data-testid="hint-stock" [attr.data-remaining]="remaining()"
        style="top:-6px;right:-8px;min-width:22px;height:22px;padding:0 5px"
        [style.background]="state() === 'locked' || state() === 'exhausted' ? 'var(--bg-inactive)' : 'var(--text-hi)'"
        [style.color]="state() === 'locked' || state() === 'exhausted' ? 'var(--text-muted)' : 'var(--bg-page)'" aria-hidden="true">
        @if (state() === 'locked') { {{ firstSeconds() ?? 0 | appSeconds }} } @else { {{ remaining() }} }
      </span>
    </button>
  `,
})
export class HintButtonComponent {
  /** Les indices accordés pour tout le défi. */
  readonly perChallenge = input.required<number>();
  /** Ceux qu'il reste (le serveur tient le compte). */
  readonly remaining = input.required<number>();
  /** Le niveau que l'écoute choisie ouvre (0 : avant le premier seuil) ; nomme le bouton pour les lecteurs d'écran. */
  readonly levelOffered = input.required<number>();
  /** Le premier seuil d'écoute, pour le badge « 1 s ». */
  readonly firstSeconds = input<number | null>(null);
  /** Un indice est déjà pris sur ce morceau. */
  readonly taken = input(false);
  readonly loading = input(false);

  readonly take = output<void>();

  protected readonly state = computed<HintButtonState>(() => {
    if (this.taken()) return 'taken';
    if (this.remaining() <= 0) return 'exhausted';
    return this.levelOffered() === 0 ? 'locked' : 'available';
  });

  /** Un identifiant par état : l'E2E attend le bouton seulement quand on peut le toucher. */
  protected readonly testId = computed(() => {
    switch (this.state()) {
      case 'available': return 'hint-button';
      case 'locked': return 'hint-locked';
      case 'exhausted': return 'hint-exhausted';
      default: return 'hint-given';
    }
  });

  /** Ce que le bouton dit aux lecteurs d'écran (et au survol) selon son état ; le texte vient du fichier de langue. */
  protected readonly labelKey = computed(() => {
    switch (this.state()) {
      case 'available': return 'daily.hint.take';
      case 'locked': return 'daily.hint.fromSeconds';
      case 'exhausted': return 'daily.hint.none';
      default: return 'daily.hint.given';
    }
  });
}
