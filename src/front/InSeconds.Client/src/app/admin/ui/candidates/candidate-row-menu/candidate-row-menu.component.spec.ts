import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { CandidateRowMenuComponent } from './candidate-row-menu.component';

describe('CandidateRowMenuComponent', () => {
  function render(inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(CandidateRowMenuComponent);
    for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const events: string[] = [];
    fixture.componentInstance.vote.subscribe(() => events.push('vote'));
    fixture.componentInstance.withdraw.subscribe(() => events.push('withdraw'));
    fixture.componentInstance.dismiss.subscribe(() => events.push('dismiss'));
    const q = (testid: string) => el.querySelector<HTMLButtonElement>(`[data-testid="${testid}"]`);
    const open = () => {
      q('candidate-more')!.click();
      fixture.detectChanges();
    };
    return { el, q, events, open, fixture };
  }

  it('est fermé au départ, avec un nom accessible, et s\'ouvre au clic', () => {
    const { q, open } = render({ votable: true });

    expect(q('candidate-more-menu')).toBeNull();
    expect(q('candidate-more')!.getAttribute('aria-label')).toBe('admin.candidates.moreActions');
    expect(q('candidate-more')!.getAttribute('aria-expanded')).toBe('false');

    open();

    expect(q('candidate-more-menu')).not.toBeNull();
    expect(q('candidate-more')!.getAttribute('aria-expanded')).toBe('true');
  });

  it('propose « Au vote » puis « Écarter » et se referme après le choix', () => {
    const { q, open, events, fixture } = render({ votable: true });
    open();

    q('candidate-menu-vote')!.click();
    fixture.detectChanges();
    expect(events).toEqual(['vote']);
    expect(q('candidate-more-menu')).toBeNull();

    open();
    q('candidate-menu-dismiss')!.click();
    expect(events).toEqual(['vote', 'dismiss']);
  });

  it('un candidat au vote propose « Retirer » à la place de « Au vote »', () => {
    const { q, open, events } = render({ inVote: true, votable: false });
    open();

    expect(q('candidate-menu-vote')).toBeNull();
    q('candidate-menu-withdraw')!.click();
    expect(events).toEqual(['withdraw']);
  });

  it('grise « Au vote » quand le candidat ne peut pas être soumis', () => {
    const { q, open } = render({ votable: false });
    open();

    expect(q('candidate-menu-vote')!.disabled).toBe(true);
  });

  it('attend la fin d\'une action en cours', () => {
    const { q } = render({ busy: true, votable: true });

    expect(q('candidate-more')!.disabled).toBe(true);
  });

  it('se referme à Échap et au clic ailleurs', () => {
    const { q, open, fixture, el } = render({ votable: true });
    open();

    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(q('candidate-more-menu')).toBeNull();

    open();
    document.body.click();
    fixture.detectChanges();
    expect(q('candidate-more-menu')).toBeNull();
  });
});
