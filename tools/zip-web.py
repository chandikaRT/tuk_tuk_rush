# Zips the web build for itch.io (index.html at the top). tools/bob.sh itch runs it.
import os, zipfile
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "game", "bundle")
src, out = os.path.join(root, "web", "TukTukRush"), os.path.join(root, "tuk-tuk-rush-web.zip")
with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
    for folder, _, files in os.walk(src):
        for f in files:
            if not f.startswith("."):
                p = os.path.join(folder, f)
                z.write(p, os.path.relpath(p, src).replace(os.sep, "/"))
print(f"{os.path.normpath(out)}  {os.path.getsize(out) / 1048576:.1f} MB")
