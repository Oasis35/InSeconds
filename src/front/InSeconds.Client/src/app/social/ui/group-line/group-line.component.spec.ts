import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { GroupLineComponent } from './group-line.component';

@Component({
  imports: [GroupLineComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div style="position:relative;display:flex;gap:10px;width:200px;overflow:hidden">
      @for (id of [1, 2, 3]; track id) { <span [attr.data-group-name]="id" style="flex:none;width:90px;height:20px"></span> }
      <app-group-line [active]="active()" [turning]="turning()" (filled)="filled.set(true)" />
    </div>
  `,
})
class HostComponent {
  readonly active = signal<number | null>(1);
  readonly turning = signal(true);
  readonly filled = signal(false);
}

describe('GroupLineComponent', () => {
  function render() {
    const fixture = TestBed.createComponent(HostComponent);
    document.body.append(fixture.nativeElement as HTMLElement);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return { fixture, row: element.firstElementChild as HTMLElement, line: element.querySelector<HTMLElement>('[data-testid="group-line"]')! };
  }

  it('se pose sous le nom choisi, à sa largeur, et le suit', async () => {
    const { fixture, line } = render();
    await fixture.whenStable();
    expect(line.style.transform).toBe('translate(0px, 18px)');
    expect(line.style.width).toBe('90px');

    fixture.componentInstance.active.set(2);
    await fixture.whenStable();
    expect(line.style.transform).toBe('translate(100px, 18px)');
  });

  it('un nom hors de la rangée y est ramené', async () => {
    const { fixture, row } = render();
    await fixture.whenStable();
    expect(row.scrollLeft).toBe(0);

    fixture.componentInstance.active.set(3);
    await fixture.whenStable();
    await vi.waitFor(() => expect(row.scrollLeft).toBe(90));
  });

  it('suit un nom qui change de largeur sans changer de groupe', async () => {
    const { fixture, row, line } = render();
    await fixture.whenStable();
    row.querySelector<HTMLElement>('[data-group-name="1"]')!.style.width = '60px';
    await vi.waitFor(() => expect(line.style.width).toBe('60px'));
  });

  it('signale la fin du tour, et ne se remplit que si on le demande', async () => {
    const { fixture, line } = render();
    await fixture.whenStable();
    const fill = line.querySelector<HTMLElement>('[data-testid="group-line-fill"]')!;
    expect(fill.classList).toContain('turn-fill');
    fill.dispatchEvent(new Event('animationend'));
    expect(fixture.componentInstance.filled()).toBe(true);

    fixture.componentInstance.turning.set(false);
    await fixture.whenStable();
    expect(fill.classList).not.toContain('turn-fill');
  });
});
