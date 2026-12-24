"""Headless Blender 5.x script to build ultra-realistic US Army & USPSA shooting targets and range props."""

import os
import math
import bpy
import bmesh

OUT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "models")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, metallic=0.0, roughness=0.6):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
    return mat


def add_box(name, size, loc, mat, bevel=0.006, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.materials.append(mat)
    return obj


def add_cyl(name, radius, depth, loc, rot, mat, verts=20):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.materials.append(mat)
    return obj


def make_extruded_polygon(name, points_xy, thickness, mat, bevel=0.004, y_offset=0.0):
    """Build a crisp 3D beveled silhouette panel extruded in Z (front faces +Z)."""
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    verts_back = [bm.verts.new((x, y + y_offset, -thickness / 2)) for x, y in points_xy]
    face = bm.faces.new(verts_back)
    res = bmesh.ops.extrude_face_region(bm, geom=[face])
    ext_verts = [g for g in res["geom"] if isinstance(g, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, thickness), verts=ext_verts)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    if bevel > 0:
        mod = obj.modifiers.new("Bevel", "BEVEL")
        mod.width = bevel
        mod.segments = 2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.data.materials.append(mat)
    return obj


def export_glb(filename):
    path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_apply=True,
        export_yup=True,
        export_materials="EXPORT",
    )
    print(f"EXPORTED: {path} ({os.path.getsize(path)} bytes)")


def build_us_army_carrier():
    """Realistic US Army SIT (Stationary Infantry Target) armored motor lifter housing."""
    clear_scene()
    m_od = make_mat("OliveDrab", (0.19, 0.23, 0.14), metallic=0.35, roughness=0.62)
    m_steel = make_mat("ArmorSteel", (0.10, 0.12, 0.14), metallic=0.82, roughness=0.44)
    m_amber = make_mat("SafetyAmber", (0.78, 0.44, 0.08), metallic=0.15, roughness=0.46)
    m_rubber = make_mat("RubberStop", (0.04, 0.04, 0.05), metallic=0.0, roughness=0.92)
    m_chrome = make_mat("PistonChrome", (0.76, 0.78, 0.80), metallic=0.94, roughness=0.2)

    # Low armored sled sitting flush on rail track
    add_box("BasePlate", (0.64, 0.05, 0.44), (0, 0.025, 0), m_steel, bevel=0.008)
    # Main olive-drab SIT motor housing box
    add_box("MotorBox", (0.52, 0.18, 0.34), (0, 0.14, -0.02), m_od, bevel=0.012)
    # Sloped angled front ballistic deflection shield (blocks bullet splash)
    add_box("DeflectorShield", (0.66, 0.22, 0.06), (0, 0.13, 0.21), m_steel, bevel=0.008, rot=(-0.48, 0, 0))
    # Rear rubber bump stop pad (target slams flat onto this)
    add_box("RearRubberStop", (0.48, 0.04, 0.08), (0, 0.24, -0.15), m_rubber, bevel=0.006)
    # Twin side carry handles & bolts
    for sx in (-0.29, 0.29):
        add_box(f"HandleBar_{sx}", (0.04, 0.03, 0.16), (sx, 0.15, -0.02), m_amber, bevel=0.004)
        for sz in (-0.12, 0.12):
            add_cyl(f"Bolt_{sx}_{sz}", 0.016, 0.03, (sx * 0.84, 0.24, sz), (0, 0, 0), m_steel, 8)
    # Hydraulic actuator cylinder + chrome rod
    add_cyl("Actuator", 0.038, 0.22, (0, 0.20, -0.06), (math.pi / 2, 0, 0), m_steel, 16)
    add_cyl("ActuatorRod", 0.018, 0.18, (0, 0.22, 0.04), (math.pi / 2.4, 0, 0), m_chrome, 16)
    # Top pivot clamp bar
    add_box("HingeBar", (0.58, 0.04, 0.05), (0, 0.23, 0.09), m_amber, bevel=0.005)
    export_glb("target_carrier.glb")


