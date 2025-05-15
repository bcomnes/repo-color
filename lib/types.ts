/**
 * Represents a project node in the repository
 *
 * A project is defined by a directory containing a package.json file.
 * It may be a standalone project or part of a workspace.
 */
export interface ProjectNode {
  /** Absolute path to the project directory (used as unique identifier) */
  id: string;
  /** Name of the project (from package.json name field or directory name) */
  name: string;
  /** Absolute path to the package.json file */
  manifestPath: string;
  /** Paths to lockfiles associated with this project */
  lockfilePaths: {
    /** Absolute path to package-lock.json if exists */
    packageLock?: string;
    /** Absolute path to npm-shrinkwrap.json if exists */
    shrinkwrap?: string;
    /** Absolute path to yarn.lock if exists */
    yarnLock?: string;
    /** Absolute path to pnpm-lock.yaml if exists */
    pnpmLock?: string;
  };
  /** List of workspace patterns defined in package.json workspaces field */
  workspaces: string[];
  /** Whether this project is a workspace package (part of another workspace) */
  isWorkspace: boolean;
  /** ID of the parent workspace, if this is a workspace package */
  parentWorkspace?: string;
}

/**
 * Represents the graph of projects and their relationships
 *
 * The graph contains projects as nodes and relationships between them as edges.
 * It provides methods to query and manipulate the graph.
 */
export interface ProjectGraph {
  /** Map of project ID to project node */
  nodes: Map<string, ProjectNode>;
  /** Adds a project node to the graph */
  addNode: (node: ProjectNode) => void;
  /** Gets a project node by its ID */
  getNode: (id: string) => ProjectNode | undefined;
  /** Adds a directional relationship between two projects */
  addEdge: (from: string, to: string, relationship: string) => void;
  /** Gets the parent workspace of a project, if it's a workspace package */
  getParentWorkspace: (id: string) => ProjectNode | undefined;
  /** Gets all workspace packages that belong to the specified workspace root */
  getWorkspaceChildren: (id: string) => ProjectNode[];
  /** Gets all projects in the graph */
  getAllProjects: () => ProjectNode[];
  /** Finds a project by its manifest file path */
  getProjectByManifestPath: (path: string) => ProjectNode | undefined;
  /** Checks if a project has any workspace children */
  hasWorkspaceChildren: (id: string) => boolean;
}

/**
 * Represents a package.json manifest file
 *
 * Contains the path, parsed content, and workspace information.
 * @internal
 */
export interface ManifestFile {
  /** Absolute path to the package.json file */
  path: string;
  /** Parsed JSON content of the package.json file */
  content: any;
  /** Workspace configuration from package.json, if present */
  workspaces?: string[] | { packages: string[] };
}

/**
 * Options for project discovery
 */
export interface DiscoveryOptions {
  /** Directory to start discovery from (default: process.cwd()) */
  cwd?: string;
  /** Glob patterns to exclude (in addition to node_modules) */
  excludePatterns?: string[];
  /** Glob patterns to include (default: ['**\/package.json']) */
  includePatterns?: string[];
  /** Whether to follow symlinks during discovery (default: false) */
  followSymlinks?: boolean;
  /** Maximum directory depth to search (default: 10) */
  maxDepth?: number;
}

/**
 * Information about a discovered lockfile
 * @internal
 */
export interface LockfileInfo {
  /** Absolute path to the lockfile */
  path: string;
  /** Type of lockfile (packageLock, shrinkwrap, yarnLock, pnpmLock) */
  type: keyof ProjectNode['lockfilePaths'];
  /** Directory containing the lockfile */
  directory: string;
}
