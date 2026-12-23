"""Renders the ten order parts for the page: one transparent picture per part, all with one camera.

blender -b --factory-startup --python-exit-code 1 -P art/parts.py -- OUT_DIR [preview|final|mask]

The camera is orthographic, so moving a part across the floor is a plain 2D shift on the page:
the page can pull the line apart and put it together from still pictures.
"""
import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:]
OUT, MODE = args[0], (args[1] if len(args) > 1 else "preview")
os.makedirs(OUT, exist_ok=True)

AZ, EL = math.radians(-22), math.radians(46)
CENTER = Vector((1.05, -0.12, 0.06))
WIDTH, HEIGHT = 2.62, 1.42              # what the camera sees, in scene units
PX = 900 if MODE == "preview" else 2000
Z = 0.098                               # one centre line for the whole system
R110, R160 = 0.055, 0.080

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, color, rough, coat=0.0, sss=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Coat Weight"].default_value = coat
    b.inputs["Coat Roughness"].default_value = 0.12
    b.inputs["Subsurface Weight"].default_value = sss
    b.inputs["Subsurface Radius"].default_value = (0.02, 0.008, 0.004)
    return m


PVC = material("pvc", (0.60, 0.150, 0.030), 0.34, 0.35, 0.08)
RUBBER = material("rubber", (0.012, 0.012, 0.014), 0.55)
LID = material("lid", (0.020, 0.026, 0.030), 0.38, 0.2)
STEEL = material("steel", (0.62, 0.63, 0.65), 0.28)
STEEL.node_tree.nodes[0].inputs["Metallic"].default_value = 1
BLANK = material("blank", (0.80, 0.83, 0.85), 0.55, 0.0, 0.05)


def add(name, verts, faces, mat, angle=35):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    me.materials.append(mat)
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(angle))
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def frame(origin, direction):
    """Matrix whose X axis looks along `direction`."""
    x = Vector(direction).normalized()
    up = Vector((0, 0, 1)) if abs(x.z) < 0.9 else Vector((0, 1, 0))
    y = up.cross(x).normalized()
    m = Matrix((x, y, x.cross(y))).transposed().to_4x4()
    m.translation = origin
    return m


def lathe(name, profile, origin, direction, mat, n=112, closed=True):
    """Spins (x, radius) points round the X axis; a closed profile gives a real wall thickness."""
    m = frame(Vector(origin), direction)
    verts = [m @ Vector((x, r * math.cos(a), r * math.sin(a)))
             for x, r in profile for a in (2 * math.pi * k / n for k in range(n))]
    rows = len(profile)
    faces = []
    for i in range(rows if closed else rows - 1):
        j = (i + 1) % rows
        for k in range(n):
            l = (k + 1) % n
            faces.append((i * n + k, j * n + k, j * n + l, i * n + l))
    return add(name, verts, faces, mat)


def socket(o, d, r, mat, length=None):
    """Bell mouth with the bead that holds the rubber ring. `o` is the mouth plane, `d` looks into the part."""
    L = length or r * 1.15
    R, w = r * 1.13, r * 0.075
    bead = r * 1.27
    prof = [(0.0, R - w * .2), (0.004, R + w * .35), (0.012, R + w * .5), (L * .16, R + w * .3),
            (L * .22, bead - .002), (L * .28, bead), (L * .46, bead), (L * .52, bead - .002),
            (L * .60, R + w * .2), (L * .86, R), (L * 1.10, r + .0005), (L * 1.10, r - w),
            (L * .9, r + .0006), (0.012, r + .0012), (0.002, r + .003)]
    ring = [(0.006, r + .0016), (0.006, r - .0035), (0.016, r - .005), (0.022, r + .0016)]
    bell = lathe("socket", prof, o, d, mat)
    bell["mouth"] = (*o, *Vector(d).normalized(), r + .004)
    return [bell, lathe("ring", ring, o, d, RUBBER)]


def tube(o, d, length, r, mat):
    w = r * 0.075
    c = 0.004
    return [lathe("tube", [(0, r - c * .4), (c, r), (length - c * 2.2, r), (length, r - c * .9),
                           (length, r - w), (0, r - w)], o, d, mat)]


def bend(corner, d_in, d_out, radius, r, mat, n=112, steps=28):
    """A swept elbow between two directions that would meet in `corner`."""
    a, b = Vector(d_in).normalized(), Vector(d_out).normalized()
    ang = a.angle(b)
    t = radius * math.tan(ang / 2)
    start = Vector(corner) - a * t
    axis = a.cross(b).normalized()
    centre = start + axis.cross(a) * radius
    verts, faces = [], []
    w = r * 0.075
    for layer, rr in enumerate((r, r - w)):
        for i in range(steps + 1):
            rot = Matrix.Rotation(ang * i / steps, 3, axis)
            p = centre + rot @ (start - centre)
            side, up = rot @ axis.cross(a), axis
            verts += [p + rr * (math.cos(q) * side + math.sin(q) * up)
                      for q in (2 * math.pi * k / n for k in range(n))]
        base = layer * (steps + 1) * n
        for i in range(steps):
            for k in range(n):
                l = (k + 1) % n
                f = (base + i * n + k, base + (i + 1) * n + k, base + (i + 1) * n + l, base + i * n + l)
                faces.append(f if layer == 0 else f[::-1])
    return [add("bend", verts, faces, mat)], start, Vector(corner) + b * t


