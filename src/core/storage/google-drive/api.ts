/**
 * Google Drive API operations
 */

import { StorageError } from '../types'

interface DriveErrorResponse {
  error?: {
    code?: number
    message?: string
    status?: string
    errors?: Array<{
      reason?: string
      message?: string
    }>
  }
}

export interface DriveFile {
  id: string
  name: string
  modifiedTime?: string
  size?: string
}

export class GoogleDriveAPI {
  constructor(private getAccessToken: () => Promise<string>) {}

  async findOrCreateFolder(folderName: string): Promise<string> {
    const query = encodeURIComponent(
      `name = '${folderName}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
    )
    const searchData = await this.fetchJson(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`,
      'search for backup folder'
    )

    if (searchData.files && searchData.files.length > 0) {
      return searchData.files[0].id
    }

    // Create new folder
    const createData = await this.fetchJson(
      'https://www.googleapis.com/drive/v3/files?fields=id',
      'create backup folder',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: folderName,
          mimeType: 'application/vnd.google-apps.folder'
        })
      }
    )

    return createData.id
  }

  async findFile(filename: string, folderId: string): Promise<string | null> {
    const query = encodeURIComponent(
      `name = '${filename}' and '${folderId}' in parents and trashed = false`
    )
    const searchData = await this.fetchJson(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`,
      'search for backup file'
    )

    if (searchData.files && searchData.files.length > 0) {
      return searchData.files[0].id
    }

    return null
  }

  async listFiles(folderId: string): Promise<DriveFile[]> {
    const query = encodeURIComponent(`'${folderId}' in parents and trashed = false`)
    const searchData = await this.fetchJson(
      `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name,modifiedTime,size)&orderBy=modifiedTime desc`,
      'list backup files'
    )

    return searchData.files || []
  }

  async createFile(filename: string, folderId: string, content: string): Promise<string> {
    const metadata = {
      name: filename,
      parents: [folderId]
    }

    const form = new FormData()
    form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }))
    form.append('file', new Blob([content], { type: 'application/json' }))

    const response = await this.fetchJson(
      'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',
      'create backup file',
      {
        method: 'POST',
        body: form
      }
    )

    return response.id
  }

  async updateFile(fileId: string, content: string): Promise<void> {
    await this.fetchResponse(
      `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`,
      'update backup file',
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json'
        },
        body: content
      }
    )
  }

  async downloadFile(fileId: string): Promise<string> {
    const response = await this.fetchResponse(
      `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`,
      'download backup file'
    )

    return await response.text()
  }

  async deleteFile(fileId: string): Promise<void> {
    await this.fetchResponse(
      `https://www.googleapis.com/drive/v3/files/${fileId}`,
      'delete backup file',
      {
        method: 'DELETE'
      }
    )
  }

  private async fetchJson(url: string, action: string, init?: RequestInit): Promise<any> {
    const response = await this.fetchResponse(url, action, init)
    return await response.json()
  }

  private async fetchResponse(url: string, action: string, init: RequestInit = {}): Promise<Response> {
    const accessToken = await this.getAccessToken()
    const headers = new Headers(init.headers)
    headers.set('Authorization', `Bearer ${accessToken}`)

    const response = await fetch(url, {
      ...init,
      headers
    })

    if (response.ok) {
      return response
    }

    throw await this.createDriveError(response, action)
  }

  private async createDriveError(response: Response, action: string): Promise<StorageError> {
    let message = `${action} failed with status ${response.status}`
    let reason: string | undefined

    try {
      const data = (await response.json()) as DriveErrorResponse
      if (data?.error) {
        message = `${action} failed: ${data.error.message ?? message}`
        reason = data.error.status || data.error.errors?.[0]?.reason
      }
    } catch {
      // Ignore JSON parse errors
    }

    return new StorageError(message, reason, response.status)
  }
}
