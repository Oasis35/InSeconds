import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PoolTrack, THEME_MAX_LENGTH } from '../../../domain/pool-track';
import { THEME_PAGE_SIZES, THEME_PAGE_SIZE_DEFAULT, ThemeRow, filterByLabel, isPlayableTrack, missingTracks } from '../../../domain/themes';
import { PageSizeComponent } from '../../page-size/page-size.component';
import { ThemeActionsMenuComponent } from '../theme-actions-menu/theme-actions-menu.component';
import { HEALTH_COLOR } from '../health-style';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { ThemeIconComponent } from '../../../../ui/theme-icon/theme-icon.component';

/**
 * Le détail d'un thème : son nom (renommable), son état, l'avertissement quand il manque des morceaux jouables, et la liste de ses morceaux
 * avec le bouton d'écoute du pool (▶) et un ✕ qui le retire du thème (il reste dans le pool). Une recherche filtre l'ensemble de la liste, ensuite paginée
 * (10, 25 ou 50 par page ; taille et page sont rendues à la page du thème). En-tête : titre et état sur la première ligne, actions sur la seconde
 * (une principale, deux secondaires, et le menu « ⋯ » des actions destructives).
 */
@Component({
  selector: 'app-theme-detail',
  imports: [TranslatePipe, ButtonComponent, ThemeIconComponent, ThemeActionsMenuComponent, PageSizeComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-2.5">
      <button type="button" class="text-sm lg:hidden min-h-11 inline-flex items-center self-start" style="color:var(--text-muted)" (click)="back.emit()" data-testid="theme-back">
        ‹ {{ 'admin.themes.back' | translate }}
      </button>

      <div class="flex flex-col gap-3">
        @if (editing()) {
          <form class="flex flex-wrap items-center gap-2" (submit)="saveName($event)" (keydown.escape)="cancelRename()">
            <input type="text" class="app-input flex-1 min-w-40" [value]="draft()" (input)="draft.set(valueOf($event))" [attr.maxlength]="maxLength"
              [attr.aria-label]="'admin.themes.name' | translate" data-testid="theme-name-input" />
            <button type="submit" appButton size="sm" class="touch-target" [disabled]="!canSave()" data-testid="theme-rename-save">{{ 'admin.themes.save' | translate }}</button>
            <button type="button" appButton variant="neutral" size="sm" class="touch-target" (click)="cancelRename()" data-testid="theme-rename-cancel">{{ 'admin.themes.cancel' | translate }}</button>
          </form>
        } @else {
          <div class="flex items-start gap-3">
            <h2 class="min-w-0 flex-1 text-xl font-semibold flex items-start gap-2 wrap-anywhere" style="color:var(--text-hi)" data-testid="theme-title">
              <span class="shrink-0 pt-0.5"><app-theme-icon [name]="theme().icon" [size]="22" /></span>
              <span class="min-w-0">{{ theme().name }}</span>
            </h2>
            <span class="shrink-0 mt-1 text-xs font-normal inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full" [style.color]="color[theme().health]"
              [style.border]="'1px solid ' + color[theme().health]">
              <span aria-hidden="true" class="w-2 h-2 rounded-full" [style.background]="color[theme().health]"></span>
              {{ 'admin.themes.health.' + theme().health | translate }}
            </span>
          </div>
        }
        <div class="flex flex-wrap items-center gap-2" data-testid="theme-actions">
          <button type="button" appButton class="w-full sm:w-auto lg:w-full 2xl:w-auto" (click)="addTracks.emit()" data-testid="theme-add-open">{{ 'admin.themes.addTracks' | translate }}</button>
          <button type="button" appButton variant="neutral" size="sm" class="touch-target" (click)="startRename()" data-testid="theme-rename">{{ 'admin.themes.rename' | translate }}</button>
          <button type="button" appButton variant="neutral" size="sm" class="touch-target" (click)="pickIcon.emit()" data-testid="theme-icon-open">{{ 'admin.themes.changeIcon' | translate }}</button>
          <app-theme-actions-menu class="ml-auto" [total]="theme().total" (clear)="clear.emit()" (remove)="remove.emit()" />
        </div>
      </div>
      <p class="text-sm" style="color:var(--text-muted)">{{ 'admin.themes.counts' | translate: { total: theme().total, playable: theme().playable } }}</p>
      <p class="text-xs" style="color:var(--text-muted)" data-testid="theme-clear-hint">{{ 'admin.themes.clearHint' | translate }}</p>

      @if (theme().health === 'unplayable') {
        <p class="rounded-(--radius-button) px-3 py-2 text-sm" role="status" data-testid="theme-warning"
          style="background:rgb(var(--rgb-danger) / 0.1);border:1px solid rgb(var(--rgb-danger) / 0.4);color:var(--text-error)">
          {{ 'admin.themes.missing' | translate: { count: missing() } }}
        </p>
      }

      @if (errorKey(); as key) {
        <p role="alert" class="text-xs" style="color:var(--text-error)" data-testid="theme-error">{{ key | translate }}</p>
      }

      @if (tracks().length > 0) {
        <input type="search" class="app-input" [value]="text()" (input)="search($event)"
          [placeholder]="'admin.themes.searchInTheme' | translate" [attr.aria-label]="'admin.themes.searchInTheme' | translate" data-testid="theme-track-search" />
      }

      @if (tracks().length > minSize) {
        <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <span class="text-xs" style="color:var(--text-muted)" data-testid="theme-range">{{ 'admin.themes.range' | translate: { from: from(), to: to(), total: shown().length } }}</span>
          <app-page-size [sizes]="sizes" [value]="pageSize()" (valueChange)="changeSize($event)" />
        </div>
      }

      <ul class="rounded-(--radius-card) px-3" style="background:var(--bg-surface-2);border:1px solid var(--border-strong)">
        @for (track of visible(); track track.id) {
          <li class="flex items-center gap-3 py-1.5" data-testid="theme-track" style="border-top:1px solid var(--border-subtle)"
            [class.opacity-50]="!playable(track)">
            <button type="button" (click)="listen.emit(track)" class="text-xs min-h-11 min-w-11 inline-flex items-center justify-center rounded-(--radius-button) shrink-0 transition-colors lg:min-h-9 lg:min-w-9 lg:h-9"
              style="color:var(--text-indigo);border:1px solid rgb(var(--rgb-violet) / 0.3)" [title]="'admin.pool.listenTitle' | translate"
              [attr.aria-label]="'admin.pool.listenTitle' | translate">▶</button>
            <span class="flex-1 min-w-0 flex flex-col lg:flex-row lg:items-baseline lg:gap-3">
              <span class="truncate text-sm" style="color:var(--text-hi)">{{ track.title }}</span>
              <span class="truncate text-xs" style="color:var(--text-muted)">{{ track.artist }}</span>
            </span>
            @if (track.isDisabled) {
              <span class="text-xs" style="color:var(--color-warn)">{{ 'admin.themes.disabled' | translate }}</span>
            } @else if (track.preview !== 'available') {
              <span class="text-xs" style="color:var(--color-warn)">{{ 'admin.themes.noPreview' | translate }}</span>
            }
            <button type="button" (click)="removeTrack.emit(track)" class="w-11 h-11 lg:w-9 lg:h-9 rounded-full shrink-0 flex items-center justify-center"
              style="color:var(--text-muted);border:1px solid var(--border-neutral)" [title]="'admin.themes.removeTrack' | translate"
              [attr.aria-label]="'admin.themes.removeTrack' | translate" data-testid="theme-track-remove">✕</button>
          </li>
        } @empty {
          <li class="py-3 text-sm" style="color:var(--text-muted)" data-testid="theme-tracks-empty">{{ 'admin.themes.noTracks' | translate }}</li>
        }
      </ul>

      @if (pages() > 1) {
        <nav class="flex items-center justify-between gap-1" [attr.aria-label]="'admin.themes.pagination' | translate" data-testid="theme-pager">
          <button type="button" appButton variant="neutral" size="sm" class="touch-target" [disabled]="current() === 0" (click)="goTo(current() - 1)" data-testid="theme-page-prev">
            ← {{ 'admin.themes.previous' | translate }}
          </button>
          <span class="text-xs" style="color:var(--text-muted)" data-testid="theme-page-label">{{ 'admin.themes.range' | translate: { from: from(), to: to(), total: shown().length } }}</span>
          <button type="button" appButton variant="neutral" size="sm" class="touch-target" [disabled]="current() >= pages() - 1" (click)="goTo(current() + 1)" data-testid="theme-page-next">
            {{ 'admin.themes.next' | translate }} →
          </button>
        </nav>
      }
    </div>
  `,
  // Sur écran tactile ou étroit, les petits boutons font 44 px de haut (le `sm` du kit est compact, pour la souris).
  styles: `
    @media (pointer: coarse), (max-width: 1023.98px) {
      button.touch-target { min-height: 2.75rem; }
    }
  `,
})
export class ThemeDetailComponent {
  readonly theme = input.required<ThemeRow>();
  /** Les morceaux du thème. */
  readonly tracks = input.required<readonly PoolTrack[]>();
  readonly errorKey = input<string | null>(null);
  /** La page affichée, à partir de 0 : la page du thème la garde (elle vit dans l'adresse). */
  readonly page = input(0);
  /** Les morceaux par page : la page du thème la mémorise (stockage local). */
  readonly pageSize = input(THEME_PAGE_SIZE_DEFAULT);
  readonly pageSizeChange = output<number>();
  /** Les morceaux du pool sont lus : tant qu'ils ne le sont pas, la liste est vide sans que la page de l'adresse soit à corriger. */
  readonly ready = input(true);
  readonly pageChange = output<number>();
  readonly back = output();
  readonly rename = output<string>();
  readonly remove = output();
  /** « Vider le thème » : la page demande la confirmation, puis le retire de tous ses morceaux. */
  readonly clear = output();
  readonly addTracks = output();
  readonly pickIcon = output();
  readonly listen = output<PoolTrack>();
  readonly removeTrack = output<PoolTrack>();

  protected readonly color = HEALTH_COLOR;
  protected readonly maxLength = THEME_MAX_LENGTH;
  protected readonly editing = signal(false);
  /** Le nom en cours de saisie : rien n'est envoyé avant « Enregistrer ». */
  protected readonly draft = signal('');
  protected readonly canSave = computed(() => this.draft().trim() !== '' && this.draft().trim() !== this.theme().name);
  protected readonly text = signal('');
  protected readonly shown = computed(() => filterByLabel(this.tracks(), this.text()));
  protected readonly pages = computed(() => Math.max(1, Math.ceil(this.shown().length / this.pageSize())));
  /** La page à montrer : une page au-delà de la dernière (un morceau retiré, un lien ancien) retombe sur la dernière. */
  protected readonly current = computed(() => Math.min(this.page(), this.pages() - 1));
  protected readonly visible = computed(() => this.shown().slice(this.current() * this.pageSize(), (this.current() + 1) * this.pageSize()));
  /** « 1 à 25 sur 74 » : rang du premier et du dernier morceau montrés dans la liste filtrée. */
  protected readonly from = computed(() => (this.shown().length === 0 ? 0 : this.current() * this.pageSize() + 1));
  protected readonly to = computed(() => this.current() * this.pageSize() + this.visible().length);
  protected readonly sizes = THEME_PAGE_SIZES;
  protected readonly minSize = THEME_PAGE_SIZES[0];
  protected readonly missing = computed(() => missingTracks(this.theme().playable));
  protected readonly playable = isPlayableTrack;

  constructor() {
    // La page ramenée à la dernière existante est aussi rendue à la page du thème, donc à l'adresse.
    effect(() => {
      if (this.ready() && this.current() !== this.page()) this.pageChange.emit(this.current());
    });
  }

  /** Changer la taille repart de la première page. */
  protected changeSize(size: number): void {
    this.pageSizeChange.emit(size);
    this.pageChange.emit(0);
  }

  protected goTo(page: number): void {
    this.pageChange.emit(page);
  }

  /** Chercher dans le thème repart de la première page. */
  protected search(event: Event): void {
    this.text.set(this.valueOf(event));
    this.pageChange.emit(0);
  }

  protected startRename(): void {
    this.draft.set(this.theme().name);
    this.editing.set(true);
  }

  protected cancelRename(): void {
    this.editing.set(false);
  }

  /** « Enregistrer » (ou Entrée) : un nom vide ou inchangé n'est pas envoyé. */
  protected saveName(event: Event): void {
    event.preventDefault();
    if (!this.canSave()) return;
    this.editing.set(false);
    this.rename.emit(this.draft().trim());
  }

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value.trim();
  }
}
