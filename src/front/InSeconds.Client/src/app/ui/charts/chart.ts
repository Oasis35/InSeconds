import { BarController, BarElement, CategoryScale, Chart, LinearScale, Tooltip } from 'chart.js';
import { motionReduced } from '../motion/reduced-motion';

// Seul fichier de l'app qui importe `chart.js` (`npm run lint:arch`, `check-library-facades.mjs`) : les écrans passent par
// `ui/charts/bar-chart`, comme GSAP passe par `ui/motion`. Seuls les morceaux utilisés sont enregistrés (le reste ne part pas dans le bundle).
Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);

/** Une série de barres : son libellé (déjà traduit), un token de couleur (`var(--color-violet)` ou `--color-violet`) et une valeur par étiquette. */
export interface BarSeriesSpec {
  label: string;
  color: string;
  /** Une valeur par étiquette ; `null` : pas de donnée ce jour-là (aucune barre, le tableau lisible dit « - »). */
  values: readonly (number | null)[];
}

export interface BarChartSpec {
  labels: readonly string[];
  series: readonly BarSeriesSpec[];
  /** Les séries s'empilent (une barre par étiquette) ; sinon elles se mettent côte à côte. */
  stacked: boolean;
  /** Le libellé (déjà traduit) de la ligne « total » de l'infobulle d'une barre empilée ; sans lui, pas de total. */
  totalLabel?: string;
}

export interface ChartHandle {
  update(spec: BarChartSpec): void;
  /** Relit les couleurs des tokens (changement de thème). */
  refreshTheme(): void;
  destroy(): void;
}

const TOKEN = /var\(\s*(--[\w-]+)/;

/** La valeur calculée d'un token sur l'élément ; jamais de hex écrit en dur, un token inconnu rend le texte tel quel. */
export function resolveColor(element: Element, token: string): string {
  const name = TOKEN.exec(token)?.[1] ?? (token.startsWith('--') ? token : null);
  if (!name) return token;
  return getComputedStyle(element).getPropertyValue(name).trim() || token;
}

/**
 * Les barres d'un graphique : couleurs lues dans les tokens, animation coupée en mouvement réduit, aucune interaction au-delà de l'infobulle.
 * L'infobulle s'ouvre au toucher (ou au survol) de **la colonne du jour**, pas seulement de la barre : un jour à zéro, dont la barre est
 * invisible, se lit aussi, et un doigt n'a pas à viser un trait de 2 px.
 */
export function mountBarChart(canvas: HTMLCanvasElement, initial: BarChartSpec): ChartHandle {
  let spec = initial;
  const data = () => ({
    labels: [...spec.labels],
    datasets: spec.series.map(s => ({
      label: s.label,
      data: [...s.values],
      backgroundColor: resolveColor(canvas, s.color),
      borderRadius: spec.stacked ? 0 : 3,
      maxBarThickness: 28,
    })),
  });
  const options = () => {
    const muted = resolveColor(canvas, '--text-muted');
    const grid = resolveColor(canvas, '--text-sep');
    const text = resolveColor(canvas, '--text-hi');
    const font = { family: resolveColor(canvas, '--font-body'), size: 11 };
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: motionReduced() ? (false as const) : { duration: 300 },
      interaction: { mode: 'index' as const, intersect: false },
      scales: {
        x: { stacked: spec.stacked, grid: { display: false }, border: { color: grid }, ticks: { color: muted, font, maxRotation: 0, autoSkip: true, maxTicksLimit: 6 } },
        y: { stacked: spec.stacked, beginAtZero: true, border: { display: false }, grid: { color: grid }, ticks: { color: muted, font, precision: 0, maxTicksLimit: 4 } },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: resolveColor(canvas, '--bg-surface-2'), titleColor: text, bodyColor: text,
          borderColor: resolveColor(canvas, '--border-medium'), borderWidth: 1, padding: 8, cornerRadius: 8,
          footerColor: text,
          callbacks: {
            footer: (items: readonly { parsed: { y: number | null } }[]) =>
              spec.stacked && spec.totalLabel && items.length > 1
                ? `${spec.totalLabel} : ${items.reduce((sum, item) => sum + (item.parsed.y ?? 0), 0)}`
                : '',
          },
        },
      },
    };
  };

  const chart = new Chart(canvas, { type: 'bar', data: data(), options: options() });
  return {
    update(next) {
      spec = next;
      chart.data = data();
      chart.options = options();
      chart.update();
    },
    refreshTheme() {
      chart.data = data();
      chart.options = options();
      chart.update('none');
    },
    destroy() {
      chart.destroy();
    },
  };
}
