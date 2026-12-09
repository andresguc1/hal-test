// scripts/cleanup-duplicate-general-projects.js
// One-off cleanup: collapse duplicate projects named "General Project"
// (created en masse while /api/projects was failing with 401: the
// frontend's ensureProjectAndGetId creates one whenever the project list
// comes back empty) into the oldest one.
//
// Safe by construction:
// - DRY-RUN by default: prints the plan and writes nothing.
// - Execution history is preserved: runs/security-runs/healing-logs that
//   reference deleted flows/projects get their FKs nulled, not deleted
//   (same pattern as the FK-safe project delete route).
// - Everything runs in a single transaction: all-or-nothing.
//
// Usage (Render shell, where DATABASE_URL is already in the env):
//   node scripts/cleanup-duplicate-general-projects.js            # dry-run
//   node scripts/cleanup-duplicate-general-projects.js --apply    # execute
//   node scripts/cleanup-duplicate-general-projects.js --keep=<projectId>
//
// Options:
//   --apply           actually delete (default is dry-run)
//   --keep=<id>       project id to keep instead of the oldest
//   --name=<name>     project name to dedupe (default "General Project")

import sequelize from "../apps/backend/database/index.js";
import Project from "../apps/backend/database/models/Project.js";
import Canvas from "../apps/backend/database/models/Canvas.js";
import Flow from "../apps/backend/database/models/Flow.js";
import NodeModel from "../apps/backend/database/models/Node.js";
import Edge from "../apps/backend/database/models/Edge.js";
import Run from "../apps/backend/database/models/Run.js";
import CollaboratorRole from "../apps/backend/database/models/CollaboratorRole.js";
import SecurityComplianceRun from "../apps/backend/database/models/SecurityComplianceRun.js";
import HealingLog from "../apps/backend/database/models/HealingLog.js";
import ExecutionLockModel from "../apps/backend/database/models/ExecutionLockModel.js";

const { Op } = Project.sequelize.constructor;

const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const keepArg = args.find((a) => a.startsWith("--keep="));
const nameArg = args.find((a) => a.startsWith("--name="));
const KEEP_ID = keepArg ? keepArg.split("=")[1] : null;
const PROJECT_NAME = nameArg
  ? nameArg.split("=").slice(1).join("=")
  : "General Project";

const main = async () => {
  await sequelize.authenticate();
  console.log(
    `[cleanup] connected, dialect=${sequelize.getDialect()}${APPLY ? "" : " (dry-run)"}`,
  );

  const projects = await Project.findAll({
    where: { name: PROJECT_NAME },
    order: [
      ["createdAt", "ASC"],
      ["id", "ASC"],
    ],
  });

  if (projects.length <= 1) {
    console.log(
      `[cleanup] nothing to do: ${projects.length} project(s) named "${PROJECT_NAME}"`,
    );
    return;
  }

  const keep = KEEP_ID ? projects.find((p) => p.id === KEEP_ID) : projects[0];
  if (!keep) {
    throw new Error(
      `--keep=${KEEP_ID} not found among "${PROJECT_NAME}" projects`,
    );
  }
  const duplicates = projects.filter((p) => p.id !== keep.id);

  console.log(
    `[cleanup] keeping project ${keep.id} (created ${keep.createdAt})`,
  );
  {
    const keepFlows = await Flow.findAll({
      where: { projectId: keep.id },
      attributes: ["id", "name"],
    });
    const keepNodes = keepFlows.length
      ? await NodeModel.count({
          where: { flowId: keepFlows.map((f) => f.id) },
        })
      : 0;
    console.log(
      `[cleanup] kept project content: ${keepFlows.length} flow(s) ` +
        `[${keepFlows.map((f) => f.name).join(", ") || "∅"}] ${keepNodes} node(s) — ` +
        `if a duplicate below holds your real work, re-run with --keep=<that-id>`,
    );
  }
  console.log(`[cleanup] ${duplicates.length} duplicate(s) to remove:`);

  // Gather the plan first (also the dry-run output).
  const plan = [];
  for (const dup of duplicates) {
    const flows = await Flow.findAll({
      where: { projectId: dup.id },
      attributes: ["id", "name"],
    });
    const flowIds = flows.map((f) => f.id);
    const whereFlowOrProject = {
      [Op.or]: [{ flow_id: flowIds }, { project_id: dup.id }],
    };
    const [runCount, secRunCount, healingCount, lockCount, nodeCount] =
      await Promise.all([
        Run.count({ where: whereFlowOrProject }),
        SecurityComplianceRun.count({ where: { project_id: dup.id } }),
        flowIds.length
          ? HealingLog.count({ where: { flowId: flowIds } })
          : Promise.resolve(0),
        flowIds.length
          ? ExecutionLockModel.count({ where: { flowId: flowIds } })
          : Promise.resolve(0),
        flowIds.length
          ? NodeModel.count({ where: { flowId: flowIds } })
          : Promise.resolve(0),
      ]);
    plan.push({
      dup,
      flows,
      flowIds,
      runCount,
      secRunCount,
      healingCount,
      lockCount,
    });
    console.log(
      `  - ${dup.id} created ${dup.createdAt}: ${flows.length} flow(s) ` +
        `[${flows.map((f) => f.name).join(", ") || "∅"}] ${nodeCount} node(s), ` +
        `${runCount} run(s) to preserve (FK null), ${secRunCount} security run(s), ` +
        `${healingCount} healing log(s), ${lockCount} lock(s)`,
    );
  }

  if (!APPLY) {
    console.log("[cleanup] dry-run only. Re-run with --apply to execute.");
    return;
  }

  const transaction = await sequelize.transaction();
  try {
    for (const { dup, flowIds } of plan) {
      if (flowIds.length > 0) {
        await Run.update(
          { flow_id: null, project_id: null },
          {
            where: { [Op.or]: [{ flow_id: flowIds }, { project_id: dup.id }] },
            transaction,
          },
        );
        await HealingLog.update(
          { flowId: null },
          { where: { flowId: flowIds }, transaction },
        );
        await ExecutionLockModel.destroy({
          where: { flowId: flowIds },
          transaction,
        });
        await NodeModel.destroy({ where: { flowId: flowIds }, transaction });
        await Edge.destroy({ where: { flowId: flowIds }, transaction });
      } else {
        await Run.update(
          { project_id: null },
          { where: { project_id: dup.id }, transaction },
        );
      }
      await SecurityComplianceRun.update(
        { project_id: null },
        { where: { project_id: dup.id }, transaction },
      );
      await Flow.destroy({ where: { projectId: dup.id }, transaction });
      await Canvas.destroy({ where: { projectId: dup.id }, transaction });
      await CollaboratorRole.destroy({
        where: { projectId: dup.id },
        transaction,
      });
      await Project.destroy({ where: { id: dup.id }, transaction });
      console.log(`[cleanup] removed duplicate ${dup.id}`);
    }
    await transaction.commit();
    console.log(
      `[cleanup] done: kept ${keep.id}, removed ${duplicates.length} duplicate(s).`,
    );
  } catch (err) {
    await transaction.rollback();
    console.error("[cleanup] failed, rolled back:", err.message);
    throw err;
  }
};

main()
  .then(() => sequelize.close())
  .catch(async (err) => {
    console.error("[cleanup] fatal:", err.message);
    await sequelize.close().catch(() => {});
    process.exit(1);
  });
