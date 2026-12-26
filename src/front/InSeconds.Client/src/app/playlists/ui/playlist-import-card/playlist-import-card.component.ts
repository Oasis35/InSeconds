import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';
import { PlaylistImport, importRatio } from '../../domain/imports';
import { ImportRingComponent } from '../import-ring/import-ring.component';
import { PlaylistCoverComponent } from '../playlist-cover/playlist-cover.component';

/** Une préparation dans la bande de l'accueil : la pochette dans son anneau, sans ▶ ; la toucher mène à « Tes playlists », où on la suit, la relance ou la retire. */
@Component({
  selector: 'app-playlist-import-card',
  imports: [RouterLink, TranslatePipe, ImportRingComponent, PlaylistCoverComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-[72px] shrink-0 snap-start' },
  template: `
    <a routerLink="/playlists/new" class="block text-center touch-manipulation" [attr.aria-label]="'playlists.import.open' | translate: { title: item().title }" data-testid="import-card">
      <span class="relative block size-[72px]">
        <span class="absolute inset-[5px] overflow-hidden rounded-full bg-(--bg-surface-2) opacity-70 [&_img]:rounded-full">
          <span class="absolute inset-0 flex items-center justify-center font-(--font-display) text-2xl text-(--text-muted)" aria-hidden="true">{{ initial() }}</span>
          @if (item().coverUrl) {
            <app-playlist-cover class="absolute inset-0" [url]="item().coverUrl" [size]="62" />
          }
        </span>
        @if (item().status !== 'failed') {
          <app-import-ring class="absolute inset-0" [ratio]="ratio()" [spinning]="item().status === 'preparing' && ratio() === null" />
        } @else {
          <span class="absolute inset-0 rounded-full border-2 border-(--text-error)" aria-hidden="true"></span>
        }
      </span>
      <span class="mt-1.5 block truncate text-[13px] font-bold leading-tight text-(--text-hi)" [attr.title]="item().title">{{ item().title }}</span>
      <span class="mt-0.5 block text-xs leading-tight" [class]="item().status === 'failed' ? 'text-(--text-error)' : 'text-(--text-muted)'" data-testid="import-card-meta">
        @if (item().status === 'failed') {
          {{ 'playlists.import.failed' | translate }}
        } @else if (item().status === 'waiting') {
          {{ 'playlists.import.waiting' | translate }}
        } @else if (ratio() !== null) {
          {{ item().done }} / {{ item().total }}
        }
      </span>
    </a>
  `,
})
export class PlaylistImportCardComponent {
  readonly item = input.required<PlaylistImport>();
  protected readonly ratio = computed(() => importRatio(this.item()));
  protected readonly initial = computed(() => Array.from(this.item().title.trim())[0]?.toUpperCase() ?? '♪');
}
