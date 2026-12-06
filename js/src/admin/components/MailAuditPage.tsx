import app from 'flarum/admin/app';
import Page from 'flarum/common/components/Page';
import Button from 'flarum/common/components/Button';
import LoadingIndicator from 'flarum/common/components/LoadingIndicator';
import Select from 'flarum/common/components/Select';
import Switch from 'flarum/common/components/Switch';
import extractText from 'flarum/common/utils/extractText';
import humanTime from 'flarum/common/utils/humanTime';
import MailDetailModal from './MailDetailModal';
import MailAuditState from '../states/MailAuditState';
import { isSettingOn, settingValue } from '../utils/settings';
import { formatAddress, formatAddressList, recipientsLine, statusKey, statusLabel, truncate } from '../utils/format';

export default class MailAuditPage extends Page {
  state!: MailAuditState;
  autoRefresh = false;
  autoRefreshInterval: any = null;
  searchValue = '';
  searchTimer: any = null;
  purgeEmail = '';
  complianceReady = false;
  complianceTimer: any = null;
  renderError: string | null = null;

  oninit(vnode: any) {
    super.oninit(vnode);

    // Load in oninit, not in a class field initializer: at construction time
    // the component is not mounted yet, and starting a request there (with a
    // redraw) can leave the admin stuck if the first render fails.
    this.state = new MailAuditState();
    this.state.load();
  }

  oncreate(vnode: any) {
    super.oncreate(vnode);

    // The list is what the page exists for. Render the secondary compliance
    // cards after the first paint so a browser extension that observes DOM
    // mutations (dark-mode filters, translators, ...) cannot block the list
    // itself while it processes a bigger tree.
    this.complianceTimer = setTimeout(() => {
      this.complianceTimer = null;
      this.complianceReady = true;
      m.redraw();
    }, 100);
  }

  onremove(vnode: any) {
    this.stopAutoRefresh();

    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
      this.searchTimer = null;
    }

    if (this.complianceTimer) {
      clearTimeout(this.complianceTimer);
      this.complianceTimer = null;
    }

