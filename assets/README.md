# Adding downloaded models and sounds

The game runs without anything in this folder: every vehicle, building and sound has a built-in
version. Files you add here replace the built-in ones. Reload the page after each change.

## 1. Your tuk-tuk (Sketchfab, CC BY 4.0)

1. On Sketchfab, open **"Low Poly Autorickshaw aka TukTuk" by Nirmal.Justin**, press **Download 3D Model**
   (sign-in needed) and choose **GLB, texture size 2k** (one file, textures included).
2. Save it as `assets/models/tuktuk.glb`.
3. In `models.json`, set `"enabled": true` for `tuk`.
4. If the tuk faces the wrong way, set `"rotateY": 180` (or 90 / -90).
5. To paint rivals in their own colours, put the name of the model's body material in `"paint"`,
   for example `"paint": ["body"]`. Material names show up in any glTF viewer, or in Blender.
   `"repaintHue": [30, 75]` repaints only the yellow parts of that material's texture (hue 30–75°) and
   keeps black trim; remove it to tint the whole material instead.
6. The player's rear sticker sits at `"sticker": { "y": 1.3, "z": -0.04 }` (metres) if it needs moving.

Currently set up: Nirmal.Justin's model, saved as `assets/low_poly_autorickshaw_aka_tuktuk.glb`.

The player and all rivals then use this model. The credit line is already filled in and appears on the
game's Credits screen (press **C** on the title screen). **CC BY needs that credit: keep it.**

A different CC BY tuk-tuk (maanzart's or bhagathartworks') works the same way: change the path and the credit.
Avoid models marked NonCommercial if you might ever sell the game.

## 2. Traffic cars and vans (Kenney Car Kit, CC0)

1. On kenney.nl, download **Car Kit** and unzip it.
2. Copy everything from its `Models/GLB format/` folder, including the `Textures` folder if there is one,
   into `assets/models/kenney-car-kit/`.
3. Check that the file names in `models.json` (`sedan.glb`, `taxi.glb`, `van.glb`…) match the files you copied,
   then set `"enabled": true` for `car` and `van`.

Buses stay built-in (painted Colombo buses) unless you add a model to the `bus` slot.

## 3. Sounds (Kenney Impact Sounds CC0, Freesound, Sonniss…)

Put `.ogg`, `.mp3` or `.wav` files in `assets/sounds/` and list them in `sounds/sounds.json`, for example:

```json
"hit":   ["sounds/impactPunch_heavy_000.ogg", "sounds/impactPunch_heavy_001.ogg"],
"crash": ["sounds/impactMetal_heavy_000.ogg"],
"ambience": ["sounds/manila-traffic.ogg"],
"_credits": ["\"Manila traffic\" by kevp888 (Kevin Luce), freesound.org"]
```

Events: `engine` and `ambience` (looping), `horn`, `whoosh` (kick swing), `hit` (kick lands), `thud`
(pothole or speed bump), `crash`, `wreck`, `beep` (countdown), `go`, `finish`.
Anything you leave empty keeps its synthesised sound.

Freesound clips often require a credit: add it to `_credits` so it shows on the Credits screen.
