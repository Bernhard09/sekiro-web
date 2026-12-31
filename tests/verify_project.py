#!/usr/bin/env python3
"""
Automated M0/M1 Project Integrity Verifier for Ashina — Shadows Die Twice (WebGL2).
Usage:
    python tests/verify_project.py
"""

from __future__ import annotations

import contextlib
import functools
import importlib.util
import io
import json
import os
import re
import socketserver
import sys
import threading
import urllib.error
import urllib.request
from pathlib import Path
from typing import List, Tuple

ROOT = Path(__file__).resolve().parent.parent

REQUIRED_FILES = [
    "server.py",
    "server.ps1",
    "index.html",
    "src/main.js",
    # src/core/*
    "src/core/constants.js",
    "src/core/eventBus.js",
    "src/core/actorState.js",
    "src/core/fixedLoop.js",
    "src/core/input.js",
    # src/combat/*, src/ai/* & src/stealth/*
    "src/combat/combatStats.js",
    "src/combat/deflectSystem.js",
    "src/combat/playerFSM.js",
    "src/combat/combatResolver.js",
    "src/ai/guardAI.js",
    "src/stealth/detection.js",
    "src/stealth/backstab.js",
    # src/audio & src/ui
    "src/audio/soundEngine.js",
    "src/ui/hud.js",
    "src/ui/worldMarkers.js",
    # src/render/*
    "src/render/renderer.js",
    "src/render/environment.js",
    "src/render/cameraRig.js",
    "src/render/proceduralPBR.js",
    "src/render/vfx.js",
    # src/physics/*
    "src/physics/worldBVH.js",
    "src/physics/combatCollision.js",
    # src/rig/*
    "src/rig/humanoidRig.js",
    "src/rig/poseAnimator.js",
    "src/rig/poseLibrary.js",
    # src/level/*
    "src/level/courtyardLevel.js",
    # vendor & tests
    "vendor/three/three.module.js",
    "tests/combatLogic.test.html",
    "tests/M0-M1-checklist.md",
    "tests/M2-checklist.md",
    "tests/M3-checklist.md",
]

IMPORTMAP_RE = re.compile(
    r'<script\s+[^>]*type=["\']importmap["\'][^>]*>([\s\S]*?)</script>',
    re.IGNORECASE,
)

# Matches static ES module relative imports/exports across single or multiple lines:
#   import ... from './foo.js'
#   export { a, b } from '../bar.js'
#   import './side-effect.js'
STATIC_REL_IMPORT_RE = re.compile(
    r"""\b(?:import|export)\s+(?:[^;'"]*?\s+from\s+)?['"](\.\.?/[^'"]+)['"]"""
)

# Matches forbidden Three.js imports or window.THREE globals in pure core/combat modules
FORBIDDEN_THREE_IMPORT_RE = re.compile(
    r"""\b(?:import|export)\s+(?:[^;'"]*?\s+from\s+)?['"](?:three(?:/[^'"]*)?|three-mesh-bvh|[^'"]*vendor/three[^'"]*)['"]"""
)
FORBIDDEN_THREE_GLOBAL_RE = re.compile(r"\b(?:window|globalThis)\.THREE\b")


def strip_js_comments(source: str) -> str:
    """Remove /* ... */ block comments and standalone // line comments while preserving strings."""
    token_re = re.compile(
        r"""('(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`)|(/\*[\s\S]*?\*/|//[^\n]*)"""
    )

    def _replacer(match: re.Match[str]) -> str:
        if match.group(1) is not None:
            return match.group(1)
        return " "

    return token_re.sub(_replacer, source)


class VerificationReport:
    def __init__(self) -> None:
        self.passed: List[Tuple[str, str]] = []
        self.failed: List[Tuple[str, str]] = []

    def record(self, ok: bool, check: str, detail: str) -> None:
        if ok:
            self.passed.append((check, detail))
        else:
            self.failed.append((check, detail))

    def print_summary(self) -> int:
        print("=" * 76)
        print(" ASHINA (WebGL2) — M0-M3 AUTOMATED PROJECT VERIFICATION REPORT")
        print("=" * 76)
        for check, detail in self.passed:
            print(f"  [PASS] {check}: {detail}")
        for check, detail in self.failed:
            print(f"  [FAIL] {check}: {detail}")
        print("-" * 76)
        total = len(self.passed) + len(self.failed)
        print(
            f"  SUMMARY: {len(self.passed)}/{total} checks passed, "
            f"{len(self.failed)} failed/pending."
        )
        print("=" * 76)
        return 0 if not self.failed else 1


