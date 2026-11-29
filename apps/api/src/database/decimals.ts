// PostgreSQL NUMERIC values arrive as strings. Keep arithmetic in exact fixed-scale integers.
export function decimalUnits(value: string, scale: number): bigint {
  const negative = value.startsWith('-')
  const [whole, fraction = ''] = (negative ? value.slice(1) : value).split('.')
  const amount = BigInt(whole + fraction.padEnd(scale, '0'))
  return negative ? -amount : amount
}

export function formatDecimalUnits(units: bigint, scale: number): string {
  const sign = units < 0n ? '-' : ''
  const text = (units < 0n ? -units : units).toString().padStart(scale + 1, '0')
  return `${sign}${text.slice(0, -scale)}.${text.slice(-scale)}`
}
