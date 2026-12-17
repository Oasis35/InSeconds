import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { CountChipComponent } from '../../count-chip/count-chip.component';
import {
  HotSetting, HotSettingGroup, HotSettingValue, SettingDraft, draftOf, groupByDomain, groupHotSettings, isModified, matchesQuery, parseDraft, sameValue,
} from '../../../domain/hot-settings';

/** Le dernier enregistrement d'un réglage : accepté, ou refusé avec la clé du message à afficher. */
export interface HotSettingFeedback {
  readonly key: string;
  readonly messageKey: string | null;
}

/** Ce que l'admin demande : la nouvelle valeur d'un réglage. La page confirme, puis enregistre. */
export interface HotSettingChange {
  readonly setting: HotSetting;
  readonly value: HotSettingValue;
}

function sameDraft(a: SettingDraft, b: SettingDraft): boolean {
  if (typeof a === 'object' && typeof b === 'object') return a.length === b.length && a.every((text, i) => text === b[i]);
  return a === b;
}

/**
 * Les réglages modifiables, rangés en domaines (un onglet chacun) puis en rubriques (une carte chacune). Sur PC les cartes se répartissent en
 * colonnes sur toute la largeur, ouvertes ; sur téléphone elles sont repliées, une seule ouverte à la fois. Une ligne par réglage : le nom avec
 * son « i » d'aide, un point ambre quand la valeur n'est plus le défaut et une icône « défaut » qui le remet, puis le champ adapté à son genre
 * (petit champ pour un nombre, bouton à bascule pour un booléen, une rangée de petits champs pour une liste). « Enregistrer » est sur la ligne
 * (PC) ou sur une ligne dessous pendant l'édition (téléphone). Une recherche et le filtre « Modifiés » parcourent tous les domaines. Le composant
 * n'appelle rien (il émet `changeRequested`) : la page confirme puis enregistre, et le serveur recontrôle tout avant d'écrire ; l'envoi n'a lieu
 * que pour une valeur que l'API accepterait et différente de celle en vigueur.
 */
