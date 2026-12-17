import { ChangeDetectionStrategy, Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { CountChipComponent } from '../../count-chip/count-chip.component';
import {
  HotSetting, HotSettingValue, SettingDraft, draftOf, groupHotSettings, isModified, matchesQuery, parseDraft, sameValue,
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
 * La grille des réglages modifiables : une rubrique repliable par groupe, une ligne par réglage (nom, champ adapté à son genre : petit champ
 * pour un nombre, bouton à bascule pour un booléen, une rangée de petits champs pour une liste), l'aide en infobulle sur le nom, puis sur une
 * ligne à part les actions de la ligne (« Défaut », « Enregistrer », le message). Une recherche et le filtre « Modifiés » (valeur différente du
 * défaut) trient la grille. Le composant n'appelle rien (il émet `changeRequested`) : la page confirme puis enregistre, et le serveur recontrôle
 * tout avant d'écrire ; l'envoi n'a lieu que pour une valeur que l'API accepterait et différente de celle en vigueur.
 */
@Component({
  selector: 'app-hot-settings-list',
  imports: [TranslatePipe, ButtonComponent, CountChipComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section data-testid="hot-settings" class="flex flex-col gap-4">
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
        </div>

        <div class="grid gap-x-10 gap-y-5 lg:grid-cols-2">
          @for (group of visibleGroups(); track group.id) {
            <div [attr.data-group]="group.id" [class]="group.id === wideGroup ? 'lg:col-span-2' : ''">
              <button type="button" class="flex items-center gap-1.5 w-full min-h-11 text-left text-xs font-semibold cursor-pointer" style="color:var(--text-muted)"
                data-testid="group-toggle" [attr.aria-expanded]="!isClosed(group.id)" (click)="toggle(group.id)">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"
                  [style.transform]="isClosed(group.id) ? 'rotate(-90deg)' : null" style="transition:transform .15s"><path d="m6 9 6 6 6-6" /></svg>
                <span>{{ 'admin.settings.group.' + group.id | translate }}</span>
                <span class="font-normal" style="color:var(--text-faint)">· {{ group.settings.length }}</span>
              </button>
              @if (!isClosed(group.id)) {
                @for (setting of group.settings; track setting.key) {
                  <div class="py-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 min-h-14" style="border-top:1px solid var(--border-subtle)"
                    data-testid="hot-setting" [attr.data-setting]="setting.key">
                    <div class="order-1 flex-1 basis-0 min-w-0 flex items-center gap-x-1">
                      <label [attr.for]="setting.isList ? null : 'setting-' + setting.key" class="min-w-0 text-sm flex flex-wrap items-center gap-x-2" style="color:var(--text-hi)">
                        <span>{{ setting.labelKey | translate }}</span>
                        @if (modified(setting)) {
                          <span class="text-[0.6875rem] px-1.5 rounded-lg" style="color:var(--text-faint);border:1px solid var(--border-subtle)" data-testid="setting-default-badge">
                            {{ 'admin.settings.defaultBadge' | translate: { value: defaultText(setting) } }}
                          </span>
                        }
                      </label>
                      <button type="button" class="shrink-0 inline-flex items-center justify-center size-11 -my-2 cursor-pointer" data-testid="setting-help-toggle"
                        [attr.aria-expanded]="helpShown(setting.key)" [attr.aria-controls]="'help-' + setting.key" [attr.aria-label]="'admin.settings.helpToggle' | translate: { label: setting.labelKey | translate }"
                        [style.color]="helpShown(setting.key) ? 'var(--text-hi)' : 'var(--text-faint)'" (click)="toggleHelp(setting.key)">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="9.5" /><path d="M12 11v5.5" /><path d="M12 7.6h.01" />
                        </svg>
                      </button>
                    </div>
                    <div class="order-2 flex items-center gap-2" [class]="setting.isList ? 'basis-full lg:basis-auto lg:flex-none justify-start lg:justify-end' : 'flex-none justify-end'">
                      @if (setting.kind === 'boolean') {
                        <button type="button" appButton size="sm" class="min-h-11!" [variant]="draft(setting) === true ? 'accent' : 'neutral'" role="switch"
                          [attr.aria-checked]="draft(setting) === true" [id]="'setting-' + setting.key" data-testid="setting-switch"
                          (click)="setDraft(setting, draft(setting) !== true)">
                          {{ (draft(setting) === true ? 'admin.settings.on' : 'admin.settings.off') | translate }}
                        </button>
                      } @else if (setting.isList) {
                        <div class="flex flex-wrap justify-end gap-1.5" data-testid="setting-list">
                          @for (item of listDraft(setting); track $index) {
                            <input type="number" inputmode="decimal" [attr.step]="step(setting)" [attr.min]="setting.min" [attr.max]="setting.max"
                              [attr.aria-label]="(setting.labelKey | translate) + ' ' + ($index + 1)" [value]="item" data-testid="setting-input"
                              (input)="setListItem(setting, $index, $any($event.target).value)"
                              [style.border-color]="dirty(setting) && !invalid(setting) ? 'var(--color-accent-3)' : null"
                              class="app-input w-16 min-h-11 text-sm text-right px-2" />
                          }
                        </div>
                      } @else {
                        <input type="number" [attr.inputmode]="setting.kind === 'integer' ? 'numeric' : 'decimal'" [attr.step]="step(setting)" [attr.min]="setting.min" [attr.max]="setting.max"
                          [id]="'setting-' + setting.key" [value]="textDraft(setting)" data-testid="setting-input" (input)="setDraft(setting, $any($event.target).value)"
                          [style.border-color]="dirty(setting) && !invalid(setting) ? 'var(--color-accent-3)' : null"
                          class="app-input w-24 min-h-11 text-sm text-right" />
                      }
                    </div>
                    <p [id]="'help-' + setting.key" class="order-3 basis-full m-0 text-xs" style="color:var(--text-muted)" data-testid="setting-help"
                      [hidden]="!helpShown(setting.key)">{{ setting.helpKey | translate }}</p>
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
                      @if (!sameAsDefault(setting)) {
                        <button type="button" appButton variant="ghost" size="sm" class="min-h-11!" data-testid="setting-reset" (click)="resetToDefault(setting)">
                          {{ 'admin.settings.resetDefault' | translate }}
                        </button>
                      }
                      @if (dirty(setting)) {
                        <button type="button" appButton variant="neutral" size="sm" class="min-h-11!" data-testid="setting-save" [disabled]="!canSave(setting) || saving() !== null"
                          (click)="request(setting)">{{ 'admin.settings.save' | translate }}</button>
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
  `,
})
export class HotSettingsListComponent {
  /** `null` tant que la liste n'est pas lue. */
  readonly settings = input<readonly HotSetting[] | null>(null);
  readonly loadFailed = input(false);
  /** La clé en cours d'enregistrement ; les boutons attendent. */
  readonly saving = input<string | null>(null);
  readonly feedback = input<HotSettingFeedback | null>(null);
  readonly changeRequested = output<HotSettingChange>();
  readonly retry = output();

  private readonly translate = inject(TranslateService);

  /** La rubrique des indices tient sur toute la largeur : sa liste de seuils a besoin de la place. */
  protected readonly wideGroup = 'hints';

  protected readonly query = signal('');
  protected readonly onlyModified = signal(false);
  private readonly closed = signal<ReadonlySet<string>>(new Set());
  /** Ce que l'admin a tapé, par clé ; une clé absente montre la valeur en vigueur. */
  private readonly drafts = signal<Readonly<Record<string, SettingDraft>>>({});

  protected readonly modifiedCount = computed(() => (this.settings() ?? []).filter(isModified).length);

  /** Les rubriques et réglages qui passent la recherche et le filtre ; une recherche rouvre les rubriques repliées qui ont un résultat. */
  protected readonly visibleGroups = computed(() => {
    const query = this.query();
    const onlyModified = this.onlyModified();
    const kept = (this.settings() ?? []).filter(setting =>
      (!onlyModified || isModified(setting)) && matchesQuery(query, this.translate.instant(setting.labelKey), setting.key));
    return groupHotSettings(kept);
  });

  /** Les réglages dont l'aide est dépliée (un bouton « i » par ligne : l'infobulle n'existe pas au toucher). */
  private readonly helpOpen = signal<ReadonlySet<string>>(new Set());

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

  protected isClosed(id: string): boolean {
    return this.query().trim() === '' && this.closed().has(id);
  }

  protected toggle(id: string): void {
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

  /** Le défaut écrit pour la pastille : un nombre, une liste, ou « activé » / « désactivé ». */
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
