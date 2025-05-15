import path from 'node:path'
import { discoverProjects } from '../index.ts'
import type { ProjectNode } from '../lib/types.ts'

/**
 * Example script to demonstrate discovering projects in a repository
 *
 * Usage: node examples/discover-projects.ts [directory]
 */

async function main () {
  try {
    // Get the directory to scan from command line args or use current directory
    const targetDir = process.argv[2] || process.cwd()
    console.log(`Discovering projects in ${targetDir}...`)

    // Discover all projects
    const projectGraph = await discoverProjects({
      cwd: targetDir,
      excludePatterns: [
        '**/dist/**',
        '**/build/**',
        '**/node_modules/**',
        '**/node_modules'
      ],
      followSymlinks: false,
      maxDepth: 5 // Limit search depth
    })
    // Get all projects
    const projects = projectGraph.getAllProjects()
    console.log(`Found ${projects.length} projects:`)

    // Display project information
    for (const project of projects) {
      console.log('\n----------------------------')
      console.log(`Project: ${project.name} (${path.basename(project.id)})`)
      console.log(`  Directory: ${project.id}`)
      console.log(`  Package: ${project.manifestPath}`)

      // Display lockfiles
      const lockfiles = []
      if (project.lockfilePaths.packageLock) {
        lockfiles.push(`package-lock.json (${project.lockfilePaths.packageLock})`)
      }
      if (project.lockfilePaths.shrinkwrap) {
        lockfiles.push(`npm-shrinkwrap.json (${project.lockfilePaths.shrinkwrap})`)
      }
      if (project.lockfilePaths.yarnLock) {
        lockfiles.push(`yarn.lock (${project.lockfilePaths.yarnLock})`)
      }
      if (project.lockfilePaths.pnpmLock) {
        lockfiles.push(`pnpm-lock.yaml (${project.lockfilePaths.pnpmLock})`)
      }

      console.log(`  Lockfiles: ${lockfiles.length || 'none'}`)
      for (const lockfile of lockfiles) {
        console.log(`    - ${lockfile}`)
      }

      // Display workspace information
      if (projectGraph.hasWorkspaceChildren(project.id)) {
        console.log(`  Workspaces: ${project.workspaces.join(', ')}`)

        // Display workspace children
        const children = projectGraph.getWorkspaceChildren(project.id)
        console.log(`  Workspace packages (${children.length}):`)
        children.forEach((child: ProjectNode) => {
          console.log(`    - ${child.name} (${path.basename(child.id)})`)
        })
      }

      if (project.isWorkspace) {
        const parent = projectGraph.getParentWorkspace(project.id)
        console.log(`  Workspace of: ${parent ? parent.name : 'unknown'}`)
      }
    }

    // Output summary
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
