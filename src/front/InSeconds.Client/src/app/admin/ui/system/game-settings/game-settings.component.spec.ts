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

  it('une ligne par réglage, rangée par bloc, sans valeur actuelle, défaut ni bornes écrits', () => {
    const { element } = renderHost(Host);

    expect(element.querySelectorAll('[data-testid="game-setting"]')).toHaveLength(5);
    expect(element.querySelectorAll('[data-group]')).toHaveLength(2);
    expect(row(element, 'RetryScorePercent').closest('[data-group]')!.getAttribute('data-group')).toBe('score');
    const text = row(element, 'RetryScorePercent').textContent!;
    expect(text).not.toContain('admin.system.settings.current');
    expect(text).not.toContain('admin.system.settings.default');
    expect(text).not.toContain('admin.system.settings.range');
    expect(row(element, 'RetryScorePercent').querySelector('label')!.getAttribute('title')).toBe('admin.system.settings.help.RetryScorePercent');
  });

  it('les seuils d\'indice tiennent sur une rangée, chacun avec son propre « Enregistrer »', () => {
    const { fixture, element, host } = renderHost(Host);
    const hint = (name: string, value: number) => ({ key: `Daily:${name}`, value, default: value, min: 1, max: 99 });
    host.settings.set([
      ...FAKE_GAME_SETTINGS,
      { key: 'Daily:HintsPerChallenge', value: 2, default: 2, min: 0, max: 5 },
      hint('HintLevel1Seconds', 1), hint('HintLevel2Seconds', 3), hint('HintLevel3Seconds', 5), hint('HintLevel4Seconds', 10),
    ]);
    fixture.detectChanges();

    const thresholds = element.querySelector('[data-testid="setting-thresholds"]')!;
    expect(thresholds.querySelectorAll('[data-testid="game-setting"]')).toHaveLength(4);
    expect(row(element, 'HintsPerChallenge').closest('[data-testid="setting-thresholds"]')).toBeNull();
    expect(row(element, 'HintLevel2Seconds').querySelector('label')!.textContent).toContain('admin.system.settings.short.HintLevel2Seconds');

    type(fixture, row(element, 'HintLevel2Seconds').querySelector('input')!, '4');
    expect(row(element, 'HintLevel2Seconds').querySelector('[data-testid="setting-save"]')).not.toBeNull();
    expect(row(element, 'HintLevel3Seconds').querySelector('[data-testid="setting-save"]')).toBeNull();
    row(element, 'HintLevel2Seconds').querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.click();
    expect(host.changes.map(c => [c.setting.key, c.value])).toEqual([['Daily:HintLevel2Seconds', 4]]);
  });

  it('« Enregistrer » n\'apparaît que sur un champ modifié', () => {
    const { fixture, element } = renderHost(Host);
    const line = row(element, 'RetryScorePercent');

    expect(line.querySelector('[data-testid="setting-save"]')).toBeNull();
    type(fixture, line.querySelector('input')!, '40');
    expect(line.querySelector('[data-testid="setting-save"]')).not.toBeNull();
    type(fixture, line.querySelector('input')!, '70');
    expect(line.querySelector('[data-testid="setting-save"]')).toBeNull();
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

    for (const bad of ['101', '-1', '', '12.5']) {
      type(fixture, line.querySelector('input')!, bad);
      const save = line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!;
      expect(save.disabled).toBe(true);
      expect(line.querySelector('[role="alert"]')).not.toBeNull();
    }
    line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.click();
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
