import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, Injector, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { ModalService } from '../../../ui/modal/modal.service';
import { LostTrack } from '../../domain/challenge';
import { TrackSearchData, TrackSearchSheetComponent } from './track-search-sheet.component';

export interface LostTracksData {
  readonly code: string;
  readonly lost: readonly LostTrack[];
  /** Appelé à chaque morceau retrouvé, pour que l'écran qui a ouvert le panneau mette son compteur à jour. */
  readonly onFound: (lost: LostTrack) => void;
}

/** Combien de morceaux perdus la liste montre d'abord. */
export const LOST_PAGE = 5;

/**
 * La liste des morceaux que Spotify a rendus et que Deezer n'a pas, dans un panneau bas : artiste et titre, et « Chercher » qui ouvre la recherche. Les premiers
 * seulement, puis « + N autres ». Un morceau retrouvé quitte la liste ; la liste vide, le panneau se ferme.
 */
@Component({
  selector: 'app-lost-tracks-sheet',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="(remaining().length === 1 ? 'playlists.lost.titleOne' : 'playlists.lost.title') | translate: { count: remaining().length }">
      <p class="mb-1" style="color:var(--text-light)">{{ 'playlists.lost.intro' | translate }}</p>
      <ul>
        @for (lost of visible(); track lost) {
          <li class="flex items-center gap-3 py-2" style="border-top:1px solid var(--border-medium)" data-testid="lost-row">
            <span class="min-w-0 flex-1 text-left">
              <span class="block truncate text-[15px]" style="color:var(--text-hi)">{{ lost.title }}</span>
              <span class="block truncate text-sm" style="color:var(--text-muted)">{{ lost.artist }}</span>
            </span>
            <button appButton type="button" variant="neutral" data-testid="lost-find" (click)="find(lost)">{{ 'playlists.lost.search' | translate }}</button>
          </li>
        }
      </ul>
      @if (hidden() > 0) {
        <button appButton type="button" variant="ghost" [block]="true" data-testid="lost-more" (click)="expanded.set(true)">{{ 'playlists.lost.more' | translate: { count: hidden() } }}</button>
      }
    </app-modal-frame>
  `,
})
export class LostTracksSheetComponent {
  private readonly data = inject<LostTracksData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<void>>(DialogRef);
  private readonly modal = inject(ModalService);
  private readonly injector = inject(Injector);

  protected readonly remaining = signal<readonly LostTrack[]>(this.data.lost);
  protected readonly expanded = signal(false);
  protected readonly visible = computed(() => (this.expanded() ? this.remaining() : this.remaining().slice(0, LOST_PAGE)));
  protected readonly hidden = computed(() => this.remaining().length - this.visible().length);

  /** « Chercher » : la recherche s'ouvre par-dessus ; un morceau ajouté sort de la liste. */
  protected async find(lost: LostTrack): Promise<void> {
    const ref = this.modal.openSheet<boolean, TrackSearchData, TrackSearchSheetComponent>(TrackSearchSheetComponent, {
      data: { code: this.data.code, lost },
      injector: this.injector,
    });
    if ((await firstValueFrom(ref.closed)) !== true) return;
    this.remaining.update(list => list.filter(l => l !== lost));
    this.data.onFound(lost);
    if (this.remaining().length === 0) this.ref.close();
  }
}
