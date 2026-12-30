import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../ui/modal/modal-frame.component';
import { PLAYLIST_INPUT_MAX } from '../../domain/challenge';
import { linkPlaceholderKey } from '../../domain/my-playlists';
import { PrepareProgressComponent } from '../../ui/prepare-progress/prepare-progress.component';
import { launchMessageKey } from '../../data-access/playlists.api';
import { PlaylistLauncher } from '../launch/playlist-launcher';

export interface AddPlaylistSheetData {
  /** Propose aussi la composition à la main (tuile sans playlist ; avec des playlists, « Voir tout » y mène). */
  readonly offerCompose: boolean;
  /** Une playlist Apple Music peut être ajoutée : le champ le dit. */
  readonly appleMusicOpen: boolean;
}

/**
 * « Ajouter une playlist » depuis l'accueil, dans un panneau bas : un champ simple pour le lien (le presse-papiers n'est jamais lu : le téléphone le signale au joueur),
 * « Jouer » dès qu'il est rempli, un refus dit sous le champ. S'ouvre par `ModalService.openSheet` avec l'injecteur de la tuile (`PlaylistLauncher` et son client d'API).
 * Fermée au joueur pendant la création : le jeu s'ouvrirait quand même.
 */
@Component({
  selector: 'app-add-playlist-sheet',
  imports: [ButtonComponent, ModalFrameComponent, PrepareProgressComponent, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block' },
  template: `
    <app-modal-frame [title]="'playlists.tile.sheetTitle' | translate">
      <form class="flex flex-col gap-3" (submit)="$event.preventDefault(); create()">
        <input type="text" class="app-input w-full" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" cdkFocusInitial data-testid="playlists-tile-input"
               [attr.aria-label]="'playlists.create.label' | translate" [placeholder]="placeholder | translate" [attr.maxlength]="maxLength" [readOnly]="busy()"
               [attr.aria-invalid]="error() !== null ? 'true' : null" [value]="text()" (input)="text.set($any($event.target).value); error.set(null)" />
        @if (error(); as key) {
          <p class="-mt-1 text-sm text-(--text-error)" role="alert" data-testid="playlists-tile-error">{{ key | translate }}</p>
        }
        @if (preparing(); as progress) {
          <app-prepare-progress [left]="progress.left" [total]="progress.total" />
        } @else if (filled() || busy()) {
          <button appButton type="submit" variant="accent" size="lg" [block]="true" [disabled]="busy()" data-testid="playlists-tile-submit">
            {{ (busy() ? 'playlists.create.submitting' : 'playlists.create.submit') | translate }}
          </button>
        }
      </form>
      <div modalActions class="flex items-center justify-between gap-3 pt-2">
        @if (data.offerCompose && !busy()) {
          <a routerLink="/playlists/new" [state]="{ compose: true }" class="flex min-h-11 items-center text-sm text-(--text-light) underline" data-testid="playlists-tile-compose" (click)="ref.close()">
            {{ 'playlists.create.compose' | translate }}
          </a>
        }
        <button type="button" class="ml-auto flex min-h-11 items-center text-sm text-(--text-light) underline" data-testid="playlists-tile-cancel" [disabled]="busy()" (click)="ref.close()">
          {{ 'playlists.tile.cancel' | translate }}
        </button>
      </div>
    </app-modal-frame>
  `,
})
export class AddPlaylistSheetComponent {
  protected readonly ref = inject<DialogRef<'queued'>>(DialogRef);
  protected readonly data = inject<AddPlaylistSheetData>(DIALOG_DATA);
  private readonly launcher = inject(PlaylistLauncher);
  private readonly router = inject(Router);

  protected readonly placeholder = linkPlaceholderKey(this.data.appleMusicOpen);
  protected readonly maxLength = PLAYLIST_INPUT_MAX;
  protected readonly text = signal('');
  protected readonly filled = computed(() => this.text().trim() !== '');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  /** La recherche des versions jouables (playlist sans assez de titres jouables), tant qu'elle court. */
  protected readonly preparing = computed(() => this.launcher.preparing());

  protected async create(): Promise<void> {
    if (this.busy() || !this.filled()) return;
    this.busy.set(true);
    this.ref.disableClose = true;
    this.error.set(null);
    const result = await this.launcher.create(this.text());
    this.busy.set(false);
    this.ref.disableClose = false;
    switch (result.kind) {
      case 'queued':
        // En préparation : le panneau se ferme et la tuile la montre tout de suite.
        this.ref.close('queued');
        break;
      case 'started':
      case 'cancelled':
        this.ref.close();
        break;
      case 'ready':
        // Un défi qui mérite un coup d'œil avant de jouer (petite playlist, ou très longue) : l'écran du défi prêt s'en charge.
        this.ref.close();
        await this.router.navigate(['/playlists/new'], { state: { challenge: result.challenge } });
        break;
      default:
        this.error.set(launchMessageKey(result.kind));
    }
  }
}
