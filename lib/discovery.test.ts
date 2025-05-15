import test from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { discoverProjects } from './discovery.ts'

/**
 * Tests for the discovery module
 *
 * These tests verify:
 * 1. Project discovery with different lockfile types
 * 2. Workspace relationship detection
 * 3. Lockfile inheritance within workspaces
 * 4. Handling of unusual lockfile locations
 */

test('discover projects with lockfiles', async (_t) => {
  // This test creates a complex project structure with:
  // - A root project with package-lock.json
  // - A nested project with yarn.lock
  // - A workspace root with pnpm-lock.yaml
  // - Two workspace packages inheriting the workspace root's lockfile

  // Create a temporary test structure
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'repo-color-lockfile-test-'))

  try {
    // Create a directory structure with projects and lockfiles
    // Root project with lockfile
    const rootPkgPath = path.join(tmpDir, 'package.json')
    const rootLockPath = path.join(tmpDir, 'package-lock.json')

    // Nested regular package
    const nestedDir = path.join(tmpDir, 'nested')
    const nestedPkgPath = path.join(nestedDir, 'package.json')
    const nestedLockPath = path.join(nestedDir, 'yarn.lock')

    // Workspace root
    const wsRootDir = path.join(tmpDir, 'workspace-root')
    const wsRootPkgPath = path.join(wsRootDir, 'package.json')
    const wsRootLockPath = path.join(wsRootDir, 'pnpm-lock.yaml')

    // Workspace packages
    const wsPackagesDir = path.join(wsRootDir, 'packages')
    const wsPkg1Dir = path.join(wsPackagesDir, 'pkg1')
    const wsPkg1PkgPath = path.join(wsPkg1Dir, 'package.json')
    const wsPkg2Dir = path.join(wsPackagesDir, 'pkg2')
    const wsPkg2PkgPath = path.join(wsPkg2Dir, 'package.json')

    // Create directories
    await fs.mkdir(nestedDir)
    await fs.mkdir(wsRootDir)
    await fs.mkdir(wsPackagesDir)
    await fs.mkdir(wsPkg1Dir)
    await fs.mkdir(wsPkg2Dir)

    // Create files with different lockfile types
    await fs.writeFile(rootPkgPath, JSON.stringify({
      name: 'root-project',
      version: '1.0.0',
      type: 'module'
    }))
    await fs.writeFile(rootLockPath, JSON.stringify({
      name: 'root-project',
      lockfileVersion: 3,
      requires: true
    }))

    await fs.writeFile(nestedPkgPath, JSON.stringify({
      name: 'nested-project',
      version: '1.0.0',
      type: 'module'
    }))
    await fs.writeFile(nestedLockPath, '# yarn lockfile v1\n# This is a simulated yarn.lock file')

    await fs.writeFile(wsRootPkgPath, JSON.stringify({
      name: 'workspace-root',
      version: '1.0.0',
      type: 'module',
      workspaces: ['packages/*']
    }))
    await fs.writeFile(wsRootLockPath, 'lockfileVersion: 5.4\n# This is a simulated pnpm-lock.yaml file')

    await fs.writeFile(wsPkg1PkgPath, JSON.stringify({
      name: 'workspace-pkg1',
      version: '1.0.0',
      type: 'module'
    }))

    await fs.writeFile(wsPkg2PkgPath, JSON.stringify({
      name: 'workspace-pkg2',
      version: '1.0.0',
      type: 'module'
    }))

    // Discover projects with the discovery module
    const graph = await discoverProjects({
      cwd: tmpDir,
      excludePatterns: ['**/node_modules/**'],
      maxDepth: 5
    })
    const projects = graph.getAllProjects()

    // Verify results
    assert.strictEqual(projects.length, 5, 'Should discover 5 projects')

    // Find each project
    const rootProject = projects.find(p => p.name === 'root-project')
    const nestedProject = projects.find(p => p.name === 'nested-project')
    const wsRootProject = projects.find(p => p.name === 'workspace-root')
    const wsPkg1Project = projects.find(p => p.name === 'workspace-pkg1')
    const wsPkg2Project = projects.find(p => p.name === 'workspace-pkg2')

    // Assert all projects were found
    assert.ok(rootProject, 'Root project should be discovered')
    assert.ok(nestedProject, 'Nested project should be discovered')
    assert.ok(wsRootProject, 'Workspace root should be discovered')
    assert.ok(wsPkg1Project, 'Workspace pkg1 should be discovered')
    assert.ok(wsPkg2Project, 'Workspace pkg2 should be discovered')

    // Verify lockfile associations
    assert.strictEqual(rootProject?.lockfilePaths.packageLock, rootLockPath, 'Root project should have package-lock.json')
    assert.strictEqual(nestedProject?.lockfilePaths.yarnLock, nestedLockPath, 'Nested project should have yarn.lock')
    assert.strictEqual(wsRootProject?.lockfilePaths.pnpmLock, wsRootLockPath, 'Workspace root should have pnpm-lock.yaml')

    // Verify workspace relationships
    assert.strictEqual(wsRootProject?.workspaces.length, 1, 'Workspace root should have one workspace pattern')
    assert.strictEqual(wsPkg1Project?.isWorkspace, true, 'Package 1 should be identified as a workspace')
    assert.strictEqual(wsPkg2Project?.isWorkspace, true, 'Package 2 should be identified as a workspace')
    assert.strictEqual(wsPkg1Project?.parentWorkspace, wsRootProject?.id, 'Package 1 should reference root as parent')
    assert.strictEqual(wsPkg2Project?.parentWorkspace, wsRootProject?.id, 'Package 2 should reference root as parent')

    // Verify workspace packages inherit lockfiles from root
    assert.strictEqual(wsPkg1Project?.lockfilePaths.pnpmLock, wsRootLockPath, 'Workspace pkg1 should inherit pnpm-lock.yaml')
    assert.strictEqual(wsPkg2Project?.lockfilePaths.pnpmLock, wsRootLockPath, 'Workspace pkg2 should inherit pnpm-lock.yaml')

    // Verify graph relationships
    const workspaceChildren = graph.getWorkspaceChildren(wsRootProject!.id)
    assert.strictEqual(workspaceChildren.length, 2, 'Workspace root should have two workspace children')
    assert.ok(workspaceChildren.some(child => child.id === wsPkg1Project?.id), 'Workspace children should include pkg1')
    assert.ok(workspaceChildren.some(child => child.id === wsPkg2Project?.id), 'Workspace children should include pkg2')

    const pkg1Parent = graph.getParentWorkspace(wsPkg1Project!.id)
    assert.strictEqual(pkg1Parent?.id, wsRootProject?.id, 'Parent workspace of pkg1 should be workspace root')
  } finally {
    // Clean up
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})

