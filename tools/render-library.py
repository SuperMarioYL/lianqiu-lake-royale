"""Render the four elevation previews for each original Blender catalogue object.

Run from a clean Blender session with auto-execution disabled, for example
  blender -b --factory-startup --disable-autoexec -t 4 -P render-library.py -- SOURCE OUTPUT --only G23

Input: Lianqiu Lake Blender, revision cba465d. © 2026 Lianqiu Lake Blender
contributors (CC BY 4.0) https://github.com/zizifreya/lianqiu-lake-blender
The renderer isolates source meshes, re-lights them and arranges four views.
Both the source and the current Blender file are left untouched on disk.
"""

import argparse
import csv
import hashlib
import json
import math
import re
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

import bpy
import numpy as np
from mathutils import Matrix, Vector


def parse_args():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "source",
        type=Path,
        help="Folder containing models/campus.blend and data/buildings.csv",
    )
    parser.add_argument("output", type=Path, help="Folder for <code>.webp files")
    parser.add_argument("--only", nargs="+", help="Restrict to the listed building codes")
    parser.add_argument(
        "--cpu",
        action="store_true",
        help="Force CPU even if a Metal renderer is available",
    )
    parser.add_argument(
        "--manifest",
        type=Path,
        help="Optional JSON with object names, view margins and file sizes",
    )
    if not bpy.app.background:
        parser.error("Run in a fresh background instance")
    return parser.parse_args(sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else [])


def verify(path, digest):
    with path.open("rb") as f:
        actual = hashlib.file_digest(f, "sha256").hexdigest()
    if actual != digest:
        raise ValueError(f"{path} differs from cba465d. Check Git LFS checkout and revision.")


args = parse_args()
source = args.source.resolve()
verify(
    source / "models/campus.blend",
    "f70834c1b5afadc09cc01f49d27ba6e64bcbc9e7561e797b3707065beed968ff",
)
verify(
    source / "data/buildings.csv",
    "e20b5aa0574b0ce26c0ff13aa0253bc989465dc0e617c796b89df74690056a1c",
)
with (source / "data/buildings.csv").open(encoding="utf-8-sig") as f:
    rows = {row[0]: row for row in list(csv.reader(f))[1:]}
keys = args.only or list(rows)
if len(rows) != 104 or not all(
    k in rows and re.fullmatch(r"(?:[A-H][0-9]{2}|IS[12])", k) for k in keys
):
    raise ValueError("Invalid building catalogue or selection")
out = args.output.resolve()
out.mkdir(parents=True, exist_ok=True)

# Append only the requested building meshes; no source scene or animation is evaluated.
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(str(source / "models/campus.blend"), link=False) as (
    _,
    selected,
):
    selected.objects = [rows[code][2] for code in keys]
w, h = 640, 480
samples = 24
pitch = math.radians(36)
fov = math.radians(44)
# SE, SW, NW, NE in the game's map convention (+X east, +Y north in Blender).
corners = ((1, -1), (-1, -1), (-1, 1), (1, 1))
world = bpy.data.worlds.new("Studio")
if bpy.app.version < (5, 0, 0):
    world.use_nodes = True
nodes = world.node_tree.nodes
link = world.node_tree.links.new
env = nodes["Background"]
env.inputs["Strength"].default_value = 0.77
coords = nodes.new("ShaderNodeTexCoord")
sep = nodes.new("ShaderNodeSeparateXYZ")
link(coords.outputs["Normal"], sep.inputs[0])
scale = nodes.new("ShaderNodeMapRange")
scale.inputs[1].default_value = -1
link(sep.outputs["Z"], scale.inputs[0])
ramp = nodes.new("ShaderNodeValToRGB")
sky = ramp.color_ramp
sky.interpolation = "EASE"
sky.elements[0].color = (0.13, 0.18, 0.31, 1)
sky.elements[1].color = (0.14, 0.18, 0.24, 1)
for p, c in (
    (0.21, (0.48, 0.68, 1.0, 1)),
    (0.423, (1.18, 1.26, 1.51, 1)),
    (0.5, (1.85, 1.66, 1.49, 1)),
    (0.56, (0.26, 0.33, 0.43, 1)),
):
    sky.elements.new(p).color = c
