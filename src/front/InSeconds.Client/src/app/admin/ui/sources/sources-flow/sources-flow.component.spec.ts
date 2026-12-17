import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { PoolShortfall } from '../../../domain/sources';
import { SourcesFlowComponent } from './sources-flow.component';

const shortfall: PoolShortfall = { band: { from: 2020, to: 2022, count: 4, percent: 4, targetPercent: 20 }, gap: 16 };

describe('SourcesFlowComponent', () => {
  let fixture: ComponentFixture<SourcesFlowComponent>;
  const el = (testId: string): HTMLElement | null => fixture.nativeElement.querySelector(`[data-testid="${testId}"]`);

  async function render(inputs: Record<string, unknown>): Promise<void> {
    for (const [name, value] of Object.entries({ active: 3, total: 3, poolTotal: 1141, ...inputs })) fixture.componentRef.setInput(name, value);
    await fixture.whenStable();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [SourcesFlowComponent], providers: [provideTranslateService(), provideRouter([])] }).compileComponents();
    fixture = TestBed.createComponent(SourcesFlowComponent);
  });

  it('montre le nombre de sources actives, le pool et le lien vers le sas', async () => {
    await render({ toValidate: 7, lastPass: new Date('2026-12-15T09:00:00Z') });

    expect(el('flow-sources-value')!.textContent).toContain('flow.sourcesValue');
    expect(el('flow-sources-sub')!.textContent).toContain('flow.lastPass');
    expect(el('flow-validate-value')!.textContent).toBe('7');
    expect(el('flow-validate-link')!.getAttribute('href')).toBe('/admin/a-valider');
    expect(el('flow-pool-value')!.textContent).toBe('1141');
  });

  it('met en ambre le sas qui attend et la tranche qui manque, avec l\'écart en points', async () => {
    await render({ toValidate: 7, worst: shortfall });

    expect(el('flow-validate')!.style.borderColor).toContain('--color-accent-3');
    expect(el('flow-missing')!.style.borderColor).toContain('--color-accent-3');
    expect(el('flow-missing-value')!.textContent).toContain('balance.band.range');
    expect(el('flow-missing-sub')!.textContent).toContain('flow.missingSub');
  });

  it('reste neutre sans rien à valider et avec un pool équilibré, et dit « - » tant que le sas n\'est pas lu', async () => {
    await render({ toValidate: null, worst: null });

    expect(el('flow-validate-value')!.textContent).toBe('-');
    expect(el('flow-validate')!.style.borderColor).toContain('--border-subtle');
    expect(el('flow-missing')!.style.borderColor).toContain('--border-subtle');
    expect(el('flow-missing-value')!.textContent).toContain('flow.balanced');
    expect(el('flow-sources-sub')!.textContent).toContain('flow.noPass');
  });
});
