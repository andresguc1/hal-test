import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import JSZip from 'jszip';

// --- Strict-cloud auth simulation -------------------------------------------
// Mock the Supabase client so Bearer tokens map to users without a real
// Supabase project. Env is flipped to strict cloud in beforeAll (all mode
// checks read process.env dynamically per request).
const { tokenUsers } = vi.hoisted(() => ({
    tokenUsers: {
        'token-user-a': { id: 'user-a', email: 'a@test.dev', user_metadata: {} },
        'token-user-b': { id: 'user-b', email: 'b@test.dev', user_metadata: {} },
        'token-user-c': { id: 'user-c', email: 'c@test.dev', user_metadata: {} },
    },
}));
vi.mock('../services/supabaseClient.js', () => ({
    supabase: {
        auth: {
            getUser: async (token) => {
                const user = tokenUsers[token];
                return user
                    ? { data: { user }, error: null }
                    : { data: { user: null }, error: new Error('invalid JWT') };
            },
            getSession: async () => ({ data: { session: null } }),
        },
    },
}));

import app from '../app.js';
import { Project, Canvas, Flow, Node, User, CollaboratorRole, initDb } from '../database/init.js';
import { projectStorageService } from '../services/ProjectStorageService.js';
import { projectImportService } from '../services/ProjectImportService.js';
import { projectExportService } from '../services/ProjectExportService.js';
import { isSafePath } from '../utils/security.js';

const AUTH_A = { Authorization: 'Bearer token-user-a' };
const AUTH_B = { Authorization: 'Bearer token-user-b' };

let projectA;
let projectB;
let flowA;
let flowB;
const createdProjectIds = [];
const originalEnv = { ...process.env };

const trackProject = (p) => {
    createdProjectIds.push(p.id);
    return p;
};

beforeAll(async () => {
    await initDb();
    process.env.NODE_ENV = 'production';
    process.env.HALTEST_MODE = 'cloud';
    process.env.AUTH_ENABLED = 'true';
    process.env.SUPABASE_URL = 'https://example.supabase.co';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role';
    delete process.env.DATABASE_URL;

    await User.findOrCreate({ where: { id: 'user-a' }, defaults: { email: 'a@test.dev' } });
    await User.findOrCreate({ where: { id: 'user-b' }, defaults: { email: 'b@test.dev' } });

    projectA = trackProject(await Project.create({ name: 'Lifecycle A', userId: 'user-a' }));
    projectB = trackProject(await Project.create({ name: 'Lifecycle B', userId: 'user-b' }));
    const canvasA = await Canvas.create({ name: 'Default Canvas', projectId: projectA.id });
    flowA = await Flow.create({
        name: 'Flow A',
        projectId: projectA.id,
        canvasId: canvasA.id,
        type: 'main',
    });
    const canvasB = await Canvas.create({ name: 'Default Canvas', projectId: projectB.id });
    flowB = await Flow.create({
        name: 'Flow B',
        projectId: projectB.id,
        canvasId: canvasB.id,
        type: 'main',
    });
    // A references B's flow as a component (cross-project ref for export test)
    await Node.create({
        flowId: flowA.id,
        nodeId: 'comp-1',
        type: 'component',
        data: { configuration: { flowId: flowB.id } },
    });
}, 60000);

afterAll(async () => {
    for (const key of Object.keys(process.env)) {
        if (!(key in originalEnv)) delete process.env[key];
    }
    for (const [key, value] of Object.entries(originalEnv)) {
        process.env[key] = value;
    }
    await CollaboratorRole.destroy({
        where: { projectId: createdProjectIds },
    }).catch(() => {});
    for (const id of createdProjectIds) {
        await projectStorageService.deleteProject(id).catch(() => {});
        await Project.destroy({ where: { id } }).catch(() => {});
    }
}, 60000);

