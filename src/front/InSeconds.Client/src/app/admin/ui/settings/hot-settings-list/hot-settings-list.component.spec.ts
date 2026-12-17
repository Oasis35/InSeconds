import { Component, signal } from '@angular/core';
import { FAKE_HOT_SETTINGS } from '../../../data-access/testing/fake-hot-settings-api';
import { renderHost } from '../../testing/host';
import { HotSettingChange, HotSettingFeedback, HotSettingsListComponent } from './hot-settings-list.component';

@Component({
  imports: [HotSettingsListComponent],
  template: `<app-hot-settings-list [settings]="settings()" [loadFailed]="failed()" [saving]="saving()" [feedback]="feedback()" [wide]="wide()"
    (changeRequested)="changes.push($event)" (retry)="retries = retries + 1" />`,
})
class Host {
  readonly settings = signal<typeof FAKE_HOT_SETTINGS | null>(FAKE_HOT_SETTINGS);
  readonly failed = signal(false);
  readonly saving = signal<string | null>(null);
  readonly feedback = signal<HotSettingFeedback | null>(null);
  readonly wide = signal(true);
  readonly changes: HotSettingChange[] = [];
  retries = 0;
}

describe('HotSettingsListComponent', () => {
  /** PC par défaut : cartes ouvertes, « Enregistrer » sur la ligne. `wide = false` : téléphone. */
  function mount(wide = true, domain: string | null = 'game') {
    const rendered = renderHost(Host);
    rendered.host.wide.set(wide);
    rendered.fixture.detectChanges();
    if (domain !== null) pick(rendered.fixture, rendered.element, domain);
    return rendered;
  }

  function pick(fixture: { detectChanges(): void }, element: HTMLElement, domain: string) {
    element.querySelector<HTMLElement>(`[data-testid="domain-${domain}"]`)!.click();
    fixture.detectChanges();
  }

  function row(element: HTMLElement, key: string) {
    return element.querySelector<HTMLElement>(`[data-testid="hot-setting"][data-setting="${key}"]`)!;
  }

  function type(fixture: { detectChanges(): void }, input: HTMLInputElement, text: string) {
    input.value = text;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('un onglet par domaine : le premier s\'ouvre, les rubriques du domaine sont rangées en cartes avec leur libellé', () => {
    const { fixture, element } = mount(true, null);

    expect([...element.querySelectorAll('[data-testid="settings-domains"] button')].map(b => b.getAttribute('data-testid'))).toEqual(['domain-catalogue', 'domain-game']);
    expect([...element.querySelectorAll('[data-group]')].map(g => g.getAttribute('data-group'))).toEqual(['contributions']);
    pick(fixture, element, 'game');
    expect(element.querySelectorAll('[data-testid="hot-setting"]')).toHaveLength(4);
    expect([...element.querySelectorAll('[data-group]')].map(g => g.getAttribute('data-group'))).toEqual(['daily', 'hints']);
    expect(row(element, 'Daily:RetryScorePercent').closest('[data-group]')!.getAttribute('data-group')).toBe('daily');
    const label = row(element, 'Daily:RetryScorePercent').querySelector('label')!;
    expect(label.textContent).toContain('settings.Daily.RetryScorePercent.label');
    expect(label.getAttribute('title')).toBeNull();
    expect(element.textContent).toContain('admin.settings.group.hints');
  });

  it('le bouton « i » déplie l\'aide sous la ligne et la replie', () => {
    const { fixture, element } = mount();
    const line = row(element, 'Daily:RetryScorePercent');
    const toggle = line.querySelector<HTMLButtonElement>('[data-testid="setting-help-toggle"]')!;
    expect(line.querySelector<HTMLElement>('[data-testid="setting-help"]')!.hidden).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    toggle.click();
    fixture.detectChanges();
    expect(line.querySelector('[data-testid="setting-help"]')!.textContent).toContain('settings.Daily.RetryScorePercent.help');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.getAttribute('aria-controls')).toBe(line.querySelector('[data-testid="setting-help"]')!.id);
    expect(row(element, 'Daily:TracksPerChallenge').querySelector<HTMLElement>('[data-testid="setting-help"]')!.hidden).toBe(true);

    toggle.click();
    fixture.detectChanges();
    expect(line.querySelector<HTMLElement>('[data-testid="setting-help"]')!.hidden).toBe(true);
  });

  it('chaque genre a son champ : nombre, interrupteur, rangée de petits champs pour une liste', () => {
    const { fixture, element } = mount();

    expect(row(element, 'Daily:RetryScorePercent').querySelector<HTMLInputElement>('input[type="number"]')!.value).toBe('70');
    const items = row(element, 'Daily:HintUnlockDurationsSeconds').querySelectorAll<HTMLInputElement>('[data-testid="setting-list"] input');
    expect([...items].map(i => i.value)).toEqual(['1', '3', '5', '10']);
    pick(fixture, element, 'catalogue');
    expect(row(element, 'Catalogue:Contributions:Enabled').querySelector('[role="switch"]')!.getAttribute('aria-checked')).toBe('false');
  });

  it('« Enregistrer » n\'apparaît qu\'à côté d\'un champ modifié, et l\'envoi porte la valeur lue', () => {
    const { fixture, element, host } = mount();
    const line = row(element, 'Daily:RetryScorePercent');
    expect(line.querySelector('[data-testid="setting-save"]')).toBeNull();

    type(fixture, line.querySelector('input')!, '40');
    line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.click();

    expect(host.changes).toHaveLength(1);
    expect(host.changes[0].value).toBe(40);
    expect(host.changes[0].setting.key).toBe('Daily:RetryScorePercent');
  });

  it('une valeur hors bornes ou non entière est dite, et rien ne part', () => {
    const { fixture, element, host } = mount();
    const line = row(element, 'Daily:RetryScorePercent');

    type(fixture, line.querySelector('input')!, '101');
    expect(line.querySelector('[data-testid="setting-invalid"]')).not.toBeNull();
    expect(line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.disabled).toBe(true);
    line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.click();
    type(fixture, line.querySelector('input')!, '4.5');
    expect(line.querySelector('[data-testid="setting-invalid"]')).not.toBeNull();

    expect(host.changes).toEqual([]);
  });

  it('un booléen bascule puis s\'enregistre', () => {
    const { fixture, element, host } = mount(true, 'catalogue');
    const line = row(element, 'Catalogue:Contributions:Enabled');

    line.querySelector<HTMLButtonElement>('[role="switch"]')!.click();
    fixture.detectChanges();
    expect(line.querySelector('[role="switch"]')!.getAttribute('aria-checked')).toBe('true');
    line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.click();

    expect(host.changes[0].value).toBe(true);
  });

  it('une liste s\'envoie en entier, élément modifié compris', () => {
    const { fixture, element, host } = mount();
    const line = row(element, 'Daily:HintUnlockDurationsSeconds');

    type(fixture, line.querySelectorAll<HTMLInputElement>('[data-testid="setting-list"] input')[3], '15.5');
    line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.click();

    expect(host.changes[0].value).toEqual([1, 3, 5, 15.5]);
  });

  it('un texte tapé qui revient normalisé du serveur n\'est plus « modifié »', () => {
    const { fixture, element, host } = mount();
    const line = row(element, 'Daily:HintUnlockDurationsSeconds');
    type(fixture, line.querySelectorAll<HTMLInputElement>('[data-testid="setting-list"] input')[3], '15.50');
    expect(line.querySelector('[data-testid="setting-save"]')).not.toBeNull();

    host.settings.set(FAKE_HOT_SETTINGS.map(s => (s.key === 'Daily:HintUnlockDurationsSeconds' ? { ...s, value: [1, 3, 5, 15.5] } : s)));
    host.feedback.set({ key: 'Daily:HintUnlockDurationsSeconds', messageKey: null });
    fixture.detectChanges();

    expect(line.querySelector('[data-testid="setting-save"]')).toBeNull();
    expect(line.querySelector('[data-testid="setting-saved"]')).not.toBeNull();
  });

  it('le point ambre dit une valeur modifiée, l\'icône du défaut la remet dans le champ, sans rien enregistrer', () => {
    const { fixture, element, host } = mount();
    host.settings.set(FAKE_HOT_SETTINGS.map(s => (s.key === 'Daily:RetryScorePercent' ? { ...s, value: 40 } : s)));
    fixture.detectChanges();
    const line = row(element, 'Daily:RetryScorePercent');
    expect(line.querySelector('[data-testid="setting-modified-dot"]')).not.toBeNull();
    const reset = line.querySelector<HTMLButtonElement>('[data-testid="setting-reset"]')!;
    expect(reset.getAttribute('aria-label')).toBe('admin.settings.resetDefaultTo');

    reset.click();
    fixture.detectChanges();

    expect(line.querySelector<HTMLInputElement>('input')!.value).toBe('70');
    expect(line.querySelector('[data-testid="setting-save"]')).not.toBeNull();
    expect(host.changes).toEqual([]);
  });

  it('la recherche filtre par libellé ou par clé, et dit quand rien ne correspond', () => {
    const { fixture, element } = mount();
    const search = element.querySelector<HTMLInputElement>('[data-testid="settings-search"]')!;

    type(fixture, search, 'retryscore');
    expect(element.querySelectorAll('[data-testid="hot-setting"]')).toHaveLength(1);
    type(fixture, search, 'zzz');
    expect(element.querySelectorAll('[data-testid="hot-setting"]')).toHaveLength(0);
    expect(element.querySelector('[data-testid="settings-empty"]')).not.toBeNull();
  });

  it('« Modifiés » ne garde que les réglages qui ne valent plus leur défaut', () => {
    const { fixture, element, host, click } = mount();
    host.settings.set(FAKE_HOT_SETTINGS.map(s => (s.key === 'Daily:RetryScorePercent' ? { ...s, value: 40 } : s)));
    fixture.detectChanges();

    click('settings-filter-modified');

    expect([...element.querySelectorAll('[data-testid="hot-setting"]')].map(r => r.getAttribute('data-setting'))).toEqual(['Daily:RetryScorePercent']);
    expect(element.querySelector('[data-testid="settings-filter-modified"]')!.textContent).toContain('· 1');
  });

  it('une recherche parcourt tous les domaines et n\'allume aucun onglet ; un onglet efface la recherche', () => {
    const { fixture, element } = mount(true, 'game');
    const search = element.querySelector<HTMLInputElement>('[data-testid="settings-search"]')!;

    type(fixture, search, 'contributions');

    expect([...element.querySelectorAll('[data-testid="hot-setting"]')].map(r => r.getAttribute('data-setting'))).toEqual(['Catalogue:Contributions:Enabled']);
    expect(element.querySelector('[data-testid="settings-domains"] [aria-pressed="true"]')).toBeNull();
    pick(fixture, element, 'game');
    expect(search.value).toBe('');
    expect(element.querySelectorAll('[data-testid="hot-setting"]')).toHaveLength(4);
  });

  it('un point ambre sur l\'onglet et sur la rubrique qui contiennent une valeur modifiée', () => {
    const { fixture, element, host } = mount(true, null);
    expect(element.querySelector('[data-testid="domain-modified"]')).toBeNull();

    host.settings.set(FAKE_HOT_SETTINGS.map(s => (s.key === 'Daily:HintsPerChallenge' ? { ...s, value: 4 } : s)));
    fixture.detectChanges();

    expect(element.querySelector('[data-testid="domain-game"] [data-testid="domain-modified"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="domain-catalogue"] [data-testid="domain-modified"]')).toBeNull();
    pick(fixture, element, 'game');
    expect(element.querySelector('[data-group="hints"] [data-testid="group-modified"]')).not.toBeNull();
    expect(element.querySelector('[data-group="daily"] [data-testid="group-modified"]')).toBeNull();
  });

  it('téléphone : les rubriques sont repliées, une seule s\'ouvre à la fois', () => {
    const { fixture, element } = mount(false);
    const toggle = (group: string) => element.querySelector<HTMLButtonElement>(`[data-group="${group}"] [data-testid="group-toggle"]`)!;
    expect(element.querySelectorAll('[data-testid="hot-setting"]')).toHaveLength(0);

    toggle('daily').click();
    fixture.detectChanges();
    expect(element.querySelector('[data-group="daily"] [data-testid="hot-setting"]')).not.toBeNull();

    toggle('hints').click();
    fixture.detectChanges();
    expect(element.querySelector('[data-group="daily"] [data-testid="hot-setting"]')).toBeNull();
    expect(element.querySelector('[data-group="hints"] [data-testid="hot-setting"]')).not.toBeNull();
  });

  it('téléphone : une rubrique seule dans son domaine s\'ouvre d\'office', () => {
    const { element } = mount(false, 'catalogue');

    expect(element.querySelector('[data-group="contributions"] [data-testid="hot-setting"]')).not.toBeNull();
  });

  it('un brouillon non enregistré allume le point de la rubrique et de l\'onglet', () => {
    const { fixture, element } = mount();
    expect(element.querySelector('[data-testid="group-modified"]')).toBeNull();

    type(fixture, row(element, 'Daily:RetryScorePercent').querySelector('input')!, '40');

    expect(element.querySelector('[data-group="daily"] [data-testid="group-modified"]')).not.toBeNull();
    expect(element.querySelector('[data-testid="domain-game"] [data-testid="domain-modified"]')).not.toBeNull();
  });

  it('téléphone : « Annuler » et « Enregistrer » sont sur une ligne sous le champ modifié, « Annuler » rend la valeur en vigueur', () => {
    const { fixture, element, host } = mount(false);
    element.querySelector<HTMLButtonElement>('[data-group="daily"] [data-testid="group-toggle"]')!.click();
    fixture.detectChanges();
    const line = row(element, 'Daily:RetryScorePercent');
    expect(line.querySelector('[data-testid="setting-cancel"]')).toBeNull();

    type(fixture, line.querySelector('input')!, '40');
    expect(line.querySelector('[data-testid="setting-cancel"]')).not.toBeNull();
    line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.click();
    expect(host.changes[0].value).toBe(40);

    line.querySelector<HTMLButtonElement>('[data-testid="setting-cancel"]')!.click();
    fixture.detectChanges();
    expect(line.querySelector<HTMLInputElement>('input')!.value).toBe('70');
    expect(line.querySelector('[data-testid="setting-save"]')).toBeNull();
  });

  it('PC : « Annuler » n\'existe pas, « Enregistrer » est sur la ligne du champ', () => {
    const { fixture, element } = mount();
    const line = row(element, 'Daily:RetryScorePercent');

    type(fixture, line.querySelector('input')!, '40');

    expect(line.querySelector('[data-testid="setting-cancel"]')).toBeNull();
    expect(line.querySelector('.order-2 [data-testid="setting-save"]')).not.toBeNull();
  });

  it('une rubrique se replie et se déplie', () => {
    const { fixture, element, click } = mount();

    click('group-toggle');
    expect(element.querySelector('[data-group="daily"] [data-testid="hot-setting"]')).toBeNull();
    expect(element.querySelector('[data-testid="group-toggle"]')!.getAttribute('aria-expanded')).toBe('false');
    click('group-toggle');
    fixture.detectChanges();

    expect(element.querySelector('[data-group="daily"] [data-testid="hot-setting"]')).not.toBeNull();
  });

  it('un refus de l\'API s\'affiche sur sa ligne ; un enregistrement accepté le dit', () => {
    const { fixture, element, host } = mount();
    host.feedback.set({ key: 'Daily:RetryScorePercent', messageKey: 'errors.admin.setting_invalid' });
    fixture.detectChanges();

    expect(row(element, 'Daily:RetryScorePercent').querySelector('[data-testid="setting-error"]')!.textContent).toContain('errors.admin.setting_invalid');
    expect(row(element, 'Daily:TracksPerChallenge').querySelector('[data-testid="setting-error"]')).toBeNull();

    host.feedback.set({ key: 'Daily:RetryScorePercent', messageKey: null });
    fixture.detectChanges();
    expect(row(element, 'Daily:RetryScorePercent').querySelector('[data-testid="setting-saved"]')).not.toBeNull();
  });

  it('un enregistrement en cours grise « Enregistrer »', () => {
    const { fixture, element, host } = mount();
    const line = row(element, 'Daily:RetryScorePercent');
    type(fixture, line.querySelector('input')!, '40');

    host.saving.set('Daily:RetryScorePercent');
    fixture.detectChanges();

    expect(line.querySelector<HTMLButtonElement>('[data-testid="setting-save"]')!.disabled).toBe(true);
  });

  it('une lecture en échec propose de réessayer ; la liste pas encore lue n\'affiche aucune ligne', () => {
    const { fixture, element, host } = mount();
    host.settings.set(null);
    fixture.detectChanges();
    expect(element.querySelectorAll('[data-testid="hot-setting"]')).toHaveLength(0);

    host.failed.set(true);
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('[data-testid="hot-settings-error"] button')!.click();

    expect(host.retries).toBe(1);
  });
});
