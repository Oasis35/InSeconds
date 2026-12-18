import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { errorMessageKey } from '../../../core/errors/error-messages';
import { WIDE_SCREEN } from '../../../core/layout/wide-screen';
import { ModalService } from '../../../ui/modal/modal.service';
import { HotSettingsStore } from '../../data-access/hot-settings.store';
import { HotSettingValue, numbersText, warningKeyOf } from '../../domain/hot-settings';
import { HotSettingChange, HotSettingFeedback, HotSettingsListComponent } from '../../ui/settings/hot-settings-list/hot-settings-list.component';

/**
 * Réglages (`/admin/reglages`, domaine Pilotage) : tout ce que les modules annoncent comme modifiable à chaud, rangé par rubrique. La page
 * lit la liste à son ouverture (`HotSettingsStore`, fourni par la page), confirme chaque changement (un réglage change le jeu pour tout le monde),
 * l'enregistre, puis dit ce qui s'est passé ; le serveur recontrôle le genre, les bornes et la cohérence avant d'écrire.
 */
@Component({
  selector: 'app-settings-page',
  imports: [TranslatePipe, HotSettingsListComponent],
  providers: [HotSettingsStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block w-full min-w-0' },
  template: `
    <div class="w-full max-w-[100rem] mx-auto px-4 lg:px-0 py-2 min-w-0" data-testid="settings-page">
      <h1 class="sr-only">{{ 'admin.nav.settings' | translate }}</h1>
      <app-hot-settings-list [settings]="settings.settings()" [loadFailed]="settings.loadFailed()" [saving]="settings.saving()" [feedback]="feedback()" [wide]="wide()"
        (changeRequested)="change($event)" (retry)="settings.load()" />
    </div>
  `,
})
export class SettingsPage {
  protected readonly settings = inject(HotSettingsStore);
  protected readonly wide = inject(WIDE_SCREEN);
  private readonly modal = inject(ModalService);
  private readonly translate = inject(TranslateService);
  /** Le dernier enregistrement d'un réglage : accepté ou refusé (clé du message). */
  protected readonly feedback = signal<HotSettingFeedback | null>(null);

  constructor() {
    effect(() => {
      untracked(() => void this.settings.load());
    });
  }

  /** Confirme, enregistre, puis dit ce qui s'est passé ; le serveur recontrôle les bornes et la cohérence. */
  protected async change({ setting, value }: HotSettingChange): Promise<void> {
    const warningKey = warningKeyOf(setting.key);
    const confirmed = await this.modal.confirm({
      title: this.translate.instant('admin.settings.confirmTitle'),
      body: this.translate.instant('admin.settings.confirmBody', {
        label: this.translate.instant(setting.labelKey), from: this.valueText(setting.value), to: this.valueText(value),
      }) + (warningKey === null ? '' : `\n\n${this.translate.instant(warningKey)}`),
      confirmLabel: this.translate.instant('admin.settings.confirmYes'),
      cancelLabel: this.translate.instant('admin.settings.confirmNo'),
    });
    if (!confirmed) return;
    this.feedback.set(null);
    const error = await this.settings.save(setting.key, value);
    this.feedback.set({ key: setting.key, messageKey: error ? errorMessageKey(error.code) : null });
  }

  private valueText(value: HotSettingValue): string {
    if (typeof value !== 'boolean') return numbersText(value);
    return this.translate.instant(value ? 'admin.settings.on' : 'admin.settings.off');
  }
}
