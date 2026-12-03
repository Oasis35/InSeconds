import { Component, signal } from '@angular/core';
import { FAKE_GAME_SETTINGS } from '../../../data-access/testing/fake-game-settings-api';
import { renderHost } from '../../testing/host';
import { GameSettingChange, GameSettingFeedback, GameSettingsComponent } from './game-settings.component';

@Component({
  imports: [GameSettingsComponent],
  template: `<app-game-settings [settings]="settings()" [loadFailed]="failed()" [saving]="saving()" [feedback]="feedback()"
    (changeRequested)="changes.push($event)" (retry)="retries = retries + 1" />`,
})
class Host {
  readonly settings = signal(FAKE_GAME_SETTINGS);
  readonly failed = signal(false);
  readonly saving = signal<string | null>(null);
  readonly feedback = signal<GameSettingFeedback | null>(null);
  readonly changes: GameSettingChange[] = [];
  retries = 0;
}

describe('GameSettingsComponent', () => {
  function row(element: HTMLElement, name: string) {
    return element.querySelector<HTMLElement>(`[data-testid="game-setting"][data-setting="${name}"]`)!;
  }

  function type(fixture: { detectChanges(): void }, input: HTMLInputElement, text: string) {
    input.value = text;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('une ligne par réglage, avec valeur actuelle, défaut et bornes', () => {
    const { element } = renderHost(Host);

    expect(element.querySelectorAll('[data-testid="game-setting"]')).toHaveLength(5);
    const text = row(element, 'RetryScorePercent').textContent!;
    expect(text).toContain('admin.system.settings.current');
    expect(text).toContain('admin.system.settings.default');
    expect(text).toContain('admin.system.settings.range');
  });

  it('« Enregistrer » est grisé tant que la valeur n\'a pas changé', () => {
    const { element } = renderHost(Host);

    expect(row(element, 'RetryScorePercent').querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.disabled).toBe(true);
  });

  it('une valeur dans les bornes émet la demande de changement', () => {
    const { fixture, element, host } = renderHost(Host);
    const line = row(element, 'RetryScorePercent');

    type(fixture, line.querySelector('input')!, '40');
    line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.click();

    expect(host.changes).toHaveLength(1);
    expect(host.changes[0].value).toBe(40);
    expect(host.changes[0].setting.key).toBe('Daily:RetryScorePercent');
  });

  it('une valeur hors bornes ou vide n\'est jamais émise : bouton grisé et message', () => {
    const { fixture, element, host } = renderHost(Host);
    const line = row(element, 'RetryScorePercent');
    const save = line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!;

    for (const bad of ['101', '-1', '', '12.5']) {
      type(fixture, line.querySelector('input')!, bad);
      expect(save.disabled).toBe(true);
      expect(line.querySelector('[role="alert"]')).not.toBeNull();
    }
    save.click();
    expect(host.changes).toHaveLength(0);
  });

  it('zéro est permis quand le réglage l\'accepte', () => {
    const { fixture, element, host } = renderHost(Host);
    const line = row(element, 'RetryScorePercent');

    type(fixture, line.querySelector('input')!, '0');
    line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.click();

    expect(host.changes[0].value).toBe(0);
  });

  it('pendant un enregistrement, aucun bouton n\'est actif', () => {
    const { fixture, element, host } = renderHost(Host);
    type(fixture, row(element, 'StreakFreezeMax').querySelector('input')!, '3');
    host.saving.set('Daily:StreakFreezeMax');
    fixture.detectChanges();

    expect(row(element, 'StreakFreezeMax').querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.disabled).toBe(true);
  });

  it('le retour d\'un enregistrement s\'affiche sur sa ligne seulement : accepté, ou refusé avec son message', () => {
    const { fixture, element, host } = renderHost(Host);

    host.feedback.set({ key: 'Daily:RetryScorePercent', messageKey: null });
    fixture.detectChanges();
    expect(row(element, 'RetryScorePercent').querySelector('[data-testid="setting-saved"]')).not.toBeNull();
    expect(row(element, 'StreakFreezeMax').querySelector('[data-testid="setting-saved"]')).toBeNull();

    host.feedback.set({ key: 'Daily:RetryScorePercent', messageKey: 'errors.admin.setting_invalid' });
    fixture.detectChanges();
    expect(row(element, 'RetryScorePercent').querySelector('[data-testid="setting-error"]')!.textContent).toContain('errors.admin.setting_invalid');
  });

  it('une lecture en échec le dit avec « Réessayer »', () => {
    const { fixture, element, host } = renderHost(Host);
    host.failed.set(true);
    fixture.detectChanges();

    expect(element.querySelector('[data-testid="game-settings-error"]')).not.toBeNull();
    element.querySelector<HTMLButtonElement>('[data-testid="game-settings-error"] button')!.click();
    expect(host.retries).toBe(1);
  });
});