D45 = Vector((1, -1, 0)).normalized()
X, Y = Vector((1, 0, 0)), Vector((0, 1, 0))


def P(x, y):
    return Vector((x, y, Z))


def build():
    parts = {}
    S = R110 * 1.15
    # 2: the short pipe comes up from below, 4: the elbow turns it to the right
    e, a, b = bend(P(0, 0), Y, X, 0.085, R110, PVC)
    parts[4] = e + socket(a - Y * S, Y, R110, PVC) + tube(b, X, 0.075, R110, PVC)
    mouth = a - Y * S
    parts[2] = (tube(mouth + Y * .05 - Y * .50, Y, .50, R110, PVC)
                + socket(mouth + Y * .05 - Y * .54, Y, R110, PVC))
    # 5: tee with a 45 degree branch, 7: the cap on the branch
    x = b.x + .03
    up = Vector((1, 1, 0)).normalized()
    fork = P(x + .115, 0)
    parts[5] = (socket(P(x, 0), X, R110, PVC) + tube(P(x + S, 0), X, .275, R110, PVC)
                + tube(fork, up, .175, R110, PVC) + socket(fork + up * .235, -up, R110, PVC))
    cap_o = fork + up * .205
    c = R110
    parts[7] = [lathe("cap", [(0, c * .93), (0, c), (.030, c), (.030, c * 1.18), (.034, c * 1.24), (.046, c * 1.24),
                              (.050, c * 1.18), (.050, c * .72), (.046, c * .66), (.044, 0.0001), (.030, .0001), (.030, c * .93)],
                      cap_o, up, PVC)]
    x = x + S + .275 - .055
    # 6: coupling
    prof = [(0, c * 1.10), (.004, c * 1.17), (.020, c * 1.17), (.026, c * 1.27), (.044, c * 1.27), (.050, c * 1.17),
            (.082, c * 1.17), (.088, c * 1.27), (.106, c * 1.27), (.112, c * 1.17), (.128, c * 1.17), (.132, c * 1.10),
            (.132, c * 1.02), (0, c * 1.02)]
    parts[6] = [lathe("coupling", prof, P(x, 0), X, PVC)] + [
        lathe("ring", [(q, c * 1.03), (q, c * .95), (q + .01, c * .95), (q + .01, c * 1.03)], P(x, 0), X, RUBBER) for q in (.006, .116)]
    x += .132 - .045
    parts[6][0]["mouth"] = (x - .087, 0, Z, 1, 0, 0, c * 1.03)
    # 1: the long pipe
    parts[1] = tube(P(x, 0), X, .60, R110, PVC) + socket(P(x + .60 + .035, 0), -X, R110, PVC)
    x += .60 - .02
    # 9: check valve with an inspection lid
    parts[9] = tube(P(x, 0), X, .36, R110, PVC)
    bx = x + .19
    parts[9] += [lathe("body", [(-.105, c), (-.100, c * 1.25), (-.085, c * 1.42), (.075, c * 1.42), (.095, c * 1.25), (.105, c)],
                       P(bx, 0), X, PVC, closed=False)]
    top = Vector((bx, 0, Z + c * .7))
    parts[9] += [lathe("neck", [(0, .066), (.045, .066), (.050, .072), (.056, .072)], top, (0, 0, 1), PVC, closed=False)]
    parts[9] += [lathe("lid", [(.054, .0001), (.054, .076), (.057, .079), (.066, .079), (.069, .076), (.069, .058),
                               (.066, .055), (.066, .0001)], top, (0, 0, 1), LID)]
    for k in range(6):
        t = math.pi / 3 * k + .3
        parts[9] += [lathe("bolt", [(.068, .0001), (.068, .0062), (.0735, .0055), (.0745, .0001)],
                           top + Vector((math.cos(t) * .067, math.sin(t) * .067, 0)), (0, 0, 1), STEEL, n=6, closed=False)]
    x += .36
    # 3: the 45 degree elbow turns the line towards the collector
    corner = P(x + .055, 0)
    e, a, b = bend(corner, X, D45, 0.10, R110, PVC)
    parts[3] = e + socket(a - X * S, X, R110, PVC) + tube(b, D45, .080, R110, PVC)
    # 10: the 160/110 tee everything hangs on, 8: the 160 collector
    mouth = b + D45 * .025
    fork = mouth + D45 * .285
    S6 = R160 * 1.0
    x0 = fork.x - .20
    parts[10] = (socket(P(x0, fork.y), X, R160, PVC, S6) + tube(P(x0 + S6, fork.y), X, .36, R160, PVC)
                 + tube(fork, -D45, .23, R110, PVC) + socket(mouth, D45, R110, PVC))
    parts[8] = (tube(P(x0 + .06 - .86, fork.y), X, .86, R160, PVC) + socket(P(x0 + .06 - .90, fork.y), X, R160, PVC, S6))
    return parts