def build_us_army_etype():
    """True 3D contoured US Army E-Type Military Silhouette (real molded polyethylene torso + head + steel mounting arms)."""
    clear_scene()
    m_poly = make_mat("USArmyOlivePoly", (0.20, 0.27, 0.16), metallic=0.02, roughness=0.78)
    m_steel = make_mat("RiserSteel", (0.12, 0.14, 0.16), metallic=0.78, roughness=0.45)
    m_zone = make_mat("SensorZone", (0.16, 0.22, 0.13), metallic=0.05, roughness=0.72)

    # Exact US Army E-Type contour (width ~0.50m, height ~1.02m scaled up 1.35x for clear projection)
    s = 1.36
    pts = [
        (-0.24 * s, 0.0),
        (0.24 * s, 0.0),
        (0.24 * s, 0.56 * s),
        (0.21 * s, 0.65 * s),
        (0.14 * s, 0.72 * s),
        (0.08 * s, 0.74 * s),
        (0.095 * s, 0.84 * s),
        (0.085 * s, 0.94 * s),
        (0.045 * s, 1.00 * s),
        (-0.045 * s, 1.00 * s),
        (-0.085 * s, 0.94 * s),
        (-0.095 * s, 0.84 * s),
        (-0.08 * s, 0.74 * s),
        (-0.14 * s, 0.72 * s),
        (-0.21 * s, 0.65 * s),
        (-0.24 * s, 0.56 * s),
    ]
    make_extruded_polygon("ETypeSilhouette", pts, thickness=0.042, mat=m_poly, bevel=0.009, y_offset=0.16)

    # Subtle raised inner scoring zone plate (hit-sensor rib)
    pts_inner = [
        (-0.14 * s, 0.16 * s),
        (0.14 * s, 0.16 * s),
        (0.14 * s, 0.55 * s),
        (0.09 * s, 0.64 * s),
        (-0.09 * s, 0.64 * s),
        (-0.14 * s, 0.55 * s),
    ]
    make_extruded_polygon("SensorChest", pts_inner, thickness=0.012, mat=m_zone, bevel=0.003, y_offset=0.16)
    bpy.data.objects["SensorChest"].location.z = 0.024

    # Twin steel riser brackets bolted at bottom
    for sx in (-0.17 * s, 0.17 * s):
        add_box(f"RiserArm_{sx}", (0.042, 0.34, 0.056), (sx, 0.16, -0.02), m_steel, bevel=0.005)
        for by in (0.19, 0.28):
            add_cyl(f"Rivet_{sx}_{by}", 0.012, 0.068, (sx, by, 0.005), (math.pi / 2, 0, 0), m_steel, 8)
    # Cross stiffener bar on back
    add_box("BackStiffener", (0.44 * s, 0.045, 0.042), (0, 0.52, -0.036), m_steel, bevel=0.004)
    export_glb("us_army_etype.glb")


def build_ipsc_target():
    """Authentic USPSA / IPSC Metric cardboard silhouette mounted on 2x2 wooden sticks + steel H-stand."""
    clear_scene()
    m_card = make_mat("IPSCCardboard", (0.64, 0.51, 0.34), metallic=0.0, roughness=0.88)
    m_wood = make_mat("PineStick", (0.58, 0.45, 0.28), metallic=0.0, roughness=0.85)
    m_steel = make_mat("StandSteel", (0.14, 0.15, 0.17), metallic=0.8, roughness=0.48)
    m_zone = make_mat("AZoneLine", (0.52, 0.40, 0.26), metallic=0.0, roughness=0.9)

    s = 1.32
    pts = [
        (-0.23 * s, 0.0),
        (0.23 * s, 0.0),
        (0.23 * s, 0.56 * s),
        (0.16 * s, 0.72 * s),
        (0.085 * s, 0.75 * s),
        (0.085 * s, 0.94 * s),
        (-0.085 * s, 0.94 * s),
        (-0.085 * s, 0.75 * s),
        (-0.16 * s, 0.72 * s),
        (-0.23 * s, 0.56 * s),
    ]
    make_extruded_polygon("IPSCCardboardBody", pts, thickness=0.018, mat=m_card, bevel=0.003, y_offset=0.38)

    # Raised embossed A-Zone chest & head indicator strip (ultra-authentic up close)
    a_chest = [(-0.075 * s, 0.24 * s), (0.075 * s, 0.24 * s), (0.075 * s, 0.52 * s), (-0.075 * s, 0.52 * s)]
    make_extruded_polygon("AZoneChest", a_chest, thickness=0.006, mat=m_zone, bevel=0.001, y_offset=0.38)
    bpy.data.objects["AZoneChest"].location.z = 0.012

    # Twin 2x2 wooden furring strips behind cardboard
    for sx in (-0.19 * s, 0.19 * s):
        add_box(f"WoodStick_{sx}", (0.042, 0.98, 0.042), (sx, 0.49, -0.028), m_wood, bevel=0.003)

    # Welded steel H-base target stand
    add_box("HStandCross", (0.58 * s, 0.04, 0.055), (0, 0.02, -0.028), m_steel, bevel=0.004)
    for sx in (-0.29 * s, 0.29 * s):
        add_box(f"HStandLeg_{sx}", (0.055, 0.036, 0.56), (sx, 0.018, -0.028), m_steel, bevel=0.004)
    export_glb("ipsc_target.glb")