def check_file_tree(report: VerificationReport) -> None:
    present = []
    missing = []
    for rel in REQUIRED_FILES:
        path = ROOT / rel
        if path.is_file():
            present.append(rel)
        else:
            missing.append(rel)

    if not missing:
        report.record(
            True,
            "Required M0-M3 File Tree",
            f"All {len(REQUIRED_FILES)} required files present on disk",
        )
    else:
        report.record(
            False,
            "Required M0-M3 File Tree",
            f"{len(present)}/{len(REQUIRED_FILES)} present; missing/pending: {', '.join(missing)}",
        )


def check_importmap(report: VerificationReport) -> None:
    index_path = ROOT / "index.html"
    if not index_path.is_file():
        report.record(False, "index.html Importmap", "index.html not found on disk yet")
        return

    html = index_path.read_text(encoding="utf-8", errors="replace")
    match = IMPORTMAP_RE.search(html)
    if not match:
        report.record(
            False,
            "index.html Importmap",
            'Missing <script type="importmap"> block in index.html',
        )
        return

    try:
        data = json.loads(match.group(1))
    except json.JSONDecodeError as exc:
        report.record(False, "index.html Importmap JSON", f"Invalid JSON: {exc}")
        return

    imports = data.get("imports")
    if not isinstance(imports, dict) or not imports:
        report.record(
            False,
            "index.html Importmap Entries",
            'Importmap JSON must define a non-empty "imports" object',
        )
        return

    missing_targets = []
    checked_targets = 0
    for specifier, target in imports.items():
        if not isinstance(target, str):
            missing_targets.append(f"{specifier} -> <non-string>")
            continue
        if target.startswith(("http://", "https://", "//")):
            continue

        checked_targets += 1
        rel_clean = target.lstrip("./") if target.startswith("./") else target
        resolved = (ROOT / rel_clean).resolve()

        if target.endswith("/"):
            if not resolved.is_dir():
                missing_targets.append(f"{specifier} -> {target} (directory missing)")
        else:
            if not resolved.is_file():
                missing_targets.append(f"{specifier} -> {target} (file missing)")

    if not missing_targets:
        report.record(
            True,
            "index.html Importmap",
            f"Valid JSON; all {checked_targets} local importmap targets exist on disk",
        )
    else:
        report.record(
            False,
            "index.html Importmap",
            f"Broken importmap targets: {'; '.join(missing_targets)}",
        )


def check_relative_js_imports(report: VerificationReport) -> None:
    scan_roots = [ROOT / "src", ROOT / "vendor"]
    js_files: List[Path] = []
    for folder in scan_roots:
        if folder.is_dir():
            js_files.extend(sorted(folder.rglob("*.js")))
            js_files.extend(sorted(folder.rglob("*.mjs")))

    if not js_files:
        report.record(
            False,
            "Static ES Module Relative Imports",
            "No .js files found under src/ or vendor/ yet",
        )
        return

    total_edges = 0
    broken_edges: List[str] = []

    for js_file in js_files:
        raw = js_file.read_text(encoding="utf-8", errors="replace")
        cleaned = strip_js_comments(raw)
        for match in STATIC_REL_IMPORT_RE.finditer(cleaned):
            spec = match.group(1)
            # Strip optional query/hash if present
            clean_spec = spec.split("?", 1)[0].split("#", 1)[0]
            target_path = (js_file.parent / clean_spec).resolve()
            total_edges += 1
            if not target_path.is_file():
                rel_src = js_file.relative_to(ROOT).as_posix()
                broken_edges.append(f"{rel_src} -> '{spec}'")

    if not broken_edges:
        report.record(
            True,
            "Static ES Module Relative Imports",
            f"Scanned {len(js_files)} JS modules ({total_edges} relative imports); 0 broken targets",
        )
    else:
        preview = ", ".join(broken_edges[:10])
        suffix = f" (+{len(broken_edges) - 10} more)" if len(broken_edges) > 10 else ""
        report.record(
            False,
            "Static ES Module Relative Imports",
            f"{len(broken_edges)} unresolved import(s): {preview}{suffix}",
        )


