#!/usr/bin/env python3
"""Bundle the deck into ONE self-contained HTML file that works offline from file:// with all animations.

CSS, scripts, the three.js modules, layout.json, the STL models and the logo are embedded. ES modules are
loaded from Blob URLs (import specifiers rewritten at runtime) and fetch() is shimmed for the embedded files,
because browsers block module imports and fetch() on file://.
"""
import base64
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "leeloo-presentacion.html"

# Dependency order: each module may only import the ones before it.
MODULES = [
    ("three", "vendor/three.module.js", ["./vendor/three.module.js", "./three.module.js"]),
    ("stl", "vendor/STLLoader.js", ["./vendor/STLLoader.js"]),
    ("components", "components.js", ["./components.js"]),
    ("scene", "scene.js", ["./scene.js"]),
    ("deck", "deck.js", []),
]
SPEC_TO_KEY = {spec: key for key, _, specs in MODULES for spec in specs}
FILES = ["layout.json", "models/back_cover.stl.txt", "models/front_shell.stl.txt",
         "models/rocker.stl.txt", "models/select_cap.stl.txt"]


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode("ascii")


def replace_once(text: str, old: str, new: str) -> str:
    if text.count(old) != 1:
        raise SystemExit(f"expected exactly one occurrence of {old!r} in index.html")
    return text.replace(old, new)


html = (ROOT / "index.html").read_text(encoding="utf-8")

css = (ROOT / "deck.css").read_text(encoding="utf-8")
html = replace_once(html, '<link rel="stylesheet" href="deck.css">', f"<style>\n{css}\n</style>")

logo = b64((ROOT / "assets/loudop-logo.svg").read_bytes())
html = replace_once(html, 'src="assets/loudop-logo.svg"', f'src="data:image/svg+xml;base64,{logo}"')

qr = (ROOT / "vendor/qrcode.js").read_text(encoding="utf-8")
if "</script" in qr.lower():
    raise SystemExit("qrcode.js contains </script, cannot inline")

modules_js = ",".join(f'["{key}","{b64((ROOT / path).read_bytes())}"]' for key, path, _ in MODULES)
spec_js = ",".join(f'"{spec}":"{key}"' for spec, key in SPEC_TO_KEY.items())
files_js = ",".join(f'"{name}":"{b64((ROOT / name).read_bytes())}"' for name in FILES)

loader = f"""
<script>
(() => {{
  const dec = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const files = {{{files_js}}};
  const realFetch = window.fetch.bind(window);
  // Serve the embedded files; anything else (none expected) falls through to the network.
  window.fetch = (input, init) => {{
    const url = typeof input === 'string' ? input : input.url;
    const name = Object.keys(files).find((n) => url.endsWith(n));
    return name ? Promise.resolve(new Response(dec(files[name]))) : realFetch(input, init);
  }};
  const specs = {{{spec_js}}};
  const mods = [{modules_js}];
  const urls = {{}};
  for (const [key, data] of mods) {{
    let src = new TextDecoder().decode(dec(data));
    // Only modules already built have a URL; a module never imports one that comes after it.
    for (const [spec, k] of Object.entries(specs)) {{
      if (urls[k]) src = src.split("'" + spec + "'").join("'" + urls[k] + "'");
    }}
    urls[key] = URL.createObjectURL(new Blob([src], {{ type: 'text/javascript' }}));
  }}
  import(urls.deck);
}})();
</script>"""

html = replace_once(html, '<script src="vendor/qrcode.js"></script>', f"<script>\n{qr}\n</script>")
html = replace_once(html, '<script type="module" src="deck.js"></script>', loader)

OUT.write_text(html, encoding="utf-8")
print(f"wrote {OUT} ({OUT.stat().st_size // 1024} KB)")
