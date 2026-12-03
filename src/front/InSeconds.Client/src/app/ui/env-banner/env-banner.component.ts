import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

/**
 * Bandeau « DEV » en haut de toutes les pages, affiché uniquement sur le staging
 * (dev.inseconds.cc) : `App` lui passe `environment.name`, qui ne vaut 'staging' que dans
 * le build de configuration staging. Même rendu que le bandeau des emails du staging
 * (RedirectingEmailSender côté back). Hauteur fixe (2 rem) : les pages la retranchent de 100dvh par `--env-banner-h`. Non cliquable.
 */
@Component({
  selector: 'app-env-banner',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './env-banner.component.html',
})
export class EnvBannerComponent {
  readonly environmentName = input.required<string>();

  protected readonly visible = computed(() => this.environmentName() === 'staging');

  constructor() {
    // La hauteur du bandeau (2 rem, `--env-banner-h` dans styles.scss) sort du calcul des pages « plein écran » (`min-h-app`, `h-app`).
    const root = inject(DOCUMENT).documentElement;
    effect(() => root.classList.toggle('has-env-banner', this.visible()));
  }
}
