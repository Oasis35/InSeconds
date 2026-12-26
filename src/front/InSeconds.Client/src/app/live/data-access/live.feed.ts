import { Injectable, InjectionToken, inject } from '@angular/core';
import type { HubConnection } from '@microsoft/signalr';
import type { LiveStateResponse } from '../../api/live/api.generated';
import { environment } from '../../../environments/environment';
import { LiveState } from '../domain/live-state';
import { toState } from './live.api';

export const LIVE_HUB_PATH = '/api/live/hub';

/** La bibliothèque n'est chargée qu'à la première connexion : ni l'accueil ni le reste de l'app ne la portent. */
export const SIGNALR = new InjectionToken('SIGNALR', { providedIn: 'root', factory: () => () => import('@microsoft/signalr') });

/**
 * Le direct du live : le serveur pousse l'état du train dès qu'il change. Il n'envoie rien, et une connexion qui ne s'établit pas ou qui tombe n'est pas
 * une erreur : le store relit l'état, et redemande la connexion à la relecture suivante.
 */
@Injectable()
export class LiveFeed {
  private readonly load = inject(SIGNALR);
  private connection: HubConnection | null = null;
  private opening = false;
  /** Monte à chaque fermeture : une connexion encore en train de s'ouvrir se referme d'elle-même. */
  private epoch = 0;
  private receive: (state: LiveState) => void = () => undefined;

  get connected(): boolean {
    return this.connection !== null;
  }

  onState(receive: (state: LiveState) => void): void {
    this.receive = receive;
  }

  /** Se connecte si ce n'est pas déjà fait ; sans effet tant qu'une connexion est ouverte ou s'ouvre. */
  async open(): Promise<void> {
    if (this.connection || this.opening) return;
    const epoch = this.epoch;
    this.opening = true;
    try {
      const { HubConnectionBuilder, HttpTransportType, LogLevel } = await this.load();
      const connection = new HubConnectionBuilder()
        .withUrl(`${environment.apiUrl}${LIVE_HUB_PATH}`, { transport: HttpTransportType.WebSockets, skipNegotiation: true })
        .configureLogging(LogLevel.None)
        .build();
      connection.on('state', (response: LiveStateResponse) => this.receive(toState(response)));
      connection.onclose(() => {
        if (this.connection === connection) this.connection = null;
      });
      await connection.start();
      if (epoch === this.epoch) this.connection = connection;
      else await connection.stop();
    } catch {
      // Réseau, direct refusé, bibliothèque non chargée : la relecture de l'état prend le relais.
    } finally {
      this.opening = false;
    }
  }

  close(): void {
    this.epoch++;
    const connection = this.connection;
    this.connection = null;
    void connection?.stop();
  }
}
