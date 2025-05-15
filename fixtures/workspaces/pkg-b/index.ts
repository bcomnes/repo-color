/**
 * Package B
 */
export function getName (): string {
  return 'pkg-b'
}

export function getPath (): string {
  return import.meta.dirname
}

export function getData (): Record<string, unknown> {
  return {
    name: 'pkg-b',
    version: '1.0.0',
    isWorkspace: true
  }
}

console.log('This is Package B')
