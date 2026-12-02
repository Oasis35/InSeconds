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
});
