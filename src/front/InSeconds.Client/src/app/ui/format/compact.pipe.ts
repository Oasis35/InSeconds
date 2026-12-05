import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { formatCompact } from './format-compact';

/** `{{ 4123000 | appCompact }}` → « 4,12 M » (français) ou « 4.12M » (anglais), dans la langue de l'interface. Impur comme `appPoints`. */
@Pipe({ name: 'appCompact', pure: false })
export class CompactPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(value: number | null | undefined): string {
    if (value === null || value === undefined) return '';
    return formatCompact(value, this.translate.getCurrentLang() ?? 'fr');
  }
}
