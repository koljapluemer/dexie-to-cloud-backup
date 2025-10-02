/**
 * Core backup service
 */

import type { DexieAdapter } from '../adapters/dexie'
import type { StorageProvider } from './storage/types'
import type {
  BackupData,
  BackupMetadata,
  BackupStats,
  ExportOptions,
  ImportOptions
} from './types'

export interface BackupServiceConfig {
  /**
   * Database adapter (e.g., DexieAdapter)
   */
  adapter: DexieAdapter
  /**
   * Storage provider (e.g., GoogleDriveStorage)
   */
  storage: StorageProvider
  /**
   * Backup version string
   */
  version?: string
  /**
   * Application name for metadata
   */
  appName?: string
}

export class BackupService {
  private adapter: DexieAdapter
  private storage: StorageProvider
  private version: string
  private appName: string

  constructor(config: BackupServiceConfig) {
    this.adapter = config.adapter
    this.storage = config.storage
    this.version = config.version || '1.0'
    this.appName = config.appName || 'App'
  }

  /**
   * Initialize the backup service and storage
   */
  async initialize(): Promise<void> {
    await this.storage.initialize()
  }

  /**
   * Export database to JSON string
   */
  async exportData(options: ExportOptions = {}): Promise<string> {
    const tableNames = options.includeTables || this.adapter.getTableNames()
    const tables: Record<string, unknown[]> = {}

    for (const tableName of tableNames) {
      tables[tableName] = await this.adapter.exportTable(tableName)
    }

    const backupData: BackupData = {
      metadata: this.createMetadata(),
      tables
    }

    const prettify = options.prettify ?? false
    return JSON.stringify(backupData, null, prettify ? 2 : undefined)
  }

  /**
   * Import database from JSON string
   */
  async importData(jsonData: string, options: ImportOptions = {}): Promise<void> {
    const validate = options.validate ?? true
    const clearExisting = options.clearExisting ?? true
    const skipTables = new Set(options.skipTables || [])

    const backupData: BackupData = JSON.parse(jsonData)

    if (validate && !this.validateBackupData(backupData)) {
      throw new Error('Invalid backup data format')
    }

    const tableNames = Object.keys(backupData.tables).filter(name => !skipTables.has(name))

    // Use transaction if clearing existing data
    if (clearExisting) {
      await this.adapter.transaction(tableNames, 'rw', async () => {
        for (const tableName of tableNames) {
          const data = backupData.tables[tableName]
          if (Array.isArray(data)) {
            await this.adapter.importTable(tableName, data, true)
          }
        }
      })
    } else {
      // Import without clearing
      for (const tableName of tableNames) {
        const data = backupData.tables[tableName]
        if (Array.isArray(data)) {
          await this.adapter.importTable(tableName, data, false)
        }
      }
    }
  }

  /**
   * Backup database to cloud storage
   */
  async backup(options: ExportOptions = {}): Promise<void> {
    if (!this.storage.isAuthenticated()) {
      throw new Error('Not authenticated with storage provider')
    }

    const jsonData = await this.exportData(options)
    await this.storage.upload(jsonData)
  }

  /**
   * Restore database from cloud storage
   */
  async restore(options: ImportOptions = {}): Promise<void> {
    if (!this.storage.isAuthenticated()) {
      throw new Error('Not authenticated with storage provider')
    }

    const jsonData = await this.storage.download()
    await this.importData(jsonData, options)
  }

  /**
   * Export database to a local file
   */
  async exportToFile(filename?: string): Promise<void> {
    const jsonData = await this.exportData({ prettify: true })
    const blob = new Blob([jsonData], { type: 'application/json' })
    const url = URL.createObjectURL(blob)

    const defaultFilename = `${this.appName.toLowerCase().replace(/\s+/g, '-')}-backup-${new Date().toISOString().split('T')[0]}.json`
    const link = document.createElement('a')
    link.href = url
    link.download = filename || defaultFilename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)

    URL.revokeObjectURL(url)
  }

  /**
   * Import database from a local file
   */
  async importFromFile(file: File, options: ImportOptions = {}): Promise<void> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()

      reader.onload = async (e) => {
        try {
          const jsonData = e.target?.result as string
          await this.importData(jsonData, options)
          resolve()
        } catch (error) {
          reject(error)
        }
      }

      reader.onerror = () => reject(new Error('Failed to read file'))
      reader.readAsText(file)
    })
  }

  /**
   * Get backup statistics
   */
  async getStats(): Promise<BackupStats> {
    const tableNames = this.adapter.getTableNames()
    const tableStats: Record<string, number> = {}
    let totalRecords = 0

    for (const tableName of tableNames) {
      const count = await this.adapter.getTableStats(tableName)
      tableStats[tableName] = count
      totalRecords += count
    }

    // Estimate size
    const sampleData = await this.exportData()
    const sizeInBytes = new Blob([sampleData]).size

    return {
      totalRecords,
      tableStats,
      sizeInBytes,
      sizeFormatted: this.formatBytes(sizeInBytes)
    }
  }

  /**
   * Get storage provider
   */
  getStorage(): StorageProvider {
    return this.storage
  }

  /**
   * Get adapter
   */
  getAdapter(): DexieAdapter {
    return this.adapter
  }

  private createMetadata(): BackupMetadata {
    return {
      version: this.version,
      timestamp: new Date().toISOString(),
      appName: this.appName,
      databaseName: this.adapter.getDatabaseName()
    }
  }

  private validateBackupData(data: unknown): data is BackupData {
    if (!data || typeof data !== 'object') {
      console.error('Backup data is not an object')
      return false
    }

    const obj = data as Record<string, unknown>

    if (!obj.metadata || typeof obj.metadata !== 'object') {
      console.error('Missing or invalid metadata')
      return false
    }

    const metadata = obj.metadata as Record<string, unknown>
    if (typeof metadata.version !== 'string') {
      console.error('Missing or invalid version in metadata')
      return false
    }

    if (typeof metadata.timestamp !== 'string') {
      console.error('Missing or invalid timestamp in metadata')
      return false
    }

    if (!obj.tables || typeof obj.tables !== 'object') {
      console.error('Missing or invalid tables')
      return false
    }

    const tables = obj.tables as Record<string, unknown>
    for (const [tableName, tableData] of Object.entries(tables)) {
      if (!Array.isArray(tableData)) {
        console.error(`Table '${tableName}' is not an array`)
        return false
      }
    }

    return true
  }

  private formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
    return `${Math.round((bytes / 1024 / 1024) * 10) / 10} MB`
  }
}
