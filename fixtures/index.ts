/**
 * Root workspace index file
 */

console.log('This is the root workspace')

export function getRootPath (): string {
  return import.meta.dirname
}

export function getWorkspaces (): string[] {
  return ['workspaces/*', 'standalone-workspace']
}