link(scale.outputs[0], ramp.inputs[0])
link(ramp.outputs[0], env.inputs["Color"])
scene = bpy.data.scenes.new("Isolated elevations")
scene.world = world
bpy.context.window.scene = scene
scene.render.engine = "CYCLES"
scene.render.use_persistent_data = True
scene.render.threads_mode = "FIXED"
scene.render.threads = 4
scene.render.resolution_x = w
scene.render.resolution_y = h
scene.render.resolution_percentage = 100
scene.cycles.samples = samples
scene.cycles.max_bounces = 3
scene.cycles.diffuse_bounces = 2
scene.cycles.glossy_bounces = 2
scene.cycles.transparent_max_bounces = 2
scene.cycles.use_denoising = True
scene.cycles.use_adaptive_sampling = True
scene.cycles.adaptive_threshold = 0.031
scene.cycles.adaptive_min_samples = min(8, samples)
prefs = bpy.context.preferences.addons["cycles"].preferences
if not args.cpu and sys.platform == "darwin":
    if "METAL" in [item[0] for item in prefs.get_device_types(bpy.context)]:
        prefs.compute_device_type = "METAL"
        prefs.refresh_devices()
        if any(c.type == "METAL" for c in prefs.devices):
            scene.cycles.device = "GPU"
            for card in prefs.devices:
                card.use = card.type == "METAL"
            print(
                "Devices",
                [(card.name, card.type, card.use) for card in prefs.devices],
                flush=True,
            )

scene.cycles.sample_clamp_indirect = 4
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = -0.1
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.compression = 12
scene.render.image_settings.color_mode = "RGB"
cam = bpy.data.objects.new("View", bpy.data.cameras.new("View"))
cam.data.sensor_fit = "VERTICAL"
cam.data.sensor_height = 24
cam.data.lens = 12 / math.tan(fov * 0.5)
cam.data.clip_start = 0.1
cam.data.clip_end = 4000
scene.collection.objects.link(cam)
scene.camera = cam


def sun(name, energy, angle, color):
    b = bpy.data.lights.new(name, "SUN")
    b.energy = energy
    b.angle = math.radians(angle)
    b.color = color
    o = bpy.data.objects.new(name, b)
    scene.collection.objects.link(o)
    return o


key = sun("Key", 3.5, 11, (1.0, 0.84, 0.68))
rim = sun("Rim", 1.65, 25, (0.60, 0.78, 1.0))
floor = bpy.data.meshes.new("Stage")
floor.from_pydata(
    [(-4000, -4000, 0), (4000, -4000, 0), (4000, 4000, 0), (-4000, 4000, 0)],
    [],
    [(0, 1, 2, 3)],
)
stage = bpy.data.objects.new("Ground", floor)
scene.collection.objects.link(stage)
# Let glazing reflect the studio environment, not a dark floor plane.
stage.visible_glossy = False
mat = bpy.data.materials.new("Blue grey")
if bpy.app.version < (5, 0, 0):
    mat.use_nodes = True
bsdf = mat.node_tree.nodes["Principled BSDF"]
bsdf.inputs["Base Color"].default_value = (0.019, 0.031, 0.056, 1.0)
bsdf.inputs["Roughness"].default_value = 1
bsdf.inputs["Specular IOR Level"].default_value = 0
stage.data.materials.append(mat)


