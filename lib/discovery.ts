import path from 'node:path'
import { readFile } from 'node:fs/promises'
import { glob } from 'node:fs'
import { promisify } from 'node:util'

import { createProjectGraph } from './project-graph.ts'
import type { ProjectNode, ProjectGraph, ManifestFile, DiscoveryOptions, LockfileInfo } from './types.ts'

/**
 * Type-safe promisified version of fs.glob
 * @see https://nodejs.org/api/fs.html#fsglob
 */
const globAsync = promisify<string | string[], object, string[]>(glob)

/**
 * Checks if a file path contains or is within a node_modules directory
 * @param {string} filePath - The file path to check
 * @returns {boolean} True if the path contains or ends with node_modules
 */
function containsNodeModules (filePath: string): boolean {
  const normalizedPath = path.normalize(filePath)
  return normalizedPath.includes(`${path.sep}node_modules${path.sep}`) ||
         normalizedPath.endsWith(`${path.sep}node_modules`)
}

/**
 * Discovers all projects in a given directory.
 * Identifies package.json files, their associated lockfiles, and workspace relationships.
 *
 * @param {DiscoveryOptions} options - Configuration options for project discovery
 * @returns {Promise<ProjectGraph>} A graph representation of all discovered projects and their relationships
 */
export async function discoverProjects (options: DiscoveryOptions = {}): Promise<ProjectGraph> {
  const cwd = options.cwd || process.cwd()
  const projectGraph = createProjectGraph()

  // Find all package.json files and lockfiles
  const { manifestFiles, lockfiles } = await findManifestAndLockfiles(cwd, options)

  // First pass: create nodes for all projects
  for (const manifest of manifestFiles) {
    try {
      const projectDir = path.dirname(manifest.path)
      const id = projectDir

      // Parse workspaces from package.json
      const workspaces = parseWorkspaces(manifest.content)

      // Create empty lockfile paths object
      const lockfilePaths: ProjectNode['lockfilePaths'] = {}

      const projectNode: ProjectNode = {
        id,
        manifestPath: manifest.path,
        lockfilePaths,
        workspaces,
        isWorkspace: false, // Will set this in the second pass
        name: manifest.content.name || path.basename(projectDir)
      }

      projectGraph.addNode(projectNode)
    } catch (err) {
      console.error(`Error processing manifest ${manifest.path}:`, err instanceof Error ? err.message : String(err))
    }
  }

  // Associate lockfiles with their projects
  associateLockfiles(projectGraph, lockfiles)

  // Second pass: establish workspace relationships
  for (const project of projectGraph.getAllProjects()) {
    if (project.workspaces.length > 0) {
      // This is a workspace root
      const workspacePatterns = project.workspaces
      const projectDir = project.id

      // Find all projects that match workspace patterns
      for (const pattern of workspacePatterns) {
        const workspacePaths = await resolveWorkspacePaths(projectDir, pattern)

        for (const workspacePath of workspacePaths) {
          const workspaceNode = projectGraph.getNode(workspacePath)

          if (workspaceNode) {
            // Update the workspace node to indicate it's a workspace package
            workspaceNode.isWorkspace = true
            workspaceNode.parentWorkspace = project.id

            // Create relationship in the graph
            projectGraph.addEdge(project.id, workspaceNode.id, 'workspace-parent')
            projectGraph.addEdge(workspaceNode.id, project.id, 'workspace-child')

            // Share lockfiles from root to workspace node (if not already present)
            for (const [type, path] of Object.entries(project.lockfilePaths)) {
              if (path && !workspaceNode.lockfilePaths[type as keyof ProjectNode['lockfilePaths']]) {
                workspaceNode.lockfilePaths[type as keyof ProjectNode['lockfilePaths']] = path
              }
            }
          }
        }
      }
    }
  }

  return projectGraph
}

/**
 * Finds all package.json files and lockfiles in a directory.
 * Applies filtering based on depth, exclude patterns, and node_modules exclusion.
 *
 * @param {string} cwd - The current working directory to start discovery from
 * @param {DiscoveryOptions} options - Configuration options for discovery
 * @returns {Promise<{manifestFiles: ManifestFile[], lockfiles: LockfileInfo[]}>} The discovered manifest files and lockfiles
 */
