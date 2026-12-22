import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TranslatePipe } from '@ngx-translate/core';
import { AudioPreviewPlayer } from '../../../../core/audio-preview/audio-preview.player';
import { AppError } from '../../../../core/errors/app-error';
import { errorMessageKey } from '../../../../core/errors/error-messages';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { ModalFrameComponent } from '../../../../ui/modal/modal-frame.component';
import { CatalogueApi } from '../../../data-access/catalogue.api';
import { AdminSubstitutionsStore } from '../../../data-access/substitutions.store';
import { AdminSubstitution } from '../../../domain/admin-substitution';
import { DeezerResult } from '../../../domain/pool-track';

type SearchStatus = 'loading' | 'ready' | 'error';

/**
 * « Changer » : l'admin choisit lui-même le remplaçant d'un titre muet, dans une fenêtre centrée (jamais un panneau bas). La recherche Deezer part d'« artiste titre » de l'original
 * et se refait à la main ; ne sont proposés que les résultats **avec un extrait**, chacun avec son bouton ▶ (l'extrait vient de la recherche, tout frais : aucune adresse n'est gardée,
 * piège 14) et « Choisir ». Le choix refuse l'ancienne ligne et pose la nouvelle, relue et verrouillée (piège 61) ; le refus de l'API (pas d'extrait, Deezer sans réponse) se lit dans la fenêtre.
 * Le lecteur et le store sont ceux de la page, retrouvés par l'injecteur.
 */
