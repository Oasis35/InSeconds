import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PlaylistImport, importRatio, importStatusKey } from '../../domain/imports';
import { ImportRingComponent } from '../import-ring/import-ring.component';
import { PlaylistCoverComponent } from '../playlist-cover/playlist-cover.component';

/** Une préparation dans « Tes playlists » : pastille, titre, où elle en est, « ✕ » pour la retirer, et à la place du ▶ l'anneau (ou ↻ après un échec). */
@Component({
  selector: 'app-playlist-import-row',
  imports: [TranslatePipe, PlaylistCoverComponent, ImportRingComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex items-center gap-1 py-2' },
  template: `
    <span class="flex min-w-0 flex-1 items-center gap-3">
      @if (item().coverUrl) {
        <app-playlist-cover [url]="item().coverUrl" [size]="44" />
      } @else {
        <span class="flex size-11 shrink-0 items-center justify-center rounded-[10px] border border-(--border-strong) bg-(--bg-surface-2) font-(--font-display) text-lg font-bold text-(--text-muted)" aria-hidden="true">{{ initial() }}</span>
      }
      <span class="min-w-0 flex-1">
        <span class="line-clamp-2 break-words text-[15px] font-semibold leading-tight text-(--text-hi)" data-testid="import-title">{{ item().title }}</span>
        <span class="block text-xs" [class]="item().status === 'failed' ? 'text-(--text-error)' : 'text-(--text-muted)'" role="status" data-testid="import-meta">{{ status().key | translate: status().params }}</span>
      </span>
    </span>
    <button type="button" class="flex size-11 shrink-0 items-center justify-center text-(--text-muted)" [attr.aria-label]="'playlists.import.remove' | translate: { title: item().title }"
            data-testid="import-remove" (click)="removed.emit()">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
    </button>
    @if (item().status === 'failed') {
      <button type="button" class="flex size-12 shrink-0 items-center justify-center rounded-full border border-(--border-neutral) text-(--text-light)" [attr.aria-label]="'playlists.import.retry' | translate: { title: item().title }"
              data-testid="import-retry" (click)="retried.emit()">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v5h-5"/></svg>
      </button>
    } @else {
      <span class="flex size-12 shrink-0 items-center justify-center"><app-import-ring class="size-12" [ratio]="ratio()" [spinning]="item().status === 'preparing' && ratio() === null" /></span>
    }
  `,
})
export class PlaylistImportRowComponent {
  readonly item = input.required<PlaylistImport>();
  /** Le message d'un échec (clé de traduction). */
  readonly errorKey = input('');
  readonly removed = output<void>();
  readonly retried = output<void>();

  protected readonly status = computed(() => importStatusKey(this.item(), this.errorKey()));
  protected readonly ratio = computed(() => importRatio(this.item()));
  protected readonly initial = computed(() => Array.from(this.item().title.trim())[0]?.toUpperCase() ?? '♪');
}
