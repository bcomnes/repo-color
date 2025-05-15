import * as path from 'node:path'
import * as fs from 'node:fs'

/**
 * Independent project
 * This is not part of any workspace
 */
export function getName (): string {
  return 'independent-project'
}

export function getPath (): string {
  return import.meta.dirname
}

export function isInWorkspace (): boolean {
  return false
}

export function getConfig (): Record<string, unknown> {
  return {
    name: 'independent-project',
    version: '1.0.0',
    standalone: true,
    hasLockfile: fs.existsSync(path.join(__dirname, 'package-lock.json'))
  }
}

console.log('This is an independent project not in any workspace')
