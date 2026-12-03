import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ContribPlayButtonComponent } from './contrib-play-button.component';

describe('ContribPlayButtonComponent', () => {
  it('affiche ▶ ou ⏸ selon la lecture et signale le tap', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService({ fallbackLang: 'fr' })] });
    const fixture = TestBed.createComponent(ContribPlayButtonComponent);
    fixture.componentRef.setInput('testId', 'play');
    const pressed = vi.fn();
    fixture.componentInstance.pressed.subscribe(pressed);
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="play"]')!;

    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.getAttribute('aria-label')).toBe('contribution.proposer.listen');
    button.click();
    expect(pressed).toHaveBeenCalledOnce();

    fixture.componentRef.setInput('playing', true);
    fixture.detectChanges();
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('aria-label')).toBe('contribution.proposer.pause');
  });
});
