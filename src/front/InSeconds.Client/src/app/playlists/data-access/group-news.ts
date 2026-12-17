import { Injectable, inject, signal } from '@angular/core';
import { StoragePort } from '../../core/storage/storage.port';
import { GroupAlert, GroupSeen, parseSeen, withBaseline, withSeen } from '../domain/group-alert';

/** Ce que le navigateur retient des défis de groupe déjà vus : par défi, combien avaient joué (rien n'est envoyé au serveur, ni partagé entre appareils). */
export const GROUP_SEEN_KEY = 'inseconds.playlists.groupSeen';

/**
 * Le « du neuf » des défis de groupe : la tuile de l'accueil et l'onglet « Défis de groupe » de « Tes playlists » le lisent ici. `sync` note l'état d'un défi vu pour la
 * première fois (ce qu'on découvre en arrivant n'est pas du neuf), `markSeen` quand le joueur ouvre l'onglet. À la racine : les deux écrans partagent le même état.
 */
@Injectable({ providedIn: 'root' })
export class GroupNews {
  private readonly storage = inject(StoragePort);
  readonly seen = signal<GroupSeen>(parseSeen(this.storage.get(GROUP_SEEN_KEY)));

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
