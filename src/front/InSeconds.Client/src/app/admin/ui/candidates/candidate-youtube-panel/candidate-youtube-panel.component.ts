import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { FullNumberPipe } from '../../../../ui/format/full-number.pipe';
import { VideoDetail, VideoFlow } from '../../../domain/videos';
import { formatClipDuration, formatReadTime, youtubeSearchUrl, youtubeWatchUrl } from '../../../domain/youtube-links';

/** Ce que dit le bloc : la vidéo lue, la lecture en cours, plusieurs correspondances, rien trouvé, ou une vidéo qui n'est plus chez YouTube. */
type PanelVariant = 'found' | 'loading' | 'ambiguous' | 'missing' | 'gone';

/**
 * Le bloc YouTube du panneau déplié d'un candidat du sas, après Deezer : le titre du bloc est le logo, puis la vidéo retenue (titre, chaîne, durée,
 * vues **en entier**, heure de lecture, « valeur de la veille » quand elle est périmée), « Voir la vidéo » et « Changer la vidéo » en contour neutre,
 * « Ouvrir sur YouTube » et « Chercher sur YouTube » en liens, et « Retirer la vidéo » en bouton discret (sans rouge : retirer n'est pas une erreur).
 * Une vidéo ambiguë n'a aucun bouton pour la valider : on colle un lien. « Changer la vidéo » remplace les actions par un champ : « Vérifier » (aussi à
 * Entrée et au collage) montre la vidéo du lien **avant** de rien enregistrer, « C'est le bon » l'enregistre. Présentation seule : la page appelle le
 * store et rend l'aperçu, l'erreur et l'appel en cours par `flow` ; la valeur collée n'est ni gardée ni journalisée.
 */
