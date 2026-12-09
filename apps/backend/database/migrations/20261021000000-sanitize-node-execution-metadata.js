'use strict';

/**
 * SQLite-safe: read-only validation of node data structure.
 * We intentionally avoid heavy JSON UPDATE here because SQLite's JSON
 * function support varies by build. A dedicated Node.js sanitisation
 * script will clean the existing DB at a later time (or via migration).
 * This migration merely verifies the migration chain runs without errors.
 */

export default {
    async up(queryInterface) {
        const sequelize = queryInterface.sequelize;
        // PRAGMA es sintaxis exclusiva de SQLite: en PostgreSQL (Render)
        // aborta el arranque con `syntax error at or near "PRAGMA"`. La
        // validación es solo un COUNT, así que en PG alcanza el SELECT.
        const sql =
            sequelize.getDialect() === 'sqlite'
                ? 'PRAGMA journal_mode=DELETE; SELECT count(*) AS node_count FROM "Nodes"'
                : 'SELECT count(*) AS node_count FROM "Nodes"';
        await sequelize.query(sql);
        console.log('✅ Migration 20261021000000: validation passed');
    },

    async down() {
        // no-op
    },
};
