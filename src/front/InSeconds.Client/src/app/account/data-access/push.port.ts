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

  async current(): Promise<BrowserSubscription | null> {
    if (!this.swPush?.isEnabled) return null;
    return toSubscription(await firstValueFrom(this.swPush.subscription));
  }

  /** Demande l'autorisation puis abonne ce navigateur ; `null` si le joueur refuse ou ferme la demande. À appeler dans un toucher. */
  async subscribe(publicKey: string): Promise<BrowserSubscription | null> {
    if (!this.swPush?.isEnabled) return null;
    try {
      return toSubscription(await this.swPush.requestSubscription({ serverPublicKey: publicKey }));
    } catch (error) {
      if (this.permission() !== 'granted') return null;
      throw error;
    }
  }

  async unsubscribe(): Promise<void> {
    if (await this.current()) await this.swPush?.unsubscribe();
  }
}

function toSubscription(subscription: PushSubscription | null): BrowserSubscription | null {
  const json = subscription?.toJSON();
  return json?.endpoint && json.keys?.['p256dh'] && json.keys['auth']
    ? { endpoint: json.endpoint, p256dh: json.keys['p256dh'], auth: json.keys['auth'] }
    : null;
}