def fit(vertices, index):
    # Camera axes in Blender's +Z-up frame. Use true vertex bounds instead
    # of fitting the eight corners of an axis-aligned box.
    x, y = corners[index]
    yaw = math.atan2(y, x)
    view = np.array(
        [
            math.cos(yaw) * math.cos(pitch),
            math.sin(yaw) * math.cos(pitch),
            math.sin(pitch),
        ]
    )
    u = np.array([-math.sin(yaw), math.cos(yaw), 0])
    v = np.cross(view, u)
    basis = np.stack([u, v, view], axis=1)
    points = vertices @ basis
    target = (points.max(axis=0) + points.min(axis=0)) * 0.5
    q = points - target
    lens = np.array([w / h, 1]) * math.tan(fov / 2)
    margin = 0.795
    distance = (q[:, 2] + np.max(np.abs(q[:, :2]) / lens, axis=1) / margin).max()
    for _ in range(4):
        projected = q[:, :2] / (distance - q[:, 2:]) / lens
        err = (projected.min(axis=0) + projected.max(axis=0)) / 2
        target[:2] += err * distance * lens * 0.89
        q = points - target
        distance = (q[:, 2] + np.max(np.abs(q[:, :2]) / lens, axis=1) / margin).max()
    camera = target @ basis.T + view * distance
    cam.matrix_world = Matrix.Translation(camera) @ Matrix(basis).to_4x4()
    for light, turn, elev in ((key, -0.88, 0.88), (rim, 2.34, 0.45)):
        to = Vector([math.cos(yaw + turn), math.sin(yaw + turn), math.tan(elev)])
        light.rotation_euler = (-to).to_track_quat("-Z", "Y").to_euler()
    projected = q[:, :2] / (distance - q[:, 2:]) / lens
    return np.round(
        np.r_[0.5 + projected.min(axis=0) * 0.5, 0.5 + projected.max(axis=0) * 0.5], 5
    ).tolist()


def make(code, cache):
    row = rows[code]
    obj = bpy.data.objects[row[2]]
    assert obj.type == "MESH" and obj.parent is None and not obj.modifiers
    mesh = obj.data
    tris = len(mesh.loops) - 2 * len(mesh.polygons)
    assert tris == int(row[15]), (tris, row[15])
    scene.collection.objects.link(obj)
    bpy.context.view_layer.update()
    coords = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", coords)
    xf = np.array(obj.matrix_world)
    vertices = coords.reshape((-1, 3)) @ xf[:3, :3].T + xf[:3, 3]
    stage.location.z = vertices[:, 2].min() - 0.012
    framed = []
    tiles = []
    for side in range(4):
        framed.append(fit(vertices, side))
        path = cache / f"{code}-{side}.png"
        tiles.append(str(path))
        scene.render.filepath = str(path)
        bpy.ops.render.render(scene=scene.name, write_still=True)
        if min(framed[-1]) < 0.095 or max(framed[-1]) > 0.905:
            raise ValueError(f"{code} view {side} ran out of framing margin")
    scene.collection.objects.unlink(obj)
    target = cache / (code + ".webp")
    file = cache / (code + ".ppm")
    subprocess.run(
        [
            "magick",
            "(",
            *tiles[:2],
            "+append",
            ")",
            "(",
            *tiles[2:],
            "+append",
            ")",
            "-append",
            "-strip",
            "-depth",
            "8",
            "ppm:" + str(file),
        ],
        check=True,
    )
    for quality in (89, 86, 82, 78):
        subprocess.run(
            [
                "cwebp",
                "-q",
                str(quality),
                "-m",
                "4",
                "-sharp_yuv",
                "-quiet",
                str(file),
                "-o",
                str(target),
            ],
            check=True,
        )
        if target.stat().st_size <= 190000:
            break
    file.unlink()
    target = target.replace(out / target.name)
    rowdata = {
        "code": code,
        "object": row[2],
        "triangles": tris,
        "bounds": framed,
        "bytes": target.stat().st_size,
        "quality": quality,
        "samples": samples,
    }
    print("Rendered", code, rowdata["bytes"], "bytes", flush=True)
    return rowdata


# Each image is replaced atomically, including when updating an existing set.
manifest = []
for code in keys:
    with TemporaryDirectory(dir=out) as work:
        manifest.append(make(code, Path(work)))
if args.manifest:
    args.manifest.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
