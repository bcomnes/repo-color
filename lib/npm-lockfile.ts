import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

interface LockfileMeta {
  toJSON: () => Record<string, unknown>;
  toString: (options?: { format?: boolean | number }) => string;
}

interface IdealTree {
  meta: LockfileMeta;
}

interface ArboristInstance {
  buildIdealTree: (options?: Record<string, unknown>) => Promise<IdealTree>;
}

type ArboristCtor = new (options?: Record<string, unknown>) => ArboristInstance;

/**
 * Options for in-memory npm lockfile generation.
 */
export interface GenerateNpmLockfileOptions {
  /**
   * Project directory containing package.json.
   * Defaults to process.cwd().
   */
  cwd?: string;
  /**
   * Optional lockfile formatting behavior passed to Shrinkwrap#toString.
   * Defaults to true.
   */
  format?: boolean | number;
  /**
   * Force a specific lockfile version.
   */
  lockfileVersion?: 1 | 2 | 3;
  /**
   * Extra Arborist constructor options.
   */
  arboristOptions?: Record<string, unknown>;
  /**
   * Extra buildIdealTree options.
   * `complete` is forced to true to match package-lock-only behavior.
   */
  buildIdealTreeOptions?: Record<string, unknown>;
  /**
   * Optional Arborist constructor injection for tests/custom wiring.
   */
  arboristConstructor?: ArboristCtor;
}

/**
 * In-memory npm lockfile generation result.
 */
export interface GeneratedNpmLockfile {
  /**
   * Parsed lockfile object.
   */
  json: Record<string, unknown>;
  /**
   * Serialized lockfile text.
   */
  text: string;
}

const loadArborist = (): ArboristCtor => {
  try {
    return require('@npmcli/arborist') as ArboristCtor;
  } catch (error) {
    const message = 'Missing optional dependency "@npmcli/arborist". Install it to use generateNpmLockfile().';
    throw new Error(message, { cause: error instanceof Error ? error : undefined });
  }
};

/**
 * Generates an npm lockfile in-memory without writing package-lock.json.
 *
 * Note: Arborist may still fetch metadata or tarballs to resolve complete
 * dependency trees for bundled/shrinkwrapped dependencies.
 */
export async function generateNpmLockfile (options: GenerateNpmLockfileOptions = {}): Promise<GeneratedNpmLockfile> {
  const {
    cwd = process.cwd(),
    format = true,
    lockfileVersion,
    arboristOptions = {},
    buildIdealTreeOptions = {},
    arboristConstructor,
  } = options;

  const Arborist = arboristConstructor ?? loadArborist();
  const arb = new Arborist({
    path: cwd,
    packageLock: true,
    packageLockOnly: true,
    audit: false,
    ...(lockfileVersion ? { lockfileVersion } : {}),
    ...arboristOptions,
  });

  const tree = await arb.buildIdealTree({
    complete: true,
    ...buildIdealTreeOptions,
  });

  return {
    json: tree.meta.toJSON(),
    text: tree.meta.toString({ format }),
  };
}
