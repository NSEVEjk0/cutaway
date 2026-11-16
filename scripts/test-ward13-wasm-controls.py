"""Verify simultaneous real touch input in the packaged Shipping game."""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import subprocess
import time

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--wasm-stage', type=Path, required=True)
parser.add_argument('--engine', type=Path, default=Path('/opt/cutaway-engine/UE_5.9'))
parser.add_argument('--tier', choices=['forward', 'deferred'], default='forward')
parser.add_argument('--port', type=int, default=38919)
args = parser.parse_args()
root = Path(__file__).resolve().parent.parent
out = root / 'reports/ward13-wasm' / (args.tier + '-controls')
out.mkdir(parents=True, exist_ok=True)
editor = json.loads((root / 'reports/ward13-unreal-editor-verification.json').read_text())
fingerprints = dict(editor['fingerprints'])
fingerprints['scripts/test-ward13-wasm-controls.py'] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
fingerprints['unreal/Cutaway/Build/Wasm/Template/index.html'] = hashlib.sha256(
    (root / 'unreal/Cutaway/Build/Wasm/Template/index.html').read_bytes()).hexdigest()
checks, console, points, audio_contexts = [], [], {}, {}
ran_tier = None
page = browser = server = playwright = None

def sha(path):
    digest = hashlib.sha256()
    with path.open('rb') as source:
        for block in iter(lambda: source.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()

stage_fingerprints = {p.relative_to(args.wasm_stage).as_posix(): sha(p)
                      for p in args.wasm_stage.rglob('*') if p.is_file()}

def observe():
    state = page.evaluate('window.CutawayWard13QA.state()')
    assert state['pawnClass'] == 'Ward13Pawn' and state['standaloneGame']
    assert state['manifestSha256'] == editor['manifestSha256']
    stamp = datetime.fromisoformat(state['observedAt'].replace('Z', '+00:00')).timestamp()
    assert time.time() - stamp < 5, 'Engine observation stopped updating'
    return state

def wait(predicate, seconds=20):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        state = observe()
        if predicate(state):
            return state
        page.wait_for_timeout(15)
    raise AssertionError('Engine wait timed out: ' + json.dumps(observe()))

def passed(name, **detail):
    checks.append({'name': name, 'passed': True, **detail})
    print('PASS', name, json.dumps(detail), flush=True)

def css_point(x, y):
    state = observe()
    rect = page.locator('#canvas').bounding_box()
    assert rect and rect['width'] > 0 and rect['height'] > 0
    return rect['x'] + x * rect['width'] / state['width'], rect['y'] + y * rect['height'] / state['height']

def point(identifier, x, y):
    x, y = css_point(x, y)
    return {'id': identifier, 'x': x, 'y': y, 'radiusX': 6, 'radiusY': 6, 'force': 1}

def event(kind, lifted=None):
    cdp.send('Input.dispatchTouchEvent', {'type': kind,
        'touchPoints': list(points.values()) if lifted is None else lifted})

def tap(action):
    state = observe()
    button = next((item for item in state['controls']
                   if item['action'] == action and item['enabled']), None)
    assert button, 'Missing usable touch control ' + action
    x, y = css_point(button['x'] + button['w'] / 2, button['y'] + button['h'] / 2)
    assert page.evaluate('([x, y]) => document.elementFromPoint(x, y) === document.getElementById("canvas")',
                         [x, y]), 'A page layer blocks the real touch control ' + action
    points[12] = point(12, button['x'] + button['w'] / 2, button['y'] + button['h'] / 2)
    event('touchStart')
    page.wait_for_timeout(90)
    lifted = points.pop(12)
    event('touchEnd', [lifted])
    completed = time.time()
    # The copied observation can still describe the view before the release.
    # Require a fresh engine tick and its following view before measuring the
    # action; a fixed delay alone raced the first saved-menu update.
    delivered = wait(lambda s: s['frame'] > state['frame']
        and datetime.fromisoformat(s['observedAt'].replace('Z', '+00:00')).timestamp() >= completed, 2)
    wait(lambda s: s['frame'] > delivered['frame'], .5)

def movement(x, y):
    state = observe()
    scale = max(.7, min(1.5, min(state['width'], state['height']) / 720))
    ox, oy = 82 * scale, state['height'] - 82 * scale
    if 11 not in points:
        points[11] = point(11, ox, oy)
        event('touchStart')
    points[11] = point(11, ox + x * 54 * scale, oy - y * 54 * scale)
    event('touchMove')

def look(dx):
    state = observe()
    x, y = state['width'] * .63, state['height'] * .35
    points[13] = point(13, x, y)
    event('touchStart')
    for step in range(1, 9):
        points[13] = point(13, x + dx * step / 8, y)
        event('touchMove')
        page.wait_for_timeout(20)
    lifted = points.pop(13)
    event('touchEnd', [lifted])
    page.wait_for_timeout(60)

def controls_fit(actions):
    state = observe()
    for action in actions:
        button = next((item for item in state['controls'] if item['action'] == action), None)
        assert button, 'Missing required touch control: ' + action
        assert button['enabled']
        assert 0 <= button['x'] and 0 <= button['y']
        assert button['x'] + button['w'] <= state['width'] + .1
        assert button['y'] + button['h'] <= state['height'] + .1
        assert button['w'] >= 44 and button['h'] >= 44

try:
    for name, digest in fingerprints.items():
        assert sha(root / name) == digest, 'Stale source: ' + name
    log = (out / 'server.log').open('w')
    server = subprocess.Popen(['python3', str(args.engine / 'Engine/Platforms/Wasm/Build/Tools/web/serve.py'),
                              '--root', str(args.wasm_stage), '--port', str(args.port)],
                             stdin=subprocess.DEVNULL, stdout=log, stderr=log)
    time.sleep(.5)
    playwright = sync_playwright().start()
    browser = playwright.chromium.launch(executable_path='/usr/bin/google-chrome', headless=False,
        args=['--enable-unsafe-webgpu', '--enable-features=Vulkan,SharedArrayBuffer', '--use-angle=vulkan',
              '--disable-dev-shm-usage', '--disable-background-timer-throttling',
              '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
              '--start-fullscreen'])
    context = browser.new_context(viewport={'width': 844, 'height': 390}, device_scale_factor=1,
                                  has_touch=True, is_mobile=True)
    page = context.new_page()
    page.on('console', lambda message: console.append(message.text))
    page.on('pageerror', lambda error: console.append('PAGEERROR ' + str(error)))
    cdp = context.new_cdp_session(page)
    cdp.on('WebAudio.contextCreated', lambda event: audio_contexts.update(
        {event['context']['contextId']: event['context']['contextState']}))
    cdp.on('WebAudio.contextChanged', lambda event: audio_contexts.update(
        {event['context']['contextId']: event['context']['contextState']}))
    cdp.send('WebAudio.enable')
    page.goto('http://127.0.0.1:' + str(args.port) + '/?tier=' + args.tier + '&qa=1',
              wait_until='domcontentloaded')
    page.wait_for_function('window.CutawayWard13QA && document.body.dataset.ready === "1"', timeout=180000)
    page.wait_for_function('document.body.dataset.cover === "click"', timeout=45000)
    points[12] = point(12, 422, 195)
    event('touchStart'); page.wait_for_timeout(90)
    lifted = points.pop(12); event('touchEnd', [lifted])
    page.wait_for_function('''document.body.dataset.cover === "lifted" &&
        document.elementFromPoint(innerWidth / 2, innerHeight / 2) === document.getElementById("canvas")''', timeout=15000)
    deadline = time.monotonic() + 45
    while time.monotonic() < deadline and not any('UE_RUN SETTLED' in line for line in console):
        page.wait_for_timeout(100)
    assert any('UE_RUN SETTLED' in line for line in console)
    wait(lambda s: s['mode'] == 'menu')
    initial = observe()
    page.wait_for_timeout(200)
    assert observe()['time'] == initial['time'], 'The title screen advanced gameplay before Enter'
    shader = observe()['shaderPlatform'].upper()
    tier = 'deferred' if 'DEFERRED' in shader else 'forward' if 'WEBGPU' in shader else None
    assert tier == args.tier
    ran_tier = tier
    tap('Story')
    wait(lambda s: s['difficulty'] == 'story' and any(
        item['action'] == 'New' and item['enabled'] for item in s['controls']), 2)
    controls_fit(['Enter', 'Help', 'Survival', 'Story', 'New', 'Mute'])
    page.screenshot(path=str(out / 'landscape-saved-menu.png'))
    tap('New')
    wait(lambda s: s['mode'] == 'play' and s['touchControls'])
    passed('landscape saved-game menu keeps every button reachable and New starts through a real tap')
    controls_fit(['Run', 'Jump', 'Crouch', 'Light', 'Pause', 'Journal', 'Hint'])
    passed('Shipping game starts with reachable native touch controls', ranTier=tier, shaderPlatform=shader)
    deadline = time.monotonic() + 10
    while time.monotonic() < deadline and 'running' not in audio_contexts.values():
        page.wait_for_timeout(50)
    assert 'running' in audio_contexts.values(), 'The game audio did not unlock after a genuine tap'
    passed('a genuine start tap unlocks game audio under the normal autoplay policy')

    movement(1, 0)
    a = wait(lambda s: s['input']['touchX'] > .9)
    b = wait(lambda s: s['time'] >= a['time'] + .3)
    walk_speed = (b['x'] - a['x']) / (b['time'] - a['time'])
    assert 2.4 < walk_speed < 2.7
    tap('Run')
    a = wait(lambda s: s['sprinting'] and s['input']['touchX'] > .9)
    b = wait(lambda s: s['time'] >= a['time'] + .3)
    run_speed = (b['x'] - a['x']) / (b['time'] - a['time'])
    assert 4.4 < run_speed < 4.9 and b['stamina'] < a['stamina']
    passed('second-finger Run increases real speed and drains stamina with movement held',
           walkSpeed=walk_speed, runSpeed=run_speed)

    movement(0, 1)
    jumps = observe()['jumps']
    tap('Jump')
    wait(lambda s: not s['grounded'])
    assert observe()['jumps'] == jumps + 1 and observe()['input']['touchY'] > .9
    flashlight = observe()['flashlight']
    tap('Light')
    assert observe()['flashlight'] != flashlight and observe()['input']['touchY'] > .9
    wait(lambda s: s['grounded'])
    # The sprint and jump can reach the north wall before the crouch check.
    # Drag the original held finger back onto open floor; blocked movement
    # correctly cannot demonstrate sprint speed or stamina consumption.
    held_finger = observe()['input']['movementFinger']
    movement(0, -1)
    wait(lambda s: s['input']['touchY'] < -.9
         and s['input']['movementFinger'] == held_finger)
    tap('Run'); tap('Crouch')
    a = wait(lambda s: s['crouched'] and s['input']['touchY'] < -.9
             and s['input']['movementFinger'] == held_finger)
    b = wait(lambda s: s['time'] >= a['time'] + .2)
    assert b['z'] > a['z'] + .12, 'Crouching must preserve real movement on open floor'
    tap('Run')
    a = wait(lambda s: s['sprinting'] and not s['crouched']
             and s['input']['touchY'] < -.9
             and s['input']['movementFinger'] == held_finger)
    b = wait(lambda s: s['time'] >= a['time'] + .2)
    assert b['z'] > a['z'] + .5 and b['stamina'] < a['stamina'], 'Sprint from crouch must move and consume stamina'
    tap('Run')
    passed('jump, flashlight, crouch and sprint from crouch work while the movement finger stays held')

    # Steer the same held finger back toward the room's center for the look
    # check; the preceding action sequence can reach either end wall.
    # Actual displacement is required; pushing into collision cannot prove it.
    look_move_y = 1 if observe()['z'] > 14.25 else -1
    movement(0, look_move_y)
    before = wait(lambda s: s['input']['touchY'] * look_move_y > .9)
    held_finger = before['input']['movementFinger']
    look(-60)
    look_completed = time.time()
    after = wait(lambda s: s['frame'] > before['frame'] and
        datetime.fromisoformat(s['observedAt'].replace('Z', '+00:00')).timestamp() >= look_completed, .5)
    assert abs(math.atan2(math.sin(after['yaw'] - before['yaw']), math.cos(after['yaw'] - before['yaw']))) > .18
    assert after['input']['touchY'] * look_move_y > .9 and after['input']['movementFinger'] == held_finger
    displacement = (before['z'] - after['z']) * look_move_y
    assert displacement > .15, 'Camera gesture must preserve real movement on open floor'
    passed('a third finger changes the camera while the original movement continues',
           movementFinger=held_finger, forwardDisplacement=displacement,
           beforePosition=[before['x'], before['z']], afterPosition=[after['x'], after['z']])
    look(after['yaw'] / .004)
    event('touchCancel', []); points.clear()
    wait(lambda s: s['input']['movementFinger'] < 0 and s['input']['lookFinger'] < 0
         and abs(s['input']['touchX']) + abs(s['input']['touchY']) < .001)
    a = observe(); page.wait_for_timeout(250); b = observe()
    assert math.hypot(a['x'] - b['x'], a['z'] - b['z']) < .01
    passed('cancelled touch clears both fingers and stops actual drift')

    movement(0, 1); tap('Run')
    started = observe()['time']
    a = wait(lambda s: s['time'] > started + 6 and s['stamina'] >= 99.99 and not s['sprinting'], 25)
    page.wait_for_timeout(350); b = observe()
    assert math.hypot(a['x'] - b['x'], a['z'] - b['z']) < .025
    assert b['noise'] < .01 and b['input']['sprint']
    passed('holding Run against the real recovery wall restores all stamina without running noise')

    tap('Pause')
    a = wait(lambda s: s['mode'] == 'pause')
    page.wait_for_timeout(250)
    assert observe()['time'] == a['time']
    tap('Enter')
    wait(lambda s: s['mode'] == 'play')
    event('touchEnd', []); points.clear()
    a = observe()
    assert a['input']['movementFinger'] < 0 and not a['input']['sprint']
    page.wait_for_timeout(250); b = observe()
    assert math.hypot(a['x'] - b['x'], a['z'] - b['z']) < .01
    passed('second-finger pause freezes danger and continuation clears movement and sprint')
    page.screenshot(path=str(out / 'landscape.png'))

    page.set_viewport_size({'width': 390, 'height': 844})
    wait(lambda s: s['width'] == 390 and s['height'] == 844)
    page.wait_for_function('getComputedStyle(document.getElementById("rotate")).display === "none"',
                           timeout=3000)
    controls_fit(['Run', 'Jump', 'Crouch', 'Light', 'Pause', 'Journal', 'Hint'])
    page.screenshot(path=str(out / 'portrait.png'))
    tap('Hint'); assert observe()['message']
    tap('Journal'); wait(lambda s: s['mode'] == 'journal')
    tap('Close'); wait(lambda s: s['mode'] == 'play')
    passed('portrait resize retains reachable actions, working hints and journal')
    tap('Pause'); wait(lambda s: s['mode'] == 'pause'); tap('Title')
    wait(lambda s: s['mode'] == 'menu')
    controls_fit(['Enter', 'Help', 'Survival', 'Story', 'New', 'Mute'])
    page.screenshot(path=str(out / 'portrait-saved-menu.png'))
    page.set_viewport_size({'width': 568, 'height': 320})
    wait(lambda s: s['width'] == 568 and s['height'] == 320)
    controls_fit(['Enter', 'Help', 'Survival', 'Story', 'New', 'Mute'])
    page.screenshot(path=str(out / 'small-landscape-saved-menu.png'))
    tap('New'); wait(lambda s: s['mode'] == 'play' and s['time'] < 1)
    passed('portrait and short landscape saved menus keep all actions on screen and restart works')
    for name, digest in fingerprints.items():
        assert sha(root / name) == digest, 'Source changed during verification: ' + name
    for name, digest in stage_fingerprints.items():
        assert sha(args.wasm_stage / name) == digest, 'Packaged file changed during verification: ' + name
    errors = [line for line in console if 'UE_RUN ERROR' in line or line.startswith('PAGEERROR')]
    assert not errors, 'Browser/engine errors: ' + json.dumps(errors)
    browser.close(); browser = None
except Exception as error:
    checks.append({'name': 'actual packaged touch controls', 'passed': False, 'error': str(error)})
    print('FAIL', error, flush=True)
    try:
        page.screenshot(path=str(out / 'failure.png'))
        (out / 'failure-state.json').write_text(json.dumps(observe(), indent=2) + '\n')
    except Exception:
        pass
    raise
finally:
    report = {'schema': 'cutaway-ward13-wasm-touch-proof-v1',
              'passed': bool(checks) and all(c['passed'] for c in checks), 'configuration': 'Shipping',
              'manifestSha256': editor['manifestSha256'], 'fingerprints': fingerprints,
              'stageFingerprints': stage_fingerprints, 'requestedTier': args.tier,
              'ranTier': ran_tier, 'bootVerified': any('UE_RUN READY' in line for line in console),
              'errors': [line for line in console if 'UE_RUN ERROR' in line or line.startswith('PAGEERROR')],
              'touchEmulated': True, 'actualEngineInput': True, 'observerReadOnly': True, 'count': len(checks), 'checks': checks,
              'createdUTC': datetime.now(timezone.utc).isoformat(),
              'scope': 'Actual packaged WebGPU engine and genuine simultaneous CDP touch events, using Chromium on the RTX 4060 with BC textures. Physical Android Brave and ASTC rendering are unverified.'}
    (out / 'touch-controls.json').write_text(json.dumps(report, indent=2) + '\n')
    (out / 'console.log').write_text('\n'.join(console) + '\n')
    if browser:
        browser.close()
    if playwright:
        playwright.stop()
    if server:
        server.terminate(); server.wait(timeout=10); log.close()
