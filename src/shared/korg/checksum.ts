/**
 * Korg bulk-dump checksum (X3 / 0-series family).
 *
 * checksum = (0x80 - (sum(dataBytes) & 0x7F)) & 0x7F
 *
 * so that (sum(dataBytes) + checksum) % 128 === 0. Equivalent to (-sum) & 0x7F.
 *
 * NOTE: whether N264/N364 bulk dumps actually append a checksum byte (and which
 * bytes it covers) is TO CONFIRM against hardware / real dumps. The formula here
 * is the standard Korg one. Message builders keep checksum usage optional so the
 * behaviour can be matched to the device once verified. See docs/SYSEX.md.
 */
export function korgChecksum(data: Uint8Array | number[]): number {
  let sum = 0;
  for (const b of data) sum += b & 0x7f;
  return (0x80 - (sum & 0x7f)) & 0x7f;
}

/** True if the trailing checksum byte is consistent with the preceding data. */
export function verifyChecksum(dataWithChecksum: Uint8Array | number[]): boolean {
  const arr = dataWithChecksum instanceof Uint8Array ? dataWithChecksum : Uint8Array.from(dataWithChecksum);
  if (arr.length === 0) return false;
  const data = arr.subarray(0, arr.length - 1);
  return korgChecksum(data) === arr[arr.length - 1];
}
