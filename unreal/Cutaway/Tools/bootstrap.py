"""Run inside Unreal Editor after compiling the CutawayEditor target."""
import math
import json
import random
import struct
import zlib
from pathlib import Path
import unreal

def png(path, width=256, height=64):
    rng = random.Random(81)
    rows = bytearray()
    for y in range(height):
        rows.append(0)
        for x in range(width):
            grain = math.sin(y * .83 + math.sin(x * .023) * 2) * 7 + rng.randrange(-7, 8)
            rows.extend(max(0, min(255, round(v + grain))) for v in (199, 182, 150))
    def chunk(kind, content):
        return struct.pack(">I", len(content)) + kind + content + struct.pack(">I", zlib.crc32(kind + content) & 0xffffffff)
    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(rows, 9)) + chunk(b"IEND", b""))

tools = unreal.AssetToolsHelpers.get_asset_tools()
for folder in ["/Game/Materials", "/Game/Textures", "/Game/Maps"]:
    unreal.EditorAssetLibrary.make_directory(folder)
source = Path(unreal.Paths.project_saved_dir()) / "ProceduralAssets"
source.mkdir(parents=True, exist_ok=True)
texture_file = source / "wood.png"
png(texture_file)
task = unreal.AssetImportTask()
task.filename = str(texture_file)
task.destination_path = "/Game/Textures"
task.destination_name = "T_CutawayWood"
task.automated = True
task.replace_existing = True
task.save = True
tools.import_asset_tasks([task])
wood = unreal.load_asset("/Game/Textures/T_CutawayWood")
if not wood:
    raise RuntimeError("The procedural wood texture did not import.")

def material(name, textured=False):
    path = "/Game/Materials/" + name
    result = unreal.load_asset(path)
    if result:
        return result
    result = tools.create_asset(name, "/Game/Materials", unreal.Material, unreal.MaterialFactoryNew())
    if not result:
        raise RuntimeError("Could not create " + path)
    edit = unreal.MaterialEditingLibrary
    tint = edit.create_material_expression(result, unreal.MaterialExpressionVectorParameter, -600, 0)
    tint.parameter_name = "Tint"
    tint.default_value = unreal.LinearColor(.65, .55, .4, 1)
    base = tint
    if textured:
        texture = edit.create_material_expression(result, unreal.MaterialExpressionTextureSample, -800, -220)
        texture.texture = wood
        multiply = edit.create_material_expression(result, unreal.MaterialExpressionMultiply, -300, -100)
        edit.connect_material_expressions(tint, "", multiply, "A")
        edit.connect_material_expressions(texture, "RGB", multiply, "B")
        base = multiply
    edit.connect_material_property(base, "", unreal.MaterialProperty.MP_BASE_COLOR)
    rough = edit.create_material_expression(result, unreal.MaterialExpressionScalarParameter, -300, 180)
    rough.parameter_name = "Roughness"
    rough.default_value = .8
    edit.connect_material_property(rough, "", unreal.MaterialProperty.MP_ROUGHNESS)
    glow = edit.create_material_expression(result, unreal.MaterialExpressionVectorParameter, -300, 360)
    glow.parameter_name = "Glow"
    glow.default_value = unreal.LinearColor(0, 0, 0, 1)
    edit.connect_material_property(glow, "", unreal.MaterialProperty.MP_EMISSIVE_COLOR)
    edit.recompile_material(result)
    unreal.EditorAssetLibrary.save_loaded_asset(result)
    return result

material("M_Cutaway")
material("M_CutawayWood", True)
map_path = "/Game/Maps/Cutaway"
if not unreal.EditorAssetLibrary.does_asset_exist(map_path):
    if not unreal.EditorLevelLibrary.new_level(map_path):
        raise RuntimeError("Could not create the Cutaway map.")
else:
    unreal.EditorLevelLibrary.load_level(map_path)
unreal.EditorLoadingAndSavingUtils.save_dirty_packages(True, True)
for asset in ["/Game/Materials/M_Cutaway", "/Game/Materials/M_CutawayWood", map_path]:
    if not unreal.EditorAssetLibrary.does_asset_exist(asset):
        raise RuntimeError("Required asset was not saved: " + asset)
(Path(unreal.Paths.project_saved_dir()) / "CutawayPrepared.json").write_text(
    json.dumps({"schema": "cutaway-unreal-assets-v1", "prepared": True, "map": map_path}),
    encoding="utf-8"
)
unreal.log("Cutaway materials, wood texture, and empty runtime map are prepared.")
