/**
 * Core types for the backup system
 */

/**
 * Backup metadata that gets stored with the backup data
 */
export interface BackupMetadata {
  version: string
  timestamp: string
  appName?: string
  databaseName?: string
}

/**
 * The complete backup data structure
 */
export interface BackupData {
  metadata: BackupMetadata
  tables: Record<string, unknown[]>
}

/**
 * Statistics about a backup
 */
export interface BackupStats {
  totalRecords: number
  tableStats: Record<string, number>
  sizeInBytes: number
  sizeFormatted: string
}

/**
 * Transform functions for serializing/deserializing data
 */
export interface DataTransform<T = any> {
  /**
   * Transform data before export (e.g., Date -> ISO string)
   */
  export?: (data: T) => any
  /**
   * Transform data after import (e.g., ISO string -> Date)
   */
  import?: (data: any) => T
}

/**
 * Configuration for a table in the backup
 */
export interface TableConfig {
  /**
   * Name of the table
   */
  name: string
  /**
   * Optional transform functions for this table's data
   */
  transform?: DataTransform
  /**
   * Whether to include this table in backups (default: true)
   */
  include?: boolean
}

/**
 * Configuration for the backup service
 */
export interface BackupConfig {
  /**
   * Version string for the backup format
   */
  version?: string
  /**
   * Application name for metadata
   */
  appName?: string
  /**
   * Database name for metadata
   */
  databaseName?: string
  /**
   * Table configurations
   */
  tables?: Record<string, TableConfig>
  /**
   * Global transform applied to all data
   */
  globalTransform?: DataTransform
}

/**
 * Options for importing data
 */
export interface ImportOptions {
  /**
   * Whether to clear existing data before import (default: true)
   */
  clearExisting?: boolean
  /**
   * Validate data before import (default: true)
   */
  validate?: boolean
  /**
   * Tables to skip during import
   */
  skipTables?: string[]
}

/**
 * Options for exporting data
 */
export interface ExportOptions {
  /**
   * Tables to include in export (default: all)
   */
  includeTables?: string[]
  /**
   * Whether to prettify JSON output (default: false)
   */
  prettify?: boolean
}
