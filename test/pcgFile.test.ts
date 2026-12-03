import { describe, expect, it } from 'vitest';
import { parseContainer } from '../src/shared/library/pcgFile';
import { COMBI_SIZE, PROGRAM_SIZE } from '../src/shared/korg/paramMap';
import { encodeName } from '../src/shared/korg/text';

function writeU32LE(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >> 8) & 0xff;
  bytes[offset + 2] = (value >> 16) & 0xff;
  bytes[offset + 3] = (value >> 24) & 0xff;
}

describe('KORG5 PCG sections', () => {
  it('extracts Program and Combination sections when no embedded SysEx exists', () => {
    const headerSize = 0x20;
    const programOffset = headerSize;
    const combiOffset = programOffset + PROGRAM_SIZE;
    const bytes = new Uint8Array(headerSize + PROGRAM_SIZE + COMBI_SIZE);
    bytes.set([0x4b, 0x4f, 0x52, 0x47, 0x35], 0);
    writeU32LE(bytes, 0x10, programOffset);
    writeU32LE(bytes, 0x14, PROGRAM_SIZE);
    writeU32LE(bytes, 0x18, combiOffset);
    writeU32LE(bytes, 0x1c, COMBI_SIZE);
    bytes.set(encodeName('Hyper:Wave', 10), programOffset);
    bytes.set(encodeName('FirstLight', 10), combiOffset);

    const dumps = parseContainer(bytes, 'synthetic.pcg');
    expect(dumps.map((dump) => dump.kind)).toEqual(['program', 'combination']);
    expect(dumps[0].patches[0].name).toBe('Hyper:Wave');
    expect(dumps[1].patches[0].name).toBe('FirstLight');
  });
});
