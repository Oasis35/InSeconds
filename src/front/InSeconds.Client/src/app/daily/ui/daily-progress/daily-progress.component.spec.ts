import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { DailyProgressComponent } from './daily-progress.component';

describe('DailyProgressComponent', () => {
  function render(currentIndex: number, trackCount: number) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DailyProgressComponent);
    fixture.componentRef.setInput('currentIndex', currentIndex);
    fixture.componentRef.setInput('trackCount', trackCount);
    fixture.componentRef.setInput('day', '2026-12-14');
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('colore un segment par morceau jusqu\'au morceau en cours (index 0-based)', () => {
    const { el } = render(1, 5);
    const segments = [...el.querySelectorAll<HTMLElement>('[aria-hidden="true"] > div')];
    expect(segments).toHaveLength(5);
    expect(segments.map(x => x.style.background)).toEqual([
      'var(--fill-primary)', 'var(--fill-primary)', 'var(--bg-inactive)', 'var(--bg-inactive)', 'var(--bg-inactive)',
    ]);
  });

  it('montre la tuile du jour (UTC) et « 3 / 5 » au bout de la ligne', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(DailyProgressComponent);
    fixture.componentRef.setInput('currentIndex', 2);
    fixture.componentRef.setInput('trackCount', 5);
    fixture.componentRef.setInput('day', '2026-12-01');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('[data-testid="daily-date"]')?.textContent).toContain('1');
    expect(el.querySelector('[data-testid="daily-progress"]')?.textContent?.trim()).toBe('3 / 5');
  });

  it('porte le rang du morceau et le total en attributs, que les parcours E2E lisent à la place du texte', () => {
    const { el } = render(0, 5);
    const progress = el.querySelector('[data-testid="daily-progress"]')!;
    expect(progress.getAttribute('data-current')).toBe('1');
    expect(progress.getAttribute('data-total')).toBe('5');
  });

  it('affiche le total projeté dans [progressTotal] à côté du numéro du morceau, et rien sans lui', () => {
    @Component({
      imports: [DailyProgressComponent],
      template: `
        <app-daily-progress [currentIndex]="0" [trackCount]="5" day="2026-12-14">
          @if (withTotal()) { <span progressTotal data-testid="total">· Total 350</span> }
        </app-daily-progress>`,
    })
    class Host {
      readonly withTotal = signal(true);
    }
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const label = el.querySelector('[data-testid="daily-progress"]')!;
    expect(label.querySelector('[data-testid="total"]')?.textContent).toBe('· Total 350');

    fixture.componentInstance.withTotal.set(false);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="total"]')).toBeNull();
  });
});
