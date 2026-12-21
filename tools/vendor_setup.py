#!/usr/bin/env python3
"""Prepare browser+Node compatible UMD/IIFE chemistry vendor bundles in src/vendor/."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NM = ROOT / 'node_modules'
VENDOR = ROOT / 'src' / 'vendor'


def build_openchemlib():
    ocl_src = (NM / 'openchemlib' / 'dist' / 'openchemlib.js').read_text(encoding='utf-8')
    res_json = (NM / 'openchemlib' / 'dist' / 'resources.json').read_text(encoding='utf-8').strip()

    meta_poly = '({dirname:"",filename:"",url:(typeof location!=="undefined"?location.href:"http://localhost/")})'
    ocl_src = ocl_src.replace('import.meta', meta_poly)

    m = re.search(r'export\{([^}]+)\};', ocl_src)
    if not m:
        raise RuntimeError('Could not locate export{...}; in openchemlib.js')

    exports_body = m.group(1)
    pairs = []
    for item in exports_body.split(','):
        item = item.strip()
        if ' as ' in item:
            local, exported = [p.strip() for p in item.split(' as ', 1)]
            pairs.append(f'{exported}:{local}')
        else:
            pairs.append(f'{item}:{item}')

    ret_stmt = 'return {' + ','.join(pairs) + '};'
    ocl_body = ocl_src[:m.start()] + ret_stmt + ocl_src[m.end():]

    wrapped = (
        '/* OpenChemLib v9.26.0 (BSD-3-Clause) — UMD/IIFE bundle with embedded MMFF94/COD resources */\n'
        '(function (root, factory) {\n'
        '  var mod = factory();\n'
        '  if (typeof module === "object" && module.exports) module.exports = mod;\n'
        '  root.OCL = mod;\n'
        '})(typeof globalThis !== "undefined" ? globalThis : window, function () {\n'
        + ocl_body + '\n'
        '});\n'
        '(function () {\n'
        '  var OCL = (typeof globalThis !== "undefined" ? globalThis : window).OCL;\n'
        '  if (OCL && OCL.Resources && typeof OCL.Resources.register === "function") {\n'
        '    OCL.Resources.register(' + res_json + ');\n'
        '  }\n'
        '})();\n'
    )
    out = VENDOR / 'openchemlib-bundle.js'
    out.write_text(wrapped, encoding='utf-8')
    print(f'Wrote {out} ({out.stat().st_size // 1024} KB)')


def copy_rdkit():
    for fname in ('RDKit_minimal.js', 'RDKit_minimal.wasm'):
        src = NM / '@rdkit' / 'rdkit' / 'dist' / fname
        dst = VENDOR / fname
        dst.write_bytes(src.read_bytes())
        print(f'Copied {dst} ({dst.stat().st_size // 1024} KB)')


def main():
    VENDOR.mkdir(parents=True, exist_ok=True)
    build_openchemlib()
    copy_rdkit()


if __name__ == '__main__':
    main()
