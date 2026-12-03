import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ButtonComponent } from '../../../../ui/button/button.component';
import { GameSetting, isValidSettingValue, settingName } from '../../../domain/game-settings';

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
 * Les réglages du jeu modifiables (carte de la page Système) : pour chacun son nom, une phrase d'aide, la valeur en vigueur, le défaut et
 * les bornes, puis un champ et « Enregistrer ». Le bouton n'envoie qu'une valeur entière dans les bornes et différente de l'actuelle ; le
 * composant n'appelle rien (il émet `changeRequested`), la page confirme puis enregistre, et le serveur recontrôle tout avant d'écrire.
 */
@Component({
  selector: 'app-game-settings',
  imports: [TranslatePipe, ButtonComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section data-testid="game-settings" class="flex flex-col gap-1">
      <h2 class="text-xs font-semibold" style="color:var(--text-faint)">{{ 'admin.system.settings.title' | translate }}</h2>
      @if (loadFailed()) {
        <p class="text-xs flex items-center gap-3" style="color:var(--text-error)" data-testid="game-settings-error">
          {{ 'admin.system.settings.loadError' | translate }}
          <button type="button" appButton variant="secondary" size="sm" (click)="retry.emit()">{{ 'common.retry' | translate }}</button>
        </p>
      } @else {
        <ul class="flex flex-col lg:grid lg:grid-cols-2 lg:gap-x-8">
          @for (setting of settings() ?? []; track setting.key) {
            @let name = nameOf(setting.key);
            <li class="py-3 flex flex-col gap-2" style="border-top:1px solid var(--border-subtle)" data-testid="game-setting" [attr.data-setting]="name">
              <div class="flex flex-col gap-0.5">
                <label [for]="'setting-' + name" class="text-sm font-semibold" style="color:var(--text-hi)">{{ 'admin.system.settings.label.' + name | translate }}</label>
                <p class="text-xs" style="color:var(--text-light)">{{ 'admin.system.settings.help.' + name | translate }}</p>
                <p class="text-xs" style="color:var(--text-muted)">
                  <span data-testid="setting-current">{{ 'admin.system.settings.current' | translate: { value: setting.value } }}</span>
                  · {{ 'admin.system.settings.default' | translate: { value: setting.default } }}
                  · {{ 'admin.system.settings.range' | translate: { min: setting.min, max: setting.max } }}
                </p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <input [id]="'setting-' + name" type="number" inputmode="numeric" [min]="setting.min" [max]="setting.max" step="1"
                  [value]="draftOf(setting)" (input)="setDraft(setting, $any($event.target).value)" data-testid="setting-input"
                  class="w-24 min-h-11 text-sm rounded-lg px-3 outline-none" style="background:var(--bg-inactive);color:var(--text-hi)" />
                <button type="button" appButton variant="neutral" size="sm" data-testid="setting-save" [disabled]="!canSave(setting) || saving() !== null" (click)="request(setting)">
                  {{ 'admin.system.settings.save' | translate }}
                </button>
                @if (draftInvalid(setting)) {
                  <span class="text-xs" role="alert" style="color:var(--text-error)">{{ 'admin.system.settings.invalid' | translate: { min: setting.min, max: setting.max } }}</span>
                } @else if (feedback(); as f) {
                  @if (f.key === setting.key) {
                    @if (f.messageKey; as messageKey) {
                      <span class="text-xs" role="alert" style="color:var(--text-error)" data-testid="setting-error">{{ messageKey | translate }}</span>
                    } @else {
                      <span class="text-xs" role="status" style="color:var(--color-success)" data-testid="setting-saved">{{ 'admin.system.settings.saved' | translate }}</span>
                    }
                  }
                }
              </div>
            </li>
          }
        </ul>
      }
    </section>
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

  /** Ce que l'admin a tapé, par clé ; une clé absente montre la valeur en vigueur. */
  private readonly drafts = signal<Readonly<Record<string, string>>>({});

  protected readonly nameOf = settingName;

  protected draftOf(setting: GameSetting): string {
    return this.drafts()[setting.key] ?? String(setting.value);
  }

  protected setDraft(setting: GameSetting, text: string): void {
    this.drafts.update(all => ({ ...all, [setting.key]: text }));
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
