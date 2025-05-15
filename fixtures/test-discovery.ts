import { discoverProjects } from '../index.ts'
import * as path from 'node:path'

/**
 * Test script to demonstrate discovery with fixtures
 *
 * This script:
 * 1. Discovers all projects in the fixtures directory
 * 2. Shows workspace relationships
 * 3. Shows lockfile associations
 */
async function main () {
  try {
    const fixturesDir = import.meta.dirname
    console.log(`Discovering projects in ${fixturesDir}...`)

    // Run discovery on our fixtures
    const projectGraph = await discoverProjects({
      cwd: fixturesDir,
      excludePatterns: ['**/node_modules/**'],
      maxDepth: 3
    })

    const projects = projectGraph.getAllProjects()
    console.log(`Found ${projects.length} projects:`)

    // Display each project
    for (const project of projects) {
      console.log('\n----------------------------')
      console.log(`Project: ${project.name} (${path.basename(project.id)})`)
      console.log(`  Directory: ${project.id}`)
      console.log(`  Package: ${project.manifestPath}`)

      // Display lockfiles
      const lockfiles = []
      if (project.lockfilePaths.packageLock) {
        lockfiles.push('package-lock.json')
      }
      if (project.lockfilePaths.shrinkwrap) {
        lockfiles.push('npm-shrinkwrap.json')
      }
      if (project.lockfilePaths.yarnLock) {
        lockfiles.push('yarn.lock')
      }
      if (project.lockfilePaths.pnpmLock) {
        lockfiles.push('pnpm-lock.yaml')
      }

      console.log(`  Lockfiles: ${lockfiles.length ? lockfiles.length : 'none'}`)
      for (const lockfile of lockfiles) {
        console.log(`    - ${lockfile}`)
      }

      // Display workspace information
      if (project.workspaces.length > 0) {
        console.log(`  Workspaces: ${project.workspaces.join(', ')}`)

        // Display workspace children
        const children = projectGraph.getWorkspaceChildren(project.id)
        console.log(`  Workspace packages (${children.length}):`)
        children.forEach(child => {
          console.log(`    - ${child.name} (${path.basename(child.id)})`)
        })
      }

      if (project.isWorkspace) {
        const parent = projectGraph.getParentWorkspace(project.id)
        console.log(`  Workspace of: ${parent ? parent.name : 'unknown'}`)
      }
    }

    // Print some summary information
    // Use hasWorkspaceChildren for more accurate workspace root detection
    const workspaceRoots = projects.filter(p => projectGraph.hasWorkspaceChildren(p.id))
    const workspacePackages = projects.filter(p => p.isWorkspace)
    const independentProjects = projects.filter(p => !p.isWorkspace && !projectGraph.hasWorkspaceChildren(p.id))

    console.log('\n======= SUMMARY =======')
    console.log(`Total projects: ${projects.length}`)
    console.log(`Workspace roots: ${workspaceRoots.length}`)
    console.log(`Workspace packages: ${workspacePackages.length}`)
    console.log(`Independent projects: ${independentProjects.length}`)
  } catch (err) {
    console.error('Error during project discovery:', err instanceof Error ? err.message : String(err))
    process.exit(1)
  }
}

main().catch(err => {
  console.error('Unhandled error:', err instanceof Error ? err.message : String(err))
  console.error(err instanceof Error && err.stack ? err.stack : 'No stack trace available')
  process.exit(1)
})
