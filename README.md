# dexie-to-cloud-backup

Backup Dexie.js databases to cloud storage providers like Google Drive with automatic serialization and type safety.

## Features

- 🔒 **Type-safe** - Full TypeScript support with comprehensive types
- 🔄 **Auto-serialization** - Automatic Date ↔ ISO string conversion
- 🌩️ **Cloud storage** - Google Drive support (extensible for other providers)
- 🎯 **Framework-agnostic** - Works with any JavaScript framework
- 📦 **Tree-shakeable** - ES modules with minimal bundle size
- 🔌 **Extensible** - Custom transforms and storage providers

## Installation

```bash
npm install dexie-to-cloud-backup dexie
```

## Quick Start

```typescript
import Dexie from 'dexie'
import { createBackupService } from 'dexie-to-cloud-backup'

// Define your database
const db = new Dexie('MyDatabase')
db.version(1).stores({
  users: '++id, name, email, createdAt',
  posts: '++id, title, content, createdAt'
})

// Create backup service
const backupService = createBackupService({
  db,
  googleClientId: 'your-client-id.apps.googleusercontent.com',
  appName: 'My App',
  filename: 'my-app-backup.json',
  folder: 'My App Backups'
})

// Initialize the service
await backupService.initialize()

// Sign in with Google
const user = await backupService.getStorage().signIn()
console.log('Signed in as:', user.email)

// Backup to Google Drive
await backupService.backup()
console.log('Backup completed!')

// Restore from Google Drive
await backupService.restore()
console.log('Restore completed!')
```

## Google OAuth Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select an existing one
3. Enable the Google Drive API
4. Create OAuth 2.0 credentials (Web application)
5. Add authorized JavaScript origins (e.g., `http://localhost:3000`)
6. Copy the Client ID

## API Reference

### `createBackupService(config)`

Creates a fully configured backup service with Google Drive.

```typescript
const backupService = createBackupService({
  db: myDexieDb,                    // Dexie database instance
  googleClientId: 'your-client-id',  // Google OAuth Client ID
  appName: 'My App',                 // Optional: App name for metadata
  version: '1.0',                    // Optional: Backup version
  filename: 'backup.json',           // Optional: Backup filename
  folder: 'App Backups',             // Optional: Google Drive folder name
  autoDateTransform: true            // Optional: Auto Date conversion (default: true)
})
```

### BackupService Methods

#### `initialize()`
Initialize the backup service and storage provider.

```typescript
await backupService.initialize()
```

#### `backup(options?)`
Backup database to cloud storage.

```typescript
await backupService.backup()

// With options
await backupService.backup({
  includeTables: ['users', 'posts'],  // Optional: Only backup specific tables
  prettify: false                      // Optional: Prettify JSON output
})
```

#### `restore(options?)`
Restore database from cloud storage.

```typescript
await backupService.restore()

// With options
await backupService.restore({
  clearExisting: true,              // Optional: Clear existing data (default: true)
  validate: true,                   // Optional: Validate before import (default: true)
  skipTables: ['tempData']          // Optional: Skip specific tables
})
```

#### `exportToFile(filename?)`
Export database to a local file.

```typescript
await backupService.exportToFile('my-backup.json')
```

#### `importFromFile(file, options?)`
Import database from a local file.

```typescript
const file = event.target.files[0]
await backupService.importFromFile(file, {
  clearExisting: true
})
```

#### `getStats()`
Get backup statistics.

```typescript
const stats = await backupService.getStats()
console.log(stats)
// {
//   totalRecords: 150,
//   tableStats: { users: 50, posts: 100 },
//   sizeInBytes: 45000,
//   sizeFormatted: '44 KB'
// }
```

### Storage Provider Methods

Access storage provider through `backupService.getStorage()`:

#### `signIn()`
Sign in with Google account.

```typescript
const user = await backupService.getStorage().signIn()
console.log('Signed in as:', user.email)
```

#### `signOut()`
Sign out from Google account.

```typescript
await backupService.getStorage().signOut()
```

#### `isAuthenticated()`
Check if user is authenticated.

```typescript
if (backupService.getStorage().isAuthenticated()) {
  await backupService.backup()
}
```

