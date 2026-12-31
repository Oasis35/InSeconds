import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioPreviewPlayer } from '../../../../core/audio-preview/audio-preview.player';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../../ui/modal/modal-frame.component';
import { listenToKey } from '../../../data-access/artist-track-listening';
import { CandidatesStore } from '../../../data-access/candidates.store';
import { ArtistTrack, artistTrackKey, isAddable } from '../../../domain/candidates';
import { CandidateArtistTracksComponent } from '../../../ui/candidates/candidate-artist-tracks/candidate-artist-tracks.component';

export interface CandidateArtistDialogData {
  readonly candidateId: number;
}

/** Ce que la fenêtre demande à la page en se fermant. */
export type CandidateArtistAction = 'add' | 'dismiss';

/**
 * « Comparer » (téléphone) : le candidat et son ▶, les morceaux de son artiste, puis Écarter ou Ajouter. La page l'ouvre en panneau bas avec son
 * injecteur (même store, même lecteur) et fait l'action à la fermeture.
 */
@Component({
  selector: 'app-candidate-artist-dialog',
  imports: [TranslatePipe, ModalFrameComponent, ButtonComponent, CandidateArtistTracksComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    @if (candidate(); as c) {
      <app-modal-frame [title]="c.title ?? ''">
        <div class="flex items-center gap-3 mb-3">
          <button type="button" class="min-h-11 min-w-11 inline-flex items-center justify-center rounded-full shrink-0 cursor-pointer disabled:opacity-30" (click)="listenCandidate()"
            [disabled]="c.preview === 'missing'" style="color:var(--color-accent-2);border:1px solid rgb(var(--rgb-accent-2) / 0.4)" data-testid="artist-dialog-listen"
            [attr.aria-label]="(playing(candidateKey) ? 'admin.candidates.pauseTitle' : 'admin.pool.listenTitle') | translate">{{ playing(candidateKey) ? '❚❚' : '▶' }}</button>
          <span class="text-sm text-(--text-muted)">{{ c.artist }}@if (c.releaseYear !== null) { · {{ c.releaseYear }}}</span>
          @if (failedKey() === candidateKey) {
            <span class="text-xs text-(--text-error)" role="alert">{{ 'admin.candidates.listenFailed' | translate }}</span>
          }
        </div>
        <app-candidate-artist-tracks [candidate]="c" [state]="store.artistTracks().get(c.id) ?? null" [activeKey]="player.key()" [playing]="player.playing()"
          [failedKey]="failedKey()" (listen)="listenTrack($event)" (retry)="store.loadArtistTracks(c.id)" />
        @if (!c.isDismissed) {
          <div modalActions class="grid grid-cols-2 gap-2 mt-4">
            <button appButton type="button" variant="neutral" [disabled]="store.busy()" (click)="ref.close('dismiss')" data-testid="artist-dialog-dismiss">{{ 'admin.candidates.dismiss' | translate }}</button>
            <button appButton type="button" variant="accent" [disabled]="store.busy() || !addable(c)" (click)="ref.close('add')" data-testid="artist-dialog-add">{{ 'admin.candidates.addOne' | translate }}</button>
          </div>
        }
      </app-modal-frame>
    }
  `,
})
export class CandidateArtistDialogComponent {
  protected readonly store = inject(CandidatesStore);
  protected readonly player = inject(AudioPreviewPlayer);
  protected readonly ref = inject<DialogRef<CandidateArtistAction>>(DialogRef);
  private readonly data = inject<CandidateArtistDialogData>(DIALOG_DATA);
  protected readonly addable = isAddable;
  protected readonly candidateKey = String(this.data.candidateId);
  protected readonly candidate = computed(() => this.store.candidates().find(c => c.id === this.data.candidateId) ?? null);
  protected readonly failedKey = signal<string | null>(null);

  constructor() {
    // Le candidat parti entre-temps (ajouté depuis un autre écran) : plus rien à comparer.
    effect(() => {
      if (this.candidate() === null) untracked(() => this.ref.close());
    });
  }

  protected playing(key: string): boolean {
    return this.player.playing() && this.player.key() === key;
  }

  protected listenCandidate(): Promise<void> {
    return this.listen(this.candidateKey, () => this.store.previewUrl(this.data.candidateId));
  }

  protected listenTrack(track: ArtistTrack): Promise<void> {
    return this.listen(artistTrackKey(track), () => this.store.artistPreviewUrl(track));
  }

  private async listen(key: string, url: () => Promise<string | null>): Promise<void> {
    this.failedKey.set(null);
    if (!(await listenToKey(this.player, key, url))) this.failedKey.set(key);
  }
}
