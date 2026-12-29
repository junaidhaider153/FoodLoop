/**
 * Zero-dependency ISO/IEC 18004 QR Code Version 3-L (29x29, up to 53 byte payload)
 * matrix encoder for rendering opaque delegated pickup pass QR tokens (43 ASCII bytes)
 * cleanly as SVG without external dependencies or network requests.
 */

const VERSION = 3;
const SIZE = 29; // 17 + 4 * 3
const DATA_CODEWORDS = 55;
const EC_CODEWORDS = 15;
// Precomputed 15-bit format string for ECC level L (01) + Mask 0 (000) -> BCH + XOR 101010000010010
const FORMAT_L_MASK0 = 0b111011111000100;

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255]!;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;
}

function rsGeneratorPoly(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const factor = GF_EXP[i]!;
    for (let j = 0; j < poly.length; j++) {
      next[j] = next[j]! ^ poly[j]!;
      next[j + 1] = next[j + 1]! ^ gfMul(poly[j]!, factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: number[], ecLen: number): number[] {
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Array<number>(ecLen).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem[0]!;
    rem.shift();
    rem.push(0);
    if (factor !== 0) {
      for (let i = 0; i < ecLen; i++) {
        rem[i] = rem[i]! ^ gfMul(gen[i + 1]!, factor);
      }
    }
  }
  return rem;
}

function encodeByteCodewords(text: string): number[] {
  const bytes = Array.from(new TextEncoder().encode(text)).slice(0, DATA_CODEWORDS - 2);
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = DATA_CODEWORDS * 8;
  const terminator = Math.min(4, maxBits - bits.length);
  pushBits(0, terminator);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let cw = 0;
    for (let j = 0; j < 8; j++) cw = (cw << 1) | bits[i + j]!;
    codewords.push(cw);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (codewords.length < DATA_CODEWORDS) {
    codewords.push(padBytes[padIdx % 2]!);
    padIdx += 1;
  }

  return [...codewords, ...rsComputeEc(codewords, EC_CODEWORDS)];
}

export function generateQrMatrix(payload: string): boolean[][] {
  const grid: boolean[][] = Array.from({ length: SIZE }, () => new Array<boolean>(SIZE).fill(false));
  const reserved: boolean[][] = Array.from({ length: SIZE }, () => new Array<boolean>(SIZE).fill(false));

  const setModule = (r: number, c: number, dark: boolean, isFunc = true) => {
    if (r < 0 || c < 0 || r >= SIZE || c >= SIZE) return;
    grid[r]![c] = dark;
    if (isFunc) reserved[r]![c] = true;
  };

  // Finder patterns + separators (top-left, top-right, bottom-left)
  const drawFinder = (tr: number, tc: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = tr + dr;
        const c = tc + dc;
        if (r < 0 || c < 0 || r >= SIZE || c >= SIZE) continue;
        const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const core = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setModule(r, c, inside && (border || core), true);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, SIZE - 7);
  drawFinder(SIZE - 7, 0);

  // Alignment pattern for Version 3 centered at (22, 22)
  const alignCenter = 22;
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
      setModule(alignCenter + dr, alignCenter + dc, dark, true);
    }
  }

  // Timing patterns
  for (let i = 8; i < SIZE - 8; i++) {
    setModule(6, i, i % 2 === 0, true);
    setModule(i, 6, i % 2 === 0, true);
  }

  // Dark module at (4*V + 9, 8) = (21, 8)
  setModule(4 * VERSION + 9, 8, true, true);

  // Reserve & write format info (ECC L, Mask 0)
  for (let i = 0; i < 15; i++) {
    const bit = ((FORMAT_L_MASK0 >> i) & 1) === 1;
    // Around top-left finder
    if (i < 6) setModule(i, 8, bit, true);
    else if (i < 8) setModule(i + 1, 8, bit, true);
    else if (i === 8) setModule(8, 7, bit, true);
    else setModule(8, 14 - i, bit, true);

    // Split across top-right & bottom-left finders
    if (i < 8) setModule(8, SIZE - 1 - i, bit, true);
    else setModule(SIZE - 15 + i, 8, bit, true);
  }

  // Place data + EC bits in standard upward/downward zigzag, applying Mask 0 ((r + c) % 2 === 0)
  const codewords = encodeByteCodewords(payload);
  let bitIdx = 0;
  let upward = true;
  for (let rightCol = SIZE - 1; rightCol >= 1; rightCol -= 2) {
    if (rightCol === 6) rightCol -= 1; // Skip vertical timing column
    for (let step = 0; step < SIZE; step++) {
      const r = upward ? SIZE - 1 - step : step;
      for (let dc = 0; dc < 2; dc++) {
        const c = rightCol - dc;
        if (reserved[r]![c]) continue;
        const cwIdx = Math.floor(bitIdx / 8);
        const rawBit =
          cwIdx < codewords.length ? ((codewords[cwIdx]! >> (7 - (bitIdx % 8))) & 1) === 1 : false;
        bitIdx += 1;
        const maskBit = (r + c) % 2 === 0;
        grid[r]![c] = rawBit !== maskBit;
      }
    }
    upward = !upward;
  }

  return grid;
}