@Component({
  selector: 'app-change-substitution-dialog',
  imports: [TranslatePipe, ButtonComponent, ModalFrameComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-modal-frame [title]="'admin.substitutions.change.title' | translate">
      <p class="text-xs mb-1" style="color:var(--text-muted)">{{ 'admin.substitutions.original' | translate }}</p>
      <p class="mb-3 wrap-anywhere" style="color:var(--text-hi)" data-testid="change-original">{{ item.originalArtist }} · {{ item.originalTitle }}</p>

      <form class="flex gap-2 mb-3" (submit)="$event.preventDefault(); search()">
        <label for="change-substitution-query" class="sr-only">{{ 'admin.substitutions.change.search' | translate }}</label>
        <input id="change-substitution-query" type="search" name="query" [value]="query()" (input)="query.set($any($event.target).value)"
          class="app-input flex-1 min-w-0 px-3 py-2 rounded-lg text-sm outline-none" data-testid="change-query" />
        <button type="submit" appButton variant="secondary" size="sm" class="min-h-11 lg:min-h-8" data-testid="change-search" [disabled]="query().trim() === ''">{{ 'admin.substitutions.change.searchButton' | translate }}</button>
      </form>

      @switch (status()) {
        @case ('loading') {
          <p class="text-xs" role="status" style="color:var(--text-muted)" data-testid="change-loading">{{ 'admin.substitutions.change.loading' | translate }}</p>
        }
        @case ('error') {
          <p class="text-xs" role="alert" style="color:var(--color-fail)" data-testid="change-search-error">{{ 'admin.substitutions.change.searchError' | translate }}</p>
        }
        @case ('ready') {
          @if (results().length === 0) {
            <p class="text-xs" style="color:var(--text-muted)" data-testid="change-empty">{{ 'admin.substitutions.change.empty' | translate }}</p>
          } @else {
            <ul class="flex flex-col gap-2 max-h-72 overflow-y-auto" data-testid="change-results">
              @for (result of results(); track result.deezerTrackId) {
                <li class="flex items-center gap-2 rounded-lg px-2 py-1.5" style="border:1px solid var(--border-medium)" data-testid="change-result">
                  <button type="button" data-testid="change-listen" (click)="listen(result)" [attr.data-state]="playing(result) ? 'playing' : 'idle'"
                    [attr.aria-label]="(playing(result) ? 'admin.substitutions.pause' : 'admin.substitutions.listen') | translate"
                    class="min-h-11 min-w-11 lg:min-h-8 lg:min-w-8 inline-flex items-center justify-center rounded-(--radius-button) shrink-0 bg-transparent cursor-pointer"
                    style="color:var(--color-accent-2);border:1px solid rgb(var(--rgb-accent-2) / 0.4)">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                      @if (playing(result)) { <path d="M6 4h4v16H6zM14 4h4v16h-4z" /> } @else { <path d="M7 4l13 8-13 8z" /> }
                    </svg>
                  </button>
                  <div class="flex-1 min-w-0">
                    <p class="text-sm font-semibold wrap-anywhere" style="color:var(--text-hi)">{{ result.title }}</p>
                    <p class="text-xs wrap-anywhere" style="color:var(--text-muted)">{{ result.artist }}</p>
                  </div>
                  <button type="button" appButton variant="secondary" size="sm" class="min-h-11 lg:min-h-8" data-testid="change-choose" [disabled]="saving()" (click)="choose(result)">
                    {{ 'admin.substitutions.change.choose' | translate }}
                  </button>
                </li>
              }
            </ul>
          }
        }
      }

      @if (errorMessage(); as key) {
        <p role="alert" class="text-xs mt-3" style="color:var(--color-fail)" data-testid="change-error">{{ key | translate }}</p>
      }

      <div class="flex gap-2 pt-3">
        <button type="button" appButton variant="neutral" class="flex-1" data-testid="change-cancel" (click)="close()">{{ 'admin.substitutions.cancel' | translate }}</button>
      </div>
    </app-modal-frame>
  `,
})
export class ChangeSubstitutionDialog implements OnInit {
  protected readonly item = inject<AdminSubstitution>(DIALOG_DATA);
  private readonly store = inject(AdminSubstitutionsStore);
  private readonly catalogue = inject(CatalogueApi);
  private readonly player = inject(AudioPreviewPlayer);
  private readonly dialog = inject<DialogRef<boolean>>(DialogRef);
  /** La recherche la plus récente : la réponse d'une plus ancienne n'écrit plus rien. */
  private latestSearch = 0;

  constructor() {
    // Échap, la croix et le fond ferment sans passer par un bouton : le son du lecteur de la page s'arrête à la destruction, quelle que soit la sortie.
    inject(DestroyRef).onDestroy(() => this.player.stop());
  }

  protected readonly query = signal(`${this.item.originalArtist} ${this.item.originalTitle}`);
  protected readonly status = signal<SearchStatus>('loading');
  protected readonly results = signal<readonly DeezerResult[]>([]);
  protected readonly saving = signal(false);
  private readonly error = signal<AppError | null>(null);
  protected readonly errorMessage = computed(() => {
    const error = this.error();
    return error ? errorMessageKey(error.code) : null;
  });

  ngOnInit(): Promise<void> {
    return this.search();
  }

  /** Cherche chez Deezer ; seuls les résultats avec un extrait, et jamais le titre muet lui-même, sont proposés. */
  protected async search(): Promise<void> {
    const mine = ++this.latestSearch;
    this.status.set('loading');
    this.error.set(null);
    try {
      const found = await this.catalogue.searchDeezer(this.query().trim());
      if (mine !== this.latestSearch) return;
      this.results.set(found.filter(r => r.previewUrl && r.deezerTrackId !== this.item.originalDeezerTrackId));
      this.status.set('ready');
    } catch {
      if (mine === this.latestSearch) this.status.set('error');
    }
  }

  protected playing(result: DeezerResult): boolean {
    return this.player.playing() && this.player.url() === result.previewUrl;
  }

  protected listen(result: DeezerResult): void {
    this.player.toggle(result.previewUrl);
  }

  protected async choose(result: DeezerResult): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set(null);
    const error = await this.store.replace(this.item.id, result.deezerTrackId);
    this.saving.set(false);
    if (error) {
      this.error.set(error);
      return;
    }
    this.dialog.close(true);
  }

  protected close(): void {
    this.dialog.close(false);
  }
}
