# MB-Lab anime mannequin assets

The `anime-female.glb` and `anime-male.glb` assets derive from the MB-Lab community project and ManuelbastioniLAB, copyright 2015–2018 Manuel Bastioni and later contributors. The upstream character configurations label `f_an01` and `m_an01` as AGPL-3.0. These mannequin assets are distributed under the [GNU Affero General Public License, version 3](AGPL-3.0.txt).

The editable upstream meshes and base FK skeleton are in `data/humanoid_library.blend`. Shape deltas come from `data/morphs/f_an01_morphs.json`, `data/morphs/m_an01_morphs.json`, and the matching `anime_female_morphs.json` and `anime_male_morphs.json` in that directory. The source joint landmarks, skin weights, and eye textures are in `data/joints`, `data/vgroups`, and `data/textures`. [Complete source at revision 063bff04e60f3e7c651fda628c30f5d83f3f3078](https://github.com/animate1978/MB-Lab/tree/063bff04e60f3e7c651fda628c30f5d83f3f3078)

The conversion fits the base skeleton to each neutral mesh, stores original vertex identifiers in the GLBs, and exports all structural shape endpoints as separate gzip files with an index manifest. The packed deltas preserve the four decimal places in the source data. The web exhibit applies MB-Lab's Smart Combo blending to the mesh. The conversion uses an untextured matte body material and the original eye texture. Blender normalizes each vertex's four strongest joint weights for the preview.

The female preview uses eye pose deltas packed in `anime-female-eyes.json` from `data/expressions_morphs/f_an01_exprs.json` at the same revision. The blink combines the original closure and lid pressure expressions using the weights in `data/face_rig/facs_au.json`.

Use the [AGPL-licensed export script](export-mblab-anime.py) with Blender's Python module (tested with Blender 5.2.3). From the project root, with the upstream source checked out at the above revision, run the following command from an environment with `bpy` installed.

```text
python demo/apps/asset-lab/public/mblab/export-mblab-anime.py <upstream checkout> demo/apps/asset-lab/src/assets/mblab
```
