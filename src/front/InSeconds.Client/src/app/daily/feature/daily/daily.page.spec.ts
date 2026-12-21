import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TODAY } from '../../data-access/testing/fake-daily-api';
import { START_INTENT } from '../start-intent';
import { openDailyRoute } from '../testing/open-daily-route';
import { HtmlAudioPort } from '../../../gameplay/data-access/html-audio.port';
import { provideSoundsAvailable } from '../../../core/sound/sound-feature';

describe('Le jeu du jour : la racine et /daily', () => {
  const open = openDailyRoute;

  it('la racine reste l\'accueil : la carte du défi, sans quitter la racine', async () => {
    const router = await open('/');

    expect(router.url).toBe('/');
    expect(document.querySelector('[data-testid="home-challenge"]')).not.toBeNull();
  });

  it('le défi seul (/daily) renvoie à l\'accueil : sans clic sur « Commencer », jamais de manche ni de son', async () => {
    const router = await open('/daily');

    expect(router.url).toBe('/');
    expect(document.querySelector('app-daily-page')).toBeNull();
  });

  it('une partie à reprendre (rechargement en pleine manche) montre la carte de pause sur l\'accueil', async () => {
    const router = await open('/daily', TODAY({ state: 'resumable', completedCount: 1 }));

    expect(router.url).toBe('/');
    expect(document.querySelector('[data-testid="home-paused-progress"]')).not.toBeNull();
  });

  it('le clic de l\'accueil ouvre la manche : /daily avec l\'intention de jouer, code chargé à la demande', async () => {
    const router = await open('/');

    await router.navigate(['/daily'], { info: START_INTENT });
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(router.url).toBe('/daily');
    expect(TestBed.inject(Router).url).toBe('/daily');
    expect(document.querySelector('app-daily-page')).not.toBeNull();
  });

  it("la première manche invite à couper les bruitages (onde et bulle), une seule fois par navigateur", async () => {
    localStorage.removeItem('inseconds.soundHintSeen');
    const router = await open('/', TODAY(), [provideSoundsAvailable()]);

    await router.navigate(['/daily'], { info: START_INTENT });
    await new Promise(resolve => setTimeout(resolve, 50));

    expect(document.querySelector('[data-testid="sound-hint"]')).not.toBeNull();
    expect(localStorage.getItem('inseconds.soundHintSeen')).toBe('1');
    localStorage.removeItem('inseconds.soundHintSeen');
  });

  it('fermer ou recharger la page en pleine manche coupe le son avant la fenêtre « Quitter ? » (#980)', async () => {
    const router = await open('/');
    await router.navigate(['/daily'], { info: START_INTENT });
    await new Promise(resolve => setTimeout(resolve, 50));
    // La route de la manche fournit le vrai lecteur (`provideGameplay()`) : on écoute son `pause`.
    const pause = vi.spyOn(HtmlAudioPort.prototype, 'pause');

    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(pause).toHaveBeenCalled();
  });

  it('hors manche, fermer la page ne demande rien et ne touche pas au son', async () => {
    await open('/');
    const pause = vi.spyOn(HtmlAudioPort.prototype, 'pause');

    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(pause).not.toHaveBeenCalled();
  });

  it('une partie en pause est un état de la carte du défi (Reprendre, Abandonner), sur l\'accueil', async () => {
    const router = await open('/', TODAY({ state: 'resumable', completedCount: 2 }));

    expect(router.url).toBe('/');
    expect(document.querySelector('[data-testid="home-paused-progress"]')).not.toBeNull();
    expect(document.querySelector('[data-testid="home-abandon"]')).not.toBeNull();
  });

});
