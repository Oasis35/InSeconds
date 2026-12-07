import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { GameSetting, groupSettings, isValidSettingValue, settingName } from '../../../domain/game-settings';

/** Le dernier enregistrement d'un réglage : accepté, ou refusé avec la clé du message à afficher. */
export interface GameSettingFeedback {
  readonly key: string;
  readonly messageKey: string | null;
}

/** Ce que l'admin demande : la nouvelle valeur d'un réglage. La page confirme, puis enregistre. */
export interface GameSettingChange {
  readonly setting: GameSetting;
  readonly value: number;
}

/**
 * Les réglages du jeu modifiables (carte de la page Système), rangés en blocs : une ligne par réglage (nom, petit champ), l'aide en
 * infobulle sur le nom, et « Enregistrer » seulement à côté d'un champ modifié. Les seuils d'indice tiennent sur une rangée. Le composant
 * n'appelle rien (il émet `changeRequested`), la page confirme puis enregistre, et le serveur recontrôle tout avant d'écrire : l'envoi
 * n'a lieu que pour un entier dans les bornes et différent de la valeur en vigueur.
 */
@Component({
  selector: 'app-game-settings',
  imports: [TranslatePipe, ButtonComponent, NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section data-testid="game-settings" class="flex flex-col gap-3">
      <h2 class="text-xs font-semibold" style="color:var(--text-faint)">{{ 'admin.system.settings.title' | translate }}</h2>
      @if (loadFailed()) {
        <p class="text-xs flex items-center gap-3" style="color:var(--text-error)" data-testid="game-settings-error">
          {{ 'admin.system.settings.loadError' | translate }}
          <button type="button" appButton variant="secondary" size="sm" (click)="retry.emit()">{{ 'common.retry' | translate }}</button>
        </p>
      } @else {
        <div class="grid gap-x-10 gap-y-5 lg:grid-cols-2">
          @for (group of groups(); track group.id) {
            <div [class]="group.thresholds.length > 0 ? 'lg:col-span-2' : ''" [attr.data-group]="group.id">
              <h3 class="text-xs pb-1" style="color:var(--text-muted)">{{ 'admin.system.settings.group.' + group.id | translate }}</h3>
              @for (setting of group.settings; track setting.key) {
                @let name = nameOf(setting.key);
                <div class="py-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 min-h-14" style="border-top:1px solid var(--border-subtle)" data-testid="game-setting" [attr.data-setting]="name">
                  <label [for]="'setting-' + name" class="text-sm cursor-help" style="color:var(--text-hi)" [attr.title]="'admin.system.settings.help.' + name | translate">{{ 'admin.system.settings.label.' + name | translate }}</label>
                  <ng-container *ngTemplateOutlet="field; context: { $implicit: setting, name: name }" />
                </div>
              }
              @if (group.thresholds.length > 0) {
                <div class="grid grid-cols-2 sm:grid-cols-4 items-start gap-x-3 gap-y-2 py-2" style="border-top:1px solid var(--border-subtle)" data-testid="setting-thresholds">
                  @for (setting of group.thresholds; track setting.key) {
                    @let name = nameOf(setting.key);
                    <div class="flex flex-col gap-1" data-testid="game-setting" [attr.data-setting]="name">
                      <label [for]="'setting-' + name" class="text-xs cursor-help" style="color:var(--text-light)" [attr.title]="'admin.system.settings.help.' + name | translate">{{ 'admin.system.settings.short.' + name | translate }}</label>
                      <ng-container *ngTemplateOutlet="field; context: { $implicit: setting, name: name }" />
                    </div>
                  }
                </div>
              }
            </div>
          }
        </div>
      }
    </section>

    <ng-template #field let-setting let-name="name">
      <div class="flex flex-wrap items-center justify-end gap-2">
        @if (draftInvalid(setting)) {
          <span class="text-xs" role="alert" style="color:var(--text-error)">{{ 'admin.system.settings.invalid' | translate: { min: setting.min, max: setting.max } }}</span>
        } @else if (feedback(); as f) {
          @if (f.key === setting.key) {
            @if (f.messageKey; as messageKey) {
              <span class="text-xs" role="alert" style="color:var(--text-error)" data-testid="setting-error">{{ messageKey | translate }}</span>
            } @else if (!dirty(setting)) {
              <span class="text-xs" role="status" style="color:var(--color-success)" data-testid="setting-saved">{{ 'admin.system.settings.saved' | translate }}</span>
            }
          }
        }
        <input [id]="'setting-' + name" type="number" inputmode="numeric" [min]="setting.min" [max]="setting.max" step="1"
          [value]="draftOf(setting)" (input)="setDraft(setting, $any($event.target).value)" data-testid="setting-input"
          [style.border-color]="dirty(setting) && !draftInvalid(setting) ? 'var(--color-accent-3)' : null"
          class="app-input w-20 min-h-11 text-sm" />
        @if (dirty(setting)) {
          <button type="button" appButton variant="neutral" size="sm" class="min-h-11" data-testid="setting-save" [disabled]="!canSave(setting) || saving() !== null" (click)="request(setting)">
            {{ 'admin.system.settings.save' | translate }}
          </button>
        }
      </div>
    </ng-template>
  `,
})
export class GameSettingsComponent {
  /** `null` tant que la liste n'est pas lue. */
  readonly settings = input<readonly GameSetting[] | null>(null);
  readonly loadFailed = input(false);
  /** La clé en cours d'enregistrement ; les boutons attendent. */
  readonly saving = input<string | null>(null);
  readonly feedback = input<GameSettingFeedback | null>(null);
  readonly changeRequested = output<GameSettingChange>();
  readonly retry = output();

  protected readonly groups = computed(() => groupSettings(this.settings() ?? []));

  /** Ce que l'admin a tapé, par clé ; une clé absente montre la valeur en vigueur. */
  private readonly drafts = signal<Readonly<Record<string, string>>>({});

  protected readonly nameOf = settingName;

  protected draftOf(setting: GameSetting): string {
    return this.drafts()[setting.key] ?? String(setting.value);
  }

  protected setDraft(setting: GameSetting, text: string): void {
    this.drafts.update(all => ({ ...all, [setting.key]: text }));
  }

  /** Le champ ne dit plus la valeur en vigueur : « Enregistrer » apparaît. */
  protected dirty(setting: GameSetting): boolean {
    const text = this.drafts()[setting.key];
    return text !== undefined && text !== String(setting.value);
  }

  private readonly valueOf = computed(() => {
    const drafts = this.drafts();
    return (setting: GameSetting): number | null => {
      const text = drafts[setting.key];
      if (text === undefined) return setting.value;
      return text.trim() === '' ? null : Number(text);
    };
  });

  protected draftInvalid(setting: GameSetting): boolean {
    return !isValidSettingValue(setting, this.valueOf()(setting));
  }

  protected canSave(setting: GameSetting): boolean {
    const value = this.valueOf()(setting);
    return isValidSettingValue(setting, value) && value !== setting.value;
  }

  protected request(setting: GameSetting): void {
    const value = this.valueOf()(setting);
    if (this.canSave(setting) && isValidSettingValue(setting, value)) this.changeRequested.emit({ setting, value });
  }
}