@Component({
  selector: 'app-candidate-youtube-panel',
  imports: [TranslatePipe, FullNumberPipe, ButtonComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-2" data-testid="candidate-youtube-panel" [attr.data-variant]="variant()">
      <img src="logos/youtube-logo.png" alt="" aria-hidden="true" class="block h-4 w-auto self-start" data-testid="candidate-youtube-logo" />
      <span class="sr-only">{{ 'admin.candidates.dataSource.youtube' | translate }}</span>

      @if (editing()) {
        @if (video(); as current) {
          <ng-container [ngTemplateOutlet]="card" [ngTemplateOutletContext]="{ video: current, prefix: 'candidate-youtube-current' }" />
        }
        <label class="flex flex-col gap-1">
          <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.candidates.youtube.fieldLabel' | translate }}</span>
          <input type="text" class="app-input" autocomplete="off" autocapitalize="off" spellcheck="false" [value]="value()" [disabled]="working() !== null"
            [attr.aria-invalid]="flow()?.errorKey ? 'true' : null" [attr.aria-describedby]="flow()?.errorKey ? errorId : null" [placeholder]="'admin.candidates.youtube.fieldPlaceholder' | translate" (input)="onInput($event)" (keydown.enter)="verify()" (paste)="onPaste($event)" data-testid="candidate-youtube-field" />
        </label>
        @if (flow()?.errorKey; as key) {
          <p role="alert" class="text-xs" style="color:var(--text-error)" [id]="errorId" data-testid="candidate-youtube-error">{{ key | translate }}</p>
        }
        @if (verified(); as pasted) {
          <div class="flex flex-col gap-0.5 p-2 rounded-lg" style="background:var(--bg-surface);border:1px solid var(--border-subtle)" data-testid="candidate-youtube-preview">
            <span class="text-xs" style="color:var(--text-muted)">{{ 'admin.candidates.youtube.pastedVideo' | translate }}</span>
            <ng-container [ngTemplateOutlet]="card" [ngTemplateOutletContext]="{ video: pasted, prefix: 'candidate-youtube-preview' }" />
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" appButton variant="accent" size="sm" class="min-h-11!" [disabled]="working() !== null" (click)="save()" data-testid="candidate-youtube-confirm">
              {{ (working() === 'save' ? 'admin.candidates.youtube.working' : 'admin.candidates.youtube.confirm') | translate }}</button>
            <button type="button" appButton variant="ghost" size="sm" class="min-h-11!" [disabled]="working() !== null" (click)="cancel()" data-testid="candidate-youtube-cancel">{{ 'admin.candidates.youtube.cancel' | translate }}</button>
          </div>
        } @else {
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" [disabled]="value().trim() === '' || working() !== null" (click)="verify()" data-testid="candidate-youtube-verify">
              {{ (working() === 'preview' ? 'admin.candidates.youtube.working' : 'admin.candidates.youtube.verify') | translate }}</button>
            <button type="button" appButton variant="ghost" size="sm" class="min-h-11!" [disabled]="working() !== null" (click)="cancel()" data-testid="candidate-youtube-cancel">{{ 'admin.candidates.youtube.cancel' | translate }}</button>
          </div>
        }
      } @else {
        @switch (variant()) {
          @case ('loading') {
            <p class="text-xs" style="color:var(--text-muted)" data-testid="candidate-youtube-loading">{{ 'admin.candidates.youtube.loading' | translate }}</p>
          }
          @case ('missing') {
            <p class="text-xs" style="color:var(--text-muted)" data-testid="candidate-youtube-sentence">{{ 'admin.candidates.youtube.missing' | translate }}</p>
          }
          @case ('gone') {
            <p class="text-xs" style="color:var(--text-muted)" data-testid="candidate-youtube-sentence">{{ 'admin.candidates.youtube.gone' | translate }}</p>
          }
          @case ('ambiguous') {
            <p class="flex items-center gap-1.5 text-xs" style="color:var(--color-warn)" data-testid="candidate-youtube-sentence">
              <span class="block w-2 h-2 rounded-full shrink-0" style="background:var(--color-warn)" aria-hidden="true"></span>{{ 'admin.candidates.youtube.ambiguous' | translate }}
            </p>
          }
        }
        @if (video(); as current) {
          <ng-container [ngTemplateOutlet]="card" [ngTemplateOutletContext]="{ video: current, prefix: 'candidate-youtube' }" />
          <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs" style="color:var(--text-muted)">
            <span data-testid="candidate-youtube-read-at">{{ 'admin.candidates.youtube.readAt' | translate: { time: readTime(current) } }}</span>
            @if (current.stale) {
              <span class="px-2 py-0.5 rounded-full" style="color:var(--color-warn);border:1px solid var(--color-warn)" data-testid="candidate-youtube-stale">{{ 'admin.candidates.youtube.staleLabel' | translate }}</span>
            }
          </p>
        }
        @if (variant() !== 'loading') {
          <div class="flex flex-wrap gap-2">
            @if (video(); as current) {
              <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" [disabled]="!current.embeddable || working() !== null" (click)="watchVideo.emit()" data-testid="candidate-youtube-watch">{{ 'admin.candidates.youtube.watch' | translate }}</button>
            }
            <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" [disabled]="working() !== null" (click)="open()" data-testid="candidate-youtube-change">{{ 'admin.candidates.youtube.change' | translate }}</button>
          </div>
          @if (video(); as current) {
            @if (!current.embeddable) {
              <p class="text-xs" style="color:var(--text-muted)" data-testid="candidate-youtube-watch-reason">{{ 'admin.candidates.youtube.notEmbeddable' | translate }}</p>
            }
          }
          <div class="flex flex-wrap gap-x-4">
            @if (videoId(); as id) {
              <a class="inline-flex items-center min-h-11 text-sm underline" [href]="watchUrl(id)" target="_blank" rel="noopener noreferrer" data-testid="candidate-youtube-open">{{ 'admin.candidates.youtube.openOnYoutube' | translate }}<svg class="w-3.5 h-3.5 ml-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg></a>
            }
            <a class="inline-flex items-center min-h-11 text-sm underline" [href]="searchUrl()" target="_blank" rel="noopener noreferrer" data-testid="candidate-youtube-search">{{ 'admin.candidates.youtube.searchOnYoutube' | translate }}<svg class="w-3.5 h-3.5 ml-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg></a>
          </div>
          @if (variant() !== 'missing') {
            <button type="button" appButton variant="ghost" size="sm" class="self-start min-h-11!" [disabled]="working() !== null" (click)="removeRequested.emit()" data-testid="candidate-youtube-remove">
              {{ (working() === 'remove' ? 'admin.candidates.youtube.working' : 'admin.candidates.youtube.remove') | translate }}</button>
          }
          @if (flow()?.errorKey; as key) {
            <p role="alert" class="text-xs" style="color:var(--text-error)" [id]="errorId" data-testid="candidate-youtube-error">{{ key | translate }}</p>
          }
        }
      }
    </div>
    <ng-template #card let-video="video" let-prefix="prefix">
      <div class="flex flex-col gap-0.5">
        <span class="text-sm line-clamp-2" style="color:var(--text-hi)" [attr.data-testid]="prefix + '-title'">{{ video.title }}</span>
        <span class="text-xs tabular-nums" style="color:var(--text-muted)" [attr.data-testid]="prefix + '-meta'">
          {{ video.channel }}@if (video.durationSeconds !== null) { · <span>{{ duration(video) }}</span>}@if (video.views !== null) { · <span [attr.data-testid]="prefix + '-views'">{{ video.views | appFullNumber }}</span> {{ 'admin.candidates.youtube.views' | translate }}}
        </span>
      </div>
    </ng-template>
  `,
})
export class CandidateYoutubePanelComponent {
  private static nextId = 0;
  private readonly translate = inject(TranslateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  /** L'identifiant de la phrase d'erreur, unique par bloc : le champ s'y rattache (`aria-describedby`). */
  protected readonly errorId = `candidate-youtube-error-${CandidateYoutubePanelComponent.nextId++}`;
  /** Un enregistrement demandé attend sa fin (même s'il finit avant le prochain affichage). */
  private saving = false;

  /** L'état connu du clip pour ce candidat (`found`, `ambiguous`, `missing`, `cleared`) et l'identifiant noté. */
  readonly youtubeState = input<string | null>(null);
  readonly videoId = input<string | null>(null);
  readonly artist = input<string | null>('');
  readonly title = input<string | null>('');
  /** Le détail de la vidéo notée ; `null` : pas lu, ou disparue. */
  readonly video = input<VideoDetail | null>(null);
  /** Les détails ne sont pas encore là : une ligne neutre, jamais « disparue ». */
  readonly pending = input(false);
  /** L'étape en cours de « Changer la vidéo » pour ce candidat (aperçu, erreur, appel en attente) ; `null` : rien. Un enregistrement qui s'achève (l'étape disparaît) referme le champ. */
  readonly flow = input<VideoFlow | null>(null);

  readonly watchVideo = output<void>();
  readonly previewRequested = output<string>();
  readonly saveRequested = output<string>();
  readonly removeRequested = output<void>();
  /** Le champ s'ouvre ou se referme : la page oublie l'aperçu et l'erreur d'avant. */
  readonly flowReset = output<void>();

  protected readonly editing = signal(false);
  protected readonly value = signal('');
  /** La valeur dont l'aperçu a été demandé : l'aperçu n'est montré que tant que le champ la porte encore. */
  private readonly checkedValue = signal<string | null>(null);

  protected readonly working = computed(() => this.flow()?.working ?? null);
  protected readonly verified = computed(() => {
    const preview = this.flow()?.preview ?? null;
    return preview !== null && this.checkedValue() === this.value().trim() ? preview : null;
  });
  protected readonly variant = computed<PanelVariant>(() => {
    if (this.youtubeState() === 'missing') return 'missing';
    if (this.youtubeState() === 'ambiguous') return 'ambiguous';
    if (this.video() !== null) return 'found';
    return this.pending() ? 'loading' : 'gone';
  });
  protected readonly searchUrl = computed(() => youtubeSearchUrl(this.artist() ?? '', this.title() ?? ''));

  constructor() {
    // Un enregistrement demandé qui s'achève sans rien laisser (la page a effacé l'étape : ni erreur ni aperçu) referme le champ.
    effect(() => {
      const flow = this.flow();
      if (!this.saving || flow?.working === 'save') return;
      this.saving = false;
      if (flow === null) untracked(() => this.close());
    });
  }

  protected watchUrl = youtubeWatchUrl;

  protected duration(video: VideoDetail): string {
    return formatClipDuration(video.durationSeconds);
  }

  protected readTime(video: VideoDetail): string {
    return formatReadTime(video.readAt, this.translate.getCurrentLang() ?? 'fr');
  }

  protected open(): void {
    this.value.set('');
    this.checkedValue.set(null);
    this.flowReset.emit();
    this.editing.set(true);
    this.focusAfterRender('candidate-youtube-field');
  }

  protected cancel(): void {
    this.close();
    this.flowReset.emit();
  }

  protected onInput(event: Event): void {
    this.value.set((event.target as HTMLInputElement).value);
  }

  /** Un lien collé se vérifie tout de suite : le texte vient du presse-papier, pas de la saisie. */
  protected onPaste(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text').trim() ?? '';
    if (text === '' || this.working() !== null) return;
    event.preventDefault();
    this.value.set(text);
    this.verify();
  }

  protected save(): void {
    this.saving = true;
    this.saveRequested.emit(this.value().trim());
  }

  protected verify(): void {
    const pasted = this.value().trim();
    if (pasted === '' || this.working() !== null) return;
    this.checkedValue.set(pasted);
    this.previewRequested.emit(pasted);
  }

  private close(): void {
    this.editing.set(false);
    this.value.set('');
    this.checkedValue.set(null);
    this.focusAfterRender('candidate-youtube-change');
  }

  /** Le bouton ou le champ qui avait le focus disparaît avec l'état : le focus va où l'admin continue (le champ à l'ouverture, « Changer la vidéo » à la fermeture). */
  private focusAfterRender(testId: string): void {
    afterNextRender(() => this.host.nativeElement.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.focus(), { injector: this.injector });
  }
}
