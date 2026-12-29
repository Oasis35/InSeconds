import { Injectable, computed, inject, signal } from '@angular/core';
import { StoragePort } from '../../core/storage/storage.port';
import { BellSeen, GroupAlert, GroupSeen, bellAlerts, isUnread, parseBellSeen, parseSeen, withBaseline, withBellRead, withSeen } from '../domain/group-alert';

/** Ce que le navigateur retient des défis de groupe déjà vus : par défi, combien avaient joué (rien n'est envoyé au serveur, ni partagé entre appareils). */
export const GROUP_SEEN_KEY = 'inseconds.playlists.groupSeen';

/** Ce que le joueur a lu dans la cloche de l'accueil : par défi (reçu ou envoyé), combien d'autres avaient joué. */
export const BELL_SEEN_KEY = 'inseconds.playlists.bellSeen';

/**
 * Le « du neuf » des défis de groupe : l'accueil et l'onglet « Défis de groupe » de « Tes playlists » le partagent ici. `sync` note l'état d'un défi vu pour la
 * première fois (ce qu'on découvre en arrivant n'est pas du neuf), `markSeen` quand le joueur ouvre l'onglet. À la racine : les deux écrans partagent le même état.
 * Il porte aussi ce que « Tes défis » a lu sur l'accueil (`alerts`), pour la cloche de l'en-tête, ce qu'elle liste, et ce que le joueur y a lu (`bellSeen`).
 */
@Injectable({ providedIn: 'root' })
export class GroupNews {
  private readonly storage = inject(StoragePort);
  readonly seen = signal<GroupSeen>(parseSeen(this.storage.get(GROUP_SEEN_KEY)));

  /** La dernière lecture des défis par l'accueil : la cloche la lit, sans refaire l'appel. */
  readonly alerts = signal<readonly GroupAlert[]>([]);
  readonly bellSeen = signal<BellSeen>(parseBellSeen(this.storage.get(BELL_SEEN_KEY)));

  /** Ce que la cloche liste, et ce qui n'y est pas lu. */
  readonly bellItems = computed(() => bellAlerts(this.alerts()));
  readonly unread = computed(() => this.bellItems().filter(alert => isUnread(alert, this.bellSeen())));

  private readonly _known = signal(false);
  /** Les défis ont été lus : sans ça, une liste vide ne veut pas dire « rien de neuf ». */
  readonly known = this._known.asReadonly();

  publish(alerts: readonly GroupAlert[]): void {
    this.alerts.set(alerts);
    this._known.set(true);
  }

  /** Déconnexion : la cloche ne garde pas les défis du compte d'avant. */
  forget(): void {
    this.alerts.set([]);
    this._known.set(false);
  }

  /** Une ligne de la cloche vient d'être touchée. */
  markRead(alert: GroupAlert): void {
    this.read([alert]);
  }

  /** « Tout marquer comme lu ». */
  markAllRead(): void {
    this.read(this.unread());
  }

  private read(alerts: readonly GroupAlert[]): void {
    const next = withBellRead(this.bellSeen(), alerts, this.bellItems());
    this.bellSeen.set(next);
    this.storage.set(BELL_SEEN_KEY, JSON.stringify(next));
  }

  /** À chaque lecture des défis : les défis nouveaux entrent sans faire de neuf, ceux qui ne sont plus listés sortent. */
  sync(alerts: readonly GroupAlert[]): void {
    this.write(withBaseline(this.seen(), alerts));
  }

  /** Le joueur a ouvert l'onglet : tout ce qui est listé est vu. */
  markSeen(alerts: readonly GroupAlert[]): void {
    this.write(withSeen(alerts));
  }

  private write(next: GroupSeen): void {
    if (JSON.stringify(next) === JSON.stringify(this.seen())) return;
    this.seen.set(next);
    this.storage.set(GROUP_SEEN_KEY, JSON.stringify(next));
  }
}
