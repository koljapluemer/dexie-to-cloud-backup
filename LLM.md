# LLM Guide: dexie-to-cloud-backup

This document explains the **dexie-to-cloud-backup** library architecture and usage patterns for AI assistants helping developers integrate it.

## Library Overview

A framework-agnostic TypeScript library that backs up Dexie.js (IndexedDB) databases to cloud storage providers, starting with Google Drive. It handles serialization, authentication, and cloud storage operations with a clean, extensible architecture.

## Core Concepts

### 1. Three-Layer Architecture

```
Application Code
      ↓
BackupService (orchestration)
      ↓
DexieAdapter (database ops) + StorageProvider (cloud ops)
```

- **BackupService**: Orchestrates backup/restore operations
- **DexieAdapter**: Handles Dexie database operations and serialization
- **StorageProvider**: Abstract interface for cloud storage (Google Drive implementation included)

### 2. Automatic Serialization

The library automatically handles Date ↔ ISO string conversion by default. This can be disabled or customized with transforms.

### 3. Type Safety

Full TypeScript support with comprehensive types exported for all public APIs.

## Installation Pattern

```typescript
npm install dexie-to-cloud-backup dexie
```

**Peer dependency**: Dexie 3.x or 4.x (not bundled)

## Common Usage Patterns

### Pattern 1: Quick Setup (Recommended)

```typescript
import { createBackupService } from 'dexie-to-cloud-backup'

const backupService = createBackupService({
  db: myDexieDb,                    // Required: Dexie instance
  googleClientId: 'your-client-id',  // Required: Google OAuth Client ID
  appName: 'My App',                 // Optional: metadata
  filename: 'backup.json',           // Optional: default 'backup.json'
  folder: 'App Backups'              // Optional: default 'App Backups'
})

await backupService.initialize()
```

### Pattern 2: Manual Construction (Advanced)

```typescript
import { BackupService, DexieAdapter, GoogleDriveStorage } from 'dexie-to-cloud-backup'

const adapter = new DexieAdapter({
  db: myDexieDb,
  autoDateTransform: true,  // Default: true
  tables: { /* optional config */ }
})

const storage = new GoogleDriveStorage({
  clientId: 'your-client-id',
  filename: 'backup.json',
  folder: 'Backups'
})

const backupService = new BackupService({
  adapter,
  storage,
  version: '1.0',
  appName: 'My App'
})
```

### Pattern 3: Custom Storage Provider

```typescript
import { StorageProvider } from 'dexie-to-cloud-backup'

class MyStorageProvider implements StorageProvider {
  async initialize(): Promise<void> { /* ... */ }
  isAuthenticated(): boolean { /* ... */ }
  async getAuthStatus(): Promise<AuthStatus> { /* ... */ }
  async signIn(): Promise<AuthUser> { /* ... */ }
  async signOut(): Promise<void> { /* ... */ }
  async upload(data: string): Promise<void> { /* ... */ }
  async download(): Promise<string> { /* ... */ }
  async findBackupFiles(): Promise<CloudFile[]> { /* ... */ }
  async deleteBackup(fileId: string): Promise<void> { /* ... */ }
}

const storage = new MyStorageProvider()
const backupService = new BackupService({ adapter, storage })
```

## API Reference Quick Guide

### BackupService Methods

| Method | Description | Returns |
|--------|-------------|---------|
| `initialize()` | Initialize service and storage | `Promise<void>` |
| `backup(options?)` | Backup to cloud | `Promise<void>` |
| `restore(options?)` | Restore from cloud | `Promise<void>` |
| `exportData(options?)` | Export as JSON string | `Promise<string>` |
| `importData(jsonData, options?)` | Import from JSON string | `Promise<void>` |
| `exportToFile(filename?)` | Download local backup file | `Promise<void>` |
| `importFromFile(file, options?)` | Import from local file | `Promise<void>` |
| `getStats()` | Get backup statistics | `Promise<BackupStats>` |
| `getStorage()` | Get storage provider | `StorageProvider` |
| `getAdapter()` | Get database adapter | `DexieAdapter` |

### StorageProvider Methods (via `getStorage()`)

