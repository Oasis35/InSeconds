import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { DetailParam, injectDetailParam } from './detail-param';

describe('injectDetailParam', () => {
  const params$ = new BehaviorSubject(convertToParamMap({}));
  let router: { navigate: ReturnType<typeof vi.fn> };
  let location: { back: ReturnType<typeof vi.fn> };

  function create(initial: Record<string, string> = {}): DetailParam {
    params$.next(convertToParamMap(initial));
    router = { navigate: vi.fn(async () => true) };
    location = { back: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: router },
        { provide: Location, useValue: location },
        { provide: ActivatedRoute, useValue: { queryParamMap: params$, snapshot: { queryParamMap: params$.value } } },
      ],
    });
    return TestBed.runInInjectionContext(() => injectDetailParam('morceau'));
  }

  it('lit le paramètre de l\'adresse, et le suit quand elle change (Retour du navigateur)', () => {
    const detail = create({ morceau: '12' });
    expect(detail.value()).toBe('12');

    params$.next(convertToParamMap({}));
    expect(detail.value()).toBeNull();
  });

  it('fermée : ouvrir empile l\'adresse, pour que Retour referme', () => {
    const detail = create();

    detail.open('5');

    expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { morceau: '5' }, queryParamsHandling: 'merge', replaceUrl: false }));
  });

  it('déjà ouverte : passer à un autre élément remplace l\'adresse, Retour ferme alors la feuille d\'un coup', () => {
    const detail = create({ morceau: '5' });

    detail.open('6');

    expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { morceau: '6' }, replaceUrl: true }));
  });

  it('la croix, après une ouverture depuis la page, est un Retour du navigateur', () => {
    const detail = create();
    detail.open('5');
    params$.next(convertToParamMap({ morceau: '5' }));

    detail.close();

    expect(location.back).toHaveBeenCalledTimes(1);
    expect(router.navigate).toHaveBeenCalledTimes(1);
  });

  it('la croix, arrivé par un lien, remplace l\'adresse au lieu de sortir de l\'admin', () => {
    const detail = create({ morceau: '5' });

    detail.close();

    expect(location.back).not.toHaveBeenCalled();
    expect(router.navigate).toHaveBeenCalledWith([], expect.objectContaining({ queryParams: { morceau: null }, replaceUrl: true }));
  });

  it('fermer une feuille déjà fermée ne fait rien', () => {
    const detail = create();

    detail.close();

    expect(location.back).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
