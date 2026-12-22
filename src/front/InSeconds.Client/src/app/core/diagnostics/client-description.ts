import { DOCUMENT, Injectable, inject } from '@angular/core';
import { DEPLOYED_AT, FRONT_COMMIT } from '../build/deployed-at';
import { LanguageService } from '../i18n/language.service';
import { runsInstalled } from '../pwa/install-environment';

/** Ce que l'application dit d'elle-même quand le joueur signale un problème : rien qui l'identifie. */
export interface ClientInfo {
  /** La date de construction et le commit ; absent d'un build local. */
  readonly appVersion?: string;
  readonly language: string;
  /** La taille de la fenêtre, et si le jeu est installé. Le navigateur et le système, eux, viennent de l'en-tête `User-Agent`, côté serveur. */
  readonly device: string;
}

@Injectable({ providedIn: 'root' })
export class ClientDescription {
  private readonly document = inject(DOCUMENT);
  private readonly language = inject(LanguageService);

  describe(): ClientInfo {
    const view = this.document.defaultView;
    const size = `${view?.innerWidth ?? 0}x${view?.innerHeight ?? 0}`;
    return {
      appVersion: versionLabel(DEPLOYED_AT, FRONT_COMMIT),
      language: this.language.current(),
      device: runsInstalled(view) ? `${size}, application installée` : size,
    };
  }
}

/** « 2026-12-20T08:00:00Z (6545ef50a) » ; sans date de construction, rien. */
export function versionLabel(deployedAt: string | null, commit: string | null): string | undefined {
  if (deployedAt === null) return undefined;
  return commit === null ? deployedAt : `${deployedAt} (${commit.slice(0, 9)})`;
}
