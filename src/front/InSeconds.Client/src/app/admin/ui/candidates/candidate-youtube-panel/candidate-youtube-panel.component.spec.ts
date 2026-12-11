import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { videoDetail } from '../../../data-access/testing/fake-catalogue-api';
import { VideoFlow } from '../../../domain/videos';
import { CandidateYoutubePanelComponent } from './candidate-youtube-panel.component';

describe('CandidateYoutubePanelComponent', () => {
  function render(inputs: Record<string, unknown> = {}) {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(CandidateYoutubePanelComponent);
    fixture.componentRef.setInput('presentation', 'found');
    fixture.componentRef.setInput('videoId', 'dQw4w9WgXcQ');
    fixture.componentRef.setInput('artist', 'Oasis');
    fixture.componentRef.setInput('title', 'Wonderwall');
    fixture.componentRef.setInput('video', videoDetail());
    for (const [name, v] of Object.entries(inputs)) fixture.componentRef.setInput(name, v);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const calls = { watch: 0, preview: [] as string[], save: [] as string[], remove: 0, reset: 0 };
    const c = fixture.componentInstance;
    c.watchVideo.subscribe(() => calls.watch++);
    c.previewRequested.subscribe(v => calls.preview.push(v));
    c.saveRequested.subscribe(v => calls.save.push(v));
    c.removeRequested.subscribe(() => calls.remove++);
    c.flowReset.subscribe(() => calls.reset++);
    const q = (id: string) => el.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    const click = (id: string) => { q(id)!.click(); fixture.detectChanges(); };
    const type = (text: string) => {
      const field = q('candidate-youtube-field') as HTMLInputElement;
      field.value = text;
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    const flow = (value: Partial<VideoFlow>) => {
      fixture.componentRef.setInput('flow', { candidateId: 1, preview: null, errorKey: null, working: null, ...value });
      fixture.detectChanges();
    };
    return { fixture, el, q, click, type, flow, calls };
  }

  it('montre la vidéo trouvée : titre, chaîne, durée, vues en entier, heure de lecture, et toutes les actions', () => {
    const { q } = render({ video: videoDetail({ title: 'Wonderwall', channel: 'Oasis', durationSeconds: 258, views: 12_438_912 }) });

    expect(q('candidate-youtube-panel')!.getAttribute('data-variant')).toBe('found');
    expect(q('candidate-youtube-logo')).not.toBeNull();
    // Logos décoratifs (l'icône seule sur mobile, le logo complet sur PC) : le nom vient d'un texte traduit, jamais d'un alt en dur.
    const logos = Array.from(q('candidate-youtube-logo')!.querySelectorAll('img'));
    expect(logos.map(i => i.getAttribute('src'))).toEqual(['logos/youtube-icon.png', 'logos/youtube-logo.png']);
    expect(logos.every(i => i.getAttribute('alt') === '' && i.getAttribute('aria-hidden') === 'true')).toBe(true);
    expect(q('candidate-youtube-panel')!.querySelector('.sr-only')!.textContent).toContain('admin.candidates.dataSource.youtube');
    expect(q('candidate-youtube-title')!.textContent).toContain('Wonderwall');
    const meta = q('candidate-youtube-meta')!.textContent!;
    expect(meta).toContain('Oasis');
    expect(meta).toContain('4:18');
    expect(q('candidate-youtube-read-at')).not.toBeNull();
    expect(q('candidate-youtube-stale')).toBeNull();
    expect((q('candidate-youtube-watch') as HTMLButtonElement).disabled).toBe(false);
    expect(q('candidate-youtube-change')).not.toBeNull();
    expect(q('candidate-youtube-remove')).not.toBeNull();
  });

  it('écrit les vues en entier, séparateur de milliers compris, jamais abrégées', () => {
    const { q } = render({ video: videoDetail({ views: 12_438_912 }) });

    expect(q('candidate-youtube-views')!.textContent!.replace(/\s/g, '')).toBe('12438912');
  });

  it('marque la valeur périmée', () => {
    const { q } = render({ video: videoDetail({ stale: true }) });

    expect(q('candidate-youtube-stale')).not.toBeNull();
  });

  it('« Ouvrir sur YouTube » et « Chercher sur YouTube » s\'ouvrent dans un nouvel onglet, sans référent', () => {
    const { q } = render();

    const open = q('candidate-youtube-open') as HTMLAnchorElement;
    expect(open.getAttribute('href')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(open.target).toBe('_blank');
    expect(open.rel).toBe('noopener noreferrer');
    const search = q('candidate-youtube-search') as HTMLAnchorElement;
    expect(search.getAttribute('href')).toBe('https://www.youtube.com/results?search_query=Oasis%20Wonderwall');
    expect(search.target).toBe('_blank');
    expect(search.rel).toBe('noopener noreferrer');
  });

  it('« Voir la vidéo » demande le lecteur', () => {
    const { click, calls } = render();

    click('candidate-youtube-watch');

    expect(calls.watch).toBe(1);
  });

  it('une vidéo non embarquable : « Voir la vidéo » grisé et sa raison écrite dessous', () => {
    const { q, click, calls } = render({ video: videoDetail({ embeddable: false }) });

    expect((q('candidate-youtube-watch') as HTMLButtonElement).disabled).toBe(true);
    expect(q('candidate-youtube-watch-reason')).not.toBeNull();
    expect(q('candidate-youtube-open')).not.toBeNull();
    click('candidate-youtube-watch');
    expect(calls.watch).toBe(0);
  });

  it('plusieurs vidéos : la phrase, la provisoire montrée, aucun bouton pour la valider', () => {
    const { q, el } = render({ presentation: 'ambiguous' });

    expect(q('candidate-youtube-panel')!.getAttribute('data-variant')).toBe('ambiguous');
    expect(q('candidate-youtube-sentence')).not.toBeNull();
    expect(q('candidate-youtube-title')).not.toBeNull();
    expect(q('candidate-youtube-confirm')).toBeNull();
    expect(el.querySelectorAll('button')).toHaveLength(3);
  });

  it('introuvable : seulement « Changer la vidéo » et « Chercher sur YouTube »', () => {
    const { q } = render({ presentation: 'missing', videoId: null, video: null });

    expect(q('candidate-youtube-panel')!.getAttribute('data-variant')).toBe('missing');
    expect(q('candidate-youtube-sentence')).not.toBeNull();
    expect(q('candidate-youtube-change')).not.toBeNull();
    expect(q('candidate-youtube-search')).not.toBeNull();
    expect(q('candidate-youtube-open')).toBeNull();
    expect(q('candidate-youtube-watch')).toBeNull();
    expect(q('candidate-youtube-remove')).toBeNull();
  });

  it('disparue : la phrase, « Changer », « Chercher » et « Retirer », ni lecture ni ouverture sans détail', () => {
    const { q } = render({ presentation: 'gone', video: null });

    expect(q('candidate-youtube-panel')!.getAttribute('data-variant')).toBe('gone');
    expect(q('candidate-youtube-sentence')).not.toBeNull();
    expect(q('candidate-youtube-change')).not.toBeNull();
    expect(q('candidate-youtube-search')).not.toBeNull();
    expect(q('candidate-youtube-remove')).not.toBeNull();
    expect(q('candidate-youtube-watch')).toBeNull();
  });

  it('en lecture : une ligne neutre, jamais « disparue », et les actions qui ne dépendent pas du détail restent là', () => {
    const { q } = render({ presentation: 'loading', video: null });

    expect(q('candidate-youtube-panel')!.getAttribute('data-variant')).toBe('loading');
    expect(q('candidate-youtube-loading')).not.toBeNull();
    expect(q('candidate-youtube-sentence')).toBeNull();
    expect(q('candidate-youtube-change')).not.toBeNull();
    expect(q('candidate-youtube-search')).not.toBeNull();
    expect(q('candidate-youtube-remove')).not.toBeNull();
    expect(q('candidate-youtube-open')).not.toBeNull();
    expect(q('candidate-youtube-watch')).toBeNull();
  });

  it('YouTube indisponible : sa phrase (pas « disparue »), les actions restent, aucune lecture sans détail', () => {
    const { q } = render({ presentation: 'unavailable', video: null });

    expect(q('candidate-youtube-panel')!.getAttribute('data-variant')).toBe('unavailable');
    expect(q('candidate-youtube-sentence')).not.toBeNull();
    expect(q('candidate-youtube-loading')).toBeNull();
    expect(q('candidate-youtube-change')).not.toBeNull();
    expect(q('candidate-youtube-remove')).not.toBeNull();
    expect(q('candidate-youtube-watch')).toBeNull();
  });

  it('aucune vidéo retenue (retirée ou jamais cherchée) : sa phrase, « Changer » et « Chercher » seulement, ni « Retirer » ni « Ouvrir sur YouTube »', () => {
    const { q } = render({ presentation: 'none', videoId: null, video: null });

    expect(q('candidate-youtube-panel')!.getAttribute('data-variant')).toBe('none');
    expect(q('candidate-youtube-sentence')).not.toBeNull();
    expect(q('candidate-youtube-change')).not.toBeNull();
    expect(q('candidate-youtube-search')).not.toBeNull();
    expect(q('candidate-youtube-remove')).toBeNull();
    expect(q('candidate-youtube-open')).toBeNull();
    expect(q('candidate-youtube-watch')).toBeNull();
  });

  it('aucune vidéo retenue : « Changer la vidéo » colle un lien comme pour une autre vidéo', () => {
    const { q, click, type, calls } = render({ presentation: 'none', videoId: null, video: null });

    click('candidate-youtube-change');
    type('youtu.be/abcdefghijk');
    click('candidate-youtube-verify');

    expect(calls.preview).toEqual(['youtu.be/abcdefghijk']);
    expect(q('candidate-youtube-field')).not.toBeNull();
  });

  it('le focus revient sur « Changer la vidéo » quand le retrait finit (le bouton disparaît, le bloc reste)', async () => {
    const { q, click, fixture, flow } = render();

    click('candidate-youtube-remove');
    flow({ working: 'remove' });
    fixture.componentRef.setInput('presentation', 'none');
    fixture.componentRef.setInput('videoId', null);
    fixture.componentRef.setInput('video', null);
    fixture.componentRef.setInput('flow', null);
    fixture.detectChanges();
    await fixture.whenStable();

    expect(q('candidate-youtube-remove')).toBeNull();
    expect(document.activeElement).toBe(q('candidate-youtube-change'));
  });

  it('« Retirer la vidéo » le demande', () => {
    const { click, calls } = render();

    click('candidate-youtube-remove');

    expect(calls.remove).toBe(1);
  });

  describe('Changer la vidéo', () => {
    it('ouvre un champ à la place des actions, « Vérifier » grisé tant qu\'il est vide, « Annuler » referme sans rien appeler', () => {
      const { q, click, calls } = render();

      click('candidate-youtube-change');

      expect(q('candidate-youtube-field')).not.toBeNull();
      expect(q('candidate-youtube-watch')).toBeNull();
      expect((q('candidate-youtube-verify') as HTMLButtonElement).disabled).toBe(true);
      click('candidate-youtube-cancel');
      expect(q('candidate-youtube-field')).toBeNull();
      expect(calls.preview).toEqual([]);
      expect(calls.save).toEqual([]);
      expect(calls.reset).toBe(2);
    });

    it('« Vérifier » envoie la valeur collée (nettoyée), l\'aperçu paraît avant tout enregistrement', () => {
      const { q, click, type, flow, calls } = render();
      click('candidate-youtube-change');

      type('  https://youtu.be/6hzrDeceEKc ');
      click('candidate-youtube-verify');
      flow({ preview: videoDetail({ title: 'Remastered', channel: 'Oasis', views: 3_104_556 }) });

      expect(calls.preview).toEqual(['https://youtu.be/6hzrDeceEKc']);
      expect(q('candidate-youtube-preview-title')!.textContent).toContain('Remastered');
      expect(q('candidate-youtube-preview-views')!.textContent!.replace(/\s/g, '')).toBe('3104556');
      expect(calls.save).toEqual([]);
      expect(q('candidate-youtube-verify')).toBeNull();
    });

    it('Entrée vérifie aussi', () => {
      const { q, click, type, fixture, calls } = render();
      click('candidate-youtube-change');
      type('youtu.be/abc');

      q('candidate-youtube-field')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
      fixture.detectChanges();

      expect(calls.preview).toEqual(['youtu.be/abc']);
    });

    it('un collage vérifie tout de suite', () => {
      const { q, click, fixture, calls } = render();
      click('candidate-youtube-change');
      const data = new DataTransfer();
      data.setData('text', 'youtu.be/abc');

      q('candidate-youtube-field')!.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, cancelable: true }));
      fixture.detectChanges();

      expect(calls.preview).toEqual(['youtu.be/abc']);
      expect((q('candidate-youtube-field') as HTMLInputElement).value).toBe('youtu.be/abc');
    });

    it('« C\'est le bon » enregistre la valeur vérifiée', () => {
      const { click, type, flow, calls } = render();
      click('candidate-youtube-change');
      type('youtu.be/abc');
      click('candidate-youtube-verify');
      flow({ preview: videoDetail() });

      click('candidate-youtube-confirm');

      expect(calls.save).toEqual(['youtu.be/abc']);
    });

    it('modifier le champ après la vérification cache l\'aperçu périmé', () => {
      const { q, click, type, flow } = render();
      click('candidate-youtube-change');
      type('youtu.be/abc');
      click('candidate-youtube-verify');
      flow({ preview: videoDetail() });

      type('youtu.be/autre');

      expect(q('candidate-youtube-preview')).toBeNull();
      expect(q('candidate-youtube-confirm')).toBeNull();
    });

    it.each(['errors.catalogue.youtube_invalid_link', 'errors.catalogue.youtube_video_not_found', 'errors.catalogue.youtube_unavailable', 'errors.catalogue.youtube_quota_exceeded'])(
      'dit l\'erreur %s en une phrase sous le champ', key => {
        const { q, click, type, flow } = render();
        click('candidate-youtube-change');
        type('deezer.com/track/1');
        click('candidate-youtube-verify');

        flow({ errorKey: key });

        expect(q('candidate-youtube-error')!.textContent).toContain(key);
        expect(q('candidate-youtube-confirm')).toBeNull();
      });

    it('pendant l\'appel, le bouton dit « En cours » et tout est grisé', () => {
      const { q, click, type, flow } = render();
      click('candidate-youtube-change');
      type('youtu.be/abc');
      click('candidate-youtube-verify');

      flow({ working: 'preview' });

      const verify = q('candidate-youtube-verify') as HTMLButtonElement;
      expect(verify.disabled).toBe(true);
      expect(verify.textContent).toContain('admin.candidates.youtube.working');
      expect((q('candidate-youtube-cancel') as HTMLButtonElement).disabled).toBe(true);
    });

    it('un enregistrement qui s\'achève (l\'étape disparaît) referme le champ, une étape qui reste (erreur) le garde', () => {
      const { q, click, type, flow, fixture } = render();
      click('candidate-youtube-change');
      type('youtu.be/abc');
      click('candidate-youtube-verify');
      flow({ preview: videoDetail() });

      click('candidate-youtube-confirm');
      flow({ preview: videoDetail(), working: 'save' });
      flow({ preview: videoDetail(), errorKey: 'errors.catalogue.youtube_unavailable' });
      expect(q('candidate-youtube-field')).not.toBeNull();
      expect(q('candidate-youtube-confirm')).not.toBeNull();

      click('candidate-youtube-confirm');
      flow({ preview: videoDetail(), working: 'save' });
      fixture.componentRef.setInput('flow', null);
      fixture.detectChanges();

      expect(q('candidate-youtube-field')).toBeNull();
      expect(q('candidate-youtube-change')).not.toBeNull();
    });

    it('le focus va au champ à l\'ouverture, puis revient sur « Changer la vidéo » à « Annuler » et après un enregistrement', async () => {
      const { q, click, type, flow, fixture } = render();

      click('candidate-youtube-change');
      await fixture.whenStable();
      expect(document.activeElement).toBe(q('candidate-youtube-field'));

      click('candidate-youtube-cancel');
      await fixture.whenStable();
      expect(document.activeElement).toBe(q('candidate-youtube-change'));

      click('candidate-youtube-change');
      type('youtu.be/abc');
      click('candidate-youtube-verify');
      flow({ preview: videoDetail() });
      click('candidate-youtube-confirm');
      flow({ preview: videoDetail(), working: 'save' });
      fixture.componentRef.setInput('flow', null);
      fixture.detectChanges();
      await fixture.whenStable();
      expect(document.activeElement).toBe(q('candidate-youtube-change'));
    });

    it('rattache l\'erreur au champ (aria-invalid et aria-describedby), avec un identifiant propre à chaque bloc', () => {
      const { q, click, type, flow } = render();
      click('candidate-youtube-change');
      const field = q('candidate-youtube-field')!;
      expect(field.getAttribute('aria-invalid')).toBeNull();
      expect(field.getAttribute('aria-describedby')).toBeNull();
      type('deezer.com/track/1');
      click('candidate-youtube-verify');

      flow({ errorKey: 'errors.catalogue.youtube_invalid_link' });

      const error = q('candidate-youtube-error')!;
      expect(field.getAttribute('aria-invalid')).toBe('true');
      expect(error.id).not.toBe('');
      expect(field.getAttribute('aria-describedby')).toBe(error.id);

      TestBed.resetTestingModule();
      const other = render();
      other.click('candidate-youtube-change');
      other.flow({ errorKey: 'errors.catalogue.youtube_invalid_link' });
      expect(other.q('candidate-youtube-error')!.id).not.toBe(error.id);
    });
  });

  it('les boutons ont 44 px de haut, « Retirer la vidéo » comprise, et les deux liens leur petite icône', () => {
    const { q, fixture, type, flow } = render();

    for (const id of ['candidate-youtube-watch', 'candidate-youtube-change', 'candidate-youtube-remove']) {
      expect(q(id)!.getBoundingClientRect().height, id).toBeGreaterThanOrEqual(44);
    }
    // Les boutons du champ ont la même hauteur tactile.
    q('candidate-youtube-change')!.click();
    fixture.detectChanges();
    type('youtu.be/abc');
    q('candidate-youtube-verify')!.click();
    flow({ preview: videoDetail() });
    for (const id of ['candidate-youtube-confirm', 'candidate-youtube-cancel']) {
      expect(q(id)!.getBoundingClientRect().height, id).toBeGreaterThanOrEqual(44);
    }
    flow({ preview: null });
    type('youtu.be/autre');
    expect(q('candidate-youtube-verify')!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    fixture.componentRef.setInput('flow', null);
    q('candidate-youtube-cancel')!.click();
    fixture.detectChanges();
    expect(q('candidate-youtube-remove')!.hasAttribute('appbutton') || q('candidate-youtube-remove')!.classList.contains('app-button--ghost')).toBe(true);
    for (const id of ['candidate-youtube-open', 'candidate-youtube-search']) {
      expect(q(id)!.querySelector('svg[aria-hidden="true"]'), id).not.toBeNull();
    }
  });

  it('dit l\'erreur d\'un retrait sous les actions', () => {
    const { q, flow } = render();

    flow({ errorKey: 'errors.common.network' });

    expect(q('candidate-youtube-error')).not.toBeNull();
  });
});
