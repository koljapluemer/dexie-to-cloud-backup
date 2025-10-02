/**
 * Dexie database adapter for backup operations
 */

import type Dexie from 'dexie'
import type { TableConfig, DataTransform, BackupConfig } from '../core/types'

/**
 * Automatically detects Date fields and converts them to/from ISO strings
 */
const autoDateTransform: DataTransform = {
  export: (data: any) => {
    if (!data || typeof data !== 'object') return data

    const result: any = Array.isArray(data) ? [] : {}

    for (const key in data) {
      const value = data[key]
      if (value instanceof Date) {
        result[key] = value.toISOString()
      } else if (value && typeof value === 'object') {
        result[key] = autoDateTransform.export!(value)
      } else {
        result[key] = value
      }
    }

    return result
  },
  import: (data: any) => {
    if (!data || typeof data !== 'object') return data

    const result: any = Array.isArray(data) ? [] : {}

    for (const key in data) {
      const value = data[key]
      // Detect ISO date strings and convert to Date objects
      if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value)) {
        const date = new Date(value)
        if (!Number.isNaN(date.getTime())) {
          result[key] = date
          continue
        }
      }
      if (value && typeof value === 'object') {
        result[key] = autoDateTransform.import!(value)
      } else {
        result[key] = value
      }
    }

    return result
  }
}

export interface DexieAdapterConfig extends Omit<BackupConfig, 'databaseName'> {
  /**
   * The Dexie database instance
   */
  db: Dexie
  /**
   * Automatically convert Date fields to/from ISO strings (default: true)
   */
  autoDateTransform?: boolean
}

export class DexieAdapter {
  private db: Dexie
  private tableConfigs: Map<string, TableConfig>
  private globalTransform?: DataTransform

  constructor(config: DexieAdapterConfig) {
    this.db = config.db
    this.tableConfigs = this.buildTableConfigs(config)
    this.globalTransform = config.globalTransform

    // If autoDateTransform is enabled (default), use it as fallback
    if (config.autoDateTransform !== false && !this.globalTransform) {
      this.globalTransform = autoDateTransform
    }
  }

  /**
   * Get all table names from the database
   */
  getTableNames(): string[] {
    return this.db.tables
      .map(table => table.name)
      .filter(name => {
        const config = this.tableConfigs.get(name)
        return config?.include !== false
      })
  }

  /**
   * Get the database name
   */
  getDatabaseName(): string {
    return this.db.name
  }

  /**
   * Export all data from a table
   */
  async exportTable(tableName: string): Promise<unknown[]> {
    const table = this.db.table(tableName)
    if (!table) {
      throw new Error(`Table '${tableName}' not found in database`)
    }

    const data = await table.toArray()
    return this.transformExport(tableName, data)
  }

  /**
   * Import data into a table
   */
  async importTable(tableName: string, data: unknown[], clearExisting = true): Promise<void> {
    const table = this.db.table(tableName)
    if (!table) {
      throw new Error(`Table '${tableName}' not found in database`)
    }

    const transformedData = this.transformImport(tableName, data)

    if (clearExisting) {
      await table.clear()
    }

    // Import each item individually to handle auto-incrementing primary keys
    for (const item of transformedData) {
      // Remove the id field if it exists to let Dexie auto-generate it
      const { id, ...itemWithoutId } = item as any

      try {
        if (table.schema.primKey.auto) {
          // For auto-incrementing keys, add without the id
          await table.add(itemWithoutId)
        } else {
          // For non-auto keys, keep the id
          await table.add(item)
        }
      } catch (error) {
        console.error(`Failed to import item into ${tableName}:`, item, error)
        throw error
      }
    }
  }

  /**
   * Get statistics for a table
   */
  async getTableStats(tableName: string): Promise<number> {
    const table = this.db.table(tableName)
    if (!table) return 0
    return await table.count()
  }

  /**
   * Clear all data from a table
   */
  async clearTable(tableName: string): Promise<void> {
    const table = this.db.table(tableName)
    if (!table) {
      throw new Error(`Table '${tableName}' not found in database`)
    }
    await table.clear()
  }

  /**
   * Execute a function within a transaction
   */
  async transaction<T>(
    tableNames: string[],
    mode: 'r' | 'rw',
    callback: () => Promise<T>
  ): Promise<T> {
    const tables = tableNames.map(name => this.db.table(name))
    return await this.db.transaction(mode, tables, callback)
  }

  private buildTableConfigs(config: DexieAdapterConfig): Map<string, TableConfig> {
    const map = new Map<string, TableConfig>()

    // If explicit table configs provided, use them
    if (config.tables) {
      for (const [name, tableConfig] of Object.entries(config.tables)) {
        map.set(name, tableConfig)
      }
    }

    // For any tables not explicitly configured, create default config
    for (const table of this.db.tables) {
      if (!map.has(table.name)) {
        map.set(table.name, {
          name: table.name,
          include: true
        })
      }
    }

    return map
  }

  private transformExport(tableName: string, data: unknown[]): unknown[] {
    const tableConfig = this.tableConfigs.get(tableName)
    const transform = tableConfig?.transform?.export || this.globalTransform?.export

    if (!transform) return data

    return data.map(item => transform(item))
  }

  private transformImport(tableName: string, data: unknown[]): unknown[] {
    const tableConfig = this.tableConfigs.get(tableName)
    const transform = tableConfig?.transform?.import || this.globalTransform?.import

    if (!transform) return data

    return data.map(item => transform(item))
  }
}
