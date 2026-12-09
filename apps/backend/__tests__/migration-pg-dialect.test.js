import { describe, it, expect } from 'vitest';
import migration from '../database/migrations/20261021000000-sanitize-node-execution-metadata.js';

/**
 * Regression: this migration used to run a SQLite-only PRAGMA unguarded.
 * On Render (PostgreSQL via DATABASE_URL) the boot died with
 * `syntax error at or near "PRAGMA"` (42601) and the instance looped
 * restarting. The fake queryInterface below simulates the PG parser:
 * any PRAGMA statement is a syntax error there.
 */
const makeFakeQueryInterface = (dialect) => {
    const captured = [];
    return {
        captured,
        sequelize: {
            getDialect: () => dialect,
            query: async (sql) => {
                captured.push(sql);
                if (dialect === 'postgres' && /PRAGMA/i.test(sql)) {
                    const err = new Error('syntax error at or near "PRAGMA"');
                    err.code = '42601';
                    throw err;
                }
                return [[{ node_count: 0 }]];
            },
        },
    };
};

describe('migration 20261021000000 dialect safety', () => {
    it('does not emit PRAGMA on PostgreSQL', async () => {
        const qi = makeFakeQueryInterface('postgres');
        await expect(migration.up(qi)).resolves.toBeUndefined();
        expect(qi.captured).toHaveLength(1);
        expect(qi.captured[0]).not.toMatch(/PRAGMA/i);
        expect(qi.captured[0]).toContain('SELECT count(*) AS node_count FROM "Nodes"');
    });

    it('keeps the original PRAGMA validation on SQLite', async () => {
        const qi = makeFakeQueryInterface('sqlite');
        await expect(migration.up(qi)).resolves.toBeUndefined();
        expect(qi.captured[0]).toContain('PRAGMA journal_mode=DELETE');
    });
});
