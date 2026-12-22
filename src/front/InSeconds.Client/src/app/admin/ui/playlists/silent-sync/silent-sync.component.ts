import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';
import { AdminSilentSearch, timeAgo } from '../../../domain/silent-search';

/**
 * « Synchronisation des muets » : la recherche en arrière-plan d'une version jouable pour chaque titre muet d'une playlist. Une barre (vert : remplacés, gris : sans
 * solution, vide : restants), les trois nombres et l'état. Affichage seul : la fiche relit, et « Actualiser », juste dessous, relance une recherche arrêtée.
 */
@Component({
  selector: 'app-silent-sync',
  imports: [DatePipe, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex flex-col gap-2 rounded-(--radius-button) p-3', style: 'border:1px solid var(--border-neutral)', 'data-testid': 'silent-sync' },
  template: `
    <div class="flex items-baseline justify-between gap-2 text-sm">
      <h3 class="font-semibold" style="color:var(--text-hi)">{{ 'admin.playlists.sync.title' | translate }}</h3>
      <span class="shrink-0" role="status" data-testid="sync-state" [style.color]="tone()">{{ 'admin.playlists.sync.state.' + search().state | translate }}</span>
    </div>
    <div class="flex h-2 overflow-hidden rounded-full" style="background:var(--border-medium)" aria-hidden="true">
      <span data-testid="sync-bar-replaced" style="background:var(--color-success)" [style.width.%]="share(search().replaced)"></span>
      <span data-testid="sync-bar-without" style="background:var(--text-muted)" [style.width.%]="share(search().withoutVersion)"></span>
    </div>
    <p class="text-sm tabular-nums" data-testid="sync-counts">{{ 'admin.playlists.sync.counts' | translate: { replaced: search().replaced, without: search().withoutVersion, left: search().left } }}</p>
    @if (search().state === 'running') {
      <p class="text-xs" style="color:var(--text-muted)" data-testid="sync-note">{{ 'admin.playlists.sync.note.running' | translate: { ago: ago() } }}</p>
    } @else if (search().state === 'idle' || search().since) {
      <p class="text-xs" style="color:var(--text-muted)" data-testid="sync-note">{{ 'admin.playlists.sync.note.' + search().state | translate: { date: (search().since | date: 'dd/MM HH:mm') } }}</p>
    }
  `,
})
export class SilentSyncComponent {
  readonly search = input.required<AdminSilentSearch>();

  private readonly translate = inject(TranslateService);
  private readonly language = toSignal(this.translate.onLangChange.pipe(map(event => event.lang)), { initialValue: this.translate.getCurrentLang() ?? 'fr' });

  /** Recalculé à chaque relecture de la fiche, toutes les quelques secondes tant que la recherche tourne. */
  protected readonly ago = computed(() => {
    const since = this.search().since;
    return since === null ? '' : timeAgo(since, Date.now(), this.language());
  });

  /** Finie en vert, arrêtée en ambre ; en cours ou rien de connu, neutre. */
  protected readonly tone = computed(() => {
    switch (this.search().state) {
      case 'done': return 'var(--color-success)';
      case 'unavailable':
      case 'stalled': return 'var(--color-warn)';
      default: return 'var(--text-light)';
    }
  });

  protected share(count: number): number {
    const { replaced, withoutVersion, left } = this.search();
    const total = replaced + withoutVersion + left;
    return total === 0 ? 0 : (count * 100) / total;
  }
}
