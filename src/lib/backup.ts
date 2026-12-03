import { db, localDate, SYNC_TABLES } from './db'
import { electron, saveFile } from './native'

const TABLES = [...SYNC_TABLES, 'held'] as const

export async function backupJson() {
  const data: Record<string, unknown[]> = {}
  for (const t of TABLES) data[t] = await db.table(t).toArray()
  return JSON.stringify({ app: 'ModePro', v: 2, at: Date.now(), data })
}

export async function exportBackup() {
  const name = `ModePro-نسخة-${localDate()}.json`
  const where = await saveFile(name, await backupJson())
  await db.kv.put({ key: 'lastBackup', value: Date.now() })
  return where
}

export async function restoreBackup(text: string) {
  const j = JSON.parse(text)
  if (j.app !== 'ModePro' || !j.data) throw new Error('bad')
  await db.transaction('rw', TABLES.map(t => db.table(t)), async () => {
    for (const t of TABLES) {
      await db.table(t).clear()
      if (j.data[t]?.length) await db.table(t).bulkAdd(j.data[t])
    }
  })
  await db.kv.put({ key: 'seeded', value: true })
  await db.kv.delete('svStamped')
}

/** الحاسوب: نسخة تلقائية يومية في مجلد النسخ (يحتفظ Electron بآخر 30) */
export async function autoBackup() {
  const n = electron()
  if (!n) return
  const last = Number((await db.kv.get('autoBackupDay'))?.value || 0)
  const today = Number(localDate().replace(/-/g, ''))
  if (last === today) return
  await n.saveBackup(`ModePro-تلقائي-${localDate()}.json`, await backupJson())
  await db.kv.put({ key: 'autoBackupDay', value: today })
}
