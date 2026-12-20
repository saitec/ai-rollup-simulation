"""Turn each models-src/*.glb into public/models/<name>.json plus <name>-<i>.webp textures,
so every served file is a type the artifact host can review. The JSON is the glTF document
with its binary chunk as base64 under "bin" (image bytes zeroed); src/assets.js rebuilds a
GLB from it in memory, so nothing fetches a data: URL (the artifact's CSP blocks those)."""
import base64, glob, json, os, struct, sys
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
for f in sorted(glob.glob(os.path.join(src, '*.glb'))):
    name = os.path.splitext(os.path.basename(f))[0]
    b = open(f, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    o = 20 + jl
    bl = struct.unpack('<I', b[o:o + 4])[0]
    binbuf = bytearray(b[o + 8:o + 8 + bl])
    for i, img in enumerate(j.get('images', [])):
        bv = j['bufferViews'][img.pop('bufferView')]
        start = bv.get('byteOffset', 0); end = start + bv['byteLength']
        ext = {'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg'}[img.pop('mimeType')]
        fn = f'{name}-{i}.{ext}'
        open(os.path.join(out, fn), 'wb').write(binbuf[start:end])
        binbuf[start:end] = bytes(end - start)
        img['uri'] = fn
    main = [k for k, buf in enumerate(j['buffers']) if 'uri' not in buf and not buf.get('extensions', {}).get('EXT_meshopt_compression', {}).get('fallback')]
    assert main == [0], (name, main)
    j['bin'] = base64.b64encode(bytes(binbuf)).decode()
    json.dump(j, open(os.path.join(out, name + '.json'), 'w'), separators=(',', ':'))
    print(name, 'ok')
