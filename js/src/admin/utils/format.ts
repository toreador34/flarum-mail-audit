import app from 'flarum/admin/app';
import extractText from 'flarum/common/utils/extractText';
import { MailAddress } from '../states/MailAuditState';

const KNOWN_STATUSES = ['sent', 'failed', 'pending'];

export function statusKey(status: string): string {
  return KNOWN_STATUSES.indexOf(status) !== -1 ? status : 'unknown';
}

export function statusLabel(status: string): any {
  return app.translator.trans('toreador-flarum-mail-audit.admin.status.' + statusKey(status));
}

export function formatAddress(address?: MailAddress | null): string {
  if (!address || !address.address) return '';
  return address.name ? `${address.name} <${address.address}>` : address.address;
}

export function formatAddressList(list?: MailAddress[] | null, max?: number | null, total?: number | null): string {
  if (!Array.isArray(list) || !list.length) return '—';

  const shown = typeof max === 'number' ? list.slice(0, max) : list;
  const addresses = shown.map((a) => formatAddress(a)).filter(Boolean).join(', ');
  const actualTotal = typeof total === 'number' && total > shown.length ? total : list.length;

  if (actualTotal > shown.length) {
    const more = actualTotal - shown.length;
    const suffix = extractText(app.translator.trans('toreador-flarum-mail-audit.admin.table.more_recipients', { count: more }));

    return addresses ? `${addresses}, ${suffix}` : String(suffix);
  }

  return addresses || '—';
}

export function recipientsLine(list: MailAddress[] | null, max = 2, total?: number | null): string {
  if (!Array.isArray(list) || !list.length) return '—';

  const shown = list.slice(0, max).map((a) => formatAddress(a)).filter(Boolean);
  const actualTotal = typeof total === 'number' && total > shown.length ? total : list.length;

  if (actualTotal > shown.length) {
    const more = actualTotal - shown.length;
    shown.push(extractText(app.translator.trans('toreador-flarum-mail-audit.admin.table.more_recipients', { count: more })));
  }

  return shown.join(', ') || '—';
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || isNaN(bytes)) return '';

  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function truncate(value: string, length = 160): string {
  if (typeof value !== 'string' || !value) return '';

  const single = value.replace(/\s+/g, ' ').trim();

  return single.length <= length ? single : single.substring(0, length) + '…';
}
