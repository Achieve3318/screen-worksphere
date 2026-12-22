export type FinanceExportEntry = {
  date: string
  userName: string
  currency: string
  note: string
  income: string | null
  outcome: string | null
}

export type FinanceExportUser = {
  userName: string
  income: string
  outcome: string
  net: string
}

export type FinanceExportLedger = {
  items: FinanceExportEntry[]
  summary: { income: string; outcome: string; net: string; count: number }
  byUser: FinanceExportUser[]
}

export type FinanceExportReport = {
  from: string
  to: string
  user: string
  ledger: FinanceExportLedger
}

export function financeExportName(report: FinanceExportReport, extension: 'xlsx' | 'pdf'): string {
  const person = report.user.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g, '').replace(/\s+/g, '-')
  const suffix = person ? `-${person}` : ''
  return `finance-${report.from}-to-${report.to}${suffix}.${extension}`
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

export function buildFinanceWorkbook(report: FinanceExportReport): Blob {
  const summary = summarySheet(report)
  const transactions = transactionSheet(report)
  return zipStore([
    { name: '[Content_Types].xml', text: contentTypesXml },
    { name: '_rels/.rels', text: rootRelsXml },
    { name: 'xl/workbook.xml', text: workbookXml },
    { name: 'xl/_rels/workbook.xml.rels', text: workbookRelsXml },
    { name: 'xl/styles.xml', text: stylesXml },
    { name: 'xl/worksheets/sheet1.xml', text: summary },
    { name: 'xl/worksheets/sheet2.xml', text: transactions },
  ])
}

export async function buildFinancePdf(report: FinanceExportReport): Promise<Blob> {
  return textPdf(report)
}

type Cell = string | number
type StyledCell = { value: Cell; style: number }

const encoder = new TextEncoder()

const STYLE = {
  text: 0,
  title: 1,
  label: 2,
  value: 3,
  incomeLabel: 4,
  incomeValue: 5,
  outcomeLabel: 6,
  outcomeValue: 7,
  netLabel: 8,
  netValue: 9,
  countLabel: 10,
  countValue: 11,
  header: 12,
  user: 13,
  income: 14,
  outcome: 15,
  net: 16,
  totalLabel: 17,
  totalIncome: 18,
  totalOutcome: 19,
  totalNet: 20,
  date: 21,
  note: 22,
  altUser: 23,
  altIncome: 24,
  altOutcome: 25,
  altNet: 26,
  altDate: 27,
  altNote: 28,
  altText: 29,
} as const

const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`

const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`

const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>
<sheet name="Summary" sheetId="1" r:id="rId1"/>
<sheet name="Transactions" sheetId="2" r:id="rId2"/>
</sheets>
</workbook>`

const workbookRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`

const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts>
<fonts count="8">
<font><sz val="11"/><color rgb="FF16382F"/><name val="Calibri"/></font>
<font><b/><sz val="18"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FF5C6F66"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
<font><sz val="11"/><color rgb="FF1F8A5B"/><name val="Calibri"/></font>
<font><sz val="11"/><color rgb="FFB42318"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FF1F8A5B"/><name val="Calibri"/></font>
<font><b/><sz val="11"/><color rgb="FFB42318"/><name val="Calibri"/></font>
</fonts>
<fills count="8">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1F8A5B"/><bgColor rgb="FF1F8A5B"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF3FAF6"/><bgColor rgb="FFF3FAF6"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFFDF4F3"/><bgColor rgb="FFFDF4F3"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF7FAF8"/><bgColor rgb="FFF7FAF8"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFE8F6EF"/><bgColor rgb="FFE8F6EF"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF6FBF8"/><bgColor rgb="FFF6FBF8"/></patternFill></fill>
</fills>
<borders count="2">
<border/>
<border>
<left style="thin"><color rgb="FFD5E3DB"/></left>
<right style="thin"><color rgb="FFD5E3DB"/></right>
<top style="thin"><color rgb="FFD5E3DB"/></top>
<bottom style="thin"><color rgb="FFD5E3DB"/></bottom>
</border>
</borders>
<cellStyleXfs count="1"><xf/></cellStyleXfs>
<cellXfs count="30">
<xf fontId="0" fillId="0" borderId="0"/>
<xf fontId="1" fillId="2" borderId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>
<xf fontId="2" fillId="5" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="0" fillId="5" borderId="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="6" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="6" fillId="3" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" numFmtId="4" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="7" fillId="4" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="7" fillId="4" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" numFmtId="4" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="2" fillId="5" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="0" fillId="5" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" numFmtId="4" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="2" fillId="5" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="0" fillId="5" borderId="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="3" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
<xf fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="4" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyNumberFormat="1" numFmtId="4" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="5" fillId="0" borderId="1" applyFont="1" applyBorder="1" applyNumberFormat="1" numFmtId="4" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="0" fillId="0" borderId="1" applyBorder="1" applyNumberFormat="1" numFmtId="4" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="3" fillId="6" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="6" fillId="6" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" numFmtId="4" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="7" fillId="6" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" numFmtId="4" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="0" fillId="6" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" numFmtId="4" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="0" fillId="0" borderId="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf fontId="0" fillId="7" borderId="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="4" fillId="7" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" numFmtId="4" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="5" fillId="7" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1" numFmtId="4" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="0" fillId="7" borderId="1" applyFill="1" applyBorder="1" applyNumberFormat="1" numFmtId="4" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>
<xf fontId="0" fillId="7" borderId="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
<xf fontId="0" fillId="7" borderId="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
<xf fontId="0" fillId="7" borderId="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>
</cellXfs>
</styleSheet>`

function summarySheet(report: FinanceExportReport): string {
  const rows: StyledCell[][] = [
    [{ value: 'Finance', style: STYLE.title }, empty(STYLE.title), empty(STYLE.title), empty(STYLE.title)],
    [
      { value: 'From', style: STYLE.label },
      { value: report.from, style: STYLE.value },
      empty(STYLE.value),
      empty(STYLE.value),
    ],
    [
      { value: 'To', style: STYLE.label },
      { value: report.to, style: STYLE.value },
      empty(STYLE.value),
      empty(STYLE.value),
    ],
    [
      { value: 'User', style: STYLE.label },
      { value: report.user || 'All users', style: STYLE.value },
      empty(STYLE.value),
      empty(STYLE.value),
    ],
    [empty(STYLE.text), empty(STYLE.text), empty(STYLE.text), empty(STYLE.text)],
    [
      { value: 'Income', style: STYLE.incomeLabel },
      { value: amountNumber(report.ledger.summary.income), style: STYLE.incomeValue },
      empty(STYLE.incomeValue),
      empty(STYLE.incomeValue),
    ],
    [
      { value: 'Outcome', style: STYLE.outcomeLabel },
      { value: outcomeNumber(report.ledger.summary.outcome), style: STYLE.outcomeValue },
      empty(STYLE.outcomeValue),
      empty(STYLE.outcomeValue),
    ],
    [
      { value: 'Net', style: STYLE.netLabel },
      { value: amountNumber(report.ledger.summary.net), style: STYLE.netValue },
      empty(STYLE.netValue),
      empty(STYLE.netValue),
    ],
    [
      { value: 'Transactions', style: STYLE.countLabel },
      { value: report.ledger.summary.count, style: STYLE.countValue },
      empty(STYLE.countValue),
      empty(STYLE.countValue),
    ],
    [empty(STYLE.text), empty(STYLE.text), empty(STYLE.text), empty(STYLE.text)],
    [
      { value: 'User', style: STYLE.header },
      { value: 'Income', style: STYLE.header },
      { value: 'Outcome', style: STYLE.header },
      { value: 'Net', style: STYLE.header },
    ],
    ...report.ledger.byUser.map((row, index) => {
      const alt = index % 2 === 1
      return [
        { value: row.userName, style: alt ? STYLE.altUser : STYLE.user },
        { value: amountNumber(row.income), style: alt ? STYLE.altIncome : STYLE.income },
        { value: outcomeNumber(row.outcome), style: alt ? STYLE.altOutcome : STYLE.outcome },
        { value: amountNumber(row.net), style: alt ? STYLE.altNet : STYLE.net },
      ]
    }),
    [
      { value: 'Total', style: STYLE.totalLabel },
      { value: amountNumber(report.ledger.summary.income), style: STYLE.totalIncome },
      { value: outcomeNumber(report.ledger.summary.outcome), style: STYLE.totalOutcome },
      { value: amountNumber(report.ledger.summary.net), style: STYLE.totalNet },
    ],
  ]
  return worksheetXml(rows, [22, 16, 16, 16], {
    merges: ['A1:D1', 'B2:D2', 'B3:D3', 'B4:D4', 'B6:D6', 'B7:D7', 'B8:D8', 'B9:D9'],
    rowHeights: { 1: 28, 6: 22, 7: 22, 8: 22, 9: 22, 11: 22 },
    freeze: false,
  })
}

function transactionSheet(report: FinanceExportReport): string {
  const rows: StyledCell[][] = [
    [
      { value: 'Date', style: STYLE.header },
      { value: 'Income', style: STYLE.header },
      { value: 'Outcome', style: STYLE.header },
      { value: 'User', style: STYLE.header },
      { value: 'Currency', style: STYLE.header },
      { value: 'Note', style: STYLE.header },
    ],
    ...report.ledger.items.map((row, index) => {
      const alt = index % 2 === 1
      return [
        { value: row.date, style: alt ? STYLE.altDate : STYLE.date },
        { value: row.income ? amountNumber(row.income) : '', style: alt ? STYLE.altIncome : STYLE.income },
        { value: row.outcome ? outcomeNumber(row.outcome) : '', style: alt ? STYLE.altOutcome : STYLE.outcome },
        { value: row.userName, style: alt ? STYLE.altUser : STYLE.user },
        { value: row.currency, style: alt ? STYLE.altUser : STYLE.user },
        { value: row.note, style: alt ? STYLE.altNote : STYLE.note },
      ]
    }),
  ]
  const rowHeights: Record<number, number> = { 1: 22 }
  report.ledger.items.forEach((row, index) => {
    const lines = Math.max(1, Math.ceil(row.note.length / 48))
    rowHeights[index + 2] = Math.max(20, lines * 16)
  })
  return worksheetXml(rows, [13, 13, 13, 18, 12, 62], {
    merges: [],
    rowHeights,
    freeze: true,
    autoFilter: `A1:F${Math.max(1, rows.length)}`,
  })
}

function empty(style: number): StyledCell {
  return { value: '', style }
}

function worksheetXml(
  rows: StyledCell[][],
  widths: number[],
  options: { merges: string[]; rowHeights: Record<number, number>; freeze: boolean; autoFilter?: string },
): string {
  const cols = widths
    .map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`)
    .join('')
  const body = rows
    .map((row, rowIndex) => {
      const height = options.rowHeights[rowIndex + 1]
      const heightAttr = height ? ` ht="${height}" customHeight="1"` : ''
      const cells = row.map((cell, columnIndex) => cellXml(columnIndex, rowIndex, cell)).join('')
      return `<row r="${rowIndex + 1}"${heightAttr}>${cells}</row>`
    })
    .join('')
  const freeze = options.freeze
    ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>'
  const merges =
    options.merges.length > 0
      ? `<mergeCells count="${options.merges.length}">${options.merges.map((ref) => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>`
      : ''
  const filter = options.autoFilter ? `<autoFilter ref="${options.autoFilter}"/>` : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