def build_steel_popper():
    """Realistic US AR500 Pepper Popper with rounded torso, circular head, spring hinge & bullet-chipped steel."""
    clear_scene()
    m_base = make_mat("AR500Base", (0.10, 0.11, 0.13), metallic=0.82, roughness=0.5)
    m_plate = make_mat("AR500White", (0.82, 0.84, 0.86), metallic=0.45, roughness=0.42)
    m_hinge = make_mat("YellowSpring", (0.82, 0.56, 0.12), metallic=0.4, roughness=0.4)

    # Heavy sled base
    add_box("RearPlate", (0.40, 0.028, 0.64), (0, 0.014, -0.14), m_base, bevel=0.005)
    add_box("CrossFoot", (0.64, 0.032, 0.12), (0, 0.016, 0.14), m_base, bevel=0.005)
    add_cyl("HingePin", 0.032, 0.30, (0, 0.06, 0.07), (0, math.pi / 2, 0), m_hinge, 18)

    # True tapered AR500 Pepper Popper silhouette profile
    pts = [
        (-0.15, 0.08),
        (0.15, 0.08),
        (0.12, 0.44),
        (0.18, 0.66),
        (0.16, 0.82),
        (0.09, 0.88),
        (0.115, 0.99),
        (0.085, 1.09),
        (0.0, 1.13),
        (-0.085, 1.09),
        (-0.115, 0.99),
        (-0.09, 0.88),
        (-0.16, 0.82),
        (-0.18, 0.66),
        (-0.12, 0.44),
    ]
    make_extruded_polygon("PopperPlate", pts, thickness=0.028, mat=m_plate, bevel=0.005, y_offset=0.0)
    bpy.data.objects["PopperPlate"].location.z = 0.06
    add_box("RearSpine", (0.045, 0.42, 0.055), (0, 0.28, 0.028), m_base, bevel=0.004)
    export_glb("steel_popper.glb")


def build_range_barricade():
    """Realistic US VTAC 9-hole tactical barricade with shooting ports and weighted sandbag feet."""
    clear_scene()
    m_wood = make_mat("VTACPlywood", (0.34, 0.27, 0.19), metallic=0.0, roughness=0.84)
    m_frame = make_mat("FrameSteel", (0.11, 0.13, 0.15), metallic=0.78, roughness=0.48)
    m_bag = make_mat("SandbagTan", (0.48, 0.42, 0.30), metallic=0.0, roughness=0.95)

    for sx in (-0.48, 0.48):
        add_box(f"Foot_{sx}", (0.10, 0.04, 0.64), (sx, 0.02, 0), m_frame, bevel=0.005)
        add_box(f"Post_{sx}", (0.06, 1.72, 0.06), (sx, 0.86, 0), m_frame, bevel=0.005)
        # Sandbag ballast weight resting on foot
        add_box(f"Sandbag_{sx}", (0.24, 0.10, 0.34), (sx, 0.09, -0.16), m_bag, bevel=0.03)
    # Multi-tier shooting port plywood panels
    add_box("BasePanel", (0.98, 0.46, 0.036), (0, 0.24, 0.035), m_wood, bevel=0.004)
    add_box("MidL", (0.32, 0.34, 0.036), (-0.33, 0.72, 0.035), m_wood, bevel=0.004)
    add_box("MidC", (0.16, 0.34, 0.036), (0.0, 0.72, 0.035), m_wood, bevel=0.004)
    add_box("MidR", (0.32, 0.34, 0.036), (0.33, 0.72, 0.035), m_wood, bevel=0.004)
    add_box("UpperL", (0.38, 0.34, 0.036), (-0.30, 1.18, 0.035), m_wood, bevel=0.004)
    add_box("UpperR", (0.38, 0.34, 0.036), (0.30, 1.18, 0.035), m_wood, bevel=0.004)
    add_box("TopCap", (0.98, 0.30, 0.036), (0, 1.56, 0.035), m_wood, bevel=0.004)
    export_glb("range_barricade.glb")


if __name__ == "__main__":
    build_us_army_carrier()
    build_us_army_etype()
    build_ipsc_target()
    build_steel_popper()
    build_range_barricade()
    print("ALL_REALISTIC_TARGETS_DONE")
