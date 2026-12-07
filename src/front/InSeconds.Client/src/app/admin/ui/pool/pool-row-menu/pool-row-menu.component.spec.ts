import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { ForceBlock } from '../../../domain/forced-tracks';
import { poolTrack } from '../../../domain/testing/pool-track.fixture';
import { PoolRowMenuComponent } from './pool-row-menu.component';

describe('PoolRowMenuComponent', () => {
  function render(options: { missing?: boolean; inToday?: boolean; forceAvailable?: boolean; forceBlock?: ForceBlock | null; rechecking?: boolean } = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(PoolRowMenuComponent);
    fixture.componentRef.setInput('track', poolTrack({ id: 7, preview: options.missing ? 'missing' : 'available', inCurrentChallenge: options.inToday ?? false }));
    fixture.componentRef.setInput('forceAvailable', options.forceAvailable ?? false);
    fixture.componentRef.setInput('forceBlock', options.forceBlock ?? null);
    fixture.componentRef.setInput('rechecking', options.rechecking ?? false);
    fixture.detectChanges();
    const trigger = fixture.nativeElement.querySelector('[data-testid="row-more"]') as HTMLButtonElement;
    const open = () => { trigger.click(); fixture.detectChanges(); };
    // Le panneau est posé dans la couche du CDK, hors du composant.
    const item = (testId: string) => document.querySelector<HTMLButtonElement>(`[data-testid="${testId}"]`);
    return { fixture, component: fixture.componentInstance, trigger, open, item };
  }

  it("reste fermé à l'arrivée ; le bouton le porte comme un menu", () => {
    const { trigger, item } = render();

    expect(item('row-more-menu')).toBeNull();
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it("« Redemander l'extrait » émet le morceau et referme le menu", () => {
    const { component, open, item, fixture } = render();
    const recheck = vi.fn();
    component.recheck.subscribe(recheck);
    open();

    item('row-recheck')!.click();
    fixture.detectChanges();

    expect(recheck).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }));
    expect(item('row-more-menu')).toBeNull();
  });

  it("grise « Redemander l'extrait » pendant le contrôle", () => {
    const { open, item } = render({ rechecking: true });
    open();

    expect(item('row-recheck')!.disabled).toBe(true);
  });

  it('« Imposer pour demain » : absent sans l\'état des imposés', () => {
    const { open, item } = render();
    open();

    expect(item('row-force')).toBeNull();
  });

  it('« Imposer pour demain » : grisé avec sa raison écrite', () => {
    const { open, item } = render({ forceAvailable: true, forceBlock: 'tooMany' });
    open();

    expect(item('row-force')!.disabled).toBe(true);
    expect(item('row-force-hint')?.textContent).toContain('admin.pool.forced.blocked.tooMany');
  });

  it('« Imposer pour demain » : émet le morceau quand il le peut', () => {
    const { component, open, item } = render({ forceAvailable: true });
    const force = vi.fn();
    component.force.subscribe(force);
    open();

    item('row-force')!.click();

    expect(force).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }));
  });

  it('« Remplacer » : absent quand l\'extrait est là', () => {
    const { open, item } = render();
    open();

    expect(item('row-replace')).toBeNull();
  });

  it('« Remplacer » : grisé avec sa raison pour le morceau du défi du jour', () => {
    const { open, item } = render({ missing: true, inToday: true });
    open();

    expect(item('row-replace')!.disabled).toBe(true);
    expect(item('row-replace-hint')).not.toBeNull();
  });

  it('« Remplacer » : émet le morceau dont l\'extrait manque', () => {
    const { component, open, item } = render({ missing: true });
    const replace = vi.fn();
    component.replace.subscribe(replace);
    open();

    item('row-replace')!.click();

    expect(replace).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }));
  });
});
