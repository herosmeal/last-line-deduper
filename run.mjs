// Last-line deduper: keep, for each distinct line, only its last occurrence,
// in the order of those last occurrences. Byte-exact comparison; a line ends
// at LF and nowhere else.
//
// Method: walk the input buffer backwards line by line, hashing each line's
// bytes (FNV-1a style) as they are scanned. The first time a line is met on
// this backward walk is its last occurrence in the file, so it is kept; later
// meetings (earlier occurrences) are dropped. Kept lines are compacted in
// place towards the end of the same buffer: the write cursor starts at the
// end and moves left, so the kept suffix ends up in forward order and can be
// written out with a single write. The hash table stores the position of the
// kept copy (not the original), because compaction overwrites original
// positions; copies are never overwritten again since the cursor only moves
// left past them. A hash match is always confirmed by comparing every byte,
// so hash collisions (including the crafted ones) cannot cause a wrong drop.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";

const name = readdirSync("/input")[0];
const buf = readFileSync("/input/" + name);
const n = buf.length;

// Open-addressing hash table, linear probing. Parallel arrays keep the probe
// loop touching only the hash array until a candidate matches. The table
// starts sized from the input length and doubles (rehashing from the stored
// hashes) if the distinct-line count ever pushes the load past 0.7, so it
// can never fill up whatever the input.
let cap = 1024;
let bits = 10;
while (cap < n / 8) {
  cap <<= 1;
  bits++;
}
let shift = 32 - bits;
let mask = cap - 1;
let tabHash = new Int32Array(cap);
let tabPos = new Int32Array(cap); // kept-copy offset + 1; 0 = empty slot
let count = 0;

let w = n; // write cursor: kept lines occupy buf[w..n]
let e = n - 1; // index of the LF ending the current line
while (e >= 0) {
  // Scan this line backwards to its start, hashing its bytes on the way.
  let h = 2166136261 | 0;
  let i = e - 1;
  while (i >= 0) {
    const b = buf[i];
    if (b === 10) break;
    h = Math.imul(h ^ b, 16777619);
    i--;
  }
  const s = i + 1;
  const len = e - s;
  h ^= len;

  let idx = Math.imul(h, 2654435761) >>> shift;
  for (;;) {
    const pos = tabPos[idx];
    if (pos === 0) {
      // First meeting on the backward walk = last occurrence: keep it.
      if (++count > cap * 0.7) {
        const oldHash = tabHash;
        const oldPos = tabPos;
        cap <<= 1;
        bits++;
        shift = 32 - bits;
        mask = cap - 1;
        tabHash = new Int32Array(cap);
        tabPos = new Int32Array(cap);
        for (let q = 0; q < oldPos.length; q++) {
          if (oldPos[q] !== 0) {
            let p = Math.imul(oldHash[q], 2654435761) >>> shift;
            while (tabPos[p] !== 0) p = (p + 1) & mask;
            tabHash[p] = oldHash[q];
            tabPos[p] = oldPos[q];
          }
        }
        idx = Math.imul(h, 2654435761) >>> shift;
        while (tabPos[idx] !== 0) idx = (idx + 1) & mask;
      }
      w -= len + 1;
      tabHash[idx] = h;
      tabPos[idx] = w + 1;
      // Copy [s..e] (line plus its LF) to w. The destination is at or to the
      // right of the source, so short lines are copied back-to-front by hand
      // (cheaper than a Buffer.copy call); long lines use the native memmove.
      if (len < 16) {
        for (let j = len; j >= 0; j--) buf[w + j] = buf[s + j];
      } else {
        buf.copy(buf, w, s, e + 1);
      }
      break;
    }
    if (tabHash[idx] === h) {
      // Candidate duplicate: confirm byte for byte, LF included, so lines
      // that are prefixes of each other are still told apart.
      const s2 = pos - 1;
      let j = 0;
      while (buf[s + j] === buf[s2 + j]) {
        if (buf[s + j] === 10) break;
        j++;
      }
      if (buf[s + j] === 10 && buf[s2 + j] === 10) break; // duplicate: drop
    }
    idx = (idx + 1) & mask;
  }
  e = i;
}

writeFileSync("/output/" + name.slice(0, -3) + ".out", buf.subarray(w));
