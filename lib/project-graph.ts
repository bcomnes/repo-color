import createGraph from 'ngraph.graph'
import type { ProjectNode, ProjectGraph } from './types.ts'

/**
 * Creates a project graph from discovered manifest files
 *
 * The project graph represents relationships between projects in a repository,
 * particularly workspace relationships. It provides methods to query these
 * relationships and find projects by various criteria.
 *
 * @returns {ProjectGraph} A new empty project graph instance
 */
export function createProjectGraph (): ProjectGraph {
  const graph = createGraph<ProjectNode, string>()
  const nodes = new Map<string, ProjectNode>()

  return {
    nodes,
    /**
     * Adds a project node to the graph
     * @param node - The project node to add
     */
    addNode: (node: ProjectNode) => {
      nodes.set(node.id, node)
      graph.addNode(node.id, node)
    },
    /**
     * Gets a project node by its ID (directory path)
     * @param id - The project ID (absolute directory path)
     * @returns The project node or undefined if not found
     */
    getNode: (id: string) => nodes.get(id),
    /**
     * Adds a directional edge between two project nodes
     * @param from - ID of the source project node
     * @param to - ID of the target project node
     * @param relationship - Type of relationship (e.g., "workspace-parent")
     */
    addEdge: (from: string, to: string, relationship: string) => {
      graph.addLink(from, to, relationship)
    },
    /**
     * Gets the parent workspace of a project
     * @param id - ID of the project to find the parent for
     * @returns The parent workspace node or undefined if the project is not a workspace
     */
    getParentWorkspace: (id: string) => {
      const node = nodes.get(id)
      if (!node || !node.isWorkspace || !node.parentWorkspace) return undefined
      return nodes.get(node.parentWorkspace)
    },
    /**
     * Gets all workspace packages that belong to the specified workspace root
     * @param id - ID of the workspace root
     * @returns Array of workspace package nodes
     */
    getWorkspaceChildren: (id: string) => {
      const children: ProjectNode[] = []
      graph.forEachLinkedNode(id, (linkedNode, link) => {
        if (link.data === 'workspace-parent' && linkedNode.data) {
          children.push(linkedNode.data as ProjectNode)
        }
      }, true) // outbound links only
      return children
    },
    /**
     * Gets all projects in the graph
     * @returns Array of all project nodes
     */
    getAllProjects: () => Array.from(nodes.values()),
    /**
     * Finds a project by its manifest file path
     * @param manifestPath - Absolute path to the package.json file
     * @returns The project node or undefined if not found
     */
    getProjectByManifestPath: (manifestPath: string) => {
      for (const node of nodes.values()) {
        if (node.manifestPath === manifestPath) {
          return node
        }
      }
      return undefined
    },
    /**
     * Checks if a project has any workspace children
     * @param id - ID of the project to check
     * @returns True if the project has workspace children
     */
    hasWorkspaceChildren: (id: string): boolean => {
      let hasChildren = false
      graph.forEachLinkedNode(id, (_, link) => {
        if (link.data === 'workspace-parent') {
          hasChildren = true
        }
      }, true)
      return hasChildren
    }
  }
}
