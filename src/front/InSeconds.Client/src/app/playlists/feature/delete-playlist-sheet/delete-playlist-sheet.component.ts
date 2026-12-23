import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { PlaylistsApi } from '../../data-access/playlists.api';
import { DeletionImpact, isHarmless } from '../../domain/my-playlists';

export interface DeletePlaylistData {
  /** Le code du défi le plus récent de la playlist : il la désigne. */
  readonly code: string;
  readonly title: string;
}

/**
 * « Supprimer cette playlist », dans un panneau bas. Il lit d'abord ce que la suppression arrêterait pour les amis (liens déjà joués par eux, défis de groupe en cours, leurs
 * parties) : rien, et c'est une confirmation simple ; sinon l'avertissement les dit, avec « Supprimer quand même ». Une lecture qui échoue ne laisse que « Annuler » : on ne
 * supprime pas sans avoir pu prévenir. Se ferme avec `true` quand la playlist est supprimée. Le bouton d'annulation a le focus : Entrée par réflexe ne détruit rien.
 */
@Component({
  selector: 'app-delete-playlist-sheet',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <app-modal-frame [title]="(harmless() || impact() === null ? 'playlists.delete.title' : 'playlists.delete.activeTitle') | translate: { title: data.title }">
      <div role="status">
        @if (impact(); as found) {
          @if (harmless()) {
            <p data-testid="delete-body">{{ 'playlists.delete.body' | translate }}</p>
          } @else {
            <p data-testid="delete-warning">{{ 'playlists.delete.activeIntro' | translate: { title: data.title } }}</p>
            <ul class="mt-2 flex list-disc flex-col gap-1 pl-5">
              @if (found.linksPlayed > 0) {
                <li data-testid="delete-links">{{ (found.linksPlayed === 1 ? 'playlists.delete.links.one' : 'playlists.delete.links.other') | translate: { count: found.linksPlayed } }}</li>
              }
              @if (found.groupChallenges > 0) {
                <li data-testid="delete-groups">{{ (found.groupChallenges === 1 ? 'playlists.delete.groups.one' : 'playlists.delete.groups.other') | translate: { count: found.groupChallenges } }}</li>
              }
              @if (found.friendSessions > 0) {
                <li data-testid="delete-sessions">{{ (found.friendSessions === 1 ? 'playlists.delete.sessions.one' : 'playlists.delete.sessions.other') | translate: { count: found.friendSessions } }}</li>
              }
            </ul>
            <p class="mt-2">{{ 'playlists.delete.body' | translate }}</p>
          }
        }
      </div>
      @if (failed()) {
        <p class="mt-2 text-(--text-error)" role="alert" data-testid="delete-error">{{ 'playlists.delete.failed' | translate }}</p>
      }
      <div modalActions class="flex gap-3 pt-5">
        @if (impact() !== null) {
          <button appButton type="button" variant="danger" class="flex-1" data-testid="delete-confirm" [disabled]="busy()" (click)="confirm()">
            {{ (harmless() ? 'playlists.delete.confirm' : 'playlists.delete.confirmAnyway') | translate }}
          </button>
        }
        <button appButton type="button" variant="secondary" class="flex-1" cdkFocusInitial data-testid="delete-cancel" [disabled]="busy()" (click)="ref.close(false)">
          {{ 'playlists.delete.cancel' | translate }}
        </button>
      </div>
    </app-modal-frame>
  `,
})
export class DeletePlaylistSheetComponent implements OnInit {
  protected readonly data = inject<DeletePlaylistData>(DIALOG_DATA);
  protected readonly ref = inject<DialogRef<boolean>>(DialogRef);
  private readonly api = inject(PlaylistsApi);

  /** Ce que la suppression arrêterait ; `null` tant que la lecture n'a pas abouti. */
  protected readonly impact = signal<DeletionImpact | null>(null);
  protected readonly harmless = computed(() => {
    const found = this.impact();
    return found !== null && isHarmless(found);
  });
  protected readonly busy = signal(false);
  protected readonly failed = signal(false);

  ngOnInit(): void {
    void this.read();
  }

  private async read(): Promise<void> {
    const found = await this.api.deletionImpact(this.data.code);
    if (found === null) this.failed.set(true);
    else this.impact.set(found);
  }

  protected async confirm(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.failed.set(false);
    const outcome = await this.api.deletePlaylist(this.data.code);
    // Déjà supprimée (un autre appareil, un autre onglet) : la ligne n'a plus rien à faire dans la liste non plus.
    if (outcome.kind === 'ok' || outcome.kind === 'challenge_not_found') {
      this.ref.close(true);
      return;
    }
    this.failed.set(true);
    this.busy.set(false);
  }
}
