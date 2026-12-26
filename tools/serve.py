#!/usr/bin/env python3
"""Local server for ASCII Studio.

    python3 tools/serve.py [port]    then open http://localhost:8000

Serves the project root (ES modules need http://, not file://).
POST /selftest/<name> saves the body to $SELFTEST_DIR (used by tools/selftest.sh).
"""
import functools
import http.server
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.environ.get("SELFTEST_DIR")


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".wasm": "application/wasm",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_POST(self):
        m = re.fullmatch(r"/selftest/([\w.\-]+)", self.path)
        if not (OUT and m):
            self.send_error(404)
            return
        n = int(self.headers.get("Content-Length", 0))
        with open(os.path.join(OUT, m.group(1)), "wb") as f:
            f.write(self.rfile.read(n))
        self.send_response(204)
        self.end_headers()

    def log_message(self, fmt, *args):
        if "selftest" in self.path or not OUT:
            super().log_message(fmt, *args)


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
print(f"ASCII Studio → http://localhost:{port}")
handler = functools.partial(Handler, directory=ROOT)
http.server.ThreadingHTTPServer(("127.0.0.1", port), handler).serve_forever()
