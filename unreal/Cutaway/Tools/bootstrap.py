"""Create original textured materials and an empty runtime map inside Unreal Editor."""
import json
import hashlib
import math
import struct
import zlib
from pathlib import Path
import unreal

SIZE = 512
KINDS = ("wood", "plaster", "velvet", "tile", "concrete", "metal", "mask", "water")

def noise(x, y, seed=81):
    value = ((x * 374761393 + y * 668265263 + seed * 144269) ^ 0x45d9f3b) & 0xffffffff
    value = ((value ^ (value >> 13)) * 1274126177) & 0xffffffff
    return ((value ^ (value >> 16)) & 65535) / 65535

def soft_noise(x, y, cell=64, seed=31):
    """Periodic, smooth variation; keep wear out of the pixel-scale normal map."""
    gx, gy = x / cell, y / cell
    ix, iy = math.floor(gx), math.floor(gy)
    fx, fy = gx - ix, gy - iy
    fx, fy = fx * fx * (3 - 2 * fx), fy * fy * (3 - 2 * fy)
    period = SIZE // cell
    a = noise(ix % period, iy % period, seed)
    b = noise((ix + 1) % period, iy % period, seed)
    c = noise(ix % period, (iy + 1) % period, seed)
    d = noise((ix + 1) % period, (iy + 1) % period, seed)
    return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy

def surface(kind, x, y):
    grain = noise(x, y)
    coarse = soft_noise(x, y)
    height = (grain - .5) * .012
    roughness = .8
    if kind == "wood":
        line = math.sin(y * .55 + math.sin(x * .027) * 2.5)
        shade = line * 13 + (grain - .5) * 10
        color = (194 + shade, 169 + shade, 131 + shade)
        height += line * .07
        roughness = .68 + grain * .2
    elif kind == "plaster":
        shade = (grain - .5) * 5 + (coarse - .5) * 12
        color = (239 + shade, 236 + shade, 225 + shade)
        height += (coarse - .5) * .015
        roughness = .78
    elif kind == "velvet":
        nap = math.sin(x * 1.15) * math.sin(y * 1.15)
        shade = (grain - .5) * 4 + nap * 2
        color = (227 + shade, 224 + shade, 218 + shade)
        height += nap * .006
        roughness = .94
    elif kind == "tile":
        grout = x % 128 < 3 or y % 128 < 3
        stain = max(0, .42 - coarse) * 34
        shade = (grain - .5) * 3 - stain
        color = (127, 133, 129) if grout else (215 + shade, 222 + shade, 207 + shade)
        height += -.16 if grout else .025
        roughness = .86 if grout else .38 + coarse * .12
    elif kind == "concrete":
        shade = (grain - .5) * 8 + (coarse - .5) * 22
        crack = coarse < .22 and noise(x // 6, y // 6, 47) > .985
        color = (86, 88, 83) if crack else (173 + shade, 177 + shade, 170 + shade)
        height += -.12 if crack else (coarse - .5) * .08
        roughness = .91
    elif kind == "metal":
        wear = max(0, (.24 - coarse) / .24)
        streak = math.sin(x * .35) * 1.5 + (grain - .5) * 3
        color = (229 + streak - wear * 18, 233 + streak - wear * 25, 229 + streak - wear * 28)
        height = math.sin(x * .35) * .002
        roughness = .48 + coarse * .12
    elif kind == "mask":
        shade = (grain - .5) * 18 + (coarse - .5) * 14
        color = (225 + shade, 211 + shade, 178 + shade)
        height += (coarse - .5) * .03
        roughness = .62
    else:
        ripple = math.sin(x * .08 + y * .12) + math.sin(x * .035 - y * .17)
        color = (150 + ripple * 10, 188 + ripple * 9, 193 + ripple * 8)
        height += ripple * .15
        roughness = .2
    return tuple(max(0, min(255, round(v))) for v in color), height, max(0, min(255, round(roughness * 255)))

def png(path, pixels):
    rows = bytearray()
    for y in range(SIZE):
        rows.append(0)
        for x in range(SIZE):
            rows.extend(pixels[y * SIZE + x])
    def chunk(kind, content):
        return struct.pack(">I", len(content)) + kind + content + struct.pack(">I", zlib.crc32(kind + content) & 0xffffffff)
    header = struct.pack(">IIBBBBB", SIZE, SIZE, 8, 2, 0, 0, 0)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))

