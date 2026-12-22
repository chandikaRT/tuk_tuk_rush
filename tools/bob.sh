#!/bin/sh
# Builds the Defold project from the command line with the editor's own Java and build tool.
#   tools/bob.sh check        build for Windows (fast check)
#   tools/bob.sh web          web bundle in game/bundle/web/TukTukRush
#   tools/bob.sh itch         web bundle, zipped for itch.io in game/bundle/tuk-tuk-rush-web.zip
#   tools/bob.sh windows      Windows bundle in game/bundle/windows
cd "$(dirname "$0")/.." || exit 1
D=$(ls -d Defold/packages/jdk-*)/bin/java.exe
JAR=$(ls Defold/packages/defold-*.jar)
node tools/packs.mjs && node tools/sounds.mjs || exit 1
bob() { "$D" -cp "$JAR" com.dynamo.bob.Bob --root game "$@" && echo "BUILT OK" || { echo "BUILD FAILED"; exit 1; }; }
case "$1" in
  check)   bob --platform x86_64-win32 build ;;
  web)     bob --output build/web --platform wasm-web --architectures wasm-web --variant "${2:-release}" --archive --texture-compression true --bundle-output game/bundle/web resolve build bundle ;;
  itch)    sh tools/bob.sh web && python tools/zip-web.py ;;
  windows) bob --platform x86_64-win32 --variant "${2:-release}" --archive --bundle-output game/bundle/windows resolve build bundle ;;
  *) sed -n '2,7p' "$0"; exit 1 ;;
esac
