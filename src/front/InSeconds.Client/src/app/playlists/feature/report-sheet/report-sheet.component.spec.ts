import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { flushMicrotasks } from '../../../core/testing/settle';
import { FakePlaylistsApi, provideFakePlaylistsApi } from '../../data-access/testing/fake-playlists-api';
import { REPORT_MAX_LENGTH, ReportSheetComponent, ReportSheetData } from './report-sheet.component';

describe('ReportSheetComponent', () => {
  function render(api = new FakePlaylistsApi()) {
    const close = vi.fn();
    const ref = { close, disableClose: false };
    const data: ReportSheetData = { code: 'ABCD2345' };
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), provideFakePlaylistsApi(api), { provide: DIALOG_DATA, useValue: data }, { provide: DialogRef, useValue: ref }],
    });
    const fixture = TestBed.createComponent(ReportSheetComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const find = <T extends HTMLElement>(id: string) => el.querySelector<T>(`[data-testid="${id}"]`);
    const settle = async () => { await flushMicrotasks(); await fixture.whenStable(); fixture.detectChanges(); };
    const write = (text: string) => {
      const field = find<HTMLTextAreaElement>('report-text')!;
      field.value = text;
      field.dispatchEvent(new Event('input'));
      fixture.detectChanges();
    };
    return { fixture, el, api, ref, close, find, settle, write };
  }

  it('dit ce qui part, et n\'envoie pas un message vide', () => {
    const { el, find, write } = render();

    expect(el.textContent).toContain('playlists.report.note');
    expect(find<HTMLTextAreaElement>('report-text')!.maxLength).toBe(REPORT_MAX_LENGTH);
    expect(find<HTMLButtonElement>('report-send')!.disabled).toBe(true);

    write('   \n');
    expect(find<HTMLButtonElement>('report-send')!.disabled).toBe(true);

    write('Il manque Daft Punk');
    expect(find<HTMLButtonElement>('report-send')!.disabled).toBe(false);
  });

  it('« Envoyer » signale la playlist du panneau, puis le merci remplace le champ et « Fermer » prend le focus', async () => {
    const { api, close, find, settle, write } = render();
    write('Il manque Daft Punk');

    find('report-send')!.click();
    await settle();

    expect(api.calls).toEqual(['report:ABCD2345:Il manque Daft Punk']);
    expect(find('report-sent')?.textContent).toContain('playlists.report.sent');
    expect(find('report-text')).toBeNull();
    expect(find('report-send')).toBeNull();
    expect(document.activeElement).toBe(find('report-close'));
    find('report-close')!.click();
    expect(close).toHaveBeenCalled();
  });

  it('pendant l\'envoi, un second clic ne part pas et le texte ne bouge plus', async () => {
    const api = new FakePlaylistsApi();
    let release = () => undefined as void;
    api.hold = new Promise<void>(resolve => (release = resolve));
    const { fixture, find, settle, write, ref } = render(api);
    write('Un souci');

    find('report-send')!.click();
    fixture.detectChanges();

    expect(find<HTMLButtonElement>('report-send')!.disabled).toBe(true);
    expect(find('report-send')!.textContent).toContain('playlists.report.sending');
    expect(find<HTMLTextAreaElement>('report-text')!.readOnly).toBe(true);
    find('report-send')!.click();
    // Ni « Fermer », ni la croix, Échap ou le fond : le résultat se perdrait.
    expect(find<HTMLButtonElement>('report-close')!.disabled).toBe(true);
    expect(ref.disableClose).toBe(true);
    release();
    await settle();
    expect(ref.disableClose).toBe(false);
    expect(api.calls).toHaveLength(1);
  });

  it('un échec se dit sans perdre le texte, et l\'envoi se retente', async () => {
    const api = new FakePlaylistsApi();
    api.reportOutcome = { kind: 'failed', error: { code: 'playlists.report_failed', status: 503, traceId: 'abc' } };
    const { find, settle, write } = render(api);
    write('Un souci');

    find('report-send')!.click();
    await settle();

    expect(find('report-error')?.textContent).toContain('errors.playlists.report_failed');
    expect(find<HTMLTextAreaElement>('report-text')!.value).toBe('Un souci');
    expect(find<HTMLButtonElement>('report-send')!.disabled).toBe(false);
    expect(document.activeElement).toBe(find('report-send'));

    api.reportOutcome = { kind: 'ok' };
    find('report-send')!.click();
    await settle();
    expect(find('report-error')).toBeNull();
    expect(find('report-sent')).not.toBeNull();
  });
});
