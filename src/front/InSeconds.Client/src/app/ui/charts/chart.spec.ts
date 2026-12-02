import { Chart } from 'chart.js';
import { mountBarChart, resolveColor } from './chart';

const flag = globalThis.window as { __disableAnimations?: boolean };

describe('chart (façade Chart.js)', () => {
  let host: HTMLElement;
  let canvas: HTMLCanvasElement;

  beforeEach(() => {
    host = document.createElement('div');
    host.style.setProperty('--color-test', 'rgb(1 2 3)');
    host.style.height = '100px';
    host.style.width = '200px';
    canvas = document.createElement('canvas');
    host.append(canvas);
    document.body.append(host);
  });

  afterEach(() => {
    host.remove();
    delete flag.__disableAnimations;
  });

  it('lit la couleur dans le token, sous la forme var(--x) ou --x', () => {
    expect(resolveColor(canvas, 'var(--color-test)')).toBe('rgb(1 2 3)');
    expect(resolveColor(canvas, '--color-test')).toBe('rgb(1 2 3)');
  });

  it('un token inconnu ou un texte sans token revient tel quel', () => {
    expect(resolveColor(canvas, 'var(--nope-nope)')).toBe('var(--nope-nope)');
    expect(resolveColor(canvas, 'red')).toBe('red');
  });

  it('les séries arrivent au canvas, couleur résolue depuis le token, empilées', () => {
    flag.__disableAnimations = true;
    const handle = mountBarChart(canvas, { labels: ['a', 'b'], stacked: true, series: [{ label: 'x', color: 'var(--color-test)', values: [1, 2] }] });
    const chart = Chart.getChart(canvas)!;
    expect(chart.data.labels).toEqual(['a', 'b']);
    expect(chart.data.datasets[0].data).toEqual([1, 2]);
    expect(chart.data.datasets[0].backgroundColor).toBe('rgb(1 2 3)');
    expect((chart.options.scales!['x'] as { stacked?: boolean }).stacked).toBe(true);
    handle.destroy();
  });

  it("l'infobulle s'ouvre sur la colonne du jour (index, sans viser la barre) et ajoute un total aux barres empilées", () => {
    flag.__disableAnimations = true;
    const series = [{ label: 'x', color: 'var(--color-test)', values: [1, 0] }, { label: 'y', color: 'var(--color-test)', values: [2, null] }];
    const handle = mountBarChart(canvas, { labels: ['a', 'b'], stacked: true, totalLabel: 'Total', series });
    const chart = Chart.getChart(canvas)!;
    const tooltip = chart.options.plugins!.tooltip as { callbacks: { footer: (items: unknown[]) => string } };

    expect(chart.options.interaction).toEqual({ mode: 'index', intersect: false });
    expect(tooltip.callbacks.footer([{ parsed: { y: 1 } }, { parsed: { y: 2 } }])).toBe('Total : 3');
    expect(tooltip.callbacks.footer([{ parsed: { y: 1 } }])).toBe('');
    handle.destroy();
  });

  it('monte, met à jour et détruit le graphique sans erreur', () => {
    flag.__disableAnimations = true;
    const handle = mountBarChart(canvas, { labels: ['a', 'b'], stacked: true, series: [{ label: 'x', color: 'var(--color-test)', values: [1, 2] }] });
    handle.update({ labels: ['a', 'b', 'c'], stacked: false, series: [{ label: 'x', color: 'var(--color-test)', values: [1, 2, 3] }] });
    handle.refreshTheme();
    handle.destroy();
    expect(canvas.isConnected).toBe(true);
  });
});
