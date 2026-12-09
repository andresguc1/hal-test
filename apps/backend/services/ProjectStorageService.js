import fs from 'fs';
import * as fsp from 'fs/promises';
import { randomUUID } from 'crypto';
import path from 'path';
import { STORAGE_DIR } from '../config/paths.js';

const PROJECTS_DIR = path.join(STORAGE_DIR, 'projects');

/**
 * ProjectStorageService
 * Manages the on-disk file-based storage for HalTest projects.
 * All projects live under ~/.haltest/projects/{project-id}/
 */
class ProjectStorageService {
    constructor() {
        this._ensureProjectsDir();
    }

    _ensureProjectsDir() {
        if (!fs.existsSync(PROJECTS_DIR)) {
            fs.mkdirSync(PROJECTS_DIR, { recursive: true });
        }
    }

    /**
     * Returns the root directory for a project on disk.
     */
    getProjectDir(projectId) {
        // projectId comes from route params: it must be a single path
        // segment, never a traversal like "../..".
        if (
            !projectId ||
            typeof projectId !== 'string' ||
            projectId.includes('/') ||
            projectId.includes('\\') ||
            projectId.includes('\0') ||
            projectId === '..' ||
            projectId === '.'
        ) {
            throw new Error(`Invalid project id: ${projectId}`);
        }
        return path.join(PROJECTS_DIR, projectId);
    }

    /**
     * Returns the path for a specific file within a project.
     */
    getFilePath(projectId, relativePath) {
        const resolved = path.resolve(this.getProjectDir(projectId), relativePath);
        const projectDir = this.getProjectDir(projectId);

        if (resolved !== projectDir && !resolved.startsWith(projectDir + path.sep)) {
            throw new Error(`Path traversal detected: ${relativePath}`);
        }

        return resolved;
    }

    // ── Project CRUD ──────────────────────────────────────────

    /**
     * Creates the directory structure for a new project.
     * Returns the initial project.json content.
     */
    async createProject(projectData) {
        const projectDir = this.getProjectDir(projectData.id);

        if (await this._exists(projectDir)) {
            throw new Error(`Project ${projectData.id} already exists on disk`);
        }

        const dirs = ['', 'flows', 'pages', 'components', 'test-suites', 'fixtures'];

        for (const dir of dirs) {
            await fsp.mkdir(path.join(projectDir, dir), { recursive: true });
        }

        const projectJson = {
            $schema: 'https://haltest.dev/schemas/project-v2.json',
            id: projectData.id,
            name: projectData.name,
            version: '2.0.0',
            description: projectData.description || '',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            config: {
                defaultBrowser: 'chromium',
                auth: { provider: 'none' },
                ai: { defaultProvider: 'ollama' },
                ...projectData.config,
            },
            plugins: projectData.plugins || [],
            flows: [],
            pages: [],
            components: [],
            testSuites: [],
        };

        await this._writeJson(projectDir, 'project.json', projectJson);
        return projectJson;
    }

    /**
     * Loads a project from disk.
     */
    async loadProject(projectId) {
        const projectDir = this.getProjectDir(projectId);
        const projectJsonPath = path.join(projectDir, 'project.json');

        if (!(await this._exists(projectJsonPath))) {
            throw new Error(`Project ${projectId} not found on disk`);
        }

        return this._readJson(projectDir, 'project.json');
    }

    /**
     * Updates a project's project.json.
     */
    async updateProject(projectId, updates) {
        const project = await this.loadProject(projectId);
        const updated = {
            ...project,
            ...updates,
            id: project.id,
            updatedAt: new Date().toISOString(),
        };

        const projectDir = this.getProjectDir(projectId);
        await this._writeJson(projectDir, 'project.json', updated);
        return updated;
    }

    /**
     * Deletes a project and all its files from disk.
     */
    async deleteProject(projectId) {
        const projectDir = this.getProjectDir(projectId);
        await fsp.rm(projectDir, { recursive: true, force: true });
    }

    /**
     * Lists all projects on disk.
     */
    async listProjects() {
        this._ensureProjectsDir();
        const entries = await fsp.readdir(PROJECTS_DIR, { withFileTypes: true });
        const projects = [];

        for (const entry of entries) {
            if (!entry.isDirectory()) continue;
            const jsonPath = path.join(PROJECTS_DIR, entry.name, 'project.json');
            if (await this._exists(jsonPath)) {
                try {
                    const project = await this._readJson(
                        PROJECTS_DIR,
                        `${entry.name}/project.json`,
                    );
                    projects.push(project);
                } catch {
                    console.warn(`[ProjectStorage] Skipping corrupted project: ${entry.name}`);
                }
            }
        }

        return projects;
    }

    // ── File Reference Management ─────────────────────────────

    /**
     * Adds a file reference to a project's index (flows, pages, components, testSuites).
     */
    async addFileRef(projectId, category, ref, order) {
        const project = await this.loadProject(projectId);
        if (!project[category]) {
            throw new Error(`Invalid category: ${category}`);
        }

        const exists = project[category].some((f) => f.ref === ref);
        if (!exists) {
            project[category].push({ ref, order: order ?? project[category].length });
            project[category].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
            project.updatedAt = new Date().toISOString();
            await this._writeJson(this.getProjectDir(projectId), 'project.json', project);
        }

        return project;
    }

