import type { Mock } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ClipboardService } from '../clipboard/clipboard.service';
import { ErrorReportingService } from '../errors/error-reporting.service';
import { SHARE_LINK, ShareService } from './share.service';

describe('ShareService', () => {
  let copy: Mock;
  let report: Mock;
  let service: ShareService;
  const realShare = Object.getOwnPropertyDescriptor(navigator, 'share');

  beforeEach(() => {
    copy = vi.fn().mockResolvedValue(true);
    report = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        ShareService,
        { provide: ClipboardService, useValue: { copy } },
        { provide: ErrorReportingService, useValue: { report } },
      ],
    });
    service = TestBed.inject(ShareService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (realShare) Object.defineProperty(navigator, 'share', realShare);
    else delete (navigator as { share?: unknown }).share;
  });

  const setShare = (share: ((data: ShareData) => Promise<void>) | undefined) =>
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
  const setTouch = (coarse: boolean) =>
    vi.spyOn(window, 'matchMedia').mockImplementation(query => ({ matches: coarse && query === '(pointer: coarse)' }) as MediaQueryList);

  it("ouvre le menu du téléphone sur écran tactile, sans rien copier", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    setShare(share);
    setTouch(true);
    expect(await service.share('texte')).toBe('shared');
    expect(share).toHaveBeenCalledWith({ text: 'texte' });
    expect(copy).not.toHaveBeenCalled();
  });

  it('menu fermé par le joueur : ni copie, ni remontée', async () => {
    setShare(() => Promise.reject(new DOMException('annulé', 'AbortError')));
    setTouch(true);
    expect(await service.share('texte')).toBe('cancelled');
    expect(copy).not.toHaveBeenCalled();
    expect(report).not.toHaveBeenCalled();
  });

  it("menu en échec : copie à la place, remonte le type d'erreur sans le texte", async () => {
    setShare(() => Promise.reject(new DOMException('refusé', 'NotAllowedError')));
    setTouch(true);
    expect(await service.share('texte secret')).toBe('copied');
    expect(copy).toHaveBeenCalledWith('texte secret');
    expect(report).toHaveBeenCalledOnce();
    expect(report.mock.calls[0][0].message).toContain('NotAllowedError');
    expect(report.mock.calls[0][0].message).not.toContain('texte secret');
  });

  it("menu en échec puis copie refusée : échec", async () => {
    setShare(() => Promise.reject(new DOMException('refusé', 'NotAllowedError')));
    setTouch(true);
    copy.mockResolvedValue(false);
    expect(await service.share('texte')).toBe('failed');
  });

  it("sur ordinateur, copie même si le navigateur a un menu de partage", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    setShare(share);
    setTouch(false);
    expect(await service.share('texte')).toBe('copied');
    expect(share).not.toHaveBeenCalled();
  });

  it('sans menu de partage, copie', async () => {
    setShare(undefined);
    setTouch(true);
    expect(await service.share('texte')).toBe('copied');
  });

  it("le lien partagé est l'adresse du défi (/daily) marquée utm_source=share", () => {
    expect(SHARE_LINK).toMatch(/^https?:\/\/[^/]+\/daily\?utm_source=share$/);
  });

  describe('un fichier', () => {
    const file = new File(['x'], 'image.png', { type: 'image/png' });
    const realCanShare = Object.getOwnPropertyDescriptor(navigator, 'canShare');
    let click: Mock;

    beforeEach(() => {
      click = vi.fn();
      vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(click);
    });
    afterEach(() => {
      if (realCanShare) Object.defineProperty(navigator, 'canShare', realCanShare);
      else delete (navigator as { canShare?: unknown }).canShare;
    });
    const setCanShare = (value: boolean) => Object.defineProperty(navigator, 'canShare', { value: () => value, configurable: true });

    it('par le menu du téléphone quand il prend les fichiers', async () => {
      const share = vi.fn().mockResolvedValue(undefined);
      setShare(share);
      setCanShare(true);
      setTouch(true);
      expect(await service.shareFile(file)).toBe('shared');
      expect(share).toHaveBeenCalledWith({ files: [file] });
      expect(click).not.toHaveBeenCalled();
    });

    it.each([
      ['sur ordinateur', false, true],
      ['sans partage de fichiers', true, false],
    ])('enregistré %s', async (_, touch, files) => {
      const share = vi.fn();
      setShare(share);
      setCanShare(files);
      setTouch(touch);
      expect(await service.shareFile(file)).toBe('downloaded');
      expect(share).not.toHaveBeenCalled();
      expect(click).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['AbortError', 'cancelled', 0],
      ['NotAllowedError', 'downloaded', 1],
    ])('menu en échec (%s) : %s', async (name, outcome, downloads) => {
      setShare(() => Promise.reject(new DOMException('x', name)));
      setCanShare(true);
      setTouch(true);
      expect(await service.shareFile(file)).toBe(outcome);
      expect(click).toHaveBeenCalledTimes(downloads);
    });
  });
});
