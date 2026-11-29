import type { IncomingMessage, ServerResponse } from 'node:http'
import { HttpError } from './errors.js'

const maxJsonBytes = 65_536
export function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(body))
}
// Feature validators must narrow this unknown value before using it.
export async function readJson(request: IncomingMessage): Promise<unknown> {
  if (request.headers['content-type']?.split(';')[0]?.trim() !== 'application/json') throw new HttpError(415, 'Expected application/json')
  const tooLarge = () => new HttpError(413, 'Request body too large', { connection: 'close' })
  if (Number(request.headers['content-length']) > maxJsonBytes) throw tooLarge()
  const chunks: Buffer[] = []
  let length = 0
  // Keep the socket open long enough to send 413 when a streamed body exceeds the limit.
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    length += buffer.length
    if (length > maxJsonBytes) throw tooLarge()
    chunks.push(buffer)
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown }
  catch { throw new HttpError(400, 'Invalid JSON') }
}
