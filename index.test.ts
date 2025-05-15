import test from 'node:test'
import assert from 'node:assert'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { discoverProjects, createProjectGraph } from './index.ts'
import type { ProjectNode } from './lib/types.ts'

/**
 * Tests for the repo-color library
 *
 * These tests verify:
 * 1. Creating an empty project graph
 * 2. Discovering projects in a basic workspace structure
 * 3. Testing the hello function for backward compatibility
 */

test('create empty project graph', async (_t) => {
  // Test creating an empty graph with no projects
  const graph = createProjectGraph()
  assert.strictEqual(graph.getAllProjects().length, 0, 'Empty graph should have no projects')
})

test('discover projects with basic structure', async (_t) => {
  // This test creates a temporary directory with a simple workspace structure:
  // - Root project with workspace configuration and lockfile
  // - One workspace package in a subdirectory

  // Create a temporary test structure
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'repo-color-test-'))

  try {
    // Create a basic project structure
    const rootPkgPath = path.join(tmpDir, 'package.json')
    const rootLockPath = path.join(tmpDir, 'package-lock.json')
    const pkgsDir = path.join(tmpDir, 'packages')
    const pkg1Dir = path.join(pkgsDir, 'pkg1')
    const pkg1PkgPath = path.join(pkg1Dir, 'package.json')

    // Create directories
    await fs.mkdir(pkgsDir)
    await fs.mkdir(pkg1Dir)

    // Create files with minimal content needed for testing
    await fs.writeFile(rootPkgPath, JSON.stringify({
      name: 'root',
      workspaces: ['packages/*'],
      version: '1.0.0',
      type: 'module'
    }))
    await fs.writeFile(rootLockPath, JSON.stringify({}))
    await fs.writeFile(pkg1PkgPath, JSON.stringify({
      name: 'pkg1',
      version: '1.0.0',
      type: 'module'
    }))

    // Discover projects using the module's API
    const graph = await discoverProjects({
      cwd: tmpDir,
      maxDepth: 5,
      excludePatterns: ['**/node_modules/**']
    })
    const projects = graph.getAllProjects()

    // Verify results
    assert.strictEqual(projects.length, 2, 'Should discover 2 projects')

    // Find root and package nodes
    const rootNode = projects.find((p: ProjectNode) => p.manifestPath === rootPkgPath)
    const pkg1Node = projects.find((p: ProjectNode) => p.manifestPath === pkg1PkgPath)

    assert.ok(rootNode, 'Root project should be discovered')
    assert.ok(pkg1Node, 'Package 1 should be discovered')

    // Verify root project properties
    assert.strictEqual(rootNode?.workspaces.length, 1, 'Root should have one workspace pattern')
    assert.strictEqual(rootNode?.workspaces[0], 'packages/*', 'Workspace pattern should be preserved')
    assert.strictEqual(rootNode?.lockfilePaths.packageLock, rootLockPath, 'Root lockfile should be detected')
    assert.strictEqual(rootNode?.name, 'root', 'Root name should be detected')

    // Verify workspace project properties
    assert.strictEqual(pkg1Node?.isWorkspace, true, 'Package 1 should be identified as a workspace')
    assert.strictEqual(pkg1Node?.parentWorkspace, rootNode?.id, 'Package 1 should reference root as parent')
    assert.strictEqual(pkg1Node?.name, 'pkg1', 'Package 1 name should be detected')

    // Verify graph relationships and bidirectional connections
    const workspaceChildren = graph.getWorkspaceChildren(rootNode!.id)
    assert.strictEqual(workspaceChildren.length, 1, 'Root should have one workspace child')
    assert.strictEqual(workspaceChildren[0]?.id, pkg1Node?.id, 'Workspace child should be pkg1')
    // Test the hasWorkspaceChildren method
    assert.strictEqual(graph.hasWorkspaceChildren(rootNode!.id), true, 'Root should have workspace children')
    assert.strictEqual(graph.hasWorkspaceChildren(pkg1Node!.id), false, 'Package should not have workspace children')

    const parentWorkspace = graph.getParentWorkspace(pkg1Node!.id)
    assert.strictEqual(parentWorkspace?.id, rootNode?.id, 'Parent workspace of pkg1 should be root')
  } finally {
    // Clean up
    await fs.rm(tmpDir, { recursive: true, force: true })
  }
})