parts = build()

# the floor only catches shadows
bpy.ops.mesh.primitive_plane_add(size=12)
floor = bpy.context.object
floor.is_shadow_catcher = True

right = Vector((math.cos(AZ), math.sin(AZ), 0))
back = Vector((math.sin(AZ) * math.cos(EL), -math.cos(AZ) * math.cos(EL), math.sin(EL)))
upv = back.cross(right)
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
cam.data.type = "ORTHO"
cam.data.ortho_scale = WIDTH
m = Matrix((right, upv, back)).transposed().to_4x4()
m.translation = CENTER + back * 6
cam.matrix_world = m
scene.camera = cam


def area(name, loc, size, size_y, power, color=(1, 1, 1)):
    li = bpy.data.lights.new(name, "AREA")
    li.shape, li.size, li.size_y, li.energy, li.color = "RECTANGLE", size, size_y, power, color
    ob = bpy.data.objects.new(name, li)
    ob.location = loc
    ob.rotation_euler = (CENTER - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(ob)


area("key", (-1.4, 1.6, 3.2), 2.2, 1.4, 95, (1, .96, .90))
area("strip", (1.4, 2.9, 1.7), 4.2, .35, 40, (1, 1, 1))
area("fill", (3.2, -3.0, 2.2), 2.5, 2.5, 22, (.80, .90, 1))
world = bpy.data.worlds.new("w")
scene.world = world
world.use_nodes = True
bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs[0].default_value = (.85, .92, 1, 1)
bg.inputs[1].default_value = .35

r = scene.render
r.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 20 if MODE == "preview" else 80
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 5
r.use_persistent_data = True
r.film_transparent = True
r.resolution_x, r.resolution_y = PX, round(PX * HEIGHT / WIDTH)
r.image_settings.file_format = "PNG"
r.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.view_settings.exposure = 0.35


def show(ids):
    for pid, obs in parts.items():
        for ob in obs:
            ob.hide_render = pid not in ids


def crop_to(pid):
    """Renders only the rectangle the part and its shadow can reach."""
    pts = [ob.matrix_world @ Vector(c) for ob in parts[pid] for c in ob.bound_box]
    u = [(p - CENTER).dot(right) / WIDTH + .5 for p in pts]
    v = [(p - CENTER).dot(upv) / HEIGHT + .5 for p in pts]
    r.use_border = True
    r.border_min_x, r.border_max_x = max(0, min(u) - .10), min(1, max(u) + .14)
    r.border_min_y, r.border_max_y = max(0, min(v) - .24), min(1, max(v) + .06)


def shoot(name):
    r.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)


if MODE == "preview":
    show(set(parts))
    for ob in parts[10]:
        ob.data.materials[0] = BLANK
    shoot("preview")
elif MODE == "mask":
    # the same frames without the floor: tells the part from its shadow
    floor.hide_render = True
    scene.cycles.samples, scene.cycles.use_denoising, scene.cycles.max_bounces = 24, False, 0
    for pid in parts:
        if "--geometry" in args:
            break
        show({pid})
        crop_to(pid)
        shoot(f"mask-{pid}")
else:
    for pid in parts:
        show({pid})
        crop_to(pid)
        shoot(f"part-{pid}")
    for obs in parts.values():
        for ob in obs:
            ob.data.materials[0] = BLANK
    for pid in parts:
        show({pid})
        crop_to(pid)
        shoot(f"blank-{pid}")

# Sockets that look at the camera. The near half of the lip hides the pipe, the pipe hides the far half:
# the cut is the inner half of the opening, carried on along the way the pipe comes from.
mouths = {}
for pid, obs in parts.items():
    for ob in obs:
        if "mouth" not in ob:
            continue
        ox, oy, oz, dx, dy, dz, rad = ob["mouth"]
        d = Vector((dx, dy, dz))
        if d.dot(back) > -.1:
            continue
        rad -= .004
        flat = Vector((d.dot(right), d.dot(upv))).normalized()
        side = Vector((-flat.y, flat.x))
        depth = -d.dot(back)
        o = Vector((ox, oy, oz)) + d * .002 - CENTER
        o = Vector((o.dot(right), o.dot(upv)))
        pts = [o + rad * (math.cos(t) * side + math.sin(t) * depth * flat) for t in (math.pi * k / 28 for k in range(29))]
        pts += [o - rad * side - flat * .2, o + rad * side - flat * .2]
        mouths[pid] = [[p.x / WIDTH + .5, .5 - p.y / HEIGHT] for p in pts]

# shift of one scene unit along X and Y, as a share of the picture width
json.dump({"aspect": WIDTH / HEIGHT, "x": [right.x / WIDTH, -upv.x / WIDTH], "y": [right.y / WIDTH, -upv.y / WIDTH], "mouths": mouths},
          open(os.path.join(OUT, "camera.json"), "w"))
