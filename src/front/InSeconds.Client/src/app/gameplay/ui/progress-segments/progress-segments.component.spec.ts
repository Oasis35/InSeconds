import { TestBed } from '@angular/core/testing';
import { gsap } from 'gsap';
import { ProgressSegmentsComponent, SegmentResult } from './progress-segments.component';

describe('ProgressSegmentsComponent', () => {
  function render(currentIndex: number, results: readonly SegmentResult[] = []) {
    const fixture = TestBed.createComponent(ProgressSegmentsComponent);
    fixture.componentRef.setInput('currentIndex', currentIndex);
    fixture.componentRef.setInput('trackCount', 4);
    fixture.componentRef.setInput('results', results);
    fixture.detectChanges();
    const segments = () => Array.from((fixture.nativeElement as HTMLElement).children) as HTMLElement[];
    return { fixture, segments, colors: () => segments().map(x => x.style.background) };
  }

  it('colore chaque morceau répondu selon son résultat, puis celui en cours, puis la suite', () => {
    const { colors } = render(3, [
      { position: 2, artistCorrect: false, titleCorrect: false },
      { position: 1, artistCorrect: true, titleCorrect: true },
      { position: 3, artistCorrect: true, titleCorrect: false },
    ]);

    expect(colors()[0]).toBe('var(--color-success)');
    expect(colors()[1]).toBe('var(--color-fail)');
    expect(colors()[2]).toContain('linear-gradient');
    expect(colors()[3]).toBe('var(--fill-primary)');
  });

  it('marque le coup sur le trait du morceau qui vient d\'être répondu, pas à la reprise d\'une partie', () => {
    const first: SegmentResult = { position: 1, artistCorrect: true, titleCorrect: true };
    const { fixture, segments } = render(1, [first]);
    const scales = () => segments().map(x => Number(gsap.getProperty(x, 'scaleY')));
    expect(scales()).toEqual([1, 1, 1, 1]);

    fixture.componentRef.setInput('results', [first, { position: 2, artistCorrect: true, titleCorrect: true }]);
    fixture.detectChanges();

    expect(scales()[1]).toBeGreaterThan(2);
    expect([scales()[0], scales()[2], scales()[3]]).toEqual([1, 1, 1]);
  });
});
