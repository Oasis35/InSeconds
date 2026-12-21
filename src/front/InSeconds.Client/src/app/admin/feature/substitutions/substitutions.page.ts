import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AudioPreviewPlayer } from '../../../core/audio-preview/audio-preview.player';
import { AppError, toAppError } from '../../../core/errors/app-error';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ButtonComponent } from '../../../ui/button/button.component';
import { formatSeconds } from '../../../ui/format/format-seconds';
import { CatalogueApi } from '../../data-access/catalogue.api';
import { Substitution, SUBSTITUTION_PAGE_SIZE, durationGap, pageCount, titlesDiffer } from '../../domain/substitutions';
import { AdminLoadErrorComponent } from '../../ui/load-state/admin-load-error.component';
import { AdminDetailComponent } from '../../ui/detail/admin-detail.component';
import { injectDetailParam } from '../detail/detail-param';

/**
 * `/admin/remplacements` (Contenu) : les titres sans extrait chez Deezer que le jeu remplace par une version jouable, en **lecture seule**
 * (aucune action : l'admin regarde, il n'intervient pas dans les playlists). Liste du plus récent au plus ancien, paginée côté navigateur
 * (`?page=`), détail dans une feuille (`?remplacement=`). Un seul ▶ : le remplaçant, dont l'extrait est demandé frais à chaque écoute (piège 14).
 */
