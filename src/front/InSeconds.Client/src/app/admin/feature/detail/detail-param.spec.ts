import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { fakeDetailRouting } from '../testing/fake-detail-routing';
import { DetailParam, injectDetailParam, injectNestedDetailParam } from './detail-param';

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

describe('injectNestedDetailParam', () => {
  function create(initial: Record<string, string> = {}) {
    const { router, location, route, query } = fakeDetailRouting(initial);
    TestBed.configureTestingModule({
      providers: [{ provide: Router, useValue: router }, { provide: Location, useValue: location }, { provide: ActivatedRoute, useValue: route }],
    });
    const detail = TestBed.runInInjectionContext(() => injectNestedDetailParam('playlist', 'liste'));
    return { detail, location, query };
  }

  it('une liste empilée (téléphone) : Retour du navigateur revient à la feuille, puis la ferme', () => {
    const { detail, location } = create();
    detail.open('2');
    detail.openInner('silent', true);
    expect([detail.value(), detail.inner()]).toEqual(['2', 'silent']);

    location.back();
    expect([detail.value(), detail.inner()]).toEqual(['2', null]);

    location.back();
    expect(detail.value()).toBeNull();
  });

  it('revenir à la feuille par notre bouton est un Retour du navigateur, pas une adresse de plus', () => {
    const { detail, location, query } = create();
    detail.open('2');
    detail.openInner('silent', true);

    detail.closeInner();

    expect(location.back).toHaveBeenCalledTimes(1);
    expect(query()).toEqual({ playlist: '2' });
  });

  it('la croix depuis une liste empilée ferme la liste et la feuille d\'un coup', () => {
    const { detail, location, query } = create();
    detail.open('2');
    detail.openInner('silent', true);

    detail.close();

    expect(location.historyGo).toHaveBeenCalledWith(-2);
    expect(query()).toEqual({});
  });

  it('un onglet (PC) remplace l\'adresse : Retour ferme la feuille, quel que soit le nombre d\'onglets vus', () => {
    const { detail, location, query } = create();
    detail.open('2');
    detail.openInner('tracks', false);
    detail.openInner('history', false);
    expect(query()).toEqual({ playlist: '2', liste: 'history' });

    location.back();

    expect(query()).toEqual({});
  });

  it('passer à un autre élément referme la liste', () => {
    const { detail, query } = create();
    detail.open('2');
    detail.openInner('tracks', false);

    detail.open('3');

    expect(query()).toEqual({ playlist: '3' });
  });

  it('arrivé par un lien vers une liste : revenir ou fermer remplace l\'adresse, sans sortir de l\'admin', () => {
    const { detail, location, query } = create({ playlist: '2', liste: 'silent' });

    detail.closeInner();
    expect(query()).toEqual({ playlist: '2' });
    detail.close();

    expect(query()).toEqual({});
    expect(location.back).not.toHaveBeenCalled();
    expect(location.historyGo).not.toHaveBeenCalled();
  });

  it('revenir à la feuille quand aucune liste n\'est ouverte ne fait rien', () => {
    const { detail, location, query } = create({ playlist: '2' });

    detail.closeInner();

    expect(location.back).not.toHaveBeenCalled();
    expect(query()).toEqual({ playlist: '2' });
  });
});