def check_zero_three_dependency(report: VerificationReport) -> None:
    pure_dirs = [
        ROOT / "src" / "core",
        ROOT / "src" / "combat",
        ROOT / "src" / "ai",
        ROOT / "src" / "stealth",
    ]
    pure_files: List[Path] = []
    for folder in pure_dirs:
        if folder.is_dir():
            pure_files.extend(sorted(folder.rglob("*.js")))

    if not pure_files:
        report.record(
            False,
            "Zero-Three.js Purity (src/core, src/combat, src/ai & src/stealth)",
            "No .js files found in src/core/, src/combat/, src/ai/, or src/stealth/ yet",
        )
        return

    violations: List[str] = []
    for js_file in pure_files:
        cleaned = strip_js_comments(js_file.read_text(encoding="utf-8", errors="replace"))
        rel_name = js_file.relative_to(ROOT).as_posix()
        if FORBIDDEN_THREE_IMPORT_RE.search(cleaned):
            violations.append(f"{rel_name} imports Three.js")
        if FORBIDDEN_THREE_GLOBAL_RE.search(cleaned):
            violations.append(f"{rel_name} references window.THREE/globalThis.THREE")

    if not violations:
        report.record(
            True,
            "Zero-Three.js Purity (src/core, src/combat, src/ai & src/stealth)",
            f"Verified {len(pure_files)} pure core/combat/ai/stealth modules have zero Three.js dependency",
        )
    else:
        report.record(
            False,
            "Zero-Three.js Purity (src/core, src/combat, src/ai & src/stealth)",
            "; ".join(violations),
        )


def check_http_server_and_mime(report: VerificationReport) -> None:
    server_py = ROOT / "server.py"
    if not server_py.is_file():
        report.record(False, "HTTP Dev Server & JS MIME", "server.py not found on disk yet")
        return

    try:
        spec = importlib.util.spec_from_file_location("ashina_server", server_py)
        if spec is None or spec.loader is None:
            raise RuntimeError("Could not create module spec for server.py")
        server_mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(server_mod)
    except Exception as exc:
        report.record(False, "HTTP Dev Server Import", f"Failed to import server.py: {exc}")
        return

    handler_cls = getattr(server_mod, "JSModuleHandler", None)
    if handler_cls is None:
        report.record(
            False,
            "HTTP Dev Server Handler",
            "JSModuleHandler class not found in server.py",
        )
        return

    class EphemeralServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
        allow_reuse_address = True
        daemon_threads = True

    prev_cwd = Path.cwd()
    os.chdir(ROOT)
    try:
        try:
            bound_handler = functools.partial(handler_cls, directory=str(ROOT))
            httpd = EphemeralServer(("127.0.0.1", 0), bound_handler)
        except TypeError:
            httpd = EphemeralServer(("127.0.0.1", 0), handler_cls)

        host, port = httpd.server_address[0], httpd.server_address[1]
        base_url = f"http://{host}:{port}"

        stderr_sink = io.StringIO()

        def _serve() -> None:
            with contextlib.redirect_stderr(stderr_sink):
                httpd.serve_forever()

        thread = threading.Thread(target=_serve, daemon=True)
        thread.start()

        endpoints = [
            ("/", False),
            ("/src/main.js", True),
            ("/vendor/three/three.module.js", True),
            ("/tests/combatLogic.test.html", False),
        ]

        endpoint_errors: List[str] = []
        verified_details: List[str] = []

        try:
            for route, expect_js_mime in endpoints:
                url = f"{base_url}{route}"
                try:
                    req = urllib.request.Request(url, headers={"User-Agent": "AshinaQAVerifier/1.0"})
                    with urllib.request.urlopen(req, timeout=5) as resp:
                        status = resp.status
                        ctype = resp.headers.get("Content-Type", "")
                        _ = resp.read(256)
                except urllib.error.HTTPError as http_err:
                    endpoint_errors.append(f"{route} -> HTTP {http_err.code}")
                    continue
                except Exception as req_err:
                    endpoint_errors.append(f"{route} -> {req_err}")
                    continue

                if status != 200:
                    endpoint_errors.append(f"{route} -> HTTP {status} (expected 200)")
                    continue

                if expect_js_mime and "javascript" not in ctype.lower():
                    endpoint_errors.append(
                        f"{route} -> wrong Content-Type '{ctype}' (expected javascript MIME)"
                    )
                    continue

                verified_details.append(f"{route} [200, {ctype.split(';')[0].strip()}]")
        finally:
            httpd.shutdown()
            httpd.server_close()
            thread.join(timeout=2.0)
    finally:
        os.chdir(prev_cwd)

    if not endpoint_errors:
        report.record(
            True,
            "HTTP Dev Server & JS MIME",
            "Verified on ephemeral port: " + ", ".join(verified_details),
        )
    else:
        report.record(
            False,
            "HTTP Dev Server & JS MIME",
            "; ".join(endpoint_errors),
        )


def main() -> int:
    report = VerificationReport()
    check_file_tree(report)
    check_importmap(report)
    check_relative_js_imports(report)
    check_zero_three_dependency(report)
    check_http_server_and_mime(report)
    return report.print_summary()


if __name__ == "__main__":
    raise SystemExit(main())
