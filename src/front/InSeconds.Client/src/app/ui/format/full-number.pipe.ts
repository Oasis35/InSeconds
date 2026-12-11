import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { formatFullNumber } from './format-full-number';

/** `{{ 12438912 | appFullNumber }}` → « 12 438 912 » (français) ou « 12,438,912 » (anglais), dans la langue de l'interface. Impur comme `appCompact`. */
@Pipe({ name: 'appFullNumber', pure: false })
export class FullNumberPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(value: number | null | undefined): string {
    if (value === null || value === undefined) return '';
    return formatFullNumber(value, this.translate.getCurrentLang() ?? 'fr');
  }
}
