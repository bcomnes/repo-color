/**
 * Package A
 */

export function getName (): string {
  return 'pkg-a'
}

export function getPath (): string {
  return import.meta.dirname
}

console.log('This is Package A')
