/**
 * Google OAuth2 authentication service
 */

import type { AuthUser } from '../types'
import { StorageError } from '../types'

const STORAGE_KEYS = {
  user: 'dexie_backup_google_user',
  authTime: 'dexie_backup_google_auth_time',
  accessToken: 'dexie_backup_google_access_token',
  accessTokenExpiry: 'dexie_backup_google_access_token_expiry',
  lastBackup: 'dexie_backup_google_last_backup'
} as const

interface GoogleUser {
  email: string
  name: string
  picture: string
}

interface GoogleTokenResponse {
  access_token: string
  expires_in: number
  token_type: string
  scope: string
  error?: string
  error_description?: string
}

interface GoogleTokenError {
  type: string
  error: string
  error_description?: string
}

interface GoogleTokenClient {
  callback: (response: GoogleTokenResponse) => void
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void
}

interface GoogleOAuth2 {
  initTokenClient: (config: {
    client_id: string
    scope: string
    callback: (response: GoogleTokenResponse) => void
    error_callback?: (error: GoogleTokenError) => void
    use_fedcm_for_prompt?: boolean
  }) => GoogleTokenClient
  revoke: (accessToken: string, done?: () => void) => void
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: GoogleOAuth2
      }
    }
  }
}

export interface GoogleAuthConfig {
  clientId: string
  scope?: string
}

export class GoogleAuth {
  private tokenClient: GoogleTokenClient | null = null
  private accessToken: string | null = null
  private accessTokenExpiry: number | null = null
  private isInitialized = false
  private scriptLoadingPromise: Promise<void> | null = null
  private pendingTokenRequest: {
    resolve: (response: GoogleTokenResponse) => void
    reject: (error: Error) => void
  } | null = null

  private readonly scope: string

  constructor(private config: GoogleAuthConfig) {
    this.scope = config.scope || 'openid email profile https://www.googleapis.com/auth/drive.file'
  }

  async initialize(): Promise<void> {
    if (this.isInitialized) return

    await this.ensureScriptLoaded()

    if (!window.google?.accounts?.oauth2) {
      throw new StorageError('Google Identity Services unavailable')
    }

    this.tokenClient = window.google.accounts.oauth2.initTokenClient({
      client_id: this.config.clientId,
      scope: this.scope,
      callback: this.handleTokenResponse,
      error_callback: this.handleTokenError,
      use_fedcm_for_prompt: true
    })

    this.restoreSessionFromStorage()
    this.isInitialized = true
  }

  async signIn(): Promise<AuthUser> {
    try {
      const tokenResponse = await this.requestToken('consent')
      const user = await this.fetchUserProfile(tokenResponse.access_token)
      return {
        email: user.email,
        name: user.name,
        picture: user.picture
      }
    } catch (error) {
      this.clearToken(true)
      this.clearUser()
      throw this.formatError(error, 'Failed to sign in with Google')
    }
  }

  async signOut(): Promise<void> {
    await this.initialize()

    const token = this.accessToken || this.getStoredToken()
    if (token && window.google?.accounts?.oauth2) {
      await new Promise<void>((resolve) => {
        window.google!.accounts.oauth2.revoke(token, () => resolve())
      })
    }

    this.clearToken(true)
    this.clearUser()
    this.clearLastBackup()
  }

  async getAccessToken(): Promise<string> {
    await this.initialize()

    if (this.hasValidToken()) {
      return this.accessToken as string
    }

    try {
      const response = await this.requestToken()
      return response.access_token
    } catch (error) {
      if (this.shouldRetryWithConsent(error)) {
        const response = await this.requestToken('consent')
        await this.fetchUserProfile(response.access_token)
        return response.access_token
      }

      this.clearToken(true)
      this.clearUser()
      throw this.formatError(error, 'Google authorization failed. Please reconnect.')
    }
  }

  isAuthenticated(): boolean {
    if (this.hasValidToken()) {
      return true
    }

    const userData = this.getStoredUser()
    const authTime = this.getStoredAuthTime()

    if (!userData || !authTime) return false

    const authDate = new Date(authTime)
    if (Number.isNaN(authDate.getTime())) return false

    const hoursDiff = (Date.now() - authDate.getTime()) / (1000 * 60 * 60)
    return hoursDiff < 24
  }

  getUser(): AuthUser | null {
    const userData = this.getStoredUser()
    if (!userData) return null

    return {
      email: userData.email,
      name: userData.name,
      picture: userData.picture
    }
  }

  getLastBackupTime(): Date | null {
    const timestamp = localStorage.getItem(STORAGE_KEYS.lastBackup)
    if (!timestamp) return null

    const date = new Date(parseInt(timestamp, 10))
    return Number.isNaN(date.getTime()) ? null : date
  }

  updateLastBackupTime(): void {
    localStorage.setItem(STORAGE_KEYS.lastBackup, Date.now().toString())
  }

  private async ensureScriptLoaded(): Promise<void> {
    if (typeof window === 'undefined') {
      throw new StorageError('Google authentication is only available in the browser')
    }

    if (window.google?.accounts?.oauth2) {
      return
    }

    if (!this.scriptLoadingPromise) {
      this.scriptLoadingPromise = new Promise((resolve, reject) => {
        const existingScript = document.querySelector<HTMLScriptElement>(
          'script[data-google-identity]'
        )

        if (existingScript) {
          existingScript.addEventListener('load', () => resolve())
          existingScript.addEventListener('error', () =>
            reject(new StorageError('Failed to load Google Identity Services'))
          )
        } else {
          const script = document.createElement('script')
          script.src = 'https://accounts.google.com/gsi/client'
          script.async = true
          script.defer = true
          script.setAttribute('data-google-identity', 'true')
          script.onload = () => resolve()
          script.onerror = () => reject(new StorageError('Failed to load Google Identity Services'))
          document.head.appendChild(script)
        }
      })
    }

    await this.scriptLoadingPromise

    if (!window.google?.accounts?.oauth2) {
      throw new StorageError('Google Identity Services failed to initialize')
    }
  }

