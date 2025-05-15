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
import type { ProjectNode, ProjectGraph, DiscoveryOptions } from './lib/types.ts'

/**
 * Main exports for the repo-color library
 */
export {
  discoverProjects,
  createProjectGraph
}

/**
 * Type exports for TypeScript users
 */
export type {
  ProjectNode,
  ProjectGraph,
  DiscoveryOptions
}