describe('storage router IDOR (strict cloud)', () => {
    it('owner can read own project disk status', async () => {
        const res = await request(app)
            .get(`/api/storage/projects/${projectA.id}/status`)
            .set(AUTH_A);
        expect(res.status).toBe(200);
    });

    it('non-owner is forbidden from project disk status', async () => {
        const res = await request(app)
            .get(`/api/storage/projects/${projectA.id}/status`)
            .set(AUTH_B);
        expect(res.status).toBe(403);
    });

    it('non-owner cannot import a flow into someone else project', async () => {
        const res = await request(app)
            .post('/api/storage/flows/import')
            .set(AUTH_B)
            .send({
                projectId: projectA.id,
                flowJson: { id: 'x', name: 'x', nodes: [], edges: [] },
            });
        expect(res.status).toBe(403);
    });

    it('non-owner cannot export someone else flow via storage export', async () => {
        const res = await request(app)
            .post(`/api/storage/flows/${flowA.id}/export`)
            .set(AUTH_B)
            .send({});
        expect(res.status).toBe(403);
    });
});

describe('export router IDOR (strict cloud)', () => {
    it('non-owner cannot fetch subflow nodes', async () => {
        const res = await request(app)
            .post('/api/export/subflow')
            .set(AUTH_B)
            .send({ flowId: flowA.id, projectId: projectA.id });
        expect(res.status).toBe(403);
    });

    it('owner can fetch subflow nodes', async () => {
        const res = await request(app)
            .post('/api/export/subflow')
            .set(AUTH_A)
            .send({ flowId: flowA.id, projectId: projectA.id });
        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
    });
});

describe('import IDOR (strict cloud)', () => {
    it('non-owner cannot import into a target project they do not own (JSON)', async () => {
        const res = await request(app)
            .post('/api/projects/import/json')
            .set(AUTH_B)
            .send({
                project: { name: 'Injected' },
                flows: {},
                targetProjectId: projectA.id,
            });
        expect(res.status).toBe(403);
        const reloaded = await Project.findByPk(projectA.id);
        expect(reloaded.name).toBe('Lifecycle A');
    });

    it('non-owner cannot clone a source flow via import-subflow', async () => {
        const res = await request(app)
            .post(`/api/projects/${projectB.id}/flows/import-subflow`)
            .set(AUTH_B)
            .send({ sourceFlowId: flowA.id });
        expect(res.status).toBe(403);
    });
});

describe('export ZIP cross-project references', () => {
    it('skips external flows the requester cannot access', async () => {
        const result = await projectExportService.exportProject(projectA.id, {
            sanitize: true,
            userId: 'user-a',
        });
        expect(result.zip.file(`flows/${flowA.id}.json`)).not.toBeNull();
        expect(result.zip.file(`components/${flowB.id}.json`)).toBeNull();
        expect(result.stats.skippedExternalRefs).toBe(1);
    });
});

describe('path traversal guards', () => {
    it('isSafePath rejects sibling-prefix escapes', () => {
        expect(isSafePath('/tmp/base-evil/file.json', '/tmp/base')).toBe(false);
        expect(isSafePath('/tmp/base/file.json', '/tmp/base')).toBe(true);
        expect(isSafePath('/tmp/base/../base-evil/file.json', '/tmp/base')).toBe(false);
    });

    it('getProjectDir rejects traversal in project ids', () => {
        expect(() => projectStorageService.getProjectDir('../escape')).toThrow(
            /Invalid project id/,
        );
        expect(() => projectStorageService.getProjectDir('a/b')).toThrow(/Invalid project id/);
    });

    it('writeFile rejects paths escaping the project dir', async () => {
        await expect(
            projectStorageService.writeFile(projectA.id, '../../evil.json', { ok: true }),
        ).rejects.toThrow(/traversal|Invalid project id/);
    });
});

describe('ZIP import limits', () => {
    it('rejects archives exceeding the entry-count limit', async () => {
        const zip = new JSZip();
        zip.file('manifest.json', JSON.stringify({ formatVersion: 1 }));
        zip.file('project.json', JSON.stringify({ name: 'Bomb' }));
        for (let i = 0; i < 1001; i++) {
            zip.file(`flows/f${i}.json`, JSON.stringify({ id: `f${i}`, nodes: [], edges: [] }));
        }
        const buffer = await zip.generateAsync({ type: 'nodebuffer' });
        await expect(projectImportService.importProject(buffer, {})).rejects.toThrow(
            /entry count/i,
        );
    });
});

