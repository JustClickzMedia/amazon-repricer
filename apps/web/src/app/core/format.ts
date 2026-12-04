import { Pipe, type PipeTransform } from '@angular/core';
import { formatCents } from '@repricer/core';

/** Formats integer cents as dollars; null shows an em dash (never a made-up zero). */
@Pipe({ name: 'cents' })
export class CentsPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return value === null || value === undefined ? '—' : formatCents(value);
  }
}

/** Formats basis points as a percentage (1500 → 15.0%). */
@Pipe({ name: 'bps' })
export class BpsPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return value === null || value === undefined ? '—' : `${(value / 100).toFixed(1)}%`;
  }
}

export function labelize(value: string | null | undefined): string {
  if (!value) return '—';
  const text = value.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

@Pipe({ name: 'label' })
export class LabelPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return labelize(value);
  }
}
