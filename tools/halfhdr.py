#!/usr/bin/env python3
"""Half-size copies of the Radiance .hdr environment maps for the offline single file (vite.config.js aliases
src/assets/env/*_1k.hdr to *_512.hdr in that build). 2x2 box filter in linear light, written back as RLE RGBE.
   python3 tools/halfhdr.py src/assets/env/*_1k.hdr
"""
import sys
import numpy as np


def read_hdr(path):
    data = open(path, 'rb').read()
    end = data.index(b'\n\n') + 2
    i = end
    line_end = data.index(b'\n', i)
    dims = data[i:line_end].decode().split()  # -Y h +X w
    h, w = int(dims[1]), int(dims[3])
    p = line_end + 1
    img = np.zeros((h, w, 4), np.uint8)
    for y in range(h):
        if data[p] != 2 or data[p + 1] != 2:
            raise ValueError('only new-style RLE scanlines are supported')
        p += 4
        for c in range(4):
            x = 0
            while x < w:
                n = data[p]; p += 1
                if n > 128:
                    n -= 128
                    img[y, x:x + n, c] = data[p]; p += 1
                else:
                    img[y, x:x + n, c] = np.frombuffer(data[p:p + n], np.uint8); p += n
                x += n
    e = img[..., 3].astype(np.int32)
    scale = np.where(e > 0, np.ldexp(1.0, e - 136), 0.0)
    return img[..., :3].astype(np.float64) * scale[..., None]


def write_hdr(path, rgb):
    h, w, _ = rgb.shape
    m = rgb.max(axis=2)
    mant, ex = np.frexp(m)
    ok = m > 1e-32
    out = np.zeros((h, w, 4), np.uint8)
    f = np.where(ok, mant * 256.0 / np.where(ok, m, 1), 0)
    out[..., :3] = np.clip(rgb * f[..., None], 0, 255).astype(np.uint8)
    out[..., 3] = np.where(ok, ex + 128, 0).astype(np.uint8)
    buf = bytearray(b'#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n' + f'-Y {h} +X {w}\n'.encode())
    for y in range(h):
        buf += bytes([2, 2, w >> 8, w & 255])
        for c in range(4):
            row = out[y, :, c]
            x = 0
            while x < w:
                run = 1
                while x + run < w and run < 127 and row[x + run] == row[x]:
                    run += 1
                if run >= 4:
                    buf += bytes([128 + run, row[x]]); x += run
                else:
                    start = x
                    while x < w and x - start < 128:
                        if x + 3 < w and row[x] == row[x + 1] == row[x + 2] == row[x + 3]:
                            break
                        x += 1
                    buf += bytes([x - start]) + row[start:x].tobytes()
    open(path, 'wb').write(buf)


for src in sys.argv[1:]:
    rgb = read_hdr(src)
    h, w, _ = rgb.shape
    half = rgb[: h // 2 * 2, : w // 2 * 2].reshape(h // 2, 2, w // 2, 2, 3).mean(axis=(1, 3))
    dst = src.replace('_1k.hdr', '_512.hdr')
    write_hdr(dst, half)
    back = read_hdr(dst)
    err = np.abs(back - half).mean() / max(half.mean(), 1e-9)
    print(f'{dst}: {w}x{h} -> {w // 2}x{h // 2}, mean rel. error {err:.4f}')
