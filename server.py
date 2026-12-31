#!/usr/bin/env python3
"""
Local ES-Module dev server for Ashina — Shadows Die Twice (WebGL2).
Explicitly overrides .js/.mjs MIME types to defeat the Windows Registry text/plain bug
and disables caching via Cache-Control: no-store.
"""

import http.server
import socketserver
import sys


class JSModuleHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".wasm": "application/wasm",
        ".svg": "image/svg+xml",
    }

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class ReusableThreadingTCPServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True


def serve(host: str = "127.0.0.1", port: int = 8080) -> None:
    with ReusableThreadingTCPServer((host, port), JSModuleHandler) as httpd:
        print(f"Serving Ashina (WebGL2) at http://{host}:{port}")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nServer stopped.")


if __name__ == "__main__":
    cli_port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
    serve("127.0.0.1", cli_port)
