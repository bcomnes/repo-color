# repo-color

A Node.js library for discovering and analyzing repository structures, including package.json projects, workspaces, and lockfiles.

> Looking for examples? Check out the [fixtures directory](./fixtures/) for a complete example repository structure.

## Features

- Discovers package.json files and associated lockfiles in a directory tree
- Identifies npm/yarn/pnpm workspace relationships
- Creates a graph representation of projects and their relationships
- Properly ignores node_modules directories
- No dependencies except for ngraph.graph
- Built for Node.js 20+ with TypeScript

## Installation

```bash
npm install repo-color
```

## Usage

### Basic Project Discovery

```typescript
import { discoverProjects } from 'repo-color';

async function main() {
  // Discover all projects in the current directory
  const projectGraph = await discoverProjects();
  
  // Get all discovered projects
  const projects = projectGraph.getAllProjects();
  console.log(`Found ${projects.length} projects`);
  
  // Display project information
  for (const project of projects) {
    console.log(`Project: ${project.name}`);
    console.log(`  Directory: ${project.id}`);
    console.log(`  Package: ${project.manifestPath}`);
    
    // Display lockfiles
    const lockfileTypes = Object.keys(project.lockfilePaths).filter(
      key => project.lockfilePaths[key as keyof typeof project.lockfilePaths]
    );
    console.log(`  Lockfiles: ${lockfileTypes.join(', ') || 'none'}`);
    
    // Display workspace information
    if (project.workspaces.length > 0) {
      console.log(`  Workspaces: ${project.workspaces.join(', ')}`);
      
      // Display workspace children
      const children = projectGraph.getWorkspaceChildren(project.id);
      console.log(`  Workspace packages: ${children.length}`);
      children.forEach(child => {
        console.log(`    - ${child.name}`);
      });
    }
    
    if (project.isWorkspace) {
      const parent = projectGraph.getParentWorkspace(project.id);
      console.log(`  Workspace of: ${parent ? parent.name : 'unknown'}`);
    }
  }
}

main().catch(console.error);
```

For a more complete example, see the [fixtures/test-discovery.ts](./fixtures/test-discovery.ts) file.

### Custom Discovery Options

```typescript
import { discoverProjects } from 'repo-color';

// Discover with custom options
const projectGraph = await discoverProjects({
  cwd: '/path/to/repository',
  excludePatterns: ['**/dist/**', '**/build/**'],
  followSymlinks: false,
  maxDepth: 5
});
```

### Creating an Empty Project Graph

```typescript
import { createProjectGraph } from 'repo-color';

// Create an empty project graph
const graph = createProjectGraph();

// Add your own nodes and edges
graph.addNode({
  id: '/path/to/project',
  name: 'my-project',
  manifestPath: '/path/to/project/package.json',
  lockfilePaths: {
    packageLock: '/path/to/project/package-lock.json'
  },
  workspaces: [],
  isWorkspace: false
});
```

## API

### `discoverProjects(options?): Promise<ProjectGraph>`

Discovers all projects in a given directory.

Options:
- `cwd`: Directory to start discovery from (default: process.cwd())
- `excludePatterns`: Array of glob patterns to exclude (default: [])
- `includePatterns`: Array of glob patterns to include (default: ['**/package.json'])
- `followSymlinks`: Whether to follow symlinks (default: false)
- `maxDepth`: Maximum directory depth to search (default: 10)

### `createProjectGraph(): ProjectGraph`

Creates an empty project graph.

### Types

```typescript
interface ProjectNode {
  id: string;  // Absolute path to the project directory
  name: string;  // Name of the project (from package.json or directory name)
  manifestPath: string;  // Absolute path to the package.json
  lockfilePaths: {
    packageLock?: string;  // Absolute path to package-lock.json if exists
    shrinkwrap?: string;   // Absolute path to npm-shrinkwrap.json if exists
    yarnLock?: string;     // Absolute path to yarn.lock if exists
    pnpmLock?: string;     // Absolute path to pnpm-lock.yaml if exists
  };
  workspaces: string[];  // List of workspace patterns defined in package.json
  isWorkspace: boolean;  // Whether this is a workspace package
  parentWorkspace?: string;  // ID of the parent workspace, if any
}

interface ProjectGraph {
  nodes: Map<string, ProjectNode>;
  addNode: (node: ProjectNode) => void;
  getNode: (id: string) => ProjectNode | undefined;
  addEdge: (from: string, to: string, relationship: string) => void;
  getParentWorkspace: (id: string) => ProjectNode | undefined;
  getWorkspaceChildren: (id: string) => ProjectNode[];
  getAllProjects: () => ProjectNode[];
  getProjectByManifestPath: (path: string) => ProjectNode | undefined;
}
```

## Examples

A complete example repository structure is available in the [fixtures directory](./fixtures/):

- Root workspace with multiple workspace packages
- Workspace packages matched by glob pattern
- Standalone workspace package explicitly listed
- Independent project with its own lockfile

Run the example with:

```bash
node --no-warnings fixtures/test-discovery.ts
```

## License

MIT