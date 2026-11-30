import { createHash } from 'node:crypto'

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex')
const toLf = (source: string) => source.replace(/\r\n/g, '\n')

// New ledger entries always hash the LF form, so a checkout's line endings cannot change them.
export function migrationChecksum(source: string): string {
  return sha256(toLf(source))
}
// Earlier ledgers may hold the hash of a CRLF checkout of the same SQL; any other difference is a real edit.
export function matchesChecksum(source: string, recorded: string): boolean {
  const lf = toLf(source)
  return recorded === sha256(lf) || recorded === sha256(lf.replace(/\n/g, '\r\n'))
}
