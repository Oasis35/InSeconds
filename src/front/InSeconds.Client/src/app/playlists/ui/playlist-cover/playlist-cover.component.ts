import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

/**
 * L'image de la playlist, en petit (56 px par défaut) : l'adresse vient de Deezer et n'est jamais gardée (l'image non plus, piège 47). Sans adresse, ou si
 * l'image ne se charge pas, rien ne s'affiche : la carte reste lisible sans elle.
 */
@Component({
  selector: 'app-playlist-cover',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (url(); as src) {
      @if (!broken()) {
        <img [src]="src" alt="" [attr.width]="size()" [attr.height]="size()" loading="lazy" referrerpolicy="no-referrer" data-testid="playlist-cover"
             [style.width.px]="size()" [style.height.px]="size()" [class]="align() === 'end' ? 'ml-auto' : 'mx-auto'"
             [class.rounded-[10px]]="!round()" [class.rounded-full]="round()" [style.box-shadow]="round() ? '0 0 0 3px var(--color-accent-3)' : null"
             class="border border-(--border-strong) object-cover" (error)="broken.set(true)" />
      }
    }
  `,
})
export class PlaylistCoverComponent {
  readonly url = input<string | null>(null);
  /** Le côté de l'image en pixels (56 par défaut ; la fin de partie la montre plus grande). */
  readonly size = input(56);
  /** Centrée (arrivée, défi prêt) ou calée à droite (fin de partie). */
  readonly align = input<'center' | 'end'>('center');
  /** En rond, cerclée d'ambre (l'arrivée par un lien). */
  readonly round = input(false);
  protected readonly broken = signal(false);
}