async function findManifestAndLockfiles (cwd: string, options: DiscoveryOptions): Promise<{
  manifestFiles: ManifestFile[];
  lockfiles: LockfileInfo[];
}> {
  const { excludePatterns = [], includePatterns = ['**/package.json'] } = options
  const maxDepth = options.maxDepth || 10

  // Create patterns that exclude node_modules but respects user's exclude patterns
  const defaultExcludePatterns = ['**/node_modules/**', '**/node_modules']
  // Combine exclude patterns
  const allExcludePatterns = [...defaultExcludePatterns, ...excludePatterns]

  // Get a filter function for excluding paths
  const shouldExcludePath = (filePath: string) => {
    // Always exclude anything with node_modules in the path
    if (containsNodeModules(filePath)) {
      return true
    }

    return allExcludePatterns.some(pattern => {
      if (pattern.includes('*')) {
        // Simple glob match using includes for wildcard patterns
        const normalizedPattern = pattern.replace('**/', '').replace('/**', '')
        return filePath.includes(normalizedPattern)
      }
      return filePath === pattern
    })
  }

  // Use glob to find package.json files (with promise)
  const globOptions = {
    cwd,
    ignore: allExcludePatterns,
    follow: options.followSymlinks,
    dot: false,
    // Ensure we never follow into node_modules directories
    nodir: false
  }

  // Find all package.json files
  const manifestPaths = await globAsync(includePatterns, globOptions)

  // Filter out paths that exceed maxDepth or are in node_modules
  const filteredManifestPaths = manifestPaths.filter((relPath: string) => {
    // Skip files in node_modules
    if (containsNodeModules(relPath)) {
      return false
    }

    // Check depth
    const parts = relPath.split(path.sep)
    return parts.length <= maxDepth
  })

  // Find all lockfiles
  const lockfilePatterns = [
    '**/package-lock.json',
    '**/npm-shrinkwrap.json',
    '**/yarn.lock',
    '**/pnpm-lock.yaml'
  ]
  const lockfilePaths = await globAsync(lockfilePatterns, globOptions)

  // Filter and map lockfile paths to their types
  const lockfiles: LockfileInfo[] = lockfilePaths
    .filter((relPath: string) => {
      // Skip files in node_modules
      return !containsNodeModules(relPath) && !shouldExcludePath(relPath)
    })
    .map((relPath: string) => {
      const absolutePath = path.resolve(cwd, relPath)
      const filename = path.basename(absolutePath)
      const type = getLockfileType(filename)

      return {
        path: absolutePath,
        type,
        directory: path.dirname(absolutePath)
      }
    })

  // Process manifest files
  const manifestFiles: ManifestFile[] = []

  for (const relativePath of filteredManifestPaths) {
    const absolutePath = path.resolve(cwd, relativePath)

    // Double-check we're not in node_modules (belt and suspenders)
    if (containsNodeModules(absolutePath)) {
      continue
    }

    try {
      // Read the manifest file
      const content = await readFile(absolutePath, 'utf8')
      const parsedContent = JSON.parse(content)

      manifestFiles.push({
        path: absolutePath,
        content: parsedContent,
        workspaces: parsedContent.workspaces
      })
    } catch (err) {
      console.error(`Error reading manifest ${absolutePath}:`, err instanceof Error ? err.message : String(err))
      // Continue with next manifest - this one will be skipped
    }
  }

  return { manifestFiles, lockfiles }
}

/**
 * Gets the lockfile type from filename and maps it to the corresponding key in ProjectNode.lockfilePaths
 *
 * @param {string} filename - The filename of the lockfile
 * @returns {keyof ProjectNode['lockfilePaths']} The corresponding lockfile type
 * @throws {Error} If the lockfile type is not recognized
 */
function getLockfileType (filename: string): keyof ProjectNode['lockfilePaths'] {
  switch (filename) {
    case 'package-lock.json':
      return 'packageLock'
    case 'npm-shrinkwrap.json':
      return 'shrinkwrap'
    case 'yarn.lock':
      return 'yarnLock'
    case 'pnpm-lock.yaml':
      return 'pnpmLock'
    default:
      throw new Error(`Unknown lockfile type: ${filename}`)
  }
}

