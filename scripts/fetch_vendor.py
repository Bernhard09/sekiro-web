#!/usr/bin/env python3
"""
Vendor pinned Three.js (0.172.0) and three-mesh-bvh (0.8.3) ES modules locally
into vendor/three/ and vendor/three-mesh-bvh/, automatically resolving all
transitive relative imports so zero 404s occur in browser ES module loading.
"""

from __future__ import annotations

import os
import posixpath
import re
import sys
import urllib.request
from collections import deque
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
VENDOR_DIR = ROOT / "vendor"

THREE_VERSION = "0.172.0"
BVH_VERSION = "0.8.3"

CDN_BASE = "https://cdn.jsdelivr.net/npm"

# Map: (cdn_path, local_rel_path_under_vendor)
SEED_FILES = [
    (f"three@{THREE_VERSION}/build/three.module.js", "three/three.module.js"),
    (f"three@{THREE_VERSION}/build/three.core.js", "three/three.core.js"),
    (f"three@{THREE_VERSION}/examples/jsm/postprocessing/EffectComposer.js", "three/addons/postprocessing/EffectComposer.js"),
    (f"three@{THREE_VERSION}/examples/jsm/postprocessing/RenderPass.js", "three/addons/postprocessing/RenderPass.js"),
    (f"three@{THREE_VERSION}/examples/jsm/postprocessing/UnrealBloomPass.js", "three/addons/postprocessing/UnrealBloomPass.js"),
    (f"three@{THREE_VERSION}/examples/jsm/postprocessing/ShaderPass.js", "three/addons/postprocessing/ShaderPass.js"),
    (f"three@{THREE_VERSION}/examples/jsm/postprocessing/OutputPass.js", "three/addons/postprocessing/OutputPass.js"),
    (f"three@{THREE_VERSION}/examples/jsm/postprocessing/Pass.js", "three/addons/postprocessing/Pass.js"),
    (f"three@{THREE_VERSION}/examples/jsm/shaders/LuminosityHighPassShader.js", "three/addons/shaders/LuminosityHighPassShader.js"),
    (f"three@{THREE_VERSION}/examples/jsm/shaders/CopyShader.js", "three/addons/shaders/CopyShader.js"),
    (f"three@{THREE_VERSION}/examples/jsm/utils/BufferGeometryUtils.js", "three/addons/utils/BufferGeometryUtils.js"),
    (f"three-mesh-bvh@{BVH_VERSION}/build/index.module.js", "three-mesh-bvh/index.module.js"),
]

# Matches static ES module imports/exports with relative specifiers:
# import ... from './foo.js'
# export ... from '../bar.js'
# import './sideeffect.js'
REL_IMPORT_RE = re.compile(
    r"""(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"](\.\.?/[^'"]+)['"]"""
)


def download(url: str, dest: Path) -> str:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(url, headers={"User-Agent": "SekiroThreeVendorFetcher/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    dest.write_bytes(data)
    return data.decode("utf-8", errors="replace")


def main() -> int:
    queue: deque[tuple[str, str]] = deque(SEED_FILES)
    seen_local: set[str] = set()
    downloaded_count = 0

    while queue:
        cdn_rel, local_rel = queue.popleft()
        local_rel = posixpath.normpath(local_rel)
        if local_rel in seen_local:
            continue
        seen_local.add(local_rel)

        url = f"{CDN_BASE}/{cdn_rel}"
        dest = VENDOR_DIR / Path(local_rel)
        print(f"Fetching {url} -> vendor/{local_rel}")
        try:
            text = download(url, dest)
        except Exception as exc:
            print(f"ERROR: Failed to fetch {url}: {exc}", file=sys.stderr)
            return 1

        downloaded_count += 1

        # Parse relative imports and enqueue any missing dependencies
        cdn_dir = posixpath.dirname(cdn_rel)
        local_dir = posixpath.dirname(local_rel)
        for match in REL_IMPORT_RE.finditer(text):
            spec = match.group(1)
            next_cdn = posixpath.normpath(posixpath.join(cdn_dir, spec))
            next_local = posixpath.normpath(posixpath.join(local_dir, spec))
            if next_local not in seen_local:
                queue.append((next_cdn, next_local))

    print(f"\nSuccess: vendored {downloaded_count} files into {VENDOR_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
