import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** À qui est le bloc, donc sa couleur : le joueur (ambre), les autres (violet), l'écoute (cyan). */
export type BlockTone = 'me' | 'others' | 'listen';

const TONES: Readonly<Record<BlockTone, string>> = { me: 'var(--rgb-accent-3)', others: 'var(--rgb-violet)', listen: 'var(--rgb-accent-2)' };

/**
 * La petite tuile qui ouvre un bloc, à gauche de son titre : un mot court en haut et un vrai chiffre dessous (« mer. / 23 », « joué / 2/5 »), à la couleur
 * de celui dont parle le bloc. Le chiffre rétrécit quand il est long (« 19/23 »). Sans `label`, elle est muette pour un lecteur d'écran : à réserver au chiffre déjà dit à côté.
 */
@Component({
  selector: 'app-block-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'flex size-13 shrink-0 flex-col items-center justify-center rounded-(--radius-button)',
    '[style.--tone]': 'color()',
    '[attr.role]': "label() ? 'img' : null",
    '[attr.aria-label]': 'label() || null',
    '[attr.aria-hidden]': "label() ? null : 'true'",
  },
  styles: `
    :host { border: 1px solid rgb(var(--tone) / 0.6); background: rgb(var(--tone) / 0.12); color: rgb(var(--tone)); }
    b { font-family: var(--font-score); }
  `,
  template: `
    <span class="text-xs leading-none whitespace-nowrap text-(--text-muted)" aria-hidden="true">{{ top() }}</span>
    <b class="leading-[1.1] font-extrabold whitespace-nowrap tabular-nums" [class]="size()" aria-hidden="true" data-testid="block-tile-value">{{ value() }}</b>
  `,
})
export class BlockTileComponent {
  /** Le mot du haut, en un souffle (« joué », « à jouer »). */
  readonly top = input.required<string>();
  readonly value = input.required<string | number>();
  readonly tone = input<BlockTone>('me');
  /** Ce que dit un lecteur d'écran (« 2 sur 5 ont joué »). */
  readonly label = input('');

  protected readonly color = computed(() => TONES[this.tone()]);
  protected readonly size = computed(() => {
    const length = String(this.value()).length;
    if (length <= 3) return 'text-[22px]';
    return length === 4 ? 'text-[17px]' : 'text-[15px]';
  });
}
