import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { PlaylistRowComponent } from './playlist-row.component';

describe('PlaylistRowComponent', () => {
  function render(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PlaylistRowComponent);
    fixture.componentRef.setInput('title', 'Été 2019');
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return { fixture, el, button: el.querySelector<HTMLButtonElement>('[data-testid="row-play"]')! };
  }

  it('montre l\'initiale sans image et le détail', () => {
    const { el } = render({ kind: 'spotify', ago: 'hier' });

    expect(el.querySelector('[data-testid="playlist-cover"]')).toBeNull();
    expect(el.textContent).toContain('É');
    expect(el.querySelector('[data-testid="row-meta"]')?.textContent?.trim()).toBe('playlists.mine.kind.spotify · hier');
  });

  it('émet au clic sur le rond', () => {
    const { fixture, button } = render({});
    let played = 0;
    fixture.componentInstance.played.subscribe(() => played++);

    button.click();

    expect(played).toBe(1);
  });

  it('désactive le rond pendant la lecture et pour une playlist disparue, pas pour une source qui ne répond pas', () => {
    expect(render({ state: 'loading' }).button.disabled).toBe(true);
    TestBed.resetTestingModule();
    expect(render({ state: 'gone' }).button.disabled).toBe(true);
    TestBed.resetTestingModule();
    expect(render({ state: 'down' }).button.disabled).toBe(false);
  });
});