    super.onremove(vnode);
  }

  startAutoRefresh() {
    this.stopAutoRefresh();
    this.autoRefreshInterval = setInterval(() => {
      this.state.refresh();
    }, 5000);
  }

  stopAutoRefresh() {
    if (this.autoRefreshInterval) {
      clearInterval(this.autoRefreshInterval);
      this.autoRefreshInterval = null;
    }
  }

  toggleAutoRefresh(value: boolean) {
    this.autoRefresh = value;
    if (value) {
      this.startAutoRefresh();
    } else {
      this.stopAutoRefresh();
    }
  }

  onSearchInput(event: any) {
    this.searchValue = event.target.value;
    if (this.searchTimer) clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.state.search = this.searchValue;
      this.searchTimer = null;
      this.state.applyFilters();
    }, 350);
  }

  confirm(message: string): boolean {
    return window.confirm(message);
  }

  deleteClick(row: any) {
    if (!this.confirm(app.translator.trans('toreador-flarum-mail-audit.admin.table.delete_confirm', { id: row.id }) as string)) return;
    this.state.remove(row.id);
  }

  clearAllClick() {
    if (!this.confirm(app.translator.trans('toreador-flarum-mail-audit.admin.filters.clear_all_confirm') as string)) return;
    this.state.clear();
  }

  applyRetentionClick() {
    const days = parseInt(String(settingValue('retention_days', 30)), 10) || 0;

    if (days < 1) {
      app.alerts.show({ type: 'error' }, app.translator.trans('toreador-flarum-mail-audit.admin.compliance.retention_no_days'));
      return;
    }

    if (!this.confirm(app.translator.trans('toreador-flarum-mail-audit.admin.compliance.retention_confirm', { days }) as string)) return;

    this.state.runRetention();
  }

  purgeByEmailClick() {
    const email = this.purgeEmail.trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      app.alerts.show({ type: 'error' }, app.translator.trans('toreador-flarum-mail-audit.admin.compliance.purge_invalid'));
      return;
    }

    if (!this.confirm(app.translator.trans('toreador-flarum-mail-audit.admin.compliance.purge_confirm', { email }) as string)) return;

    this.state.purgeByEmail(email).then((ok) => {
      if (ok) {
        this.purgeEmail = '';
        m.redraw();
      }
    });
  }

  recordingDisabled(): boolean {
    const value = (app.data.settings as any)['toreador-flarum-mail-audit.enabled'];
    return value === false || value === '0' || value === 0;
  }

  view() {
    // A broken extension or an unexpected value must not leave the admin with
    // a blank area. Show a readable error instead of letting the render fail.
    try {
      return this.renderPage();
    } catch (e) {
      this.renderError = e instanceof Error ? e.message : String(e);
      console.error('Mail Audit: could not render the page', e);

      return (
        <div className="MailAuditPage">
          <div className="container">
            <div className="alert alert-danger">
              <p>{app.translator.trans('toreador-flarum-mail-audit.admin.page.render_error')}</p>
              {this.renderError ? <pre className="MailAuditPage-render-error">{this.renderError}</pre> : null}
            </div>
          </div>
        </div>
      );
    }
  }

  renderPage() {
    if (!this.state) {
      return (
        <div className="MailAuditPage" translate="no">
          <div className="container">{m(LoadingIndicator)}</div>
        </div>
      );
    }

    return (
      <div className="MailAuditPage" translate="no">
        <div className="container">
          <h2>{app.translator.trans('toreador-flarum-mail-audit.admin.page.title')}</h2>
          <p>{app.translator.trans('toreador-flarum-mail-audit.admin.page.subtitle')}</p>

          {this.banner()}
          {this.stats()}
          {this.toolbar()}
          {this.table()}
          {this.pagination()}
          {this.complianceReady ? this.compliance() : null}
        </div>
      </div>
    );
  }

  banner() {
    const banners: any[] = [];

    if (!this.state.tableExists) {
      banners.push(m('.alert.alert-danger', app.translator.trans('toreador-flarum-mail-audit.admin.page.table_missing')));
    }

    if (this.recordingDisabled()) {
      banners.push(m('.alert.alert-warning', app.translator.trans('toreador-flarum-mail-audit.admin.page.disabled_banner')));
    }

    if (this.state.error) {
      banners.push(m('.alert.alert-danger', this.state.error));
    }

    if (!banners.length) return null;

    return m('.MailAuditPage-banner', banners);
  }

  stats() {
    const s = this.state;
    const stats = s.stats || { total: 0, sent: 0, failed: 0, pending: 0, last_24h: 0 };

    const card = (labelKey: string, helpKey: string, value: any) =>
      m('.MailAuditPage-stat', { title: extractText(app.translator.trans(helpKey)) }, [
        m('small', app.translator.trans(labelKey)),
        m('p', value),
      ]);

    return m('.MailAuditPage-stats', [
      card('toreador-flarum-mail-audit.admin.page.stats.total', 'toreador-flarum-mail-audit.admin.page.stats.total_help', stats.total),
      card('toreador-flarum-mail-audit.admin.page.stats.sent', 'toreador-flarum-mail-audit.admin.page.stats.sent_help', stats.sent),
      card('toreador-flarum-mail-audit.admin.page.stats.failed', 'toreador-flarum-mail-audit.admin.page.stats.failed_help', stats.failed),
      card('toreador-flarum-mail-audit.admin.page.stats.pending', 'toreador-flarum-mail-audit.admin.page.stats.pending_help', stats.pending),
      card('toreador-flarum-mail-audit.admin.page.stats.last_24h', 'toreador-flarum-mail-audit.admin.page.stats.last_24h_help', stats.last_24h),
    ]);
  }

  toolbar() {
    const s = this.state;

    const selectOptions: any = {
      '': app.translator.trans('toreador-flarum-mail-audit.admin.filters.all_statuses'),
      sent: app.translator.trans('toreador-flarum-mail-audit.admin.filters.status_sent'),
      failed: app.translator.trans('toreador-flarum-mail-audit.admin.filters.status_failed'),
      pending: app.translator.trans('toreador-flarum-mail-audit.admin.filters.status_pending'),
    };

    return (
      <div className="MailAuditPage-toolbar">
        <Button
          className="Button Button--icon"
          icon="fas fa-sync-alt"
          onclick={() => s.refresh()}
          disabled={s.loading}
          title={app.translator.trans('toreador-flarum-mail-audit.admin.page.refresh')}
        />
        <Switch state={this.autoRefresh} onchange={(v: boolean) => this.toggleAutoRefresh(v)}>
          {app.translator.trans('toreador-flarum-mail-audit.admin.page.auto_refresh')}
        </Switch>

        <div className="MailAuditPage-toolbar-spacer" />

        <input
          className="FormControl"
          type="search"
          placeholder={app.translator.trans('toreador-flarum-mail-audit.admin.filters.search_placeholder') as string}
          value={this.searchValue}
          autocomplete="off"
          spellcheck={false}
          data-lpignore="true"
          data-1p-ignore="true"
          data-bwignore="true"
          data-gramm="false"
          data-gramm_editor="false"
          data-enable-grammarly="false"
          oninput={(e: any) => this.onSearchInput(e)}
        />
        <Select
          options={selectOptions}
          value={s.statusFilter}
          onchange={(v: string) => {
            s.statusFilter = v;
            s.applyFilters();
          }}
        />
        <Button
          className="Button Button--danger"
          icon="fas fa-trash"
          onclick={() => this.clearAllClick()}
          disabled={s.loading || !s.total}
          title={app.translator.trans('toreador-flarum-mail-audit.admin.filters.clear_all_help')}
        >
          {app.translator.trans('toreador-flarum-mail-audit.admin.filters.clear_all')}
        </Button>
      </div>
    );
  }

  table() {
    const s = this.state;

    if (s.loading && !s.rows.length) {
      return m('.MailAuditPage-table-wrap', m(LoadingIndicator));
    }

    if (!s.rows.length) {
      return m('.MailAuditPage-table-wrap.Alert', m('.container', m('p', app.translator.trans('toreador-flarum-mail-audit.admin.table.empty'))));
    }

    return (
      <div className="MailAuditPage-table-wrap">
        <table className="MailAuditPage-table">
          <colgroup>
            <col className="MailAuditPage-col-id" />
            <col className="MailAuditPage-col-status" />
            <col />
            <col className="MailAuditPage-col-to" />
            <col className="MailAuditPage-col-from" />
            <col className="MailAuditPage-col-date" />
            <col className="MailAuditPage-col-actions" />
          </colgroup>
          <thead>
            <tr>
              <th>{app.translator.trans('toreador-flarum-mail-audit.admin.table.id')}</th>
              <th>{app.translator.trans('toreador-flarum-mail-audit.admin.table.status')}</th>
              <th>{app.translator.trans('toreador-flarum-mail-audit.admin.table.subject')}</th>
              <th>{app.translator.trans('toreador-flarum-mail-audit.admin.table.to')}</th>
              <th>{app.translator.trans('toreador-flarum-mail-audit.admin.table.from')}</th>
              <th>{app.translator.trans('toreador-flarum-mail-audit.admin.table.created_at')}</th>
              <th>{app.translator.trans('toreador-flarum-mail-audit.admin.table.actions')}</th>
            </tr>
          </thead>
          <tbody>{s.rows.map((row) => this.row(row))}</tbody>
        </table>
      </div>
    );
  }

  row(row: any) {
    if (!row || typeof row !== 'object') return null;

    const meta: any[] = [];

    if (row.mailer) meta.push(row.mailer);
    if (row.attachment_count) {
      meta.push(`${app.translator.trans('toreador-flarum-mail-audit.admin.modal.attachments')}: ${row.attachment_count}`);
    }

    return (
      <tr key={row.id}>
        <td>#{row.id}</td>
        <td>
          <span className={'MailAuditPage-status MailAuditPage-status--' + statusKey(row.status)}>{statusLabel(row.status)}</span>
        </td>
        <td className="MailAuditPage-subject">
          <p className="MailAuditPage-subject-title">{row.subject || app.translator.trans('toreador-flarum-mail-audit.admin.table.no_subject')}</p>
          {row.error ? <div className="MailAuditPage-subject-error">{truncate(row.error)}</div> : null}
          {meta.length ? <div className="MailAuditPage-subject-meta">{meta.join(' · ')}</div> : null}
        </td>
        <td className="MailAuditPage-to" title={formatAddressList(row.to, 5, row.recipient_count)}>
          {recipientsLine(row.to, 2, row.recipient_count)}
        </td>
        <td className="MailAuditPage-from" title={formatAddressList(row.from, 5)}>
          {row.from && row.from.length ? formatAddress(row.from[0]) : '—'}
        </td>
        <td>{row.created_at ? humanTime(row.created_at) : '—'}</td>
        <td>
          <div className="MailAuditPage-actions">
            <Button
              className="Button Button--icon"
              icon="fas fa-search"
              onclick={() => app.modal.show(MailDetailModal, { id: row.id })}
              title={app.translator.trans('toreador-flarum-mail-audit.admin.table.view_title')}
            />
            <Button
              className="Button Button--icon Button--danger"
              icon="fas fa-times"
              onclick={() => this.deleteClick(row)}
              disabled={this.state.loading}
              title={app.translator.trans('toreador-flarum-mail-audit.admin.table.delete_title')}
            />
          </div>
        </td>
      </tr>
    );
  }

  pagination() {
    const s = this.state;
    if (!s.total && s.loading) return null;

    const from = s.total ? s.offset + 1 : 0;
    const to = Math.min(s.offset + s.limit, s.total);

    return (
      <div className="MailAuditPage-pagination">
        <span>{app.translator.trans('toreador-flarum-mail-audit.admin.pagination.x_of_y', { from, to, total: s.total })}</span>
        <Button
          className="Button Button--icon"
          icon="fas fa-chevron-left"
          onclick={() => s.prevPage()}
          disabled={s.loading || s.offset === 0}
        />
        <Button
          className="Button Button--icon"
          icon="fas fa-chevron-right"
          onclick={() => s.nextPage()}
          disabled={s.loading || !s.hasMore}
        />
      </div>
    );
  }

  compliance() {
    return (
      <div className="MailAuditPage-compliance">
        <h3>{app.translator.trans('toreador-flarum-mail-audit.admin.compliance.title')}</h3>
        <p className="helpText">{app.translator.trans('toreador-flarum-mail-audit.admin.compliance.subtitle')}</p>
        <div className="MailAuditPage-compliance-cards">
          {this.retentionCard()}
          {this.purgeCard()}
        </div>
      </div>
    );
  }

  retentionCard() {
    const enabled = isSettingOn('retention_enabled', true);
    const days = parseInt(String(settingValue('retention_days', 30)), 10) || 0;
    const s = this.state;

    return (
      <div className="MailAuditPage-compliance-card">
        <h4>{app.translator.trans('toreador-flarum-mail-audit.admin.compliance.retention_title')}</h4>
        <p className="MailAuditPage-compliance-status">
          {app.translator.trans(
            'toreador-flarum-mail-audit.admin.compliance.' + (enabled ? 'retention_description_on' : 'retention_description_off'),
            { days }
          )}
        </p>
        <Button
          className="Button"
          icon="fas fa-broom"
          onclick={() => this.applyRetentionClick()}
          disabled={s.loading}
          title={app.translator.trans('toreador-flarum-mail-audit.admin.compliance.retention_apply')}
        >
          {app.translator.trans('toreador-flarum-mail-audit.admin.compliance.retention_apply')}
        </Button>
      </div>
    );
  }

  purgeCard() {
    const s = this.state;

    return (
      <div className="MailAuditPage-compliance-card">
        <h4>{app.translator.trans('toreador-flarum-mail-audit.admin.compliance.purge_title')}</h4>
        <p className="helpText">{app.translator.trans('toreador-flarum-mail-audit.admin.compliance.purge_description')}</p>
        <div className="MailAuditPage-compliance-purge">
          <input
            className="FormControl"
            type="text"
            inputmode="email"
            placeholder={app.translator.trans('toreador-flarum-mail-audit.admin.compliance.purge_placeholder') as string}
            value={this.purgeEmail}
            autocomplete="off"
            spellcheck={false}
            data-lpignore="true"
            data-1p-ignore="true"
            data-bwignore="true"
            data-gramm="false"
            data-gramm_editor="false"
            data-enable-grammarly="false"
            oninput={(e: any) => {
              this.purgeEmail = e.target.value;
            }}
            onkeydown={(e: any) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                this.purgeByEmailClick();
              }
            }}
          />
          <Button
            className="Button Button--danger"
            icon="fas fa-user-slash"
            onclick={() => this.purgeByEmailClick()}
            disabled={s.loading}
          >
            {app.translator.trans('toreador-flarum-mail-audit.admin.compliance.purge_button')}
          </Button>
        </div>
      </div>
    );
  }
}