asset_tools = unreal.AssetToolsHelpers.get_asset_tools()
for folder in ("/Game/Materials", "/Game/Textures", "/Game/Maps"):
    unreal.EditorAssetLibrary.make_directory(folder)
source = Path(unreal.Paths.project_saved_dir()) / "ProceduralAssets"
source.mkdir(parents=True, exist_ok=True)

def import_texture(path, name, normal=False, linear=False):
    task = unreal.AssetImportTask()
    task.filename = str(path)
    task.destination_path = "/Game/Textures"
    task.destination_name = name
    task.automated = True
    task.replace_existing = True
    task.save = True
    asset_tools.import_asset_tasks([task])
    result = unreal.load_asset("/Game/Textures/" + name)
    if not result:
        raise RuntimeError("Texture import failed: " + name)
    if linear or normal:
        result.set_editor_property("srgb", False)
    if normal:
        result.set_editor_property("compression_settings", unreal.TextureCompressionSettings.TC_NORMALMAP)
    if not unreal.EditorAssetLibrary.save_loaded_asset(result):
        raise RuntimeError("Texture save failed: " + name)
    return result

textures = {}
for kind in KINDS:
    samples = [surface(kind, x, y) for y in range(SIZE) for x in range(SIZE)]
    color = [item[0] for item in samples]
    roughness = [(item[2],) * 3 for item in samples]
    heights = [item[1] for item in samples]
    normals = []
    for y in range(SIZE):
        for x in range(SIZE):
            dx = (heights[y * SIZE + (x + 1) % SIZE] - heights[y * SIZE + (x - 1) % SIZE]) * .9
            dy = (heights[((y + 1) % SIZE) * SIZE + x] - heights[((y - 1) % SIZE) * SIZE + x]) * .9
            length = math.sqrt(dx * dx + dy * dy + 1)
            normals.append(tuple(round((value / length * .5 + .5) * 255) for value in (-dx, -dy, 1)))
    paths = [source / (kind + suffix + ".png") for suffix in ("", "-normal", "-roughness")]
    for path, pixels in zip(paths, (color, normals, roughness)):
        png(path, pixels)
    prefix = "T_Cutaway" + kind.title()
    textures[kind] = [import_texture(paths[0], prefix), import_texture(paths[1], prefix + "Normal", normal=True), import_texture(paths[2], prefix + "Roughness", linear=True)]