/**
 * Associates lockfiles with their respective projects.
 * First tries to match lockfiles with projects in the same directory,
 * then walks up the directory tree to find parent projects that might own the lockfile.
 *
 * @param {ProjectGraph} projectGraph - The project graph to associate lockfiles with
 * @param {LockfileInfo[]} lockfiles - The discovered lockfiles to associate
 */
function associateLockfiles (projectGraph: ProjectGraph, lockfiles: LockfileInfo[]): void {
  // First, associate lockfiles that are in the same directory as package.json
  for (const lockfile of lockfiles) {
    const projectNode = projectGraph.getNode(lockfile.directory)
    if (projectNode) {
      projectNode.lockfilePaths[lockfile.type] = lockfile.path
    }
  }

  // Find unassociated lockfiles and try to walk up the directory tree
  // to find a project that should own them
  for (const lockfile of lockfiles) {
    if (projectGraph.getNode(lockfile.directory)) {
      // Already associated directly
      continue
    }

    // Walk up the directory tree to find the closest project
    let currentDir = lockfile.directory
    let found = false

    while (currentDir !== path.dirname(currentDir)) {
      currentDir = path.dirname(currentDir)
      const projectNode = projectGraph.getNode(currentDir)

      if (projectNode) {
        // Associate this lockfile with the parent project if not already assigned
        if (!projectNode.lockfilePaths[lockfile.type]) {
          projectNode.lockfilePaths[lockfile.type] = lockfile.path
        }
        found = true
        break
      }
    }

    // If we couldn't find a project to associate with, we could create a virtual project node
    // but for now, we'll just log a warning
    if (!found) {
      console.warn(`Found unassociated lockfile: ${lockfile.path}`)
    }
  }
}

/**
 * Parses workspace configurations from package.json.
 * Handles different workspace formats (array or object with packages property).
 *
 * @param {any} packageJson - The parsed package.json content
 * @returns {string[]} Array of workspace patterns
 */
function parseWorkspaces (packageJson: any): string[] {
  if (!packageJson.workspaces) return []

  // Handle different workspace formats
  if (Array.isArray(packageJson.workspaces)) {
    return packageJson.workspaces
  } else if (packageJson.workspaces.packages && Array.isArray(packageJson.workspaces.packages)) {
    return packageJson.workspaces.packages
  }

  return []
}

/**
 * Resolves workspace patterns to actual directory paths.
 * Converts workspace patterns (like "packages/*") to glob patterns that match package.json files,
 * then converts the results to directory paths.
 *
 * @param {string} rootDir - The workspace root directory
 * @param {string} pattern - The workspace pattern to resolve
 * @returns {Promise<string[]>} Array of absolute paths to workspace package directories
 */
async function resolveWorkspacePaths (rootDir: string, pattern: string): Promise<string[]> {
  // Convert workspace pattern (like "packages/*") to a glob pattern for directories
  let globPattern = pattern

  // Ensure the pattern points to directories containing package.json
  if (!globPattern.endsWith('package.json')) {
    // If the pattern ends with *, make sure we're looking for package.json files
    if (globPattern.endsWith('*')) {
      globPattern = path.join(globPattern, 'package.json')
    } else if (globPattern.endsWith('/**')) {
      globPattern = path.join(globPattern, 'package.json')
    } else {
      // Assume it's a directory pattern and add package.json
      globPattern = path.join(globPattern, '**/package.json')
    }
  }

  // Use glob function to find workspace package.json files
  const globOptions = {
    cwd: rootDir,
    ignore: ['**/node_modules/**', '**/node_modules'],
    dot: false,
    nodir: false
  }

  const packageJsonPaths = await globAsync(globPattern, globOptions)

  // Filter out node_modules paths and convert package.json paths to project directory paths
  return packageJsonPaths
    .filter((relativePath: string) => !containsNodeModules(relativePath))
    .map((relativePath: string) => {
      const fullPath = path.resolve(rootDir, relativePath)
      return path.dirname(fullPath)
    })
}
