// middlewares/projectAccess.js
// Ownership checks for project-scoped resources, shared by project,
// storage, import and export routers. Semantics (see config/env.js):
// guest/local modes bypass enforcement; in strict cloud/production only
// the owner or a CollaboratorRole row grants access. Legacy projects
// with userId null stay accessible to any authenticated user.

import { Project, CollaboratorRole } from '../database/init.js';
import { isGuestAllowed } from '../config/env.js';

/**
 * Verifica que el usuario autenticado tenga acceso al proyecto.
 * Con { write: true }, un colaborador con rol 'viewer' queda denegado
 * (read-only, mismo criterio que el frontend/YjsServer): toda ruta que
 * muta estado debe pasar write.
 * Devuelve { allowed, project, statusCode, error }.
 */
export const assertProjectAccess = async (projectId, userId, { write = false } = {}) => {
    const project = await Project.findByPk(projectId);
    if (!project) {
        return { allowed: false, project: null, statusCode: 404, error: 'Project not found' };
    }
    if (isGuestAllowed() || project.userId === null || project.userId === undefined) {
        return { allowed: true, project };
    }
    if (project.userId === userId) {
        return { allowed: true, project };
    }
    const collab = await CollaboratorRole.findOne({
        where: { projectId, userId },
    });
    if (!collab) {
        return {
            allowed: false,
            project,
            statusCode: 403,
            error: 'Forbidden: access to this project is denied',
        };
    }
    if (write && collab.role === 'viewer') {
        return {
            allowed: false,
            project,
            statusCode: 403,
            error: 'Forbidden: viewer role is read-only',
        };
    }
    return { allowed: true, project };
};

/**
 * Como assertProjectAccess pero solo el owner (o el bypass local/invitado,
 * o proyectos legacy sin userId).
 */
export const assertProjectOwner = async (projectId, userId) => {
    const access = await assertProjectAccess(projectId, userId);
    if (!access.allowed) return access;
    if (
        !isGuestAllowed() &&
        access.project.userId !== null &&
        access.project.userId !== undefined &&
        access.project.userId !== userId
    ) {
        return {
            allowed: false,
            project: access.project,
            statusCode: 403,
            error: 'Forbidden: only the project owner can manage collaborators',
        };
    }
    return access;
};

/**
 * Express middleware factory: asserts access to the project identified by
 * `source` — a route param name ('projectId') or a getter
 * (req) => projectIdOrNull for body/query-sourced ids. Attaches the
 * project as req.project. Responds 404/403 exactly like the inline
 * checks in project.router.
 */
export const requireProjectAccess =
    (source = 'projectId', { write = false } = {}) =>
    async (req, res, next) => {
        try {
            const projectId =
                typeof source === 'function'
                    ? source(req)
                    : (req.params?.[source] ?? req.params?.id);
            if (!projectId) {
                return res.status(400).json({ success: false, error: 'projectId is required' });
            }
            const isWrite = typeof write === 'function' ? write(req) : write;
            const access = await assertProjectAccess(projectId, req.user?.id, {
                write: isWrite,
            });
            if (!access.allowed) {
                return res.status(access.statusCode).json({
                    success: false,
                    error: access.error,
                });
            }
            req.project = access.project;
            return next();
        } catch (err) {
            return next(err);
        }
    };