def material(name, maps):
    path = "/Game/Materials/" + name
    existing = unreal.load_asset(path)
    if existing and not unreal.EditorAssetLibrary.delete_asset(path):
        raise RuntimeError("Could not replace owned procedural material: " + path)
    result = asset_tools.create_asset(name, "/Game/Materials", unreal.Material, unreal.MaterialFactoryNew())
    if not result:
        raise RuntimeError("Material creation failed: " + name)
    result.set_editor_property("used_with_instanced_static_meshes", True)
    edit = unreal.MaterialEditingLibrary
    def expression(cls, x, y):
        return edit.create_material_expression(result, cls, x, y)
    tint = expression(unreal.MaterialExpressionVectorParameter, -700, 0)
    tint.set_editor_property("parameter_name", "Tint")
    tint.set_editor_property("default_value", unreal.LinearColor(1, 1, 1, 1))
    albedo = expression(unreal.MaterialExpressionTextureSample, -700, -220)
    albedo.set_editor_property("texture", maps[0])
    coordinates = expression(unreal.MaterialExpressionTextureCoordinate, -1200, -220)
    tile_u = expression(unreal.MaterialExpressionScalarParameter, -1600, -420)
    tile_u.set_editor_property("parameter_name", "TileU")
    tile_u.set_editor_property("default_value", 1)
    tile_v = expression(unreal.MaterialExpressionScalarParameter, -1600, -620)
    tile_v.set_editor_property("parameter_name", "TileV")
    tile_v.set_editor_property("default_value", 1)
    repeats = expression(unreal.MaterialExpressionAppendVector, -1400, -420)
    edit.connect_material_expressions(tile_u, "", repeats, "A")
    edit.connect_material_expressions(tile_v, "", repeats, "B")
    uv = expression(unreal.MaterialExpressionMultiply, -1000, -220)
    edit.connect_material_expressions(coordinates, "", uv, "A")
    edit.connect_material_expressions(repeats, "", uv, "B")
    edit.connect_material_expressions(uv, "", albedo, "Coordinates")
    multiply = expression(unreal.MaterialExpressionMultiply, -350, -100)
    edit.connect_material_expressions(tint, "", multiply, "A")
    edit.connect_material_expressions(albedo, "RGB", multiply, "B")
    edit.connect_material_property(multiply, "", unreal.MaterialProperty.MP_BASE_COLOR)
    normal = expression(unreal.MaterialExpressionTextureSample, -700, 250)
    normal.set_editor_property("texture", maps[1])
    normal.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_NORMAL)
    edit.connect_material_expressions(uv, "", normal, "Coordinates")
    edit.connect_material_property(normal, "RGB", unreal.MaterialProperty.MP_NORMAL)
    rough_map = expression(unreal.MaterialExpressionTextureSample, -700, 500)
    rough_map.set_editor_property("texture", maps[2])
    rough_map.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_LINEAR_COLOR)
    edit.connect_material_expressions(uv, "", rough_map, "Coordinates")
    rough = expression(unreal.MaterialExpressionScalarParameter, -700, 730)
    rough.set_editor_property("parameter_name", "Roughness")
    rough.set_editor_property("default_value", 1)
    rough_mix = expression(unreal.MaterialExpressionMultiply, -350, 560)
    edit.connect_material_expressions(rough_map, "R", rough_mix, "A")
    edit.connect_material_expressions(rough, "", rough_mix, "B")
    edit.connect_material_property(rough_mix, "", unreal.MaterialProperty.MP_ROUGHNESS)
    metal = expression(unreal.MaterialExpressionScalarParameter, -350, 800)
    metal.set_editor_property("parameter_name", "Metalness")
    metal.set_editor_property("default_value", 0)
    edit.connect_material_property(metal, "", unreal.MaterialProperty.MP_METALLIC)
    glow = expression(unreal.MaterialExpressionVectorParameter, -350, 1000)
    glow.set_editor_property("parameter_name", "Glow")
    glow.set_editor_property("default_value", unreal.LinearColor(0, 0, 0, 1))
    edit.connect_material_property(glow, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    edit.recompile_material(result)
    if not unreal.EditorAssetLibrary.save_loaded_asset(result):
        raise RuntimeError("Material save failed: " + name)
    return result

for kind, maps in textures.items():
    material("M_Cutaway" + kind.title(), maps)
material("M_Cutaway", textures["plaster"])
map_path = "/Game/Maps/Cutaway"
if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
    if not unreal.EditorLevelLibrary.new_level(map_path):
        raise RuntimeError("Could not create the Cutaway map.")
else:
    unreal.EditorLevelLibrary.load_level(map_path)
if not unreal.EditorLoadingAndSavingUtils.save_dirty_packages(True, True):
    raise RuntimeError("Unreal did not save all generated assets.")
required_assets = ["/Game/Materials/M_Cutaway", map_path]
for kind in KINDS:
    required_assets.append("/Game/Materials/M_Cutaway" + kind.title())
    for suffix in ("", "Normal", "Roughness"):
        required_assets.append("/Game/Textures/T_Cutaway" + kind.title() + suffix)
for asset in required_assets:
    if not unreal.EditorAssetLibrary.does_asset_exist(asset):
        raise RuntimeError("Required asset was not saved: " + asset)
(Path(unreal.Paths.project_saved_dir()) / "CutawayPrepared.json").write_text(
    json.dumps({"schema": "cutaway-unreal-assets-v3", "prepared": True, "map": map_path, "textureResolution": SIZE, "instancedMeshMaterials": True, "bootstrapSha256": hashlib.sha256((Path(unreal.Paths.project_dir()) / "Tools/bootstrap.py").read_bytes()).hexdigest(), "originalMaterialKinds": list(KINDS), "mapsPerMaterial": ["albedo", "normal", "roughness"], "verifiedAssetPaths": required_assets}), encoding="utf-8"
)
unreal.log("Cutaway original albedo, normal, and roughness materials and runtime map are prepared.")