describe('project deletion disk cleanup', () => {
    it('removes the on-disk project directory after delete', async () => {
        const project = trackProject(
            await Project.create({ name: 'Lifecycle Delete Me', userId: 'user-a' }),
        );
        await projectStorageService.createProject({
            id: project.id,
            name: project.name,
            description: '',
        });
        const dir = projectStorageService.getProjectDir(project.id);
        expect(fs.existsSync(dir)).toBe(true);

        const res = await request(app).delete(`/api/projects/${project.id}`).set(AUTH_A);
        expect(res.status).toBe(200);
        expect(await Project.findByPk(project.id)).toBeNull();
        expect(fs.existsSync(dir)).toBe(false);
    });
});

// Runs last in this file: grants B (viewer) and C (editor) collaboration
// on projectA, which the earlier IDOR describes assume they do not have.
describe('collaborator roles, listing and validation (strict cloud)', () => {
    const AUTH_C = { Authorization: 'Bearer token-user-c' };

    beforeAll(async () => {
        await User.findOrCreate({ where: { id: 'user-c' }, defaults: { email: 'c@test.dev' } });
        await CollaboratorRole.findOrCreate({
            where: { projectId: projectA.id, userId: 'user-b' },
            defaults: { role: 'viewer' },
        });
        await CollaboratorRole.findOrCreate({
            where: { projectId: projectA.id, userId: 'user-c' },
            defaults: { role: 'editor' },
        });
    }, 60000);

    it('viewer collaborator can read the shared project', async () => {
        const res = await request(app).get(`/api/projects/${projectA.id}`).set(AUTH_B);
        expect(res.status).toBe(200);
    });

    it('viewer collaborator cannot mutate the shared project', async () => {
        const res = await request(app)
            .put(`/api/projects/${projectA.id}`)
            .set(AUTH_B)
            .send({ name: 'Hacked By Viewer' });
        expect(res.status).toBe(403);
        expect((await Project.findByPk(projectA.id)).name).toBe('Lifecycle A');
    });

    it('viewer collaborator cannot write via storage routes', async () => {
        const res = await request(app)
            .post(`/api/storage/projects/${projectA.id}/components`)
            .set(AUTH_B)
            .send({ name: 'Nope' });
        expect(res.status).toBe(403);
    });

    it('editor collaborator can mutate the shared project', async () => {
        const res = await request(app)
            .put(`/api/projects/${projectA.id}`)
            .set(AUTH_C)
            .send({ description: 'edited by editor' });
        expect(res.status).toBe(200);
    });

    it('project list includes collaborated projects', async () => {
        for (const auth of [AUTH_B, AUTH_C]) {
            const res = await request(app).get('/api/projects').set(auth);
            expect(res.status).toBe(200);
            const ids = (Array.isArray(res.body) ? res.body : res.body.projects).map((p) => p.id);
            expect(ids).toContain(projectA.id);
        }
    });

    it('creation validation rejects missing and oversized names', async () => {
        const missing = await request(app).post('/api/projects').set(AUTH_A).send({});
        expect(missing.status).toBe(400);

        const oversized = await request(app)
            .post('/api/projects')
            .set(AUTH_A)
            .send({ name: 'x'.repeat(201) });
        expect(oversized.status).toBe(400);
    });

    it('search treats % in the term as a literal, not a wildcard', async () => {
        const pct = trackProject(
            await Project.create({ name: '100% Coverage Plan', userId: 'user-a' }),
        );
        const other = trackProject(
            await Project.create({ name: '100X Coverage Plan', userId: 'user-a' }),
        );
        expect(other.id).not.toBe(pct.id);

        const res = await request(app).get('/api/projects').query({ search: '100%' }).set(AUTH_A);
        expect(res.status).toBe(200);
        const names = res.body.projects.map((p) => p.name);
        expect(names).toContain('100% Coverage Plan');
        expect(names).not.toContain('100X Coverage Plan');
    });
});
