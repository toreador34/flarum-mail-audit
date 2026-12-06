import app from 'flarum/admin/app';
import AdminNav from 'flarum/admin/components/AdminNav';
import LinkButton from 'flarum/common/components/LinkButton';
import { extend } from 'flarum/common/extend';

export { default as extend } from './extend';

function ensureMeta(name: string, content: string) {
  if (document.head.querySelector(`meta[name="${name}"]`)) return;

  const meta = document.createElement('meta');
  meta.name = name;
  meta.content = content;
  document.head.appendChild(meta);
}

app.initializers.add('toreador-mail-audit', () => {
  // Admin pages are complex, dynamic DOM trees. Dark Reader and browser
  // translators are known to fight with them (endless MutationObserver work,
  // memory growth, frozen tabs). An admin UI must stay usable even when those
  // extensions are installed, so opt the whole admin panel out of them.
  ensureMeta('darkreader-lock', '');
  ensureMeta('google', 'notranslate');

  extend(AdminNav.prototype, 'items', function (items) {
    items.add(
      'mail-audit',
      m(
        LinkButton,
        {
          href: app.route('mail-audit'),
          icon: 'fas fa-envelope-open-text',
          title: app.translator.trans('toreador-flarum-mail-audit.admin.nav.title'),
        },
        [app.translator.trans('toreador-flarum-mail-audit.admin.nav.mail_audit')]
      ),
      46
    );
  });
});