#### `getAuthStatus()`
Get detailed authentication status.

```typescript
const status = await backupService.getStorage().getAuthStatus()
console.log(status)
// {
//   connected: true,
//   userEmail: 'user@example.com',
//   userName: 'John Doe',
//   lastBackup: Date
// }
```

## Advanced Usage

### Custom Table Configuration

```typescript
import { createBackupService } from 'dexie-to-cloud-backup'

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
          // Custom export transformation
          passwordHash: undefined // Exclude password from backup
        }),
        import: (user) => user
      }
    },
    tempData: {
      name: 'tempData',
      include: false // Exclude from backups
    }
  }
})
```

### Manual Construction

For more control, construct services manually:

```typescript
import { BackupService, DexieAdapter, GoogleDriveStorage } from 'dexie-to-cloud-backup'

// Create adapter
const adapter = new DexieAdapter({
  db: myDexieDb,
  autoDateTransform: true
})

// Create storage provider
const storage = new GoogleDriveStorage({
  clientId: 'your-client-id',
  filename: 'backup.json',
  folder: 'Backups'
})

// Create backup service
const backupService = new BackupService({
  adapter,
  storage,
  version: '1.0',
  appName: 'My App'
})
```

### Custom Storage Provider

Implement your own storage provider:

```typescript
import { StorageProvider } from 'dexie-to-cloud-backup'

class MyCustomStorage implements StorageProvider {
  async initialize() { /* ... */ }
  async signIn() { /* ... */ }
  async signOut() { /* ... */ }
  isAuthenticated() { /* ... */ }
  async getAuthStatus() { /* ... */ }
  async upload(data: string) { /* ... */ }
  async download(): Promise<string> { /* ... */ }
  async findBackupFiles() { /* ... */ }
  async deleteBackup(fileId: string) { /* ... */ }
}

const storage = new MyCustomStorage()
const backupService = new BackupService({ adapter, storage })
```

## Error Handling

```typescript
import { isAuthError, formatErrorMessage } from 'dexie-to-cloud-backup'

try {
  await backupService.backup()
} catch (error) {
  if (isAuthError(error)) {
    console.error('Authentication required:', formatErrorMessage(error))
    // Prompt user to sign in
    await backupService.getStorage().signIn()
  } else {
    console.error('Backup failed:', formatErrorMessage(error))
  }
}
```

## Examples

### React Component

```tsx
import { useState, useEffect } from 'react'
import { createBackupService } from 'dexie-to-cloud-backup'
import { db } from './db' // Your Dexie database

export function BackupSettings() {
  const [backupService] = useState(() => createBackupService({
    db,
    googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID,
    appName: 'My App'
  }))
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    backupService.initialize().then(() => {
      setIsAuthenticated(backupService.getStorage().isAuthenticated())
    })
  }, [])

  const handleSignIn = async () => {
    setIsLoading(true)
    try {
      await backupService.getStorage().signIn()
      setIsAuthenticated(true)
    } catch (error) {
      console.error('Sign in failed:', error)
    } finally {
      setIsLoading(false)
    }
  }

  const handleBackup = async () => {
    setIsLoading(true)
    try {
      await backupService.backup()
      alert('Backup successful!')
    } catch (error) {
      console.error('Backup failed:', error)
      alert('Backup failed: ' + error.message)
    } finally {
      setIsLoading(false)
    }
  }

  const handleRestore = async () => {
    if (!confirm('This will replace all data. Continue?')) return

    setIsLoading(true)
    try {
      await backupService.restore()
      alert('Restore successful!')
    } catch (error) {
      console.error('Restore failed:', error)
      alert('Restore failed: ' + error.message)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div>
      <h2>Backup & Restore</h2>

      {!isAuthenticated ? (
        <button onClick={handleSignIn} disabled={isLoading}>
          Connect Google Drive
        </button>
      ) : (
        <div>
          <button onClick={handleBackup} disabled={isLoading}>
            Backup to Google Drive
          </button>
          <button onClick={handleRestore} disabled={isLoading}>
            Restore from Google Drive
          </button>
        </div>
      )}
    </div>
  )
}
```

## License

MIT

## Contributing

Contributions are welcome! Please open an issue or submit a pull request.
