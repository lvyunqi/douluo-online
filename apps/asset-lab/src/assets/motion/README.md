# Reference motion assets

The GLBs are vendored unchanged. The lab supplies a separate Three.js player and uses a small toon palette for the Painted Valley model.

- `painted-valley-body.glb` is Patch's MakeHuman/MPFB2 starter character (65 skin joints), SHA-256 `450089ce3fd70c1a30e775cb1454a987cbaf3ff71ca53cf8581e74f9163e637e`.
- `painted-valley-clips.glb` is the complete 33-clip Painted Valley file by Patch and Quaternius, SHA-256 `c8ff99c52785e1e1d12f3d3687726a0b300e9bada7a7517ff83471ee2125ae78`. The two files match the Git LFS object pointers in [Painted Valley](https://github.com/lucienlmy/painted-valley/tree/e523a37e6c86df433a960a46702b09776e73a0e2/public/figure). Both are [CC0 1.0 according to its licence notes](https://github.com/lucienlmy/painted-valley/blob/e523a37e6c86df433a960a46702b09776e73a0e2/LICENCE-NOTES.md).
- `robot-expressive.glb` is the complete 14-clip, 43-joint [GLB used by the Raea animation example](https://github.com/shinyobjectz/raea/tree/d873402ac544c34426e132cc98dbe957bd5ded21/sdk/raea/bench/bevy/character/media). SHA-256 `047f5e5fb3bb6d378bd1df16ca6137f2a596c99b3a1b5690b4020c05aaf6f319`. Model and motions by Tomás Laulhé (Quaternius), conversion and face edits by Don McCurdy, [CC0 1.0](https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/RobotExpressive/README.md).

Each reference preserves its original skeleton hierarchy, skin weights, transform bindings and clip names. Neither GLB is a motion database from the Raea Character SDK, which reads external clip files through its library adapter.