${freeze}
<cols>${cols}</cols>
<sheetData>${body}</sheetData>
${merges}
${filter}
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`
}

function cellXml(column: number, row: number, cell: StyledCell): string {
  const ref = `${columnName(column)}${row + 1}`
  if (typeof cell.value === 'number') return `<c r="${ref}" s="${cell.style}"><v>${cell.value}</v></c>`
  if (!cell.value) return `<c r="${ref}" s="${cell.style}"/>`
  return `<c r="${ref}" s="${cell.style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell.value)}</t></is></c>`
}

function amountNumber(value: string | null | undefined): number {
  if (!value) return 0
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function outcomeNumber(value: string | null | undefined): number {
  const amount = amountNumber(value)
  return amount === 0 ? 0 : -Math.abs(amount)
}

function columnName(index: number): string {
  let name = ''
  let current = index + 1
  while (current > 0) {
    const remainder = (current - 1) % 26
    name = String.fromCharCode(65 + remainder) + name
    current = Math.floor((current - 1) / 26)
  }
  return name
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function zipStore(files: { name: string; text: string }[]): Blob {
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const file of files) {
    const name = encoder.encode(file.name)
    const data = encoder.encode(file.text)
    const crc = crc32(data)
    const local = new Uint8Array(30 + name.length + data.length)
    const localView = new DataView(local.buffer)
    localView.setUint32(0, 0x04034b50, true)
    localView.setUint16(4, 20, true)
    localView.setUint32(14, crc, true)
    localView.setUint32(18, data.length, true)
    localView.setUint32(22, data.length, true)
    localView.setUint16(26, name.length, true)
    local.set(name, 30)
    local.set(data, 30 + name.length)
    const central = new Uint8Array(46 + name.length)
    const centralView = new DataView(central.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, 20, true)
    centralView.setUint16(6, 20, true)
    centralView.setUint32(16, crc, true)
    centralView.setUint32(20, data.length, true)
    centralView.setUint32(24, data.length, true)
    centralView.setUint16(28, name.length, true)
    centralView.setUint32(42, offset, true)
    central.set(name, 46)
    locals.push(local)
    centrals.push(central)
    offset += local.length
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0)
  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  endView.setUint32(0, 0x06054b50, true)
  endView.setUint16(8, files.length, true)
  endView.setUint16(10, files.length, true)
  endView.setUint32(12, centralSize, true)
  endView.setUint32(16, offset, true)
  return blobFrom([...locals, ...centrals, end], 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let index = 0; index < 256; index += 1) {
    let value = index
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    table[index] = value >>> 0
  }
  return table
})()

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of data) crc = crcTable[(crc ^ byte) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

const pdfWidth = 841.89
const pdfHeight = 595.28
const pdfMargin = 36

function textPdf(report: FinanceExportReport): Blob {
  const pages: string[] = []
  let commands: string[] = []
  let y = pdfHeight - pdfMargin

  const flush = () => {
    pages.push(commands.join('\n'))
    commands = []
    y = pdfHeight - pdfMargin
  }
  const ensure = (height: number) => {
    if (y - height >= pdfMargin) return
    flush()
  }

  text(commands, 'Finance', pdfMargin, y - 18, 20, true, '0.09 0.22 0.18')
  y -= 28
  text(commands, `${report.from} to ${report.to}`, pdfMargin, y, 11, false, '0.36 0.44 0.40')
  y -= 16
  text(commands, report.user ? `User: ${report.user}` : 'All users', pdfMargin, y, 11, false, '0.36 0.44 0.40')
  y -= 28

  const stats = [
    ['Income', formatShown(report.ledger.summary.income), '0.95 0.98 0.96', '0.12 0.54 0.36'],
    ['Outcome', formatShown(report.ledger.summary.outcome, true), '0.99 0.96 0.95', '0.71 0.14 0.09'],
    ['Net', formatSigned(report.ledger.summary.net), '0.96 0.97 0.97', '0.09 0.22 0.18'],
    ['Transactions', String(report.ledger.summary.count), '0.96 0.97 0.97', '0.09 0.22 0.18'],
  ] as const
  stats.forEach((stat, index) => {
    const x = pdfMargin + index * 192
    rect(commands, x, y - 42, 182, 50, stat[2])
    text(commands, stat[0], x + 10, y - 16, 9, false, '0.36 0.44 0.40')
    text(commands, stat[1], x + 10, y - 34, 14, true, stat[3])
  })
  y -= 68

  if (report.ledger.byUser.length > 0) {
    text(commands, 'By user', pdfMargin, y, 13, true, '0.09 0.22 0.18')
    y -= 18
    y = pdfTable(
      commands,
      y,
      ['User', 'Income', 'Outcome', 'Net'],
      report.ledger.byUser.map((row) => [
        row.userName,
        formatShown(row.income),
        formatShown(row.outcome, true),
        formatSigned(row.net),
      ]),
      [220, 140, 140, 140],
      ensure,
      () => commands,
    )
    y -= 22
  }

  ensure(40)
  text(commands, 'History', pdfMargin, y, 13, true, '0.09 0.22 0.18')
  y -= 18
  pdfTable(
    commands,
    y,
    ['Date', 'Income', 'Outcome', 'User', 'Currency', 'Note'],
    report.ledger.items.map((row) => [
      row.date,
      row.income ? formatShown(row.income) : '',
      row.outcome ? formatShown(row.outcome, true) : '',
      row.userName,
      row.currency,
      row.note,
    ]),
    [78, 78, 78, 110, 70, 356],
    ensure,
    () => commands,
  )
  flush()

  return assemblePdf(pages)
}

function pdfTable(
  start: string[],
  startY: number,
  headers: string[],
  rows: string[][],
  widths: number[],
  ensure: (height: number) => void,
  current: () => string[],
): number {
  let commands = start
  let y = startY
  const paintHeader = () => {
    commands = current()
    const tableWidth = widths.reduce((sum, width) => sum + width, 0)
    rect(commands, pdfMargin, y - 18, tableWidth, 20, '0.12 0.54 0.36')
    let x = pdfMargin
    headers.forEach((header, index) => {
      text(commands, header, x + 6, y - 13, 9, true, '1 1 1')
      x += widths[index]!
    })
    y -= 20
  }
  ensure(44)
  commands = current()
  paintHeader()
  const body = rows.length > 0 ? rows : [headers.map(() => '')]
  body.forEach((row, rowIndex) => {
    const lines = row.map((value, index) => wrapPdf(value, widths[index]! - 12, 9))
    const height = Math.max(18, ...lines.map((line) => line.length * 12 + 6))
    if (y - height < pdfMargin) {
      ensure(height + 20)
      commands = current()
      paintHeader()
    }
    if (rowIndex % 2 === 1) {
      rect(commands, pdfMargin, y - height, widths.reduce((sum, width) => sum + width, 0), height, '0.96 0.98 0.97')
    }
    let x = pdfMargin
    lines.forEach((line, index) => {
      const color = index === 1 ? '0.12 0.54 0.36' : index === 2 ? '0.71 0.14 0.09' : '0.09 0.22 0.18'
      line.forEach((part, lineIndex) => {
        text(commands, part, x + 6, y - 13 - lineIndex * 12, 9, false, color)
      })
      x += widths[index]!
    })
    y -= height
  })
  return y
}

function wrapPdf(value: string, width: number, size: number): string[] {
  if (!value) return ['']
  const lines: string[] = []
  for (const paragraph of value.split(/\n/)) {
    const tokens = paragraph.split(/(\s+)/).filter((token) => token.length > 0)
    let current = ''
    const pushCurrent = () => {
      if (current) lines.push(current)
      current = ''
    }
    for (const token of tokens) {
      if (/^\s+$/.test(token)) {
        if (current) current += ' '
        continue
      }
      const pieces = splitToken(token, width, size)
      for (const piece of pieces) {
        const next = current ? `${current.trimEnd()} ${piece}` : piece
        if (pdfTextWidth(next, size) <= width) current = next
        else {
          pushCurrent()
          current = piece
        }
      }
    }
    pushCurrent()
    if (lines.length === 0) lines.push('')
  }
  return lines.length > 0 ? lines : ['']
}

function splitToken(token: string, width: number, size: number): string[] {
  if (pdfTextWidth(token, size) <= width) return [token]
  const parts: string[] = []
  let current = ''
  for (const char of token) {
    const next = current + char
    if (current && pdfTextWidth(next, size) > width) {
      parts.push(current)
      current = char
    } else current = next
  }
  if (current) parts.push(current)
  return parts
}

const helveticaWidth: Record<string, number> = {
  ' ': 278, '!': 278, '"': 355, '#': 556, $: 556, '%': 889, '&': 667, "'": 191, '(': 333, ')': 333,
  '*': 389, '+': 584, ',': 278, '-': 333, '.': 278, '/': 278, '0': 556, '1': 556, '2': 556, '3': 556,
  '4': 556, '5': 556, '6': 556, '7': 556, '8': 556, '9': 556, ':': 278, ';': 278, '<': 584, '=': 584,
  '>': 584, '?': 556, '@': 1015, A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722,
  I: 278, J: 500, K: 667, L: 556, M: 833, N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611,
  U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611, '[': 278, '\\': 278, ']': 278, '^': 469, _: 556,
  '`': 333, a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 222, j: 222, k: 500,
  l: 222, m: 833, n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556, v: 500, w: 722,
  x: 500, y: 500, z: 500, '{': 334, '|': 260, '}': 334, '~': 584,
}

function pdfTextWidth(value: string, size: number): number {
  let units = 0
  for (const char of value) units += helveticaWidth[char] ?? 556
  return (units * size) / 1000
}

function text(
  commands: string[],
  value: string,
  x: number,
  y: number,
  size: number,
  bold: boolean,
  color: string,
): void {
  commands.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color} rg 1 0 0 1 ${x.toFixed(2)} ${y.toFixed(2)} Tm (${pdfEscape(value)}) Tj ET`)
}

function rect(commands: string[], x: number, y: number, width: number, height: number, color: string): void {
  commands.push(`q ${color} rg ${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f Q`)
}

function pdfEscape(value: string): string {
  let out = ''
  for (const char of value) {
    const code = char.charCodeAt(0)
    if (char === '\\' || char === '(' || char === ')') out += `\\${char}`
    else if (code >= 32 && code <= 126) out += char
    else out += '?'
  }
  return out
}

function assemblePdf(pages: string[]): Blob {
  const objects: string[] = []
  objects.push('<< /Type /Catalog /Pages 2 0 R >>')
  const pageIds = pages.map((_, index) => 3 + index * 2)
  objects.push(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`)
  pages.forEach((content, index) => {
    const pageId = 3 + index * 2
    const contentId = pageId + 1
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pdfWidth} ${pdfHeight}] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${3 + pages.length * 2} 0 R /F2 ${4 + pages.length * 2} 0 R >> >> >>`,
    )
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`)
  })
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>')

  const chunks: Uint8Array[] = [encoder.encode('%PDF-1.4\n')]
  const offsets = [0]
  let position = chunks[0]!.length
  objects.forEach((object, index) => {
    offsets.push(position)
    const bytes = encoder.encode(`${index + 1} 0 obj\n${object}\nendobj\n`)
    chunks.push(bytes)
    position += bytes.length
  })
  const xrefStart = position
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  for (let index = 1; index <= objects.length; index += 1) {
    xref += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`
  }
  xref += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
  chunks.push(encoder.encode(xref))
  return blobFrom(chunks, 'application/pdf')
}

function formatShown(value: string | null | undefined, negative = false): string {
  const amount = plain(value)
  if (!amount || amount === '0') return '0'
  return negative ? `-${amount}` : amount
}

function formatSigned(value: string | null | undefined): string {
  if (!value) return '0'
  const negative = value.startsWith('-')
  const amount = plain(value)
  if (!amount || amount === '0') return '0'
  return negative ? `-${amount}` : amount
}

function plain(value: string | null | undefined): string {
  if (!value) return ''
  return value.replace(/\.00$/, '').replace(/^-/, '')
}

function blobFrom(parts: Uint8Array[], type: string): Blob {
  return new Blob(
    parts.map((part) => part.buffer.slice(part.byteOffset, part.byteOffset + part.byteLength) as ArrayBuffer),
    { type },
  )
}
