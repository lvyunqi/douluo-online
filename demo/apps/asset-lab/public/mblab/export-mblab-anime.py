# SPDX-License-Identifier: AGPL-3.0-only
"""Export the pinned MB-Lab anime mannequins with Blender's Python runtime."""

import argparse
import gzip
import json
import struct
from pathlib import Path

import bpy
from mathutils import Vector


MODELS = {"female": "f_an01", "male": "m_an01"}
DELTA_SCALE = 10_000


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def material(name, color):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    shader = result.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*color, 1.0)
    shader.inputs["Roughness"].default_value = 0.78
    return result


def fit_armature(body, armature, joints, weights):
    bones = armature.data.bones
    axes = {bone.name: bone.matrix_local.to_3x3().col[2].copy() for bone in bones}
    for name, entries in weights.items():
        if name not in bones:
            continue
        group = body.vertex_groups.new(name=name)
        for index, weight in entries:
            group.add([index], weight, "REPLACE")

    bpy.context.view_layer.objects.active = armature
    bpy.ops.object.mode_set(mode="EDIT")
    edit_bones = armature.data.edit_bones
    for bone in edit_bones:
        bone.use_connect = False
    for bone in edit_bones:
        for endpoint in ("head", "tail"):
            indices = joints.get(f"{bone.name}_{endpoint}")
            if indices:
                center = sum((body.data.vertices[index].co for index in indices), Vector()) / len(indices)
                setattr(bone, endpoint, center)
        bone.align_roll(axes[bone.name])
    bpy.ops.object.mode_set(mode="OBJECT")
    armature.animation_data_clear()
    armature.data.pose_position = "REST"
    body.parent = armature
    body.modifiers.new("MB-Lab skin", "ARMATURE").object = armature


def export_morphs(data, config, asset_id, vertex_count, filename):
    morphs = read_json(data / "morphs" / config["shared_morphs_file"])
    morphs.update(read_json(data / "morphs" / f"{asset_id}_morphs.json"))
    groups = {}
    records = bytearray()
    record = struct.Struct("<Hhhh")
    for name, points in sorted(morphs.items()):
        group, signs = name.rsplit("_", 1)
        groups.setdefault(group, {})[signs] = [len(records) // record.size, len(points)]
        for index, dx, dy, dz in points:
            # glTF is Y-up. Blender exports (x, z, -y) for positions and directions.
            scaled = [component * DELTA_SCALE for component in (dx, dz, -dy)]
            quantized = [round(component) for component in scaled]
            if not 0 <= index < vertex_count or any(abs(a - b) > 1e-8 for a, b in zip(scaled, quantized)):
                raise ValueError(f"Vertex or precision mismatch in {asset_id}/{name}")
            records.extend(record.pack(index, *quantized))
    filename.write_bytes(gzip.compress(records, compresslevel=9, mtime=0))
    return {"vertexCount": vertex_count, "groups": groups}


def export_eye_poses(data, asset_id, filename):
    expressions = read_json(data / "expressions_morphs" / f"{asset_id}_exprs.json")
    # Keep the open pose subtle. MB-Lab's FACS blink combines lid closure
    # with compression around the crease and lower lid.
    poses = {
        "relaxed": {f"eyeSquint{side}_min": .22 for side in "LR"},
        "blink": {f"{name}{side}_max": weight for side in "LR"
                  for name, weight in (("eyeClosed", .601852), ("eyeClosedPressure", .314815))},
        "left": {"eyesHoriz_min": 1},
        "right": {"eyesHoriz_max": 1},
        "up": {"eyesVert_max": 1},
    }
    result = {}
    for pose, sources in poses.items():
        deltas = {}
        for source, weight in sources.items():
            for vertex, x, y, z in expressions[f"Expressions_{source}"]:
                delta = deltas.setdefault(vertex, [0.0, 0.0, 0.0])
                for axis, component in enumerate((x, z, -y)):
                    delta[axis] += component * weight
        result[pose] = [[vertex, *(round(axis, 6) for axis in delta)]
                        for vertex, delta in sorted(deltas.items())]
    filename.write_text(json.dumps(result, separators=(",", ":")) + "\n", encoding="utf-8")


def export_model(data, asset_id, filename):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    config = read_json(data / "characters_config.json")[asset_id]
    with bpy.data.libraries.load(str(data / "humanoid_library.blend"), link=False) as (_, loaded):
        loaded.objects = [config["template_model"], config["skeleton_base_template_name"]]
    body, armature = loaded.objects
    for obj in (body, armature):
        bpy.context.scene.collection.objects.link(obj)

    eyes = material("Eyes", (0.85, 0.85, 0.85))
    image = eyes.node_tree.nodes.new("ShaderNodeTexImage")
    image.image = bpy.data.images.load(str(data / "textures" / config["texture_eyes"]))
    eyes.node_tree.links.new(image.outputs["Color"], eyes.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])
    palette = {
        "MBlab_toon_black": material("Lashes and brows", (0.058, 0.038, 0.027)),
        "MBlab_generic": material("Mouth detail", (0.55, 0.38, 0.35)),
        "MBLab_anime_skin": material("Matte mannequin", (0.32, 0.30, 0.28)),
        "MBLab_anime_eyes": eyes,
    }
    slots = {original.name: index for index, original in enumerate(body.data.materials)}
    for index, original in enumerate(body.data.materials):
        body.data.materials[index] = palette[original.name]
    head_floor = 0.83 * max(vertex.co.z for vertex in body.data.vertices)
    for face in body.data.polygons:
        if face.material_index == slots["MBlab_generic"] and face.center.z < head_floor:
            face.material_index = slots["MBLab_anime_skin"]
        face.use_smooth = True

    # The glTF exporter duplicates and reorders vertices at UV and material seams.
    ids = body.data.attributes.new("_SOURCE_VERTEX", "FLOAT", "POINT")
    ids.data.foreach_set("value", list(range(len(body.data.vertices))))
    fit_armature(body, armature, read_json(data / "joints" / config["joints_base_file"]),
                 read_json(data / "vgroups" / config["vertexgroup_base_file"]))
    bpy.ops.export_scene.gltf(
        filepath=str(filename), export_format="GLB", export_animations=False,
        export_attributes=True,
    )
    return len(body.data.vertices)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path, help="MB-Lab checkout")
    parser.add_argument("output", type=Path, help="Directory for the GLB and morph data")
    args = parser.parse_args()
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    data = args.source.resolve() / "data"
    configs = read_json(data / "characters_config.json")
    manifest = {"deltaScale": DELTA_SCALE, "bodies": {}}
    for variant, asset_id in MODELS.items():
        size = export_model(data, asset_id, output / f"anime-{variant}.glb")
        manifest["bodies"][variant] = export_morphs(
            data, configs[asset_id], asset_id, size, output / f"anime-{variant}.morph.gz",
        )
        if variant == "female":
            export_eye_poses(data, asset_id, output / "anime-female-eyes.json")
    (output / "anime-morphs.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
