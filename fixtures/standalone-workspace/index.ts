/**
 * Standalone workspace package
 * This is not matched by the workspace glob pattern
 * but explicitly included in workspaces array
 */
export function getName (): string {
  return 'standalone-workspace'
}

export function getPath (): string {
  return import.meta.dirname
}

export function isInWorkspace (): boolean {
  return true
}

console.log('This is the standalone workspace package')