@Component({
  selector: 'app-hot-settings-list',
  imports: [TranslatePipe, ButtonComponent, CountChipComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section data-testid="hot-settings" class="flex flex-col gap-3">
      @if (loadFailed()) {
        <p class="text-xs flex items-center gap-3" style="color:var(--text-error)" data-testid="hot-settings-error">
          {{ 'admin.settings.loadError' | translate }}
          <button type="button" appButton variant="secondary" size="sm" (click)="retry.emit()">{{ 'common.retry' | translate }}</button>
        </p>
      } @else if (settings() === null) {
        <output class="text-xs block" style="color:var(--text-muted)">{{ 'admin.settings.loading' | translate }}</output>
      } @else {
        <div class="flex flex-wrap items-center gap-2">
          <input type="search" class="app-input min-h-11 lg:min-h-9 flex-1 basis-48 max-w-72 text-sm" data-testid="settings-search" autocomplete="off"
            [attr.placeholder]="'admin.settings.search' | translate" [attr.aria-label]="'admin.settings.search' | translate"
            [value]="query()" (input)="query.set($any($event.target).value)" />
          <button type="button" appCountChip data-testid="settings-filter-all" [active]="!onlyModified()" (click)="onlyModified.set(false)">
            {{ 'admin.settings.filterAll' | translate }} · {{ settings()!.length }}
          </button>
          <button type="button" appCountChip data-testid="settings-filter-modified" [active]="onlyModified()" (click)="onlyModified.set(true)">
            {{ 'admin.settings.filterModified' | translate }} · {{ modifiedCount() }}
          </button>
          <nav class="basis-full lg:basis-auto lg:ml-auto flex flex-wrap gap-1.5" [attr.aria-label]="'admin.settings.domainsLabel' | translate" data-testid="settings-domains">
            @for (domain of domains(); track domain.id) {
              <button type="button" appCountChip class="whitespace-nowrap inline-flex items-center gap-1.5" [attr.data-testid]="'domain-' + domain.id"
                [active]="!showAll() && domain.id === selectedDomain()" (click)="pickDomain(domain.id)">
                {{ 'admin.settings.domain.' + domain.id | translate }}
                @if (domainModified(domain.id)) {
                  <span class="size-1.5 rounded-full shrink-0" style="background:var(--color-accent-3)" data-testid="domain-modified"></span>
                  <span class="sr-only">{{ 'admin.settings.modifiedDot' | translate }}</span>
                }
              </button>
            }
          </nav>
        </div>

        <div class="columns-1 lg:columns-2 2xl:columns-3 gap-x-4">
          @for (group of visibleGroups(); track group.id) {
            <div [attr.data-group]="group.id" class="break-inside-avoid mb-4 rounded-(--radius-card) px-3 sm:px-4"
              style="background:var(--bg-surface);border:1px solid var(--border-medium)">
              <button type="button" class="flex items-center gap-1.5 w-full min-h-12 text-left text-sm font-medium cursor-pointer" style="color:var(--text-hi)"
                data-testid="group-toggle" [attr.aria-expanded]="!isClosed(group.id)" (click)="toggle(group.id)">
                <span>{{ 'admin.settings.group.' + group.id | translate }}</span>
                <span class="font-normal text-xs" style="color:var(--text-faint)">· {{ group.settings.length }}</span>
                <span class="ml-auto flex items-center gap-2">
                  @if (groupModified(group)) {
                    <span class="size-1.5 rounded-full" style="background:var(--color-accent-3)" data-testid="group-modified"></span>
                    <span class="sr-only">{{ 'admin.settings.modifiedDot' | translate }}</span>
                  }
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                    [style.transform]="isClosed(group.id) ? 'rotate(-90deg)' : null" style="transition:transform .15s"><path d="m6 9 6 6 6-6" /></svg>
                </span>
              </button>
              @if (!isClosed(group.id)) {
                @for (setting of group.settings; track setting.key) {
                  <div class="py-1 flex flex-wrap items-center gap-x-2 min-h-13 lg:min-h-12" style="border-top:1px solid var(--border-subtle)"
                    data-testid="hot-setting" [attr.data-setting]="setting.key">
                    <div class="order-1 flex-1 basis-0 min-w-0 flex items-center gap-x-1">
                      @if (modified(setting)) {
                        <span class="shrink-0 size-1.5 rounded-full mr-1" style="background:var(--color-accent-3)" data-testid="setting-modified-dot"
                          role="img" [attr.aria-label]="'admin.settings.modifiedDot' | translate"></span>
                      }
                      <label [attr.for]="setting.isList ? null : 'setting-' + setting.key" class="min-w-0 text-sm" style="color:var(--text-hi)">{{ setting.labelKey | translate }}</label>
                      <button type="button" class="shrink-0 inline-flex items-center justify-center size-11 -my-2 cursor-pointer" data-testid="setting-help-toggle"
                        [attr.aria-expanded]="helpShown(setting.key)" [attr.aria-controls]="'help-' + setting.key" [attr.aria-label]="'admin.settings.helpToggle' | translate: { label: setting.labelKey | translate }"
                        [style.color]="helpShown(setting.key) ? 'var(--text-hi)' : 'var(--text-faint)'" (click)="toggleHelp(setting.key)">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="9.5" /><path d="M12 11v5.5" /><path d="M12 7.6h.01" />
                        </svg>
                      </button>
                    </div>
                    <div class="order-2 flex items-center gap-1" [class]="setting.isList ? 'basis-full lg:basis-auto lg:flex-none justify-end' : 'flex-none justify-end'">
                      @if (!sameAsDefault(setting)) {
                        <button type="button" class="shrink-0 inline-flex items-center justify-center size-11 cursor-pointer" data-testid="setting-reset"
                          style="color:var(--text-light)" [attr.title]="'admin.settings.resetDefaultTo' | translate: { value: defaultText(setting) }"
                          [attr.aria-label]="'admin.settings.resetDefaultTo' | translate: { value: defaultText(setting) }" (click)="resetToDefault(setting)">
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" /><path d="M3 3v5h5" />
                          </svg>
                        </button>
                      }
                      @if (wide() && dirty(setting)) {
                        <ng-container *ngTemplateOutlet="save; context: { $implicit: setting }" />
                      }
                      @if (setting.kind === 'boolean') {
                        <button type="button" appButton size="sm" class="min-h-11! w-24 shrink-0" [variant]="draft(setting) === true ? 'accent' : 'neutral'" role="switch"
                          [attr.aria-checked]="draft(setting) === true" [id]="'setting-' + setting.key" data-testid="setting-switch"
                          (click)="setDraft(setting, draft(setting) !== true)">
                          {{ (draft(setting) === true ? 'admin.settings.on' : 'admin.settings.off') | translate }}
                        </button>
                      } @else if (setting.isList) {
                        <div class="flex gap-1 lg:gap-1.5 flex-1 lg:flex-none" data-testid="setting-list">
                          @for (item of listDraft(setting); track $index) {
                            <input type="number" inputmode="decimal" [attr.step]="step(setting)" [attr.min]="setting.min" [attr.max]="setting.max"
                              [attr.aria-label]="(setting.labelKey | translate) + ' ' + ($index + 1)" [value]="item" data-testid="setting-input"
                              (input)="setListItem(setting, $index, $any($event.target).value)"
                              [style.border-color]="dirty(setting) && !invalid(setting) ? 'var(--color-accent-3)' : null"
                              class="app-input app-input-xs min-h-11 text-sm text-right" />
                          }
                        </div>
                      } @else {
                        <input type="number" [attr.inputmode]="setting.kind === 'integer' ? 'numeric' : 'decimal'" [attr.step]="step(setting)" [attr.min]="setting.min" [attr.max]="setting.max"
                          [id]="'setting-' + setting.key" [value]="textDraft(setting)" data-testid="setting-input" (input)="setDraft(setting, $any($event.target).value)"
                          [style.border-color]="dirty(setting) && !invalid(setting) ? 'var(--color-accent-3)' : null"
                          class="app-input app-input-sm min-h-11 text-sm text-right" />
                      }
                    </div>
                    <p [id]="'help-' + setting.key" class="order-3 basis-full m-0 pb-1 text-xs" style="color:var(--text-muted)" data-testid="setting-help"
                      [hidden]="!helpShown(setting.key)">
                      {{ setting.helpKey | translate }}
                      <span class="block" data-testid="setting-default-text">{{ 'admin.settings.defaultIs' | translate: { value: defaultText(setting) } }}</span>
                    </p>
                    <div class="order-4 basis-full flex flex-wrap items-center justify-end gap-2 empty:hidden">
                      @if (invalid(setting)) {
                        <span class="text-xs" role="alert" style="color:var(--text-error)" data-testid="setting-invalid">
                          {{ invalidKey(setting) | translate: { min: setting.min, max: setting.max } }}
                        </span>
                      } @else if (feedback(); as f) {
                        @if (f.key === setting.key) {
                          @if (f.messageKey; as messageKey) {
                            <span class="text-xs" role="alert" style="color:var(--text-error)" data-testid="setting-error">{{ messageKey | translate }}</span>
                          } @else if (!dirty(setting)) {
                            <output class="text-xs" style="color:var(--color-success)" data-testid="setting-saved">{{ 'admin.settings.saved' | translate }}</output>
                          }
                        }
                      }
                      @if (!wide() && dirty(setting)) {
                        <button type="button" appButton variant="ghost" size="sm" class="min-h-11!" data-testid="setting-cancel" (click)="cancel(setting)">
                          {{ 'admin.settings.cancel' | translate }}
                        </button>
                        <ng-container *ngTemplateOutlet="save; context: { $implicit: setting }" />
                      }
                    </div>
                  </div>
                }
              }
            </div>
          }
        </div>
        @if (visibleGroups().length === 0) {
          <p class="text-sm" style="color:var(--text-muted)" data-testid="settings-empty">{{ 'admin.settings.empty' | translate }}</p>
        }
      }
    </section>

    <ng-template #save let-setting>
      <button type="button" appButton variant="neutral" size="sm" class="min-h-11! shrink-0" data-testid="setting-save" [disabled]="!canSave(setting) || saving() !== null"
        (click)="request(setting)">{{ 'admin.settings.save' | translate }}</button>
    </ng-template>
  `,
})
export class HotSettingsListComponent {
  /** `null` tant que la liste n'est pas lue. */
  readonly settings = input<readonly HotSetting[] | null>(null);
  readonly loadFailed = input(false);
  /** La clé en cours d'enregistrement ; les boutons attendent. */
  readonly saving = input<string | null>(null);
  readonly feedback = input<HotSettingFeedback | null>(null);
  /** PC : cartes ouvertes en colonnes, « Enregistrer » sur la ligne. Téléphone : cartes repliées (une seule ouverte), « Enregistrer » dessous. */
  readonly wide = input(false);
  readonly changeRequested = output<HotSettingChange>();
  readonly retry = output();

  private readonly translate = inject(TranslateService);

  protected readonly query = signal('');
  protected readonly onlyModified = signal(false);
  /** Le domaine choisi ; `null` : le premier qui a des réglages. */
  private readonly domain = signal<string | null>(null);
  /** PC : les rubriques que l'admin a repliées. */
  private readonly closed = signal<ReadonlySet<string>>(new Set());
  /** Téléphone : l'unique rubrique ouverte. */
  private readonly openNarrow = signal<string | null>(null);
  /** Ce que l'admin a tapé, par clé ; une clé absente montre la valeur en vigueur. */
  private readonly drafts = signal<Readonly<Record<string, SettingDraft>>>({});

  protected readonly modifiedCount = computed(() => (this.settings() ?? []).filter(isModified).length);

  /** Les domaines qui ont au moins un réglage, avec toutes leurs rubriques (la barre des onglets). */
  protected readonly domains = computed(() => groupByDomain(groupHotSettings(this.settings() ?? [])));

  protected readonly selectedDomain = computed(() => {
    const ids = this.domains().map(d => d.id);
    const chosen = this.domain();
    return chosen !== null && ids.includes(chosen) ? chosen : (ids[0] ?? null);
  });

  /** Une recherche ou le filtre « Modifiés » parcourent tous les domaines : aucun onglet n'est alors allumé. */
  protected readonly showAll = computed(() => this.query().trim() !== '' || this.onlyModified());

  /** Les rubriques affichées : celles du domaine choisi, ou, en recherche ou en « Modifiés », celles de tous les domaines qui ont un résultat. */
  protected readonly visibleGroups = computed<readonly HotSettingGroup[]>(() => {
    const onlyModified = this.onlyModified();
    const query = this.query();
    const kept = (this.settings() ?? []).filter(setting =>
      (!onlyModified || isModified(setting)) && matchesQuery(query, this.translate.instant(setting.labelKey), setting.key));
    const domains = groupByDomain(groupHotSettings(kept));
    if (this.showAll()) return domains.flatMap(d => d.groups);
    return domains.find(d => d.id === this.selectedDomain())?.groups ?? [];
  });

  /** Les réglages dont l'aide est dépliée (un bouton « i » par ligne : l'infobulle n'existe pas au toucher). */
  private readonly helpOpen = signal<ReadonlySet<string>>(new Set());

  protected pickDomain(id: string): void {
    this.domain.set(id);
    this.onlyModified.set(false);
    this.query.set('');
  }

  protected domainModified(id: string): boolean {
    return this.domains().find(d => d.id === id)?.groups.some(g => this.groupModified(g)) ?? false;
  }

  protected groupModified(group: HotSettingGroup): boolean {
    return group.settings.some(setting => isModified(setting) || this.dirty(setting));
  }

  protected helpShown(key: string): boolean {
    return this.helpOpen().has(key);
  }

  protected toggleHelp(key: string): void {
    this.helpOpen.update(all => {
      const next = new Set(all);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  /** Une recherche, ou « Modifiés », rouvre tout ce qui a un résultat. */
  protected isClosed(id: string): boolean {
    if (this.showAll()) return false;
    if (this.wide()) return this.closed().has(id);
    // Une rubrique seule dans son domaine s'ouvre d'office : un toucher de moins.
    return this.openNarrow() !== id && this.visibleGroups().length !== 1;
  }

  protected toggle(id: string): void {
    if (!this.wide()) {
      this.openNarrow.update(open => (open === id ? null : id));
      return;
    }
    this.closed.update(all => {
      const next = new Set(all);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected draft(setting: HotSetting): SettingDraft {
    return this.drafts()[setting.key] ?? draftOf(setting.value);
  }

  protected textDraft(setting: HotSetting): string {
    const draft = this.draft(setting);
    return typeof draft === 'string' ? draft : '';
  }

  protected listDraft(setting: HotSetting): readonly string[] {
    const draft = this.draft(setting);
    return typeof draft === 'object' ? draft : [];
  }

  protected step(setting: HotSetting): string {
    return setting.kind === 'integer' ? '1' : 'any';
  }

  protected setDraft(setting: HotSetting, draft: SettingDraft): void {
    this.drafts.update(all => ({ ...all, [setting.key]: draft }));
  }

  protected setListItem(setting: HotSetting, index: number, text: string): void {
    this.setDraft(setting, this.listDraft(setting).map((item, i) => (i === index ? text : item)));
  }

  protected modified(setting: HotSetting): boolean {
    return isModified(setting);
  }

  /** Le défaut écrit pour l'icône et l'aide : un nombre, une liste, ou « activé » / « désactivé ». */
  protected defaultText(setting: HotSetting): string {
    const value = setting.default;
    if (typeof value === 'boolean') return this.translate.instant(value ? 'admin.settings.on' : 'admin.settings.off');
    return typeof value === 'number' ? String(value) : value.join(', ');
  }

  /** Le champ ne dit plus la valeur en vigueur : « Enregistrer » apparaît. */
  protected dirty(setting: HotSetting): boolean {
    const draft = this.drafts()[setting.key];
    if (draft === undefined) return false;
    // Comparer les valeurs, pas les textes : « 2.50 » enregistré revient « 2.5 » et le champ n'est plus modifié.
    const typed = parseDraft(setting, draft);
    return typed === null ? !sameDraft(draft, draftOf(setting.value)) : !sameValue(typed, setting.value);
  }

  protected sameAsDefault(setting: HotSetting): boolean {
    return sameDraft(this.draft(setting), draftOf(setting.default));
  }

  protected resetToDefault(setting: HotSetting): void {
    this.setDraft(setting, draftOf(setting.default));
  }

  /** Abandonne ce qui a été tapé : le champ redit la valeur en vigueur. */
  protected cancel(setting: HotSetting): void {
    this.drafts.update(all => {
      const next = { ...all };
      delete next[setting.key];
      return next;
    });
  }

  /** Une valeur tapée que l'API refuserait d'emblée (hors genre ou bornes) : le message le dit, « Enregistrer » reste grisé. */
  protected invalid(setting: HotSetting): boolean {
    return this.dirty(setting) && parseDraft(setting, this.draft(setting)) === null;
  }

  protected invalidKey(setting: HotSetting): string {
    if (setting.min === null || setting.max === null) return 'admin.settings.invalid';
    return setting.kind === 'integer' ? 'admin.settings.invalidInteger' : 'admin.settings.invalidNumber';
  }

  protected canSave(setting: HotSetting): boolean {
    return this.dirty(setting) && parseDraft(setting, this.draft(setting)) !== null;
  }

  protected request(setting: HotSetting): void {
    if (!this.canSave(setting)) return;
    const value = parseDraft(setting, this.draft(setting));
    if (value !== null) this.changeRequested.emit({ setting, value });
  }
}