| Method | Description | Returns |
|--------|-------------|---------|
| `signIn()` | Authenticate user | `Promise<AuthUser>` |
| `signOut()` | Sign out user | `Promise<void>` |
| `isAuthenticated()` | Check auth status | `boolean` |
| `getAuthStatus()` | Get detailed auth info | `Promise<AuthStatus>` |
| `findBackupFiles()` | List backup files | `Promise<CloudFile[]>` |
| `deleteBackup(fileId)` | Delete backup file | `Promise<void>` |

### Options Types

**ExportOptions**:
```typescript
{
  includeTables?: string[]  // Only export specific tables
  prettify?: boolean        // Format JSON output
}
```

**ImportOptions**:
```typescript
{
  clearExisting?: boolean   // Clear before import (default: true)
  validate?: boolean        // Validate data (default: true)
  skipTables?: string[]     // Skip specific tables
}
```

## Common Implementation Scenarios

### Scenario 1: React Component

```typescript
import { useState, useEffect } from 'react'
import { createBackupService, isAuthError } from 'dexie-to-cloud-backup'
import { db } from './db'

export function BackupSettings() {
  const [service] = useState(() => createBackupService({
    db,
    googleClientId: process.env.REACT_APP_GOOGLE_CLIENT_ID
  }))
  const [authenticated, setAuthenticated] = useState(false)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    service.initialize().then(() => {
      setAuthenticated(service.getStorage().isAuthenticated())
    })
  }, [])

  const handleBackup = async () => {
    setLoading(true)
    try {
      await service.backup()
      alert('Backup successful!')
    } catch (error) {
      if (isAuthError(error)) {
        // Re-authenticate
        await service.getStorage().signIn()
        setAuthenticated(true)
      } else {
        alert(`Backup failed: ${error.message}`)
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      {!authenticated ? (
        <button onClick={() => service.getStorage().signIn().then(() => setAuthenticated(true))}>
          Connect Google Drive
        </button>
      ) : (
        <button onClick={handleBackup} disabled={loading}>
          Backup to Google Drive
        </button>
      )}
    </div>
  )
}
```

### Scenario 2: Vue Composition API

```typescript
import { ref, onMounted } from 'vue'
import { createBackupService } from 'dexie-to-cloud-backup'
import { db } from './db'

export function useBackup() {
  const service = createBackupService({
    db,
    googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID
  })

  const authenticated = ref(false)
  const loading = ref(false)

  onMounted(async () => {
    await service.initialize()
    authenticated.value = service.getStorage().isAuthenticated()
  })

  const signIn = async () => {
    loading.value = true
    try {
      await service.getStorage().signIn()
      authenticated.value = true
    } finally {
      loading.value = false
    }
  }

  const backup = async () => {
    loading.value = true
    try {
      await service.backup()
      return { success: true }
    } catch (error) {
      return { success: false, error }
    } finally {
      loading.value = false
    }
  }

  return { authenticated, loading, signIn, backup, service }
}
```

### Scenario 3: Auto-backup on Changes

```typescript
import { createBackupService } from 'dexie-to-cloud-backup'
import { db } from './db'

const backupService = createBackupService({
  db,
  googleClientId: 'your-client-id'
})

await backupService.initialize()

// Backup on database changes (debounced)
let backupTimeout: NodeJS.Timeout
db.on('changes', () => {
  clearTimeout(backupTimeout)
  backupTimeout = setTimeout(async () => {
    if (backupService.getStorage().isAuthenticated()) {
      try {
        await backupService.backup()
        console.log('Auto-backup completed')
      } catch (error) {
        console.error('Auto-backup failed:', error)
      }
    }
  }, 5000) // Wait 5s after last change
})
```

### Scenario 4: Custom Table Configuration

```typescript
const backupService = createBackupService({
  db,
  googleClientId: 'your-client-id',
  tables: {
    users: {
      name: 'users',
      include: true,
      transform: {
        export: (user) => ({
          ...user,
          password: undefined,  // Exclude sensitive data
          passwordHash: undefined
        }),
        import: (user) => user
      }
    },
    sessions: {
      name: 'sessions',
      include: false  // Never backup session data
    },
    cache: {
      name: 'cache',
      include: false  // Skip temporary cache
    }
  }
})
```

