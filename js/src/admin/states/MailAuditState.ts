import app from 'flarum/admin/app';

export interface MailAddress {
  address: string;
  name: string | null;
}

export interface MailRow {
  id: number;
  status: string;
  mailer: string | null;
  subject: string | null;
  from: MailAddress[];
  to: MailAddress[];
  recipient_count: number;
  attachment_count: number;
  has_html: boolean;
  has_text: boolean;
  message_id: string | null;
  error: string | null;
  created_at: string | null;
  sent_at: string | null;
}

export interface MailStats {
  total: number;
  sent: number;
  failed: number;
  pending: number;
  last_24h: number;
}

export interface ListResponse {
  data: MailRow[];
  total: number;
  limit: number;
  offset: number;
  hasMore: boolean;
  stats: MailStats;
  tableExists: boolean;
}

export default class MailAuditState {
  loading = false;
  rows: MailRow[] = [];
  stats: MailStats | null = null;
  total = 0;
  hasMore = false;
  tableExists = true;
  offset = 0;
  limit = 20;
  statusFilter = '';
  search = '';
  error: string | null = null;

  /**
   * Incremented for every request so a slow response cannot overwrite the
   * result of a newer one (for example, while typing in the search box).
   */
  protected requestId = 0;

  get apiBase(): string {
    return app.forum.attribute('apiUrl') + '/mail-audit';
  }

  resetError() {
    this.error = null;
  }

  async load(force = true) {
    if (this.loading && !force) return;

    const requestId = ++this.requestId;
    this.loading = true;

    try {
      const params = new URLSearchParams();
      params.set('limit', String(this.limit));
      params.set('offset', String(this.offset));
      if (this.statusFilter) params.set('filter[status]', this.statusFilter);
      if (this.search) params.set('filter[qtext]', this.search);

      const res: ListResponse = await app.request({
        method: 'GET',
        url: this.apiBase + '/mails?' + params.toString(),
      });

      if (requestId !== this.requestId) return;

      this.rows = Array.isArray(res.data) ? res.data : [];
      this.total = Number.isFinite(res.total) ? res.total : 0;
      this.hasMore = !!res.hasMore;
      this.stats = res.stats || null;
      this.tableExists = res.tableExists !== false;
      this.error = null;
    } catch (e) {
      if (requestId !== this.requestId) return;

      this.error = e && (e as any).statusReason ? (e as any).statusReason : String(e);
    } finally {
      if (requestId === this.requestId) {
        this.loading = false;
        m.redraw();
      }
    }
  }

  refresh() {
    return this.load(true);
  }

  nextPage() {
    this.offset += this.limit;
    return this.load(true);
  }

  prevPage() {
    this.offset = Math.max(0, this.offset - this.limit);
    return this.load(true);
  }

  applyFilters() {
    this.offset = 0;
    return this.load(true);
  }

  async remove(id: number): Promise<boolean> {
    try {
      await app.request({ method: 'DELETE', url: this.apiBase + '/mails/' + id });
      app.alerts.show({ type: 'success' }, app.translator.trans('toreador-flarum-mail-audit.admin.table.deleted', { id }));
      await this.load(true);
      return true;
    } catch (e) {
      this.surfaceError(e);
      return false;
    }
  }

  async clear(): Promise<boolean> {
    try {
      const res: any = await app.request({
        method: 'POST',
        url: this.apiBase + '/mails/clear',
        body: {},
      });
      const count = (res && res.deleted) || 0;
      app.alerts.show({ type: 'success' }, app.translator.trans('toreador-flarum-mail-audit.admin.table.cleared', { count }));
      await this.load(true);
      return true;
    } catch (e) {
      this.surfaceError(e);
      return false;
    }
  }

  async runRetention(): Promise<boolean> {
    try {
      const res: any = await app.request({
        method: 'POST',
        url: this.apiBase + '/mails/prune',
        body: {},
      });

      if (res && res.ok === false) {
        app.alerts.show({ type: 'error' }, app.translator.trans('toreador-flarum-mail-audit.admin.compliance.retention_no_days'));
        return false;
      }

      app.alerts.show(
        { type: 'success' },
        app.translator.trans('toreador-flarum-mail-audit.admin.compliance.retention_applied', {
          days: res.days,
          count: res.deleted,
        })
      );
      await this.load(true);
      return true;
    } catch (e) {
      this.surfaceError(e);
      return false;
    }
  }

  async purgeByEmail(email: string): Promise<boolean> {
    try {
      const res: any = await app.request({
        method: 'POST',
        url: this.apiBase + '/mails/purge',
        body: { email },
      });

      app.alerts.show(
        { type: 'success' },
        app.translator.trans('toreador-flarum-mail-audit.admin.compliance.purged', {
          email: (res && res.email) || email,
          count: (res && res.deleted) || 0,
        })
      );
      await this.load(true);
      return true;
    } catch (e) {
      this.surfaceError(e);
      return false;
    }
  }

  surfaceError(e: any) {
    const reason = e && e.statusReason ? e.statusReason : String(e && e.message ? e.message : e);
    app.alerts.show({ type: 'error' }, reason);
  }
}