  private async requestToken(prompt?: 'none' | 'consent' | 'select_account'): Promise<GoogleTokenResponse> {
    await this.initialize()

    if (!this.tokenClient) {
      throw new StorageError('Google token client not initialized')
    }

    if (this.pendingTokenRequest) {
      throw new StorageError('A Google token request is already in progress')
    }

    return new Promise((resolve, reject) => {
      this.pendingTokenRequest = { resolve, reject }

      try {
        this.tokenClient!.callback = this.handleTokenResponse
        const requestConfig = prompt ? { prompt } : undefined
        this.tokenClient!.requestAccessToken(requestConfig)
      } catch (error) {
        this.pendingTokenRequest = null
        reject(error instanceof Error ? error : new StorageError('Failed to request Google access token'))
      }
    })
  }

  private handleTokenResponse = (response: GoogleTokenResponse) => {
    if (response.error) {
      this.handleTokenError({
        type: 'token_error',
        error: response.error,
        error_description: response.error_description
      })
      return
    }

    this.storeToken(response.access_token, response.expires_in)

    if (this.pendingTokenRequest) {
      this.pendingTokenRequest.resolve(response)
      this.pendingTokenRequest = null
    }
  }

  private handleTokenError = (error: GoogleTokenError) => {
    const code = error.error || error.type
    const message = error.error_description || code || 'Google token request failed'

    if (this.pendingTokenRequest) {
      this.pendingTokenRequest.reject(new StorageError(message, code))
      this.pendingTokenRequest = null
    }
  }

  private async fetchUserProfile(accessToken: string): Promise<GoogleUser> {
    const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    })

    if (!response.ok) {
      throw new StorageError('Failed to fetch Google user profile', undefined, response.status)
    }

    const data = await response.json()
    const userData: GoogleUser = {
      email: data.email,
      name: data.name ?? data.email,
      picture: data.picture ?? ''
    }

    localStorage.setItem(STORAGE_KEYS.user, JSON.stringify(userData))
    localStorage.setItem(STORAGE_KEYS.authTime, Date.now().toString())

    return userData
  }

  private storeToken(accessToken: string, expiresInSeconds: number): void {
    this.accessToken = accessToken
    const expiry = Date.now() + expiresInSeconds * 1000
    this.accessTokenExpiry = expiry
    localStorage.setItem(STORAGE_KEYS.accessToken, accessToken)
    localStorage.setItem(STORAGE_KEYS.accessTokenExpiry, expiry.toString())
    localStorage.setItem(STORAGE_KEYS.authTime, Date.now().toString())
  }

  private restoreSessionFromStorage(): void {
    const storedToken = this.getStoredToken()
    const storedExpiry = this.getStoredTokenExpiry()

    if (storedToken && storedExpiry) {
      const expiry = parseInt(storedExpiry, 10)
      if (!Number.isNaN(expiry) && expiry > Date.now()) {
        this.accessToken = storedToken
        this.accessTokenExpiry = expiry
      } else {
        this.clearToken()
      }
    }
  }

  private clearToken(removeAuthTime = false): void {
    this.accessToken = null
    this.accessTokenExpiry = null
    localStorage.removeItem(STORAGE_KEYS.accessToken)
    localStorage.removeItem(STORAGE_KEYS.accessTokenExpiry)
    if (removeAuthTime) {
      localStorage.removeItem(STORAGE_KEYS.authTime)
    }
  }

  private clearUser(): void {
    localStorage.removeItem(STORAGE_KEYS.user)
  }

  private clearLastBackup(): void {
    localStorage.removeItem(STORAGE_KEYS.lastBackup)
  }

  private hasValidToken(): boolean {
    return (
      !!this.accessTokenExpiry &&
      !!this.accessToken &&
      this.accessTokenExpiry > Date.now() + 60_000
    )
  }

  private shouldRetryWithConsent(error: unknown): boolean {
    if (error instanceof StorageError) {
      return error.code === 'consent_required' || error.code === 'interaction_required'
    }
    return false
  }

  private formatError(error: unknown, fallback: string): StorageError {
    if (error instanceof StorageError) {
      return error
    }

    if (error instanceof Error) {
      return new StorageError(`${fallback}: ${error.message}`)
    }

    return new StorageError(fallback)
  }

  private getStoredToken(): string | null {
    return localStorage.getItem(STORAGE_KEYS.accessToken)
  }

  private getStoredTokenExpiry(): string | null {
    return localStorage.getItem(STORAGE_KEYS.accessTokenExpiry)
  }

  private getStoredUser(): GoogleUser | null {
    const userData = localStorage.getItem(STORAGE_KEYS.user)
    return userData ? JSON.parse(userData) : null
  }

  private getStoredAuthTime(): number | null {
    const authTime = localStorage.getItem(STORAGE_KEYS.authTime)
    return authTime ? parseInt(authTime, 10) : null
  }
}
