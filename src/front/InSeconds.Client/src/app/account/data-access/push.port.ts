import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { firstValueFrom } from 'rxjs';
import { isIosSafari, runsInstalled } from '../../core/pwa/install-environment';
import { BrowserSubscription, PushPermission, PushSupport } from '../domain/notifications';

/**
 * Le web push du navigateur, par `SwPush` (le service worker d'Angular affiche les notifications reçues et ouvre l'appli au toucher).
 * Sans service worker (dev, E2E), rien n'est proposé.
 */
@Injectable({ providedIn: 'root' })
export class PushPort {
  private readonly swPush = inject(SwPush, { optional: true });
  private readonly view = inject(DOCUMENT).defaultView;

  support(): PushSupport {
    const view = this.view;
    if (!view || !this.swPush?.isEnabled) return 'none';
    const features: object = view;
    if ('PushManager' in features && 'Notification' in features) return 'ready';
    // Sur iPhone, Safari ne reçoit de notifications qu'une fois l'appli sur l'écran d'accueil.
    const { userAgent, platform, maxTouchPoints } = view.navigator;
    return isIosSafari({ userAgent, platform, maxTouchPoints }) && !runsInstalled(view) ? 'needs-install' : 'none';
  }

  permission(): PushPermission {
    return this.view && 'Notification' in this.view ? Notification.permission : 'default';
  }

  /**
   * Prévient quand l'autorisation a pu changer hors de la page : au retour au premier plan (réglages du téléphone), et au changement que
   * le navigateur signale sans la quitter (réglages du site). Pour toute la vie de l'appli, rien à retirer.
   */
  watchPermission(onChange: () => void): void {
    const view = this.view;
    if (!view) return;
    view.document.addEventListener('visibilitychange', () => {
      if (view.document.visibilityState === 'visible') onChange();
    });
    view.navigator.permissions
      ?.query({ name: 'notifications' })
      .then(status => status.addEventListener('change', onChange))
      .catch(() => undefined);
  }

  /**
   * L'abonnement de ce navigateur. Sans service worker aux commandes (première visite, rechargement forcé), `SwPush` n'émet jamais rien :
   * on répond qu'il n'y en a pas plutôt que d'attendre sans fin. Avec `publicKey`, un abonnement pris sous une autre clé ne compte pas.
   */
  async current(publicKey?: string): Promise<BrowserSubscription | null> {
    const subscription = await this.raw();
    return publicKey && subscription && !signedBy(subscription, publicKey) ? null : toSubscription(subscription);
  }

  private async raw(): Promise<PushSubscription | null> {
    const worker = this.view?.navigator.serviceWorker;
    if (!this.swPush?.isEnabled || (worker && !worker.controller)) return null;
    return await firstValueFrom(this.swPush.subscription);
  }

  /** Demande l'autorisation puis abonne ce navigateur ; `null` si le joueur refuse ou ferme la demande. À appeler dans un toucher. */
  async subscribe(publicKey: string): Promise<BrowserSubscription | null> {
    if (!this.swPush?.isEnabled) return null;
    // Un abonnement pris sous une ancienne clé du serveur empêche le navigateur d'en prendre un autre.
    const stale = await this.raw();
    if (stale && !signedBy(stale, publicKey)) await this.swPush.unsubscribe();
    try {
      return toSubscription(await this.swPush.requestSubscription({ serverPublicKey: publicKey }));
    } catch (error) {
      if (this.permission() !== 'granted') return null;
      throw error;
    }
  }

  async unsubscribe(): Promise<void> {
    if (await this.raw()) await this.swPush?.unsubscribe();
  }
}

/** Vrai aussi quand le navigateur ne dit pas sous quelle clé l'abonnement a été pris. */
function signedBy(subscription: PushSubscription, publicKey: string): boolean {
  const used = subscription.options?.applicationServerKey;
  if (!used) return true;
  const text = btoa(String.fromCodePoint(...new Uint8Array(used))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  return text === publicKey;
}

function toSubscription(subscription: PushSubscription | null): BrowserSubscription | null {
  const json = subscription?.toJSON();
  return json?.endpoint && json.keys?.['p256dh'] && json.keys['auth']
    ? { endpoint: json.endpoint, p256dh: json.keys['p256dh'], auth: json.keys['auth'] }
    : null;
}
