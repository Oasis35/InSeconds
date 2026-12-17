import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { sources } from '../../../data-access/testing/fake-catalogue-api';
import { PoolBalance } from '../../../domain/sources';
import { PoolBalanceComponent } from './pool-balance.component';

describe('PoolBalanceComponent', () => {
  let fixture: ComponentFixture<PoolBalanceComponent>;

  async function render(pool: PoolBalance): Promise<void> {
    fixture.componentRef.setInput('pool', pool);
    await fixture.whenStable();
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({ imports: [PoolBalanceComponent], providers: [provideTranslateService()] }).compileComponents();
    fixture = TestBed.createComponent(PoolBalanceComponent);
  });

  it('montre une barre par tranche, avec sa cible', async () => {
    await render(sources().pool);

    const fills = fixture.nativeElement.querySelectorAll('[data-testid="balance-fill"]') as NodeListOf<HTMLElement>;
    const targets = fixture.nativeElement.querySelectorAll('[data-testid="balance-target"]') as NodeListOf<HTMLElement>;
    expect(fills).toHaveLength(5);
    expect(targets).toHaveLength(5);
    expect(fills[0].style.width).toBe('38%');
    expect(targets[2].style.left).toBe('30%');
  });

  it('passe en ambre les tranches sous leur cible, pas les autres', async () => {
    await render(sources().pool);

    const fills = Array.from(fixture.nativeElement.querySelectorAll('[data-testid="balance-fill"]') as NodeListOf<HTMLElement>);
    // ≤ 2009 : 38 % pour 15 % visés (au-dessus) ; 2015-2019 : 19 % pour 30 % (dessous).
    expect(fills[0].style.background).toContain('--wave-old');
    expect(fills[2].style.background).toContain('--color-accent-3');
  });

  it('dit qu\'il n\'y a rien à répartir quand le pool est vide', async () => {
    await render({ total: 0, bands: [] });

    expect(fixture.nativeElement.querySelector('[data-testid="balance-empty"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="balance-band"]')).toBeNull();
  });

  it('liste l\'écart à la cible des tranches qui manquent, la plus en retard d\'abord, avec une piste pour combler', async () => {
    await render(sources().pool);

    // 2020-2022 : 8 % pour 20 % (12 points) ; 2015-2019 : 19 % pour 30 % (11 points) ; 2023+ : 5 points, le seuil ; 2010-2014 : 4 points seulement, donc absente.
    const gaps = Array.from(fixture.nativeElement.querySelectorAll('[data-testid="balance-gap"]') as NodeListOf<HTMLElement>);
    expect(gaps).toHaveLength(3);
    expect(gaps[0].textContent).toContain('band.range');
    expect(gaps[2].textContent).toContain('band.from');
    expect(fixture.nativeElement.querySelector('[data-testid="balance-hint"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="balance-balanced"]')).toBeNull();
  });

  it('dit que le pool est équilibré quand aucune tranche ne manque', async () => {
    await render({ total: 10, bands: [{ from: null, to: 2009, count: 5, percent: 50, targetPercent: 50 }, { from: 2010, to: null, count: 5, percent: 50, targetPercent: 50 }] });

    expect(fixture.nativeElement.querySelector('[data-testid="balance-balanced"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="balance-gap"]')).toBeNull();
  });
});
