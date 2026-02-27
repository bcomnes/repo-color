/**
 * repo-color - A library for discovering and analyzing repository structures
 *
 * This module provides tools to discover package.json projects in a repository,
 * identify workspace relationships, and analyze project structures.
 *
 * @module repo-color
 */

import { discoverProjects } from './lib/discovery.ts'
import { createProjectGraph } from './lib/project-graph.ts'
import { generateNpmLockfile } from './lib/npm-lockfile.ts'
import { generatePnpmLockfile } from './lib/pnpm-lockfile.ts'
import type { ProjectNode, ProjectGraph, DiscoveryOptions } from './lib/types.ts'
import type { GenerateNpmLockfileOptions, GeneratedNpmLockfile } from './lib/npm-lockfile.ts'
import type { GeneratePnpmLockfileOptions, GeneratedPnpmLockfile } from './lib/pnpm-lockfile.ts'

/**
 * Main exports for the repo-color library
 */
export {
  discoverProjects,
  createProjectGraph,
  generateNpmLockfile,
  generatePnpmLockfile
}

/**
 * Type exports for TypeScript users
 */
export type {
  ProjectNode,
  ProjectGraph,
  DiscoveryOptions,
  GenerateNpmLockfileOptions,
  GeneratedNpmLockfile,
  GeneratePnpmLockfileOptions,
  GeneratedPnpmLockfile
}