## Google OAuth Setup Guide

When helping users set up Google Drive integration, guide them through:

1. **Create Google Cloud Project**
   - Go to https://console.cloud.google.com/
   - Create new project or select existing

2. **Enable Google Drive API**
   - Navigate to "APIs & Services" → "Library"
   - Search "Google Drive API"
   - Click "Enable"

3. **Create OAuth 2.0 Credentials**
   - Go to "APIs & Services" → "Credentials"
   - Click "Create Credentials" → "OAuth client ID"
   - Application type: "Web application"
   - Add authorized JavaScript origins (e.g., `http://localhost:3000`, `https://yourdomain.com`)
   - Copy the Client ID

4. **Configure OAuth Consent Screen** (if prompted)
   - User type: External (for public apps) or Internal (for workspace apps)
   - Add required scopes: `openid`, `email`, `profile`, `https://www.googleapis.com/auth/drive.file`

5. **Use Client ID in code**
   ```typescript
   googleClientId: 'YOUR_CLIENT_ID.apps.googleusercontent.com'
   ```

## Error Handling Patterns

```typescript
import {
  isAuthError,
  formatErrorMessage,
  AuthenticationError,
  ValidationError,
  ImportError,
  ExportError
} from 'dexie-to-cloud-backup'

try {
  await backupService.backup()
} catch (error) {
  if (isAuthError(error)) {
    // Handle authentication errors
    console.log('Please sign in again')
    await backupService.getStorage().signIn()
  } else if (error instanceof ValidationError) {
    // Handle validation errors
    console.error('Invalid backup data:', error.message)
  } else if (error instanceof ImportError) {
    // Handle import errors
    console.error('Import failed:', error.message)
  } else {
    // Generic error handling
    console.error('Operation failed:', formatErrorMessage(error))
  }
}
```

## Data Format

Backups are stored as JSON with this structure:

```json
{
  "metadata": {
    "version": "1.0",
    "timestamp": "2024-10-02T12:00:00.000Z",
    "appName": "My App",
    "databaseName": "MyDatabase"
  },
  "tables": {
    "users": [
      { "id": 1, "name": "John", "createdAt": "2024-01-01T00:00:00.000Z" }
    ],
    "posts": [
      { "id": 1, "title": "Hello", "createdAt": "2024-01-01T00:00:00.000Z" }
    ]
  }
}
```

## Key Points for LLMs

1. **Always call `initialize()`** before using the service
2. **Check authentication** before backup/restore operations
3. **Date fields** are automatically serialized (can be disabled)
4. **Primary keys** are handled automatically (auto-increment keys are regenerated on import)
5. **Transactions** are used for imports to ensure atomicity
6. **Browser-only** - Google OAuth requires browser environment
7. **Peer dependency** - Dexie must be installed separately
8. **TypeScript-first** - All APIs are fully typed

## Extending the Library

### Adding a New Storage Provider

1. Implement `StorageProvider` interface
2. Handle authentication
3. Implement upload/download methods
4. Export from library or use as custom provider

Example stub:
```typescript
class DropboxStorage implements StorageProvider {
  // Implement all required methods
}
```

### Custom Transforms

```typescript
const backupService = createBackupService({
  db,
  googleClientId: 'your-client-id',
  globalTransform: {
    export: (data) => {
      // Custom export logic for all tables
      return data
    },
    import: (data) => {
      // Custom import logic for all tables
      return data
    }
  }
})
```

## Troubleshooting Common Issues

| Issue | Solution |
|-------|----------|
| "Not authenticated" error | Call `signIn()` before backup/restore |
| CORS errors | Check Google OAuth authorized origins |
| Import fails | Ensure backup data structure is valid |
| Dates not parsing | Enable `autoDateTransform: true` (default) |
| Type errors | Ensure Dexie is in peer dependencies |

## Package Information

- **Package name**: `dexie-to-cloud-backup`
- **Exports**: CJS + ESM + TypeScript definitions
- **Peer dependencies**: `dexie: ^3.0.0 || ^4.0.0`
- **License**: MIT
- **Bundle size**: ~30 KB (minified)
