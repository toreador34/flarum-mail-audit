<?php

/**
 * This file is part of the Toreador Mail Audit extension for Flarum.
 *
 * For detailed copyright and license information, please view the
 * LICENSE file that was distributed with this source code.
 */

use Illuminate\Database\Schema\Blueprint;
use Illuminate\Database\Schema\Builder;

return [
    'up' => function (Builder $schema) {
        if (! $schema->hasTable('mail_audit_logs')) {
            return;
        }

        $schema->table('mail_audit_logs', function (Blueprint $table) {
            // The admin list filters by status and always orders by id. A
            // standalone status index still needs a filesort for the order;
            // this composite index lets the database walk the rows in id order
            // for a given status.
            $table->index(['status', 'id'], 'mail_audit_logs_status_id_index');
        });
    },
    'down' => function (Builder $schema) {
        if (! $schema->hasTable('mail_audit_logs')) {
            return;
        }

        $schema->table('mail_audit_logs', function (Blueprint $table) {
            $table->dropIndex('mail_audit_logs_status_id_index');
        });
    },
];
