'use strict';

/**
 * Ensure `Edges.type` exists and is backfilled.
 *
 * New databases already get the column from 20260913000001, so adding it again
 * fails with `duplicate column name: type`. describeTable works on both SQLite
 * and Postgres, making this migration safe to run on either.
 */

export default {
    async up(queryInterface) {
        const columns = await queryInterface.describeTable('Edges');
        if (!columns.type) {
            await queryInterface.sequelize.query(
                'ALTER TABLE "Edges" ADD COLUMN "type" TEXT NOT NULL DEFAULT \'custom\'',
            );
        }
        await queryInterface.sequelize.query(
            'UPDATE "Edges" SET "type" = \'custom\' WHERE "type" IS NULL',
        );
        console.log('✅ Migration 20261021000001: Edge type column ensured and backfilled');
    },

    async down() {
        // `Edges.type` predates this migration, so there is nothing to drop.
    },
};
