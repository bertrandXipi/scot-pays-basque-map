"""Serveur local de la maquette, sans mise en cache (le navigateur recharge toujours la dernière version).
Usage : python3 scripts/serve.py   → http://127.0.0.1:8765/
"""
import http.server
import os
import socketserver

PORT = int(os.environ.get("PORT", "8765"))
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class H(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


class S(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True
    allow_reuse_address = True


if __name__ == "__main__":
    with S(("127.0.0.1", PORT), H) as httpd:
        print(f"Maquette : http://127.0.0.1:{PORT}/")
        httpd.serve_forever()
