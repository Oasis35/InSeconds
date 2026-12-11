import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { FullNumberPipe } from '../../../../ui/format/full-number.pipe';
import { ClipPresentation, VideoDetail, VideoFlow } from '../../../domain/videos';
import { formatClipDuration, formatReadTime, youtubeSearchUrl, youtubeWatchUrl } from '../../../domain/youtube-links';

/**
 * Le bloc YouTube du panneau déplié d'un candidat du sas, dans la carte du clip (filet rouge) sous les tuiles : le titre du bloc est le logo (le bouton play seul sous `lg`, le logo complet dès `lg`), puis la vidéo retenue (titre, chaîne, durée,
 * vues **en entier**, heure de lecture, « valeur de la veille » quand elle est périmée), « Voir la vidéo » et « Changer la vidéo » en contour neutre,
 * « Ouvrir sur YouTube » et « Chercher sur YouTube » en liens, et « Retirer la vidéo » en bouton discret (sans rouge : retirer n'est pas une erreur).
 * Ce que dit le bloc est `presentation` (`clipPresentation`, le même état que la pastille) ; `none` (aucune vidéo retenue : jamais cherchée ou retirée) n'a que « Changer » et « Chercher ».
 * Les actions qui ne dépendent pas du détail (changer, chercher, retirer) restent là pendant la lecture et quand YouTube ne répond pas.
 * Une vidéo ambiguë n'a aucun bouton pour la valider : on colle un lien. « Changer la vidéo » remplace les actions par un champ : « Vérifier » (aussi à
 * Entrée et au collage) montre la vidéo du lien **avant** de rien enregistrer, « C'est le bon » l'enregistre. Présentation seule : la page appelle le
 * store et rend l'aperçu, l'erreur et l'appel en cours par `flow` ; la valeur collée n'est ni gardée ni journalisée.
 */
