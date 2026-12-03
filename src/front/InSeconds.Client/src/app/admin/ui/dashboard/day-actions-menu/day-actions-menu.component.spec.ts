import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { repairTrack, todayRepair } from '../../../data-access/testing/fake-today-repair-api';
import { DayActionsMenuComponent } from './day-actions-menu.component';

describe('DayActionsMenuComponent', () => {
  function render(inputs: Partial<{ canRecompute: boolean; recomputing: boolean; recomputingAll: boolean; repair: ReturnType<typeof todayRepair> | null; repairBusy: 'generate' | null }> = {}) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DayActionsMenuComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    const recompute = vi.fn();
    const recomputeAll = vi.fn();
    fixture.componentInstance.recompute.subscribe(recompute);
    fixture.componentInstance.recomputeAll.subscribe(recomputeAll);
    const repairRequested = vi.fn();
    const replaceRequested = vi.fn();
    fixture.componentInstance.repairRequested.subscribe(repairRequested);
    fixture.componentInstance.replaceRequested.subscribe(replaceRequested);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const byTestId = (id: string) => element.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const click = (id: string) => { byTestId(id)!.click(); fixture.detectChanges(); };
    return { fixture, element, byTestId, click, recompute, recomputeAll, repairRequested, replaceRequested };
  }

  it('fermé : un seul bouton « ⋯ » ; il ouvre le menu et le referme', () => {
    const { byTestId, click } = render({ canRecompute: true });

    expect(byTestId('day-actions-menu')).toBeNull();
    expect(byTestId('day-actions-toggle')!.getAttribute('aria-expanded')).toBe('false');
    click('day-actions-toggle');
    expect(byTestId('day-actions-menu')).not.toBeNull();
    expect(byTestId('day-actions-toggle')!.getAttribute('aria-expanded')).toBe('true');
    click('day-actions-toggle');
    expect(byTestId('day-actions-menu')).toBeNull();
  });

  it('un jour qui n\'est pas figé : « Recalculer ce jour » est grisé avec sa raison, « Tout recalculer » reste permis', () => {
    const { byTestId, click } = render({ canRecompute: false });
    click('day-actions-toggle');

    expect((byTestId('recompute-link') as HTMLButtonElement).disabled).toBe(true);
    expect(byTestId('recompute-disabled-reason')).not.toBeNull();
    expect((byTestId('recompute-all-link') as HTMLButtonElement).disabled).toBe(false);
  });

  it('« Recalculer ce jour » demande confirmation, « Annuler » ne lance rien, « Oui » lance une fois et referme le menu', () => {
    const { byTestId, click, recompute } = render({ canRecompute: true });
    click('day-actions-toggle');
    click('recompute-link');
    expect(byTestId('recompute-confirm')).not.toBeNull();
    expect(recompute).not.toHaveBeenCalled();

    click('recompute-no');
    expect(byTestId('recompute-confirm')).toBeNull();
    expect(recompute).not.toHaveBeenCalled();

    click('recompute-link');
    click('recompute-yes');
    expect(recompute).toHaveBeenCalledTimes(1);
    expect(byTestId('day-actions-menu')).toBeNull();
  });

  it('« Tout recalculer » : confirmation, puis un seul lancement', () => {
    const { byTestId, click, recomputeAll, recompute } = render({ canRecompute: true });
    click('day-actions-toggle');
    click('recompute-all-link');
    expect(byTestId('recompute-all-confirm')).not.toBeNull();
    expect(recomputeAll).not.toHaveBeenCalled();

    click('recompute-all-yes');
    expect(recomputeAll).toHaveBeenCalledTimes(1);
    expect(recompute).not.toHaveBeenCalled();
  });

  it('pendant un recalcul, les deux entrées sont grisées', () => {
    const { byTestId, click } = render({ canRecompute: true, recomputingAll: true });
    click('day-actions-toggle');

    expect((byTestId('recompute-link') as HTMLButtonElement).disabled).toBe(true);
    expect((byTestId('recompute-all-link') as HTMLButtonElement).disabled).toBe(true);
  });

  it('un clic ailleurs referme le menu et sa confirmation', () => {
    const { fixture, byTestId, click } = render({ canRecompute: true });
    click('day-actions-toggle');
    click('recompute-link');

    document.body.click();
    fixture.detectChanges();

    expect(byTestId('day-actions-menu')).toBeNull();
  });

  it('sans état du défi du jour (jour passé, lecture en échec) : aucune entrée de réparation', () => {
    const { byTestId, click } = render({ repair: null });
    click('day-actions-toggle');

    expect(byTestId('repair-generate')).toBeNull();
    expect(byTestId('repair-regenerate')).toBeNull();
    expect(byTestId('repair-replace-link')).toBeNull();
  });

  it('défi absent : « Générer le défi maintenant » demande la génération et referme le menu', () => {
    const { byTestId, click, repairRequested } = render({ repair: todayRepair({ hasChallenge: false, tracks: [] }) });
    click('day-actions-toggle');

    expect(byTestId('repair-regenerate')).toBeNull();
    click('repair-generate');

    expect(repairRequested).toHaveBeenCalledWith('generate');
    expect(byTestId('day-actions-menu')).toBeNull();
  });

  it('défi présent sans partie : « Refaire tout le défi » est permis et demande la régénération', () => {
    const { byTestId, click, repairRequested } = render({ repair: todayRepair() });
    click('day-actions-toggle');

    expect(byTestId('repair-generate')).toBeNull();
    expect((byTestId('repair-regenerate') as HTMLButtonElement).disabled).toBe(false);
    click('repair-regenerate');

    expect(repairRequested).toHaveBeenCalledWith('regenerate');
  });

  it('des parties ont commencé : « Refaire tout le défi » est grisé avec sa raison et le nombre de parties', () => {
    const { byTestId, click, repairRequested } = render({ repair: todayRepair({ regenerateBlocked: true, startedSessions: 3 }) });
    click('day-actions-toggle');

    expect((byTestId('repair-regenerate') as HTMLButtonElement).disabled).toBe(true);
    expect(byTestId('repair-regenerate-blocked')).not.toBeNull();
    byTestId('repair-regenerate')!.click();
    expect(repairRequested).not.toHaveBeenCalled();
  });

  it('« Remplacer un morceau » liste les positions : un morceau joué est grisé avec sa raison, un autre demande son remplacement', () => {
    const tracks = [repairTrack({ position: 1, replaceBlocked: 'played' }), repairTrack({ position: 2, artist: 'B', title: 'U' })];
    const { byTestId, click, replaceRequested } = render({ repair: todayRepair({ tracks }) });
    click('day-actions-toggle');
    click('repair-replace-link');

    expect(byTestId('repair-replace-list')).not.toBeNull();
    expect((byTestId('repair-replace-1') as HTMLButtonElement).disabled).toBe(true);
    expect(byTestId('repair-replace-blocked-1')).not.toBeNull();
    expect((byTestId('repair-replace-2') as HTMLButtonElement).disabled).toBe(false);

    click('repair-replace-2');
    expect(replaceRequested).toHaveBeenCalledWith(2);
    expect(byTestId('day-actions-menu')).toBeNull();
  });

  it('« Retour » de la liste des morceaux revient au menu', () => {
    const { byTestId, click } = render({ repair: todayRepair() });
    click('day-actions-toggle');
    click('repair-replace-link');
    click('repair-replace-back');

    expect(byTestId('repair-replace-list')).toBeNull();
    expect(byTestId('repair-replace-link')).not.toBeNull();
  });

  it('pendant une réparation, les entrées sont grisées', () => {
    const { byTestId, click } = render({ repair: todayRepair({ hasChallenge: false, tracks: [] }), repairBusy: 'generate' });
    click('day-actions-toggle');

    expect((byTestId('repair-generate') as HTMLButtonElement).disabled).toBe(true);
    expect((byTestId('recompute-all-link') as HTMLButtonElement).disabled).toBe(true);
  });
});