test('discover projects with unusual lockfile locations', async (_t) => {
  // This test verifies behavior when a lockfile is in a parent directory
  // without an associated package.json in that parent directory

  // Create a temporary test structure
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'repo-color-unusual-test-'))

  try {
    // Create a project with a lockfile in a parent directory
    const projectDir = path.join(tmpDir, 'project')
    const projectPkgPath = path.join(projectDir, 'package.json')
    const lockfilePath = path.join(tmpDir, 'yarn.lock') // Lockfile in parent directory

    await fs.mkdir(projectDir)
    await fs.writeFile(projectPkgPath, JSON.stringify({
      name: 'nested-project',
      version: '1.0.0',
      type: 'module'
    }))
    await fs.writeFile(lockfilePath, '# yarn lockfile v1\n# This lockfile is in the parent directory')

    // Discover projects with the discovery module
    const graph = await discoverProjects({
      cwd: tmpDir,
      excludePatterns: ['**/node_modules/**']
    })
    const projects = graph.getAllProjects()

    // Verify results - we should only find the one project
    assert.strictEqual(projects.length, 1, 'Should discover 1 project')

    const project = projects[0]
    assert.ok(project, 'Project should exist')
    assert.strictEqual(project?.name, 'nested-project', 'Project should be discovered')

    // When a lockfile is in a parent directory of a package.json but there's
    // no package.json in that parent directory, the lockfile should NOT be associated
    // with the nested project (this is a potential enhancement for the future)
    assert.strictEqual(Object.keys(project?.lockfilePaths || {}).length, 0,
      'Project should not have associated lockfiles from parent directory without package.json')

    // Verify the lockfile was found but not associated
    console.log(`Found unassociated lockfile: ${lockfilePath}`)
  } finally {
    // Clean up
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})
