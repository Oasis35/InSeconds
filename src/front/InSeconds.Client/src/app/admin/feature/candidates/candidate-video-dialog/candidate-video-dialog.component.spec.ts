import { TestBed } from '@angular/core/testing';
import { ApplicationRef, Injector } from '@angular/core';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { ModalService } from '../../../../ui/modal/modal.service';
import { videoDetail } from '../../../data-access/testing/fake-catalogue-api';
import { VideoDetail } from '../../../domain/videos';
import { CandidateVideoDialogComponent } from './candidate-video-dialog.component';

describe('CandidateVideoDialogComponent', () => {
  function open(overrides: Partial<VideoDetail> = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    TestBed.inject(TranslateService).use('fr');
    const ref = TestBed.inject(ModalService).open<unknown, { video: VideoDetail }, CandidateVideoDialogComponent>(CandidateVideoDialogComponent, {
      data: { video: videoDetail({ title: 'Oasis - Wonderwall', channel: 'Oasis', views: 12_438_912, durationSeconds: 258, ...overrides }) },
      maxWidth: '42rem',
      injector: TestBed.inject(Injector),
    });
    ref.componentRef!.changeDetectorRef.detectChanges();
    const q = <T extends HTMLElement>(testid: string) => document.querySelector<T>(`[data-testid="${testid}"]`);
    return { ref, q, iframe: () => document.querySelector('iframe') };
  }

  it('crée l\'iframe à l\'ouverture seulement : nocookie, sans lecture automatique, sans image', () => {
    expect(document.querySelector('iframe')).toBeNull();

    const { iframe } = open();

    const frame = iframe()!;
    expect(frame.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=0&playsinline=1&rel=0');
    expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    expect(frame.getAttribute('allow')).toBe('encrypted-media; picture-in-picture; fullscreen');
    expect(frame.hasAttribute('allowfullscreen')).toBe(true);
    expect(frame.getAttribute('title')).toBe('Oasis - Wonderwall');
    expect(document.querySelector('img')).toBeNull();
  });

  it('un identifiant hostile ne donne aucune iframe', () => {
    for (const videoId of ['"><script>alert(1)</script>', 'https://evil.example/x', 'abc', '../../etc/passwd1']) {
      const { ref, iframe } = open({ videoId });
      expect(iframe()).toBeNull();
      ref.close();
      TestBed.resetTestingModule();
    }
  });

  it('l\'iframe est détruite à la fermeture : par la croix, par Échap, par un clic à côté', async () => {
    const byCross = open();
    expect(document.querySelector('iframe')).not.toBeNull();
    byCross.q('video-dialog-close')!.click();
    await vi.waitFor(() => expect(document.querySelector('iframe')).toBeNull());
    TestBed.resetTestingModule();

    const byEscape = open();
    document.querySelector('.cdk-dialog-container')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }));
    await vi.waitFor(() => expect(document.querySelector('iframe')).toBeNull());
    TestBed.resetTestingModule();

    const byBackdrop = open();
    document.querySelector<HTMLElement>('.cdk-overlay-backdrop')!.click();
    await vi.waitFor(() => expect(document.querySelector('iframe')).toBeNull());
  });

  it('le titre et la croix (44 px) sont au-dessus du lecteur, rien devant lui', () => {
    const { q, iframe } = open();

    const title = q('video-dialog-title')!;
    const close = q<HTMLButtonElement>('video-dialog-close')!;
    const frame = iframe()!;
    expect(title.textContent).toContain('Oasis - Wonderwall');
    expect(close.className).toContain('w-11');
    expect(close.className).toContain('h-11');
    expect(close.compareDocumentPosition(frame) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(title.compareDocumentPosition(frame) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Aucun élément positionné par-dessus le lecteur.
    expect(document.querySelector('app-candidate-video-dialog [class*="absolute"], app-candidate-video-dialog [class*="fixed"]')).toBeNull();
    expect(frame.parentElement!.querySelectorAll('iframe')).toHaveLength(1);
  });

  // Un test unitaire ne mesure pas le rendu réel : styles.scss (marges, pleine largeur du téléphone, alignement en haut) n'est pas chargé ici, et la
  // taille finale (environ 640 x 360 au PC, largeur de l'écran moins 2 px au téléphone) dépend de la fenêtre. On vérifie le contrat posé sur l'iframe.
  it('le lecteur est en 16:9, de 200 x 200 px au moins, sur toute la largeur de la fenêtre', () => {
    const frame = open().iframe()!;

    expect(frame.style.aspectRatio.replace(/\s/g, '')).toBe('16/9');
    expect(frame.style.minHeight).toBe('200px');
    expect(frame.style.minWidth).toBe('200px');
    expect(frame.className).toContain('w-full');
  });

  it('la croix est un bouton de la DA (appButton) de 44 px, sans fond ni couleur en dur', () => {
    const close = open().q<HTMLButtonElement>('video-dialog-close')!;

    expect(close.classList).toContain('app-button');
    expect(close.className).toContain('w-11!');
    expect(close.className).toContain('h-11!');
    expect(close.className).not.toContain('rounded-full');
    expect(close.className).not.toContain('white');
    expect(close.getAttribute('style')).toBeNull();
  });

  it('dessous : chaîne, durée, vues en entier, lien « Ouvrir sur YouTube » dans un nouvel onglet, et la note de l\'extrait Deezer', () => {
    const { q } = open();

    expect(q('video-dialog-meta')!.textContent).toContain('Oasis');
    expect(q('video-dialog-meta')!.textContent).toContain('4:18');
    expect(q('video-dialog-views')!.textContent!.replace(/\s/g, ' ')).toBe('12 438 912');
    const link = q<HTMLAnchorElement>('video-dialog-open')!;
    expect(link.getAttribute('href')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(q('video-dialog-note')!.textContent).toContain('admin.candidates.youtube.deezerPaused');
  });

  it('les vues absentes ne s\'affichent pas', () => {
    expect(open({ views: null }).q('video-dialog-views')).toBeNull();
  });

  it('la fenêtre est reliée à son titre pour les lecteurs d\'écran', () => {
    const { q } = open();
    TestBed.inject(ApplicationRef).tick();

    const container = document.querySelector('.cdk-dialog-container')!;
    expect(container.getAttribute('aria-labelledby')).toBe(q('video-dialog-title')!.id);
  });
});
