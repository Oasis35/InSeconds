import { TestBed } from '@angular/core/testing';
import { ActionBarItem, AdminActionBar } from './admin-action-bar';

describe('AdminActionBar', () => {
  const item = (overrides: Partial<ActionBarItem> = {}): ActionBarItem => ({
    id: 'add', labelKey: 'x', variant: 'primary', disabled: false, run: vi.fn(), ...overrides,
  });

  it('est vide au départ, puis garde ce que la page pose, jusqu\'à ce qu\'elle l\'efface', () => {
    const bar = TestBed.inject(AdminActionBar);
    expect(bar.state()).toBeNull();

    bar.set({ count: 3, clear: vi.fn(), actions: [item()] });
    expect(bar.state()?.count).toBe(3);

    bar.clear();
    expect(bar.state()).toBeNull();
  });

  it('lance l\'action demandée, pas une action grisée ni inconnue', () => {
    const bar = TestBed.inject(AdminActionBar);
    const add = item();
    const grey = item({ id: 'dismiss', disabled: true });
    bar.set({ count: 1, clear: vi.fn(), actions: [add, grey] });

    bar.run('add');
    bar.run('dismiss');
    bar.run('nope');

    expect(add.run).toHaveBeenCalledTimes(1);
    expect(grey.run).not.toHaveBeenCalled();
  });
});