@Component({
  selector: 'app-substitutions-page',
  imports: [TranslatePipe, ButtonComponent, AdminLoadErrorComponent, AdminDetailComponent],
  providers: [AudioPreviewPlayer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-full min-w-0' },
  template: `
    <div class="w-full max-w-2xl lg:max-w-none mx-auto flex flex-col gap-3" [style.padding-right]="wide() && selected() ? '27rem' : null">
      <h1 class="text-xl font-semibold lg:sr-only" style="color:var(--text-hi)">{{ 'admin.substitutions.title' | translate }}</h1>

      @if (error(); as e) {
        <app-admin-load-error [messageKey]="errorMessageKey(e.code)" [traceId]="e.traceId" (retry)="load()" />
      } @else if (loaded() && items().length === 0) {
        <p class="text-sm" style="color:var(--text-muted)" data-testid="substitutions-empty">{{ 'admin.substitutions.empty' | translate }}</p>
      }

      @if (items().length > 0) {
        <p class="text-sm" style="color:var(--text-muted)" data-testid="substitutions-range">
          {{ 'admin.substitutions.range' | translate: { from: first(), to: last(), total: items().length } }}
        </p>
        <ul class="flex flex-col" data-testid="substitutions-list">
          @for (s of pageItems(); track s.id) {
            <li class="flex items-center gap-3 py-2" style="border-bottom:1px solid var(--border-neutral)" data-testid="substitution-row">
              <button type="button" class="min-w-0 flex-1 text-left min-h-11 flex flex-col justify-center" (click)="open(s)" data-testid="substitution-open">
                <span class="truncate text-sm font-medium" style="color:var(--text-hi)">{{ s.originalTitle }}</span>
                <span class="truncate text-xs" style="color:var(--text-muted)">
                  {{ s.originalArtist }} ·
                  @if (gap(s); as g) {
                    <span style="color:var(--color-warn)" data-testid="substitution-gap">{{ 'admin.substitutions.gap' | translate: { gap: g } }}</span>
                  } @else {
                    {{ 'admin.substitutions.sameRecording' | translate }}
                  }
                </span>
                @if (differ(s)) {
                  <span class="truncate text-xs" style="color:var(--text-light)" data-testid="substitution-replacement">→ {{ s.replacementTitle }}</span>
                }
              </button>
              <span class="shrink-0 text-lg" style="color:var(--text-faint)" aria-hidden="true">›</span>
              <button type="button" (click)="listen(s)" data-testid="substitution-listen"
                class="shrink-0 w-11 h-11 rounded-full inline-flex items-center justify-center"
                style="color:var(--color-accent-2);border:1px solid rgb(var(--rgb-accent-2) / .6);background:rgb(var(--rgb-accent-2) / .08)"
                [attr.aria-label]="'admin.substitutions.listen' | translate: { title: s.replacementTitle }">{{ player.playingKey() === key(s) ? '❚❚' : '▶' }}</button>
            </li>
          }
        </ul>

        @if (pages() > 1) {
          <nav class="flex items-center justify-between gap-1" [attr.aria-label]="'admin.substitutions.pagination' | translate" data-testid="substitutions-pager">
            <button type="button" appButton variant="neutral" size="sm" class="min-h-11" [disabled]="page() === 0" (click)="goTo(page() - 1)" data-testid="substitutions-prev">
              ← {{ 'admin.substitutions.previous' | translate }}
            </button>
            <button type="button" appButton variant="neutral" size="sm" class="min-h-11" [disabled]="page() >= pages() - 1" (click)="goTo(page() + 1)" data-testid="substitutions-next">
              {{ 'admin.substitutions.next' | translate }} →
            </button>
          </nav>
        }
      }
    </div>

    @if (selected(); as s) {
      <app-admin-detail [heading]="s.originalTitle" [modal]="!wide()" (closed)="detail.close()">
        <dl class="flex flex-col gap-3 text-sm" data-testid="substitution-detail">
          <div>
            <dt class="text-xs" style="color:var(--text-muted)">{{ 'admin.substitutions.original' | translate }}</dt>
            <dd style="color:var(--text-hi)">{{ s.originalArtist }} · {{ s.originalTitle }} · {{ duration(s.originalDurationSeconds) }}</dd>
            <dd><a class="inline-flex items-center min-h-11 underline" style="color:var(--text-light)" target="_blank" rel="noopener noreferrer"
              [href]="deezerUrl(s.originalDeezerTrackId)" data-testid="substitution-original-link">{{ 'admin.substitutions.openOriginal' | translate }}</a></dd>
          </div>
          <div>
            <dt class="text-xs" style="color:var(--text-muted)">{{ 'admin.substitutions.replacement' | translate }}</dt>
            <dd style="color:var(--text-hi)">{{ s.replacementArtist }} · {{ s.replacementTitle }} · {{ duration(s.replacementDurationSeconds) }}</dd>
            <dd><a class="inline-flex items-center min-h-11 underline" style="color:var(--text-light)" target="_blank" rel="noopener noreferrer"
              [href]="deezerUrl(s.replacementDeezerTrackId)" data-testid="substitution-replacement-link">{{ 'admin.substitutions.openReplacement' | translate }}</a></dd>
          </div>
          <div>
            <dt class="text-xs" style="color:var(--text-muted)">{{ 'admin.substitutions.type' | translate }}</dt>
            <dd style="color:var(--text-hi)">{{ ('admin.substitutions.kind.' + s.kind) | translate }}</dd>
          </div>
          <div>
            <dt class="text-xs" style="color:var(--text-muted)">{{ 'admin.substitutions.originLabel' | translate }}</dt>
            <dd style="color:var(--text-hi)">{{ ('admin.substitutions.origin.' + s.origin) | translate }}</dd>
          </div>
          <div>
            <dt class="text-xs" style="color:var(--text-muted)">{{ 'admin.substitutions.since' | translate }}</dt>
            <dd style="color:var(--text-hi)">{{ date(s.createdAt) }}</dd>
          </div>
        </dl>
      </app-admin-detail>
    }
  `,
})
export class SubstitutionsPage implements OnInit {
  private readonly catalogue = inject(CatalogueApi);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly translate = inject(TranslateService);
  protected readonly player = inject(AudioPreviewPlayer);
  protected readonly wide = inject(WIDE_SCREEN);
  protected readonly detail = injectDetailParam('remplacement');
  protected readonly errorMessageKey = errorMessageKey;

  protected readonly items = signal<readonly Substitution[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal<AppError | null>(null);
  /** La page affichée, à partir de 0 ; dans l'adresse à partir de 1. */
  protected readonly page = signal(0);

  protected readonly pages = computed(() => pageCount(this.items().length));
  protected readonly pageItems = computed(() => this.items().slice(this.page() * SUBSTITUTION_PAGE_SIZE, (this.page() + 1) * SUBSTITUTION_PAGE_SIZE));
  protected readonly first = computed(() => this.page() * SUBSTITUTION_PAGE_SIZE + 1);
  protected readonly last = computed(() => Math.min(this.items().length, (this.page() + 1) * SUBSTITUTION_PAGE_SIZE));
  protected readonly selected = computed(() => {
    const id = Number(this.detail.value());
    return this.items().find(s => s.id === id) ?? null;
  });

  constructor() {
    const page = Number(this.route.snapshot.queryParamMap.get('page'));
    if (Number.isInteger(page) && page >= 1) this.page.set(page - 1);
  }

  ngOnInit(): void {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.error.set(null);
    try {
      const items = await this.catalogue.listSubstitutions();
      this.items.set(items);
      this.page.update(p => Math.min(p, pageCount(items.length) - 1));
      this.loaded.set(true);
    } catch (e) {
      this.error.set(await toAppError(e));
    }
  }

  protected goTo(page: number): void {
    this.page.set(page);
    void this.router.navigate([], { relativeTo: this.route, queryParams: { page: page > 0 ? page + 1 : null }, queryParamsHandling: 'merge', replaceUrl: true });
  }

  protected open(s: Substitution): void {
    this.detail.open(String(s.id));
  }

  protected key(s: Substitution): string {
    return `substitution-${s.id}`;
  }

  /** Écoute le remplaçant : l'adresse se demande fraîche à chaque fois (elle expire, piège 14) ; sans extrait ou en panne, rien ne joue. */
  protected listen(s: Substitution): void {
    void this.player.listen(this.key(s), () => this.catalogue.substitutionPreviewUrl(s.replacementDeezerTrackId));
  }

  protected gap(s: Substitution): number | null {
    return s.kind === 'close_version' ? durationGap(s) : null;
  }

  protected differ(s: Substitution): boolean {
    return titlesDiffer(s);
  }

  protected duration(seconds: number | null): string {
    if (seconds === null) return '-';
    const minutes = Math.floor(seconds / 60);
    const rest = seconds % 60;
    return minutes > 0 ? `${minutes} min ${rest} s` : formatSeconds(rest, this.translate.currentLang() ?? 'fr');
  }

  protected date(value: Date): string {
    return new Intl.DateTimeFormat(this.translate.currentLang() ?? 'fr', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(value);
  }

  protected deezerUrl(id: number): string {
    return `https://www.deezer.com/track/${id}`;
  }
}
