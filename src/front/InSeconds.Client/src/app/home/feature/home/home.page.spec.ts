import { NgComponentOutlet } from '@angular/common';
import { Component, input, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SoundService } from '../../../core/sound/sound.service';
import { HOME_CHALLENGE, HomePhase } from '../../data-access/home-challenge';
import { HomePage } from './home.page';

@Component({ selector: 'app-fake-challenge-card', template: '<p data-testid="fake-card">{{ leading() ? "leading" : "alone" }}</p>' })
class FakeChallengeCard {
  static created = 0;
  readonly leading = input(false);
  constructor() {
    FakeChallengeCard.created++;
  }
}

@Component({ selector: 'app-brand', host: { '[attr.data-bursts]': 'bursts()' }, template: '<ng-content select="[brandRight]" />' })
class FakeBrand {
  readonly lively = input(false);
  readonly bursts = input(false);
}
@Component({ selector: 'app-decor-background', template: '' })
class FakeDecor {
  readonly snow = input(false);
}
@Component({ selector: 'app-account-link', template: '<i data-testid="account-link"></i>' })
class FakeAccountLink {}
@Component({ selector: 'app-sound-link', template: '' })
class FakeSoundLink {}
@Component({ selector: 'app-instagram-link', template: '' })
class FakeInstagramLink {}
@Component({ selector: 'app-home-announce-slot', template: '<i data-testid="announce"></i>' })
class FakeAnnounce {}
@Component({ selector: 'app-home-legal-line', template: '<i data-testid="legal"></i>' })
class FakeLegal {}
@Component({ selector: 'app-install-line', template: '<i data-testid="install"></i>' })
class FakeInstall {
  readonly gamesPlayed = input<number | null>(null);
}

const hasLeadingEntry = signal(false);
@Component({ selector: 'app-home-mode-entries', template: '<i [attr.data-testid]="\'entries-\' + placement()"></i>' })
class FakeEntries {
  readonly placement = input('all');
  readonly hasLeadingEntry = hasLeadingEntry;
}

const phase = signal<HomePhase>('loading');
const gamesPlayed = signal<number | null>(3);
@Component({ selector: 'app-how-it-works-tile', template: '<i data-testid="tile"></i>' })
class FakeTile {}

function render(initial: HomePhase) {
  hasLeadingEntry.set(false);
  FakeChallengeCard.created = 0;
  phase.set(initial);
  gamesPlayed.set(3);
  TestBed.configureTestingModule({
    providers: [
      { provide: HOME_CHALLENGE, useValue: { card: FakeChallengeCard, phase, gamesPlayed } },
      { provide: SoundService, useValue: { available: false } },
    ],
  });
  TestBed.overrideComponent(HomePage, {
    set: { imports: [NgComponentOutlet, FakeBrand, FakeDecor, FakeAccountLink, FakeSoundLink, FakeInstagramLink, FakeAnnounce, FakeLegal, FakeInstall, FakeEntries, FakeTile] },
  });
  const fixture = TestBed.createComponent(HomePage);
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

const ids = (el: HTMLElement) => [...el.querySelectorAll('[data-testid]')].map(e => e.getAttribute('data-testid'));

describe('HomePage', () => {
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  const bursts = (el: HTMLElement) => el.querySelector('app-brand')?.getAttribute('data-bursts');

  it('Nouvel An : des gerbes à la première ouverture du jour, pas à la seconde', () => {
    vi.useFakeTimers({ now: new Date('2027-01-02T10:00:00') });
    localStorage.clear();
    expect(bursts(render('play').el)).toBe('true');
    TestBed.resetTestingModule();
    expect(bursts(render('play').el)).toBe('false');
  });

  it('du 3 au 5 janvier : la saison court encore, mais plus de gerbes', () => {
    vi.useFakeTimers({ now: new Date('2027-01-03T10:00:00') });
    expect(bursts(render('play').el)).toBe('false');
    TestBed.resetTestingModule();
    vi.setSystemTime(new Date('2027-01-05T10:00:00'));
    expect(bursts(render('play').el)).toBe('false');
  });

  it('la veille du Nouvel An et hors saison : jamais de gerbes', () => {
    vi.useFakeTimers({ now: new Date('2026-12-31T10:00:00') });
    expect(bursts(render('play').el)).toBe('false');
    TestBed.resetTestingModule();
    vi.setSystemTime(new Date('2027-01-06T10:00:00'));
    expect(bursts(render('play').el)).toBe('false');
  });

  it('chargement : seulement la carte du défi, sans liens, annonce, cartes des modes ni pied', () => {
    expect(ids(render('loading').el)).toEqual(['home', 'fake-card']);
  });

  it('défi à jouer : liens, annonce, la carte du défi, puis toutes les cartes des modes', () => {
    expect(ids(render('play').el)).toEqual(['home', 'account-link', 'announce', 'fake-card', 'entries-all', 'legal']);
  });

  it('défi fait : les cartes de tête, le résultat, les autres cartes puis la ligne d\'installation', () => {
    expect(ids(render('done').el)).toEqual(['home', 'account-link', 'announce', 'entries-lead', 'fake-card', 'entries-rest', 'install', 'legal']);
  });

  it('erreur : la carte d\'erreur seule, avec les liens et le pied', () => {
    expect(ids(render('error').el)).toEqual(['home', 'account-link', 'fake-card', 'legal']);
  });

  it('la carte du défi garde la même instance quand la phase change (ses effets ne repartent pas)', () => {
    const { fixture } = render('loading');
    phase.set('play');
    fixture.detectChanges();
    phase.set('done');
    fixture.detectChanges();
    expect(FakeChallengeCard.created).toBe(1);
  });

  it('une carte de tête posée au-dessus : la carte du défi le sait', () => {
    const { fixture, el } = render('done');
    expect(el.querySelector('[data-testid="fake-card"]')?.textContent).toBe('alone');
    hasLeadingEntry.set(true);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="fake-card"]')?.textContent).toBe('leading');
  });

  it('aucune partie terminée : la petite tuile « Comment ça marche ? » suit la carte du défi', () => {
    const { fixture, el } = render('play');
    gamesPlayed.set(0);
    fixture.detectChanges();
    expect(ids(el)).toEqual(['home', 'account-link', 'announce', 'fake-card', 'tile', 'entries-all', 'legal']);
  });

  it('une partie terminée, ou l\'état du joueur pas encore lu : pas de tuile', () => {
    const { fixture, el } = render('play');
    expect(el.querySelector('[data-testid="tile"]')).toBeNull();
    gamesPlayed.set(null);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="tile"]')).toBeNull();
  });

  it('défi fait : jamais de tuile, même à zéro partie terminée', () => {
    const { fixture, el } = render('done');
    gamesPlayed.set(0);
    fixture.detectChanges();
    expect(el.querySelector('[data-testid="tile"]')).toBeNull();
  });
});
