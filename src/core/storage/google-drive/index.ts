/**
 * Google Drive storage provider implementation
 */

import type { StorageProvider, StorageConfig, AuthStatus, AuthUser, CloudFile } from '../types'
import { GoogleAuth, type GoogleAuthConfig } from './auth'
import { GoogleDriveAPI } from './api'

export interface GoogleDriveConfig extends GoogleAuthConfig, StorageConfig {
  /**
   * Google OAuth2 Client ID
   */
  clientId: string
}

export class GoogleDriveStorage implements StorageProvider {
  private auth: GoogleAuth
  private api: GoogleDriveAPI
  private folderId: string | null = null

  private readonly filename: string
  private readonly folderName: string

  constructor(config: GoogleDriveConfig) {
    this.auth = new GoogleAuth({
      clientId: config.clientId,
      scope: config.scope
    })
    this.api = new GoogleDriveAPI(() => this.auth.getAccessToken())
    this.filename = config.filename || 'backup.json'
    this.folderName = config.folder || 'App Backups'
  }

  async initialize(): Promise<void> {
    await this.auth.initialize()
  }

  isAuthenticated(): boolean {
    return this.auth.isAuthenticated()
  }

  async getAuthStatus(): Promise<AuthStatus> {
    const user = this.auth.getUser()
    const lastBackup = this.auth.getLastBackupTime()

    return {
      connected: this.isAuthenticated(),
      userEmail: user?.email,
      userName: user?.name,
      lastBackup: lastBackup || undefined
    }
  }

  async signIn(): Promise<AuthUser> {
    return await this.auth.signIn()
  }

  async signOut(): Promise<void> {
    await this.auth.signOut()
    this.folderId = null
  }

  async upload(data: string): Promise<void> {
    const folderId = await this.ensureFolder()
    const existingFileId = await this.api.findFile(this.filename, folderId)

    if (existingFileId) {
      await this.api.updateFile(existingFileId, data)
    } else {
      await this.api.createFile(this.filename, folderId, data)
    }

    this.auth.updateLastBackupTime()
  }

  async download(): Promise<string> {
    const folderId = await this.ensureFolder()
    const fileId = await this.api.findFile(this.filename, folderId)

    if (!fileId) {
      throw new Error('No backup file found')
    }

    return await this.api.downloadFile(fileId)
  }

  async findBackupFiles(): Promise<CloudFile[]> {
    const folderId = await this.ensureFolder()
    const files = await this.api.listFiles(folderId)

    return files.map(file => ({
      id: file.id,
      name: file.name,
      modifiedTime: file.modifiedTime ? new Date(file.modifiedTime) : undefined,
      size: file.size ? parseInt(file.size, 10) : undefined
    }))
  }

  async deleteBackup(fileId: string): Promise<void> {
    await this.api.deleteFile(fileId)
  }

  private async ensureFolder(): Promise<string> {
    if (this.folderId) {
      return this.folderId
    }

    this.folderId = await this.api.findOrCreateFolder(this.folderName)
    return this.folderId
  }
}
