import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import { MemoryStoragePort, StoragePort } from '../../../core/storage/storage.port';
import { ModalService } from '../../../ui/modal/modal.service';
import { ContributionWelcomeService } from '../../data-access/contribution-welcome.service';
import { WelcomeFlow } from './welcome.flow';

describe('WelcomeFlow', () => {
  function setup() {
    const closed = new Subject<boolean | undefined>();
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: StoragePort, useValue: new MemoryStoragePort() }, { provide: ModalService, useValue: { open: () => ({ closed }) } }] });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    TestBed.inject(WelcomeFlow).open();
    return { closed, navigate };
  }

  it('compte la popup comme vue dès son ouverture et mène à « Proposer » par son bouton', () => {
    const { closed, navigate } = setup();
    expect(TestBed.inject(ContributionWelcomeService).welcomeSeen()).toBe(true);

    closed.next(true);

    expect(navigate).toHaveBeenCalledWith('/contribuer');
  });

  it('fermée sans choisir : on reste sur place', () => {
    const { closed, navigate } = setup();

    closed.next(undefined);

    expect(navigate).not.toHaveBeenCalled();
  });
});
