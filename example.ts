/**
 * Example usage of dexie-to-cloud-backup
 */

import Dexie from 'dexie'
import { createBackupService } from './src'

// Define your database schema
interface User {
  id?: number
  name: string
  email: string
  createdAt: Date
}

interface Post {
  id?: number
  title: string
  content: string
  createdAt: Date
  authorId: number
}

// Create Dexie database
class MyDatabase extends Dexie {
  users!: Dexie.Table<User, number>
  posts!: Dexie.Table<Post, number>

  constructor() {
    super('MyAppDatabase')
    this.version(1).stores({
      users: '++id, name, email, createdAt',
      posts: '++id, title, authorId, createdAt'
    })
  }
}

const db = new MyDatabase()

// Create backup service
const backupService = createBackupService({
  db,
  googleClientId: 'YOUR_GOOGLE_CLIENT_ID.apps.googleusercontent.com',
  appName: 'My App',
  version: '1.0',
  filename: 'my-app-backup.json',
  folder: 'My App Backups'
})

// Example: Initialize and use the backup service
async function example() {
  // Initialize the service
  await backupService.initialize()

  // Check if user is already authenticated
  if (!backupService.getStorage().isAuthenticated()) {
    console.log('Not authenticated. Please sign in.')

    try {
      // Sign in with Google
      const user = await backupService.getStorage().signIn()
      console.log('Signed in as:', user.email)
    } catch (error) {
      console.error('Sign in failed:', error)
      return
    }
  }

  // Add some sample data
  await db.users.add({
    name: 'John Doe',
    email: 'john@example.com',
    createdAt: new Date()
  })

  await db.posts.add({
    title: 'My First Post',
    content: 'Hello World!',
    createdAt: new Date(),
    authorId: 1
  })

  // Get backup statistics
  const stats = await backupService.getStats()
  console.log('Backup stats:', stats)

  // Backup to Google Drive
  try {
    await backupService.backup()
    console.log('Backup completed successfully!')
  } catch (error) {
    console.error('Backup failed:', error)
  }

  // Restore from Google Drive
  try {
    await backupService.restore()
    console.log('Restore completed successfully!')
  } catch (error) {
    console.error('Restore failed:', error)
  }

  // Export to local file
  await backupService.exportToFile('local-backup.json')
  console.log('Exported to local file')

  // Get auth status
  const authStatus = await backupService.getStorage().getAuthStatus()
  console.log('Auth status:', authStatus)
}

// Run the example
example().catch(console.error)
