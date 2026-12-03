import base64, os
from http.server import BaseHTTPRequestHandler, HTTPServer

STAGE = os.path.join(os.environ.get("TEMP", "."), "bjs_shots")
os.makedirs(STAGE, exist_ok=True)

class H(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")

    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(n).decode("utf-8", "replace")
        # query: /save?name=frame1.png
        name = "frame.png"
        if "?" in self.path:
            q = self.path.split("?", 1)[1]
            for kv in q.split("&"):
                if kv.startswith("name="):
                    name = kv[5:]
        if body.startswith("data:"):
            body = body.split(",", 1)[1]
        try:
            raw = base64.b64decode(body)
            path = os.path.join(STAGE, name)
            with open(path, "wb") as f:
                f.write(raw)
            msg = ("OK %d bytes -> %s" % (len(raw), path)).encode()
            self.send_response(200)
        except Exception as e:
            msg = ("ERR " + str(e)).encode()
            self.send_response(500)
        self._cors(); self.send_header("Content-Length", str(len(msg))); self.end_headers()
        self.wfile.write(msg)

    def log_message(self, *a):
        pass

if __name__ == "__main__":
    print("listener on 127.0.0.1:9978 staging at", STAGE, flush=True)
    HTTPServer(("127.0.0.1", 9978), H).serve_forever()
