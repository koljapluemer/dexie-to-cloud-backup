/**
 * Main entry point for dexie-to-cloud-backup library
 */

// Core services
export { BackupService } from './core/backup'
export type { BackupServiceConfig } from './core/backup'

// Adapters
export { DexieAdapter } from './adapters/dexie'
export type { DexieAdapterConfig } from './adapters/dexie'

// Storage providers
export { GoogleDriveStorage } from './core/storage/google-drive'
export type { GoogleDriveConfig } from './core/storage/google-drive'

// Types
export type {
  BackupMetadata,
  BackupData,
  BackupStats,
  DataTransform,
  TableConfig,
  BackupConfig,
  ImportOptions,
  ExportOptions
} from './core/types'

export type {
  StorageProvider,
  StorageConfig,
  AuthStatus,
  AuthUser,
  CloudFile
} from './core/storage/types'

export { StorageError } from './core/storage/types'

// Errors
export {
  BackupError,
  AuthenticationError,
  ValidationError,
  ImportError,
  ExportError,
  wrapError,
  isAuthError,
  formatErrorMessage
} from './core/errors'

// Convenience function to create a backup service with Google Drive
import type Dexie from 'dexie'
import { BackupService } from './core/backup'
import { DexieAdapter } from './adapters/dexie'
import { GoogleDriveStorage } from './core/storage/google-drive'
import type { BackupConfig } from './core/types'

export interface CreateBackupServiceConfig extends BackupConfig {
  /**
   * The Dexie database instance
   */
  db: Dexie
  /**
   * Google OAuth2 Client ID
   */
  googleClientId: string
  /**
   * Filename for backups (default: 'backup.json')
   */
  filename?: string
  /**
   * Folder name for backups (default: 'App Backups')
   */
  folder?: string
  /**
   * Automatically convert Date fields (default: true)
   */
  autoDateTransform?: boolean
}

/**
 * Convenience function to create a fully configured backup service with Google Drive
 *
 * @example
 * ```typescript
 * import Dexie from 'dexie'
 * import { createBackupService } from 'dexie-to-cloud-backup'
 *
 * const db = new Dexie('MyDatabase')
 * db.version(1).stores({
 *   users: '++id, name, email',
 *   posts: '++id, title, content, createdAt'
 * })
 *
 * const backupService = createBackupService({
 *   db,
 *   googleClientId: 'your-client-id.apps.googleusercontent.com',
 *   appName: 'My App',
 *   filename: 'my-app-backup.json',
 *   folder: 'My App Backups'
 * })
 *
 * // Initialize
 * await backupService.initialize()
 *
 * // Sign in
 * await backupService.getStorage().signIn()
 *
 * // Backup to Google Drive
 * await backupService.backup()
 *
 * // Restore from Google Drive
 * await backupService.restore()
 * ```
 */
export function createBackupService(config: CreateBackupServiceConfig): BackupService {
  const adapter = new DexieAdapter({
    db: config.db,
    version: config.version,
    appName: config.appName,
    tables: config.tables,
    globalTransform: config.globalTransform,
    autoDateTransform: config.autoDateTransform
  })

  const storage = new GoogleDriveStorage({
    clientId: config.googleClientId,
    filename: config.filename,
    folder: config.folder
  })

  return new BackupService({
    adapter,
    storage,
    version: config.version,
    appName: config.appName
  })
}
