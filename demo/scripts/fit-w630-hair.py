"""Fit W_630 FBX hair parts to the MB-Lab heroine for the local asset lab."""

import argparse
import re
import shutil
from collections import defaultdict
from math import pi
from pathlib import Path

import bpy
from PIL import Image, ImageOps
from mathutils import Matrix

# The numbered source takes contain reused geometry with distinct display colors.
STYLES = ("01", "02", "06", "09", "12", "16", "19", "20", "21", "22", "23", "24", "25", "26", "27")
PART = re.compile(r"hair_(\d{2})_[a-z](?:\.\d+)?$", re.IGNORECASE)

# Keep the cap just outside the measured MB-Lab crown and temples.
FIT = (121, 108, 139, 1.748, .065)
OPEN_CROWNS = {"06", "09", "16", "19", "21", "23", "25", "26", "27"}
# These tails and ties use a different naming scheme from the numbered hair cards.
ATTACHMENTS = {
    "22": [f"PH00067_{index:02}" for index in range(1, 11)],
    "25": ["PH00104_06", "PH00104_07"],
}


def export_hair(objects, style, transform, output, ties=()):
    strands = bpy.data.materials.get("W630 Strands") or bpy.data.materials.new("W630 Strands")
    accessory = bpy.data.materials.get("W630 Tie")
    if ties and accessory is None:
        accessory = bpy.data.materials.new("W630 Tie")
    vertices = [(obj, transform @ obj.matrix_world) for obj in objects]
    bpy.ops.object.select_all(action="DESELECT")
    for obj, matrix in vertices:
        obj.parent = None
        obj.matrix_parent_inverse = Matrix.Identity(4)
        obj.matrix_basis = Matrix.Identity(4)
        obj.matrix_world = Matrix.Identity(4)
        obj.modifiers.clear()
        obj.data.transform(matrix, shape_keys=True)
        if obj.data.shape_keys:
            bpy.context.view_layer.objects.active = obj
            obj.select_set(True)
            bpy.ops.object.shape_key_remove(all=True)
        simplify = obj.modifiers.new("W630 triangle budget", "DECIMATE")
        simplify.ratio = .42
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.modifier_apply(modifier=simplify.name)
        obj.data.materials.clear()
        obj.data.materials.append(accessory if obj.name in ties else strands)
        while len(obj.data.uv_layers) > 1:
            obj.data.uv_layers.remove(obj.data.uv_layers[-1])
        while len(obj.data.color_attributes):
            obj.data.color_attributes.remove(obj.data.color_attributes[-1])
        obj.data.update()
        obj.select_set(True)
    bpy.context.view_layer.update()
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    objects[0].name = "W630 " + style
    bpy.ops.export_scene.gltf(filepath=str(output / f"{style}.glb"),
                              use_selection=True, export_animations=False,
                              export_draco_mesh_compression_enable=True,
                              export_draco_mesh_compression_level=6,
                              export_draco_position_quantization=10,
                              export_draco_normal_quantization=8,
                              export_draco_texcoord_quantization=10)
    print(style, len(objects[0].data.polygons), flush=True)


def original_models(root, output):
    pack = root / "二次元头发发型整理"
    for stale in (*output.glob("tone-*.png"), *output.glob("tone-*.webp")):
        if stale.name != "tone-strands.webp":
            stale.unlink()
    shutil.rmtree(output / "draco", ignore_errors=True)
    decoder = Path("node_modules/three/examples/jsm/libs/draco/gltf")
    decoder_output = output / "draco"
    decoder_output.mkdir(parents=True, exist_ok=True)
    for name in ("draco_wasm_wrapper.js", "draco_decoder.wasm"):
        shutil.copyfile(decoder / name, decoder_output / name)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(next(path for path in pack.iterdir() if path.suffix.lower() == ".fbx")))
    groups = defaultdict(list)
    for obj in bpy.context.scene.objects:
        part = PART.fullmatch(obj.name)
        if obj.type == "MESH" and part and part[1] in STYLES:
            groups[part[1]].append(obj)
    for style in STYLES:
        objects = groups[style]
        origin, rotation, _ = objects[0].matrix_world.decompose()
        objects += [bpy.data.objects[name] for name in ATTACHMENTS.get(style, ())]
        ties = {
            obj.name for obj in objects
            if any(node.image and Path(node.image.filepath).name.startswith("PH")
                   for node in obj.data.materials[0].node_tree.nodes if node.type == "TEX_IMAGE")
        }
        rest = (Matrix.Translation(origin) @ rotation.to_matrix().to_4x4()).inverted()
        sx, sy, sz, y, z = FIT
        if style in OPEN_CROWNS:
            y -= .014
        transform = Matrix.Translation((0, -z, y - .0159 * sy))
        transform @= Matrix.Rotation(pi / 2, 4, "X")
        transform @= Matrix.Diagonal((sx, sy, sz, 1))
        export_hair(objects, style, transform @ rest, output, ties)
    with Image.open(pack / "Hair_D_02.png") as texture:
        gray = ImageOps.grayscale(texture)
        neutral = Image.merge("RGBA", (gray, gray, gray, texture.getchannel("A")))
        neutral.save(output / "tone-strands.webp", "WEBP", quality=94, method=6)


def bobby_model(root, output):
    pack = root / "Bobbyx Hair Edit"
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=str(pack / "Bobbyx Hair Edit.fbx"))
    hair = bpy.data.objects["Body"]
    # Its upright export already faces Blender's -Y. Align the crown and preserve tail length.
    transform = Matrix.Translation((0, -.024, 1.739 - 1.109065 * .93))
    transform @= Matrix.Diagonal((1.16, 1.22, .93, 1))
    export_hair([hair], "bobbyx", transform, output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="W_630 folder containing the two FBX subfolders")
    parser.add_argument("output", type=Path, nargs="?", default=Path("apps/asset-lab/public/w630-hair"))
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    original_models(args.source, output)
    bobby_model(args.source, output)


if __name__ == "__main__":
    main()