@Component({
  selector: 'app-candidate-youtube-panel',
  imports: [TranslatePipe, FullNumberPipe, ButtonComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex flex-col gap-2" data-testid="candidate-youtube-panel" [attr.data-variant]="presentation()">
      <span class="flex items-center self-start h-5" data-testid="candidate-youtube-logo"><img src="logos/youtube-icon.png" alt="" aria-hidden="true" class="block h-5 w-auto lg:hidden" /><img src="logos/youtube-logo.png" alt="" aria-hidden="true" class="hidden lg:block h-5 w-auto" /></span>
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
        <div class="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-6">
        <div class="flex flex-col gap-1 min-w-0 lg:flex-1">
        @switch (presentation()) {
          @case ('loading') {
            <p class="text-xs" style="color:var(--text-muted)" data-testid="candidate-youtube-loading">{{ 'admin.candidates.youtube.loading' | translate }}</p>
          }
          @case ('unavailable') {
            <p class="text-xs" style="color:var(--text-muted)" data-testid="candidate-youtube-sentence">{{ 'admin.candidates.youtube.unavailable' | translate }}</p>
          }
          @case ('none') {
            <p class="text-xs" style="color:var(--text-muted)" data-testid="candidate-youtube-sentence">{{ 'admin.candidates.youtube.none' | translate }}</p>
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
        </div>
        <div class="flex flex-col gap-1 shrink-0 lg:items-end">
          <div class="flex flex-wrap items-center gap-2">
            @if (video(); as current) {
              <button type="button" appButton variant="neutral" size="sm" class="min-h-11! flex-1 lg:flex-none" [disabled]="!current.embeddable || working() !== null" (click)="watchVideo.emit()" data-testid="candidate-youtube-watch">{{ 'admin.candidates.youtube.watch' | translate }}</button>
            }
            <button type="button" appButton variant="neutral" size="sm" class="min-h-11! flex-1 lg:flex-none" [disabled]="working() !== null" (click)="open()" data-testid="candidate-youtube-change">{{ 'admin.candidates.youtube.change' | translate }}</button>
          </div>
          @if (video(); as current) {
            @if (!current.embeddable) {
              <p class="text-xs" style="color:var(--text-muted)" data-testid="candidate-youtube-watch-reason">{{ 'admin.candidates.youtube.notEmbeddable' | translate }}</p>
            }
          }
          <div class="flex flex-wrap items-center gap-2">
            @if (videoId(); as id) {
              <a appButton variant="neutral" size="sm" class="min-h-11! lg:min-w-11 lg:px-0!" [href]="watchUrl(id)" target="_blank" rel="noopener noreferrer" [attr.title]="'admin.candidates.youtube.openOnYoutube' | translate" data-testid="candidate-youtube-open"><svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg><span class="lg:sr-only">{{ 'admin.candidates.youtube.openShort' | translate }}</span><span class="sr-only max-lg:hidden">{{ 'admin.candidates.youtube.openOnYoutube' | translate }}</span></a>
            }
            <a appButton variant="neutral" size="sm" class="min-h-11! lg:min-w-11 lg:px-0!" [href]="searchUrl()" target="_blank" rel="noopener noreferrer" [attr.title]="'admin.candidates.youtube.searchOnYoutube' | translate" data-testid="candidate-youtube-search"><svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></svg><span class="lg:sr-only">{{ 'admin.candidates.youtube.searchShort' | translate }}</span><span class="sr-only max-lg:hidden">{{ 'admin.candidates.youtube.searchOnYoutube' | translate }}</span></a>
          @if (presentation() !== 'missing' && presentation() !== 'none') {
            <button type="button" appButton variant="ghost" size="sm" class="self-start min-h-11!" [disabled]="working() !== null" (click)="remove()" data-testid="candidate-youtube-remove">
              {{ (working() === 'remove' ? 'admin.candidates.youtube.working' : 'admin.candidates.youtube.remove') | translate }}</button>
          }
          </div>
        </div>
      </div>
        @if (flow()?.errorKey; as key) {
          <p role="alert" class="text-xs" style="color:var(--text-error)" [id]="errorId" data-testid="candidate-youtube-error">{{ key | translate }}</p>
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
  /** Un retrait demandé attend sa fin : le bouton disparaît avec la vidéo, le focus revient à « Changer la vidéo » (le bloc, lui, reste). */
  private removing = false;

  /** Ce que dit le bloc : le même état que la pastille (`clipPresentation`). */
  readonly presentation = input.required<ClipPresentation>();
  /** L'identifiant noté ; `null` : aucune vidéo retenue. */
  readonly videoId = input<string | null>(null);
  readonly artist = input<string | null>('');
  readonly title = input<string | null>('');
  /** Le détail de la vidéo notée ; `null` : pas lu, ou disparue. */
  readonly video = input<VideoDetail | null>(null);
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
  protected readonly searchUrl = computed(() => youtubeSearchUrl(this.artist() ?? '', this.title() ?? ''));

  constructor() {
    // Un retrait peut faire disparaître le bloc entier (morceau pas encore lu, sans clip : plus rien de YouTube) : le focus ne reste pas dans le vide, il va au bouton de la ligne.
    const row = this.host.nativeElement.closest('[data-testid="candidate"]');
    inject(DestroyRef).onDestroy(() => {
      if (!this.removing) return;
      const toggles = Array.from(row?.querySelectorAll<HTMLElement>('[data-testid="candidate-indicators"], [data-testid="candidate-youtube-row"]') ?? []);
      toggles.find(t => t.offsetParent !== null)?.focus();
    });
    // Un enregistrement demandé qui s'achève sans rien laisser (la page a effacé l'étape : ni erreur ni aperçu) referme le champ.
    effect(() => {
      const flow = this.flow();
      if (this.removing && flow?.working !== 'remove') {
        this.removing = false;
        untracked(() => this.focusAfterRender('candidate-youtube-change'));
      }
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

  protected remove(): void {
    this.removing = true;
    this.removeRequested.emit();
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