    /**
     * Removes a file reference from a project's index.
     */
    async removeFileRef(projectId, category, ref) {
        const project = await this.loadProject(projectId);
        if (!project[category]) return project;

        project[category] = project[category].filter((f) => f.ref !== ref);
        project.updatedAt = new Date().toISOString();
        await this._writeJson(this.getProjectDir(projectId), 'project.json', project);
        return project;
    }

    /**
     * Resolve relativePath inside baseDir, rejecting traversal escapes
     * (including sibling-prefix tricks via the separator boundary).
     */
    _resolveWithin(baseDir, relativePath) {
        const resolvedBase = path.resolve(baseDir);
        const resolved = path.resolve(resolvedBase, relativePath);
        if (resolved !== resolvedBase && !resolved.startsWith(resolvedBase + path.sep)) {
            throw new Error(`Path traversal detected: ${relativePath}`);
        }
        return resolved;
    }

    // ── Atomic File I/O ───────────────────────────────────────

    /**
     * Writes a JSON file with atomic write (write to .tmp then rename).
     */
    async _writeJson(baseDir, relativePath, data) {
        const filePath = this._resolveWithin(baseDir, relativePath);
        const dir = path.dirname(filePath);
        // Unique tmp suffix: concurrent saves of the same file must not
        // share one .tmp path (interleaved write+rename corrupts content).
        const tmpPath = `${filePath}.${process.pid}.${randomUUID()}.tmp`;

        await fsp.mkdir(dir, { recursive: true });
        await fsp.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
        await fsp.rename(tmpPath, filePath);
    }

    /**
     * Reads and parses a JSON file.
     */
    async _readJson(baseDir, relativePath) {
        const filePath = this._resolveWithin(baseDir, relativePath);
        const content = await fsp.readFile(filePath, 'utf-8');
        return JSON.parse(content);
    }

    async _exists(filePath) {
        try {
            await fsp.access(filePath);
            return true;
        } catch {
            return false;
        }
    }

    /**
     * Checks if a file exists on disk.
     */
    async fileExists(projectId, relativePath) {
        return this._exists(this.getFilePath(projectId, relativePath));
    }

    /**
     * Lists files in a project subdirectory.
     */
    async listFiles(projectId, subDir) {
        const dirPath = this.getFilePath(projectId, subDir);
        if (!(await this._exists(dirPath))) return [];

        return (await fsp.readdir(dirPath)).filter((f) => f.endsWith('.json'));
    }

    /**
     * Writes an arbitrary JSON file within the project directory.
     */
    async writeFile(projectId, relativePath, data) {
        const projectDir = this.getProjectDir(projectId);
        await this._writeJson(projectDir, relativePath, data);
    }

    /**
     * Reads an arbitrary JSON file from the project directory.
     */
    async readFile(projectId, relativePath) {
        const projectDir = this.getProjectDir(projectId);
        return this._readJson(projectDir, relativePath);
    }

    /**
     * Deletes a file from the project directory.
     */
    async deleteFile(projectId, relativePath) {
        const filePath = this.getFilePath(projectId, relativePath);
        await fsp.unlink(filePath).catch(() => {});
    }

    // ── Tree Structure ────────────────────────────────────────

    /**
     * Returns the hierarchical tree structure of a project's flows on disk.
     */
    async getProjectTree(projectId) {
        const projectDir = this.getProjectDir(projectId);
        const flowsDir = path.join(projectDir, 'flows');
        const componentsDir = path.join(projectDir, 'components');

        const tree = {
            flows: await this._scanDirTree(flowsDir, ''),
            components: await this._scanDirTree(componentsDir, ''),
        };

        return tree;
    }

    /**
     * Recursively scans a directory and returns a tree of folders and files.
     */
    async _scanDirTree(dir, relativePath) {
        if (!(await this._exists(dir))) return [];

        const entries = await fsp.readdir(dir, { withFileTypes: true });
        const items = [];

        for (const entry of entries) {
            const rel = path.join(relativePath, entry.name);
            if (entry.isDirectory()) {
                items.push({
                    type: 'folder',
                    name: entry.name,
                    path: rel,
                    children: await this._scanDirTree(path.join(dir, entry.name), rel),
                });
            } else if (entry.name.endsWith('.json')) {
                const name = entry.name.replace('.json', '');
                items.push({
                    type: 'file',
                    name,
                    path: rel,
                });
            }
        }

        items.sort((a, b) => {
            if (a.type === b.type) return a.name.localeCompare(b.name);
            return a.type === 'folder' ? -1 : 1;
        });

        return items;
    }

    /**
     * Creates a subfolder within the flows directory.
     */
    async createFolder(projectId, relativePath) {
        const fullPath = this.getFilePath(projectId, relativePath);
        await fsp.mkdir(fullPath, { recursive: true });
        return { path: relativePath, created: true };
    }

    /**
     * Deletes a subfolder within the flows directory.
     */
    async deleteFolder(projectId, relativePath) {
        const fullPath = this.getFilePath(projectId, relativePath);
        // Never delete the project root itself via an empty/'.' relative path.
        if (path.resolve(fullPath) === path.resolve(this.getProjectDir(projectId))) {
            throw new Error('Refusing to delete the project root folder');
        }
        await fsp.rm(fullPath, { recursive: true, force: true });
        return { path: relativePath, deleted: true };
    }
}

export const projectStorageService = new ProjectStorageService();
export default projectStorageService;
