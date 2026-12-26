import { Injectable, InjectionToken, inject } from '@angular/core';
import type { HubConnection } from '@microsoft/signalr';
import type { LiveStateResponse } from '../../api/live/api.generated';
import { environment } from '../../../environments/environment';
import { LiveState } from '../domain/live-state';
import { toState } from './live.api';

export const LIVE_HUB_PATH = '/api/live/hub';

/** Après un échec ou une coupure, la connexion n'est redemandée qu'après un délai qui double, jusqu'à ce plafond. */
export const RETRY_MIN_MS = 2000;
export const RETRY_MAX_MS = 30_000;
/** Une connexion qui a tenu aussi longtemps remet le délai à zéro (une porte refusée coupe aussitôt après l'ouverture). */
export const STABLE_MS = 30_000;

/** La bibliothèque n'est chargée qu'à la première connexion : ni l'accueil ni le reste de l'app ne la portent. */
export const SIGNALR = new InjectionToken('SIGNALR', { providedIn: 'root', factory: () => () => import('@microsoft/signalr') });

/**
 * Le direct du live : le serveur pousse l'état du train dès qu'il change. Il n'envoie rien, et une connexion qui ne s'établit pas ou qui tombe n'est pas
 * une erreur : le store relit l'état, et redemande la connexion à une relecture suivante, de moins en moins souvent.
 */
@Injectable()
export class LiveFeed {
  private readonly load = inject(SIGNALR);
  private connection: HubConnection | null = null;
  private opening = false;
  /** Monte à chaque fermeture : une connexion encore en train de s'ouvrir se referme d'elle-même. */
  private epoch = 0;
  private delay = 0;
  private retryAt = 0;
  private receive: (state: LiveState) => void = () => undefined;

  get connected(): boolean {
    return this.connection !== null;
  }

  onState(receive: (state: LiveState) => void): void {
    this.receive = receive;
  }

  /** Se connecte si ce n'est pas déjà fait ; sans effet tant qu'une connexion est ouverte ou s'ouvre. */
  async open(): Promise<void> {
    if (this.connection || this.opening || performance.now() < this.retryAt) return;
    const epoch = this.epoch;
    this.opening = true;
    try {
      const { HubConnectionBuilder, HttpTransportType, LogLevel } = await this.load();
      const connection = new HubConnectionBuilder()
        .withUrl(`${environment.apiUrl}${LIVE_HUB_PATH}`, { transport: HttpTransportType.WebSockets, skipNegotiation: true })
        .configureLogging(LogLevel.None)
        .build();
      connection.on('state', (response: LiveStateResponse) => this.receive(toState(response)));
      let openedAt = 0;
      // La coupure peut arriver avant même qu'on ait gardé la connexion.
      let dropped = false;
      connection.onclose(() => {
        dropped = true;
        if (this.connection !== connection) return;
        this.connection = null;
        if (performance.now() - openedAt >= STABLE_MS) this.delay = 0;
        this.backOff();
      });
      await connection.start();
      openedAt = performance.now();
      if (epoch !== this.epoch) await connection.stop();
      else if (dropped) this.backOff();
      else this.connection = connection;
    } catch {
      // Réseau, direct refusé, bibliothèque non chargée : la relecture de l'état prend le relais.
      if (epoch === this.epoch) this.backOff();
    } finally {
      this.opening = false;
    }
  }

  close(): void {
    this.epoch++;
    this.delay = 0;
    this.retryAt = 0;
    const connection = this.connection;
    this.connection = null;
    void connection?.stop();
  }

  private backOff(): void {
    this.delay = Math.min(RETRY_MAX_MS, Math.max(RETRY_MIN_MS, this.delay * 2));
    this.retryAt = performance.now() + this.delay;
  }
}
