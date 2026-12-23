import { TestBed } from '@angular/core/testing';
import { PlaylistCoverComponent } from './playlist-cover.component';

describe('PlaylistCoverComponent', () => {
  function render(url: string | null) {
    const fixture = TestBed.createComponent(PlaylistCoverComponent);
    fixture.componentRef.setInput('url', url);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('montre l\'image en petit, sans texte alternatif (décorative)', () => {
    const img = render('https://cdn-images.dzcdn.net/images/playlist/abc/250x250.jpg').el.querySelector('img')!;

    expect(img.getAttribute('src')).toBe('https://cdn-images.dzcdn.net/images/playlist/abc/250x250.jpg');
    expect(img.getAttribute('alt')).toBe('');
    expect(img.getAttribute('width')).toBe('56');
  });

  it('en rond, cerclée d\'ambre, quand on le demande', () => {
    const { fixture, el } = render('https://cdn-images.dzcdn.net/images/playlist/abc/250x250.jpg');
    fixture.componentRef.setInput('round', true);
    fixture.detectChanges();

    const img = el.querySelector('img')!;
    expect(img.classList).toContain('rounded-full');
    expect(img.style.boxShadow).toContain('--color-accent-3');
  });

  it('ne montre rien sans adresse', () => {
    expect(render(null).el.querySelector('img')).toBeNull();
  });

  it('retire l\'image qui ne se charge pas', () => {
    const { fixture, el } = render('https://cdn-images.dzcdn.net/images/playlist/abc/250x250.jpg');

    el.querySelector('img')!.dispatchEvent(new Event('error'));
    fixture.detectChanges();

    expect(el.querySelector('img')).toBeNull();
  });
});
