import { ChangeDetectionStrategy, Component, input, signal } from '@angular/core';

/**
 * L'image de la playlist, en petit (56 px) : l'adresse vient de Deezer et n'est jamais gardée (l'image non plus, piège 47). Sans adresse, ou si
 * l'image ne se charge pas, rien ne s'affiche : la carte reste lisible sans elle.
 */
@Component({
  selector: 'app-playlist-cover',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (url(); as src) {
      @if (!broken()) {
        <img [src]="src" alt="" width="56" height="56" loading="lazy" referrerpolicy="no-referrer" data-testid="playlist-cover"
             class="mx-auto h-14 w-14 rounded-[10px] border border-(--border-strong) object-cover" (error)="broken.set(true)" />
      }
    }
  `,
})
export class PlaylistCoverComponent {
  readonly url = input<string | null>(null);
  protected readonly broken = signal(false);
}
