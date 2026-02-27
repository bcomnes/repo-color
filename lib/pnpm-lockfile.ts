import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
// @ts-expect-error Optional pnpm dependency
import { install } from '@pnpm/core'
// @ts-expect-error Optional pnpm dependency
import { createStoreController } from '@pnpm/store-connection-manager'
// @ts-expect-error Optional pnpm dependency
import { convertToLockfileFile } from '@pnpm/lockfile.fs'
// @ts-expect-error Optional js-yaml types
import yaml from 'js-yaml'

interface PnpmPackageManager {
  name: string
  version: string
}

interface PnpmStoreController {
  close: () => Promise<void>
}

interface PnpmCreateStoreControllerResult {
  ctrl: PnpmStoreController
  dir: string
}

interface PnpmInstallOptions {
  lockfileCheck?: (prev: Record<string, unknown>, next: Record<string, unknown>) => void
  [key: string]: unknown
}

/**
 * Options for in-memory pnpm lockfile generation.
 */
export interface GeneratePnpmLockfileOptions {
  /**
   * Project directory containing package.json.
   * Defaults to process.cwd().
   */
  cwd?: string
  /**
   * Registry config used for resolution.
   */
  registries?: {
    default: string
    [scopeOrRegistry: string]: string
  }
  /**
   * Package manager identity passed to pnpm core.
   */
  packageManager?: PnpmPackageManager
  /**
   * Optional explicit cache directory for pnpm resolver metadata.
   */
  cacheDir?: string
  /**
   * Optional explicit pnpm store directory.
   */
  storeDir?: string
  /**
   * Optional explicit pnpm home directory.
   */
  pnpmHomeDir?: string
  /**
   * Keep temporary directories when implicit dirs are used.
   * Defaults to false (cleanup enabled).
   */
  keepTempDirs?: boolean
  /**
   * Extra options merged into createStoreController() call.
   */
  createStoreControllerOptions?: Record<string, unknown>
  /**
   * Extra options merged into @pnpm/core install() call.
   */
  installOptions?: PnpmInstallOptions
}

/**
 * In-memory pnpm lockfile generation result.
 */
export interface GeneratedPnpmLockfile {
  /**
   * Parsed lockfile object (pnpm internal lockfile object shape).
   */
  json: Record<string, unknown>
  /**
   * Serialized YAML lockfile text.
   */
  text: string
}

const cloneJson = <T> (value: T): T => JSON.parse(JSON.stringify(value)) as T

/**
 * Generates a pnpm lockfile in-memory without writing pnpm-lock.yaml.
 *
 * Notes:
 * - This runs pnpm core in lockfile-only mode and skips node_modules linking.
 * - pnpm may still fetch metadata and, for some spec types, package data to
 *   complete resolution.
 */
export async function generatePnpmLockfile (
  options: GeneratePnpmLockfileOptions = {}
): Promise<GeneratedPnpmLockfile> {
  const {
    cwd = process.cwd(),
    registries = { default: 'https://registry.npmjs.org/' },
    packageManager = { name: 'pnpm', version: '0.0.0' },
    cacheDir,
    storeDir,
    pnpmHomeDir,
    keepTempDirs = false,
    createStoreControllerOptions = {},
    installOptions = {},
  } = options

  const scratchRoot = await mkdtemp(join(tmpdir(), 'repo-color-pnpm-lockfile-'))
  const effectiveStoreDir = storeDir ?? join(scratchRoot, 'store')
  const effectiveCacheDir = cacheDir ?? join(scratchRoot, 'cache')
  const effectivePnpmHomeDir = pnpmHomeDir ?? join(scratchRoot, 'pnpm-home')

  let store: PnpmCreateStoreControllerResult | null = null
  let capturedLockfile: Record<string, unknown> | null = null

  try {
    store = await createStoreController({
      dir: cwd,
      workspaceDir: cwd,
      pnpmHomeDir: effectivePnpmHomeDir,
      storeDir: effectiveStoreDir,
      cacheDir: effectiveCacheDir,
      registries,
      rawConfig: { registry: registries.default },
      packageManager,
      lockfileOnly: true,
      ignoreScripts: true,
      useLockfile: true,
      saveLockfile: false,
      frozenLockfile: false,
      frozenLockfileIfExists: false,
      preferFrozenLockfile: false,
      fetchRetries: 2,
      fetchRetryFactor: 10,
      fetchRetryMaxtimeout: 60000,
      fetchRetryMintimeout: 10000,
      fetchTimeout: 60000,
      fetchWarnTimeoutMs: 10000,
      fetchMinSpeedKiBps: 50,
      networkConcurrency: 16,
      verifyStoreIntegrity: true,
      resolutionMode: 'highest',
      registrySupportsTimeField: false,
      saveWorkspaceProtocol: 'rolling',
      virtualStoreDirMaxLength: 120,
      resolveSymlinksInInjectedDirs: false,
      strictSsl: true,
      offline: false,
      preferOffline: false,
      ...createStoreControllerOptions,
    }) as PnpmCreateStoreControllerResult

    const manifestPath = join(cwd, 'package.json')
    const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as Record<string, unknown>
    const userLockfileCheck = typeof installOptions['lockfileCheck'] === 'function'
      ? installOptions['lockfileCheck']
      : undefined

    await install(manifest, {
      ...installOptions,
      dir: cwd,
      lockfileDir: cwd,
      storeController: store.ctrl,
      storeDir: store.dir,
      cacheDir: effectiveCacheDir,
      pnpmHomeDir: effectivePnpmHomeDir,
      registries,
      rawConfig: { registry: registries.default },
      packageManager,
      lockfileOnly: true,
      ignoreScripts: true,
      useLockfile: true,
      saveLockfile: false,
      frozenLockfile: false,
      frozenLockfileIfExists: false,
      preferFrozenLockfile: false,
      lockfileCheck: (prev: Record<string, unknown>, next: Record<string, unknown>) => {
        capturedLockfile = cloneJson(next)
        userLockfileCheck?.(prev, next)
      },
    })

    if (capturedLockfile == null) {
      throw new Error('pnpm lockfile generation completed without producing a lockfile object.')
    }

    const text = yaml.dump(
      convertToLockfileFile(capturedLockfile),
      {
        lineWidth: 1000,
        noRefs: true,
        noCompatMode: true,
        sortKeys: false,
      }
    )

    return {
      json: capturedLockfile,
      text,
    }
  } finally {
    if (store != null) {
      await store.ctrl.close()
    }
    if (!keepTempDirs) {
      await rm(scratchRoot, { recursive: true, force: true })
    }
  }
}
