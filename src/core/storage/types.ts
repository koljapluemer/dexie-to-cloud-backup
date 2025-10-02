/**
 * Types for cloud storage providers
 */

/**
 * Authentication status for a storage provider
 */
export interface AuthStatus {
  connected: boolean
  userEmail?: string
  userName?: string
  lastBackup?: Date
}

/**
 * User information from authentication
 */
export interface AuthUser {
  email: string
  name?: string
  picture?: string
}

/**
 * File information in cloud storage
 */
export interface CloudFile {
  id: string
  name: string
  modifiedTime?: Date
  size?: number
}

/**
 * Configuration for cloud storage
 */
export interface StorageConfig {
  /**
   * Filename for the backup
   */
  filename?: string
  /**
   * Folder/path where backups should be stored
   */
  folder?: string
}

/**
 * Abstract interface for cloud storage providers
 */
export interface StorageProvider {
  /**
   * Initialize the storage provider
   */
  initialize(): Promise<void>

  /**
   * Check if the user is authenticated
   */
  isAuthenticated(): boolean

  /**
   * Get authentication status
   */
  getAuthStatus(): Promise<AuthStatus>

  /**
   * Sign in the user
   */
  signIn(): Promise<AuthUser>

  /**
   * Sign out the user
   */
  signOut(): Promise<void>

  /**
   * Upload/backup data to cloud storage
   * @param data - The data to backup (JSON string)
   */
  upload(data: string): Promise<void>

  /**
   * Download/restore data from cloud storage
   * @returns The backup data as JSON string
   */
  download(): Promise<string>

  /**
   * Find backup files in cloud storage
   */
  findBackupFiles(): Promise<CloudFile[]>

  /**
   * Delete a backup file
   */
  deleteBackup(fileId: string): Promise<void>
}

/**
 * Error class for storage operations
 */
export class StorageError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly status?: number
  ) {
    super(message)
    this.name = 'StorageError'
  }
}
