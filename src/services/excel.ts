/** Excel 讀寫集中於此；套件採動態載入，不影響實習生端的載入速度。 */
import type { SheetData } from 'write-excel-file/browser'
import type { AttendanceStatus } from '../domain/types'
import { MAX_IMPORT_BYTES, ROSTER_HEADERS } from '../domain/roster'

export type Cell = string | number

/** 與畫面相同的狀態配色 */
const STATUS_STYLE: Record<AttendanceStatus, { textColor: string; backgroundColor: string; fontWeight: 'bold' }> = {
  present: { textColor: '#16803C', backgroundColor: '#EAF7EE', fontWeight: 'bold' },
  missing: { textColor: '#C62828', backgroundColor: '#FBE8E6', fontWeight: 'bold' },
  leave: { textColor: '#2563EB', backgroundColor: '#EDF3FF', fontWeight: 'bold' },
  absent: { textColor: '#64748B', backgroundColor: '#F8FAFC', fontWeight: 'bold' },
}

export async function readRosterFile(file: File): Promise<unknown[][]> {
  if (!/\.xlsx$/i.test(file.name)) throw new Error('只接受 .xlsx 檔案')
  if (file.size > MAX_IMPORT_BYTES) throw new Error('檔案超過 2 MB')
  const { readSheet } = await import('read-excel-file/browser')
  try {
    return (await readSheet(file)) as unknown[][]
  } catch {
    throw new Error('無法讀取檔案，請確認是未加密的 .xlsx 檔')
  }
}

export async function downloadSheet(fileName: string, sheet: string, rows: Cell[][], { headerRow = 0, statusOf }: {
  headerRow?: number
  statusOf?(value: Cell, column: number): AttendanceStatus | undefined
} = {}) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  // 明確指定型別，字串不會被 Excel 當成公式執行
  const data: SheetData = rows.map((row, i) => {
    return row.map((value, column) => {
      const status = i > headerRow ? statusOf?.(value, column) : undefined
      const style = i === headerRow ? { fontWeight: 'bold' as const, backgroundColor: '#CFFAF1' } : status ? STATUS_STYLE[status] : {}
      return typeof value === 'number' ? { value, type: Number, ...style } : { value, type: String, ...style }
    })
  })
  const width = Math.max(...rows.map((r) => r.length))
  await writeExcelFile(data, {
    sheet,
    columns: Array.from({ length: width }, () => ({ width: 18 })),
  }).toFile(fileName)
}

export const downloadRosterTemplate = () =>
  downloadSheet('實習生名冊範本.xlsx', '名冊', [
    [...ROSTER_HEADERS],
    ['T101-9', '範例姓名', '101', '範例大學', '0900000109', '', '是'],
  ])
