"""Exercise Unreal through X11 or a Shipping WebGPU stage and copied QA observations."""
import argparse, array, hashlib, json, math, os, subprocess, time, wave
from datetime import datetime, timezone
from pathlib import Path

parser = argparse.ArgumentParser()
target = parser.add_mutually_exclusive_group(required=True)
target.add_argument('--window')
target.add_argument('--wasm-stage', type=Path)
parser.add_argument('--engine', type=Path, default=Path('/opt/cutaway-engine/UE_5.9'))
parser.add_argument('--tier', choices=['forward', 'deferred'], default='deferred')
parser.add_argument('--touch', action='store_true')
parser.add_argument('--port', type=int, default=38915)
args = parser.parse_args()
ROOT = Path(__file__).resolve().parent.parent
PROJECT = ROOT / 'unreal/Cutaway'
OBSERVATION = PROJECT / 'Saved/Ward13QA/state.json'
REPORT = ROOT / 'reports/ward13-unreal-verification.json'
CAPTURES = ROOT / 'reports/ward13-unreal'
CAPTURES.mkdir(parents=True, exist_ok=True)
ENV = dict(os.environ, DISPLAY=':0', XAUTHORITY='/home/user/.Xauthority', XDG_RUNTIME_DIR='/run/user/1000')
checks, trace, mouse_scale, running = [], [], math.pi / 1000, False
started = time.time()
editor = json.loads((ROOT / 'reports/ward13-unreal-editor-verification.json').read_text())
fingerprints = dict(editor['fingerprints'])
fingerprints['scripts/test-ward13-unreal.py'] = hashlib.sha256(Path(__file__).read_bytes()).hexdigest()
page = browser = server = playwright = None
touch_points = {}
pointer = [0, 0]
expected_width, expected_height = (844, 390) if args.touch else (1920, 1080)
stage_fingerprints = {}
boot_console = []
renderer_tier = None


def start_wasm_page():
    page.wait_for_function('window.CutawayWard13QA && document.body.dataset.ready === "1"', timeout=180000)
    # Engine READY can precede the pipeline hold. A gesture during that hold
    # hits the loading art and does not dismiss it. Wait for the page's actual
    # start prompt before using a real mouse or touch gesture.
    page.wait_for_function('document.body.dataset.cover === "click" || document.body.dataset.cover === "lifted"', timeout=45000)
    if page.evaluate('document.body.dataset.cover') == 'click':
        if args.touch:
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [
                {'id': 2, 'x': expected_width / 2, 'y': expected_height / 2,
                 'radiusX': 6, 'radiusY': 6, 'force': 1}]})
            page.wait_for_timeout(90)
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
        else:
            page.mouse.click(expected_width / 2, expected_height / 2)
    page.wait_for_function('''document.body.dataset.cover === "lifted" &&
        document.elementFromPoint(innerWidth / 2, innerHeight / 2) === document.getElementById("canvas")''', timeout=15000)
    # Possessing the pawn must not act like choosing Restart Chapter. Wait at
    # the real title screen, then use its Enter/Continue control with real input.
    page.wait_for_function('''() => {
        const state = window.CutawayWard13QA.state();
        return state.mode === "menu" && state.controls.some(c => c.action === "Enter" && c.enabled);
    }''', timeout=15000)
    title = page.evaluate('window.CutawayWard13QA.state()')
    page.wait_for_timeout(200)
    assert page.evaluate('window.CutawayWard13QA.state().time') == title['time'], 'The title screen advanced gameplay'
    button = next(c for c in title['controls'] if c['action'] == 'Enter' and c['enabled'])
    rect = page.locator('#canvas').bounding_box()
    assert rect and rect['width'] > 0 and rect['height'] > 0
    x = rect['x'] + (button['x'] + button['w'] / 2) * rect['width'] / title['width']
    y = rect['y'] + (button['y'] + button['h'] / 2) * rect['height'] / title['height']
    if args.touch:
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [
            {'id': 2, 'x': x, 'y': y, 'radiusX': 6, 'radiusY': 6, 'force': 1}]})
        page.wait_for_timeout(90)
        cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
    else:
        page.mouse.click(x, y)
    page.wait_for_function('window.CutawayWard13QA.state().mode === "play"', timeout=15000)

if args.wasm_stage:
    from playwright.sync_api import sync_playwright
    case = args.tier + ('-touch' if args.touch else '-desktop')
    CAPTURES = ROOT / 'reports/ward13-wasm' / case
    CAPTURES.mkdir(parents=True, exist_ok=True)
    REPORT = CAPTURES / 'gameplay.json'
    stage_fingerprints = {p.relative_to(args.wasm_stage).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
                          for p in args.wasm_stage.rglob('*') if p.is_file()}
    server_log = (CAPTURES / 'server.log').open('w')
    server = subprocess.Popen(['python3', str(args.engine / 'Engine/Platforms/Wasm/Build/Tools/web/serve.py'),
                               '--root', str(args.wasm_stage), '--port', str(args.port)],
                              stdin=subprocess.DEVNULL, stdout=server_log, stderr=server_log)
    time.sleep(.5)
    playwright = sync_playwright().start()
    browser = playwright.chromium.launch(executable_path='/usr/bin/google-chrome', headless=False,
        args=['--enable-unsafe-webgpu', '--enable-features=Vulkan,SharedArrayBuffer', '--use-angle=vulkan',
              '--disable-dev-shm-usage', '--disable-background-timer-throttling',
              '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
              '--start-fullscreen', '--autoplay-policy=no-user-gesture-required'])
    context = browser.new_context(viewport={'width': expected_width, 'height': expected_height},
                                  device_scale_factor=1, has_touch=args.touch, is_mobile=args.touch)
    page = context.new_page()
    page.on('console', lambda message: boot_console.append(message.text))
    page.on('pageerror', lambda error: boot_console.append('PAGEERROR ' + str(error)))
    cdp = context.new_cdp_session(page)
    page.goto('http://127.0.0.1:' + str(args.port) + '/?tier=' + args.tier + '&qa=1', wait_until='domcontentloaded')
    start_wasm_page()
    # READY releases the page cover. The renderer can still be completing its
    # first pipeline checks, so an initial copied snapshot can precede an input.
    settle_deadline = time.monotonic() + 45
    while time.monotonic() < settle_deadline and not any('UE_RUN SETTLED' in line for line in boot_console):
        page.wait_for_timeout(100)
    assert any('UE_RUN SETTLED' in line for line in boot_console), 'Packaged renderer did not settle after startup'
    page.wait_for_timeout(250)


def touch_event(kind, points=None):
    cdp.send('Input.dispatchTouchEvent', {'type': kind,
        'touchPoints': list(touch_points.values()) if points is None else points})


def touch_tap(x, y):
    touch_points[2] = {'id': 2, 'x': x, 'y': y, 'radiusX': 6, 'radiusY': 6, 'force': 1}
    touch_event('touchStart'); page.wait_for_timeout(90)
    lifted = touch_points.pop(2)
    touch_event('touchEnd', [lifted]); page.wait_for_timeout(90)


def touch_action(action, allow_finished_release=False):
    state = observe()
    if action == 'Run' and allow_finished_release and state['mode'] == 'end':
        assert state['completed'] and not state['dead'] and not state['input']['sprint'], 'The completed rescue must clear sprint'
        return
    control = next((item for item in state['controls'] if item['action'] == action and item['enabled']), None)
    assert control, 'Missing enabled touch action ' + action
    touch_tap(control['x'] + control['w'] / 2, control['y'] + control['h'] / 2)


def touch_look(dx, dy):
    width, height = expected_width, expected_height
    dx = max(-width * .7, min(width * .7, dx))
    start_x = width * (.14 if dx > 0 else .86)
    start_y = height * .4
    touch_points[2] = {'id': 2, 'x': start_x, 'y': start_y, 'radiusX': 6, 'radiusY': 6, 'force': 1}
    touch_event('touchStart')
    for step in range(1, 9):
        touch_points[2]['x'] = start_x + dx * step / 8
        touch_points[2]['y'] = start_y + dy * step / 8
        touch_event('touchMove'); page.wait_for_timeout(20)
    lifted = touch_points.pop(2)
    touch_event('touchEnd', [lifted])


def touch_move(value, on):
    if not on:
        if 1 in touch_points:
            lifted = touch_points.pop(1)
            touch_event('touchEnd', [lifted])
        return
    scale = max(.7, min(1.5, min(expected_width, expected_height) / 720))
    x, y = 82 * scale, expected_height - 82 * scale
    dx, dy = {'w': (0, -1), 's': (0, 1), 'a': (-1, 0), 'd': (1, 0)}[value]
    touch_points[1] = {'id': 1, 'x': x + dx * 54 * scale, 'y': y + dy * 54 * scale,
                       'radiusX': 6, 'radiusY': 6, 'force': 1}
    touch_event('touchStart')


def browser_key(value):
    names = {'Return': 'Enter', 'BackSpace': 'Backspace', 'Shift_L': 'Shift', 'space': 'Space'}
    if not args.touch:
        page.keyboard.press(names.get(value, value)); return
    actions = {'e': 'Interact', 'c': 'Crouch', 'f': 'Light', 'space': 'Jump',
               'x': 'Drop', 'q': 'Throw',
               'h': 'Hint', 'j': 'Journal', '1': 'Choice1', '2': 'Choice2',
               '3': 'Choice3', 'BackSpace': 'Undo'}
    state = observe()
    if value == 'r':
        if state['mode'] == 'play':
            touch_action('Pause')
            wait(lambda s: s['mode'] == 'pause')
        touch_action('New')
    elif value == 'Return':
        touch_action('Enter' if any(c['action'] == 'Enter' and c['enabled'] for c in state['controls']) else 'Close')
    elif value == 'Escape':
        touch_action('Pause' if state['mode'] == 'play' else 'Enter' if state['mode'] in ['pause', 'capture'] else 'Close')
    else:
        touch_action(actions[value])

def observe():
    if page:
        state = page.evaluate('window.CutawayWard13QA.state()')
        assert state['pawnClass'] == 'Ward13Pawn' and state['standaloneGame']
        assert state['manifestSha256'] == editor['manifestSha256']
        stamp = datetime.fromisoformat(state['observedAt'].replace('Z', '+00:00')).timestamp()
        assert time.time() - stamp < 5, 'Packaged engine observation stopped updating'
        return state
    try:
        state = json.loads(OBSERVATION.read_text())
    except (OSError, ValueError):
        time.sleep(.02)
        state = json.loads(OBSERVATION.read_text())
    assert state['pawnClass'] == 'Ward13Pawn' and state['standaloneGame']
    assert state['manifestSha256'] == editor['manifestSha256']
    timestamp = datetime.fromisoformat(state['observedAt'].replace('Z', '+00:00')).timestamp()
    assert time.time() - timestamp < 3, 'Engine observation stopped updating'
    return state

def xdo(*command):
    before = time.monotonic()
    if page:
        kind, *values = command
        if kind == 'windowactivate': page.bring_to_front()
        elif kind == 'key': browser_key(values[-1])
        elif kind in ['keydown', 'keyup']:
            value = values[-1]
            if args.touch and value == 'Shift_L':
                if (kind == 'keydown') != observe()['input']['sprint']:
                    touch_action('Run', allow_finished_release=kind == 'keyup')
            elif args.touch: touch_move(value, kind == 'keydown')
            else:
                name = 'Shift' if value == 'Shift_L' else value
                getattr(page.keyboard, 'down' if kind == 'keydown' else 'up')(name)
        elif kind == 'mousemove_relative':
            dx, dy = map(int, values[-2:])
            if args.touch: touch_look(dx, dy)
            else:
                pointer[0] += dx; pointer[1] += dy
                page.mouse.move(*pointer)
        elif kind == 'mousemove':
            pointer[:] = map(int, values[-2:])
            if not args.touch: page.mouse.move(*pointer)
        elif kind == 'click':
            if args.touch: touch_tap(*pointer)
            else: page.mouse.click(*pointer)
        else: raise ValueError('Unsupported browser input ' + kind)
    else:
        subprocess.run(['xdotool', *command], env=ENV, check=True, stdout=subprocess.DEVNULL)
    trace.append({'seconds': time.time() - started, 'input': list(command), 'duration': time.monotonic() - before})

def key(value):
    xdo('key', '--clearmodifiers', value)
    time.sleep(.12)

def wait(predicate, seconds=12):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        state = observe()
        if predicate(state):
            return state
        time.sleep(.015)
    raise AssertionError('Engine wait timed out: ' + json.dumps(observe()))

def passed(name, **detail):
    checks.append({'name': name, 'passed': True, **detail})
    print('PASS', name, json.dumps(detail), flush=True)

def capture(name):
    if page:
        page.screenshot(path=str(CAPTURES / (name + '.png')), timeout=20000)
    else:
        subprocess.run(['import', '-window', 'root', str(CAPTURES / (name + '.png'))], env=ENV, check=True)

def click(action):
    state = observe()
    button = next((b for b in state['controls'] if b['action'] == action and b['enabled']), None)
    assert button, 'Missing usable control ' + action
    x, y = button['x'] + button['w'] / 2, button['y'] + button['h'] / 2
    if page:
        rectangle = page.locator('#canvas').bounding_box()
        assert rectangle and rectangle['width'] > 0 and rectangle['height'] > 0
        x = rectangle['x'] + x * rectangle['width'] / state['width']
        y = rectangle['y'] + y * rectangle['height'] / state['height']
    xdo('mousemove', str(round(x)), str(round(y)))
    xdo('click', '1')
    if page:
        trace[-1]['browser'] = page.evaluate('''point => {
          const canvas = document.getElementById('canvas'), r = canvas.getBoundingClientRect();
          const target = document.elementFromPoint(point[0], point[1]);
          return {pointerLocked:!!document.pointerLockElement, focus:document.hasFocus(),
                  activeElement:document.activeElement?.id, target:target?.id,
                  canvas:{x:r.x,y:r.y,width:r.width,height:r.height,
                          bufferWidth:canvas.width,bufferHeight:canvas.height}};
        }''', [x, y])
    time.sleep(.16)

def angle_error(goal, current):
    return math.atan2(math.sin(goal - current), math.cos(goal - current))

def rotate(goal):
    for _ in range(12):
        state = observe()
        assert state['mode'] == 'play' and not state['dead'], 'Camera unavailable'
        delta = angle_error(goal, state['yaw'])
        if abs(delta) < .016:
            return
        pixels = max(-700, min(700, round(-delta / mouse_scale)))
        xdo('mousemove_relative', '--', str(pixels), '0')
        time.sleep(.13)
    assert abs(angle_error(goal, observe()['yaw'])) < .08, 'Mouse did not face requested direction'

def face(x, z):
    state = observe()
    rotate(math.atan2(-(x - state['x']), -(z - state['z'])))

def travel(axis, value):
    rotate(0)
    state = observe()
    if abs(state[axis] - value) < .08:
        return
    positive = value > state[axis]
    sign = 1 if positive else -1
    move = ('d' if positive else 'a') if axis == 'x' else ('s' if positive else 'w')
    xdo('keydown', move)
    deadline = time.monotonic() + 25
    try:
        while time.monotonic() < deadline:
            state = observe()
            assert not state['dead'], 'Captured while moving to ' + axis + '=' + str(value)
            if state['completed']:
                break
            speed = 4.65 if running and not state['exhausted'] else 1.25 if state['crouched'] else 2.55
            stamp = datetime.fromisoformat(state['observedAt'].replace('Z', '+00:00')).timestamp()
            predicted = state[axis] + sign * speed * max(0, min(.12, time.time() - stamp))
            if sign * (predicted - value) >= -.015:
                break
            time.sleep(.008)
        else:
            raise AssertionError('Movement blocked: ' + json.dumps(state))
    finally:
        xdo('keyup', move)
    time.sleep(.115)
    state = observe()
    assert not state['dead'], 'Captured on arrival'
    if abs(state[axis] - value) > .20 and not state['completed']:
        # A small real key pulse corrects polling latency, never the simulation state.
        difference = value - state[axis]
        correction = ('d' if difference > 0 else 'a') if axis == 'x' else ('s' if difference > 0 else 'w')
        xdo('keydown', correction)
        time.sleep(min(.18, abs(difference) / (4.65 if running else 2.55)))
        xdo('keyup', correction)
        time.sleep(.115)

def go(x, z, order='xz'):
    for axis in order:
        travel(axis, x if axis == 'x' else z)

def use(identifier, x, z):
    face(x, z)
    wait(lambda s: s['target'] == identifier)
    key('e')

def note(identifier, x, z):
    use(identifier, x, z)
    state = wait(lambda s: s['mode'] == 'note')
    assert identifier in state['notes']
    time.sleep(.2)
    assert observe()['time'] == state['time'], 'Reading did not pause danger'
    key('Return')
    wait(lambda s: s['mode'] == 'play')

def stance(on):
    if observe()['crouched'] != on:
        key('c')

def light(on):
    if observe()['flashlight'] != on:
        key('f')

def sprint(on):
    global running
    running = on
    xdo('keydown' if on else 'keyup', 'Shift_L')


def audio_level(name):
    """Measure the game's real output monitor while gameplay is paused."""
    filename = CAPTURES / (name + '.wav')
    command = ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y',
               '-f', 'pulse', '-i', 'auto_null.monitor', '-t', '1',
               '-ar', '22050', '-ac', '1', '-c:a', 'pcm_s16le', str(filename)]
    if os.geteuid() == 0:
        command = ['runuser', '-u', 'user', '--', 'env',
                   'DISPLAY=:0', 'XAUTHORITY=/home/user/.Xauthority',
                   'XDG_RUNTIME_DIR=/run/user/1000', *command]
    subprocess.run(command, env=ENV, stdin=subprocess.DEVNULL,
                   stdout=subprocess.DEVNULL, check=True, timeout=12)
    with wave.open(str(filename), 'rb') as recording:
        samples = array.array('h', recording.readframes(recording.getnframes()))
    assert samples, 'The game audio monitor produced no samples'
    return math.sqrt(sum(value * value for value in samples) / len(samples))


def optional_features():
    """Exercise optional actions through the same actual player input."""
    if observe()['mode'] == 'play':
        key('Escape')
    click('Title'); wait(lambda s: s['mode'] == 'menu')
    click('Story'); click('New'); wait(lambda s: s['mode'] == 'play')
    key('Escape'); click('Help')
    help_state = wait(lambda s: s['mode'] == 'help')
    assert all(value in help_state['dialogText'] for value in
               ['Rescue Mara', 'One tool in hand', 'Stamina', 'Break his sight'])
    click('Close')
    wait(lambda s: s['mode'] in ['play', 'pause'])
    if observe()['mode'] == 'play':
        key('Escape')
    # The complete route creates many footsteps and interaction tones. Their
    # empty procedural queues must release their voices before any mute action
    # can hide a leak by stopping them all at once.
    wait(lambda s: s['activeEffectVoices'] == 0,3)
    mute_control = lambda s: next(c for c in s['controls'] if c['action'] == 'Mute')
    if 'off' in mute_control(observe())['label']:
        click('Mute')
    time.sleep(.4)
    audible = audio_level('sound-on')
    click('Mute'); wait(lambda s: 'off' in mute_control(s)['label'])
    time.sleep(.5)
    muted = audio_level('sound-off')
    assert audible > 2 and muted < audible * .12, ('Sound toggle did not mute actual game output: '
        + json.dumps({'audibleRMS': audible, 'mutedRMS': muted}))
    click('Title'); wait(lambda s: s['mode'] == 'menu')
    assert 'off' in mute_control(observe())['label']
    time.sleep(3.2)
    click('Mute'); wait(lambda s: 'on' in mute_control(s)['label'])
    time.sleep(.4)
    restored = audio_level('sound-after-title')
    assert restored > audible * .55 and observe()['musicPlaying'], 'Ambience did not recover after a muted title return'
    click('Mute'); wait(lambda s: s['muted'])
    click('Mute'); wait(lambda s: not s['muted'] and s['musicPlaying'])
    time.sleep(.4)
    repeated = audio_level('sound-after-repeated-toggle')
    assert repeated > audible * .55, 'Repeated mute/unmute lost actual game audio'
    click('Enter'); wait(lambda s: s['mode'] == 'play')
    key('h'); assert 'pry bar' in observe()['message'].lower()
    passed('survival instructions, useful hint and actual sound output mute and unmute',
           soundOnRMS=audible, soundOffRMS=muted,
           soundAfterTitleRMS=restored, soundAfterRepeatedToggleRMS=repeated)

    go(-3, 12.2); use('recovery-door', -3, 11)
    assert not observe()['flags']['pried'] and 'pry bar' in observe()['message'].lower()
    go(-6.3, 14.1, 'zx'); use('bar', -6.3, 13.05)
    key('x'); state = wait(lambda s: s['held'] == '' and s['items']['bar'])
    assert state['held'] == '' and state['items']['bar']
    dropped = state['items']['bar']; use('bar', dropped['x'], dropped['z'])
    state = wait(lambda s: s['held'] == 'bar')
    assert state['items']['bar'] is None
    passed('wrong tool is refused; Drop leaves a reachable tool that can be picked up again')

    go(-3, 12.2); use('recovery-door', -3, 11)
    wait(lambda s: s['doors']['recovery-door']['amount'] > .98)
    go(-5.4, 12.2); note('arrival', -5.4, 11.17); go(-3, 4.6)
    go(0, 4.6); go(2.15, 7.25, 'zx'); use('supply-door', 3, 7.25)
    wait(lambda s: s['doors']['supply-door']['amount'] > .98); go(4.2, 7.25)
    use('supply-door', 3, 7.25)
    wait(lambda s: s['doors']['supply-door']['amount'] < .02)
    light(False); go(5, 9.35); use('supply-hide', 5, 10.32)
    hidden = wait(lambda s: s['hiding'] == 'supply-hide')
    assert hidden['hunter']['seenHide'] == ''
    time.sleep(1.8)
    state = observe()
    assert not state['dead'] and state['time'] > hidden['time'] + 1
    capture('unseen-locker-hiding'); key('e')
    state = wait(lambda s: s['hiding'] == '')
    assert math.hypot(state['x'] - 5, state['z'] - 9.35) < .3 and state['held'] == 'bar'
    passed('closing the real door breaks sight; unseen locker hiding is safe and leaving restores the entrance')

    stance(False); go(4.2, 7.25, 'zx')
    # Wait in cover until the patrol reaches the far wing before collecting
    # the bottle from exposed triage. Observation does not alter his route.
    wait(lambda s: s['hunter']['mode'] == 'patrol'
         and s['hunter']['x'] < -3.4 and s['hunter']['z'] < -3.8, 120)
    use('supply-door', 3, 7.25)
    wait(lambda s: s['doors']['supply-door']['amount'] > .98); go(.5, 8.5)
    use('bottle', .5, 9.2)
    state = wait(lambda s: s['held'] == 'bottle')
    assert state['items']['bar']
    go(4.2, 7.25, 'zx'); use('supply-door', 3, 7.25)
    wait(lambda s: s['doors']['supply-door']['amount'] < .02); rotate(math.pi / 2)
    wait(lambda s: s['hunter']['mode'] == 'patrol' and s['hunter']['z'] > 1.5
         and math.hypot(s['hunter']['x'] - 3.4, s['hunter']['z'] - 7.25) < 6.5, 120)
    key('q')
    state = wait(lambda s: s['flags']['bottleBroken'] and s['hunter']['mode'] == 'investigate')
    assert state['held'] == '' and state['items']['bottle'] is None
    assert 3 < state['hunter']['targetX'] < 4.2 and abs(state['hunter']['targetZ'] - state['z']) < .08
    if args.touch:
        assert not any(c['action'] == 'Throw' for c in state['controls'])
    else:
        actions = state['actions']; key('q'); assert observe()['actions'] == actions
    capture('bottle-distraction')
    passed('a bottle is consumed once, stops at the closed door and draws the Orderly to its real landing')
    key('j'); journal = wait(lambda s: s['mode'] == 'journal')
    assert journal['dialogTitle'] == "Mara's message"
    click('Close'); key('Escape'); click('Title'); click('Enter')
    state = wait(lambda s: s['mode'] == 'play')
    assert state['flags']['bottleBroken'] and state['items']['bottle'] is None
    assert state['items']['bar'] and 'arrival' in state['notes']
    key('Escape')
    passed('optional actions, dropped tools and collected records survive checkpoint continuation')

try:
    for name, digest in fingerprints.items():
        assert hashlib.sha256((ROOT / name).read_bytes()).hexdigest() == digest, 'Stale source ' + name
    xdo('windowactivate', '--sync', args.window)
    if not page:
        subprocess.run(['wmctrl', '-i', '-r', hex(int(args.window)), '-b', 'add,fullscreen'], env=ENV, check=True)
    state = observe()
    if page:
        shader = state.get('shaderPlatform', '').upper()
        renderer_tier = 'deferred' if 'DEFERRED' in shader else 'forward' if 'WEBGPU' in shader and 'ES3_1' in shader else None
        assert renderer_tier == args.tier, 'Actual packaged shader platform differs from requested tier: ' + shader
        passed('packaged renderer uses the requested tier', ranTier=renderer_tier, shaderPlatform=shader)
    if state['mode'] != 'play':
        key('Escape' if state['mode'] == 'pause' else 'Return')
    key('r')
    wait(lambda s: s['mode'] == 'play' and s['time'] < 1)
    key('Escape')
    wait(lambda s: s['mode'] == 'pause')
    click('Title')
    wait(lambda s: s['mode'] == 'menu')
    click('Story')
    wait(lambda s: s['difficulty'] == 'story')
    capture('menu')
    click('New' if any(b['action'] == 'New' for b in observe()['controls']) else 'Enter')
    state = wait(lambda s: s['mode'] == 'play')
    assert state['width'] == expected_width and state['height'] == expected_height
    if page and not args.touch:
        pointer[:] = [expected_width / 2, expected_height / 2]
        page.mouse.click(*pointer)
        page.wait_for_timeout(200)
        # A rapid Escape/title/new sequence can fall inside Chromium's
        # pointer-lock cooldown. Engage the canvas through another real click
        # after that cooldown, then require actual capture before measuring.
        if not page.evaluate('document.pointerLockElement === document.getElementById("canvas")'):
            page.wait_for_timeout(1100)
            page.mouse.click(*pointer)
        page.wait_for_function('document.pointerLockElement === document.getElementById("canvas")', timeout=3000)
    time.sleep(.2)
    before = observe()
    mouse_sent = time.monotonic()
    xdo('mousemove_relative', '--', '100', '0')
    mouse_completed = time.time()
    # QA publishes copied state every 100 ms. The first changed view can also
    # finish cold web pipelines. Observe that initial turn, then require a
    # prompt return turn once the view is warm, keeping the sensitivity bounds.
    # A touch swipe comprises eight genuine moves. The copied observation can
    # still precede its last moves even after dispatch returns. Require a new
    # observation after the complete gesture before measuring its displacement.
    after = wait(lambda s: s['frame'] > before['frame']
                 and datetime.fromisoformat(s['observedAt'].replace('Z', '+00:00')).timestamp() >= mouse_completed
                 and abs(angle_error(s['yaw'], before['yaw'])) > .001, 2)
    mouse_response = time.monotonic() - mouse_sent
    # Seeing a changed camera in the pawn tick does not mean its first new
    # view has rendered yet. Require a subsequent engine observation before
    # timing the warm return; retain the half-second return-response limit.
    first_turn_frame = after['frame']
    settle_sent = time.monotonic()
    after = wait(lambda s: s['frame'] > first_turn_frame, 2)
    first_view_settle = time.monotonic() - settle_sent
    delta = angle_error(after['yaw'], before['yaw'])
    assert .18 < abs(delta) < .5, 'Native mouse sensitivity is too slow or too fast'
    mouse_scale = abs(delta) / 100
    return_sent = time.monotonic()
    xdo('mousemove_relative', '--', '-100', '0')
    return_completed = time.time()
    returned = wait(lambda s: s['frame'] > after['frame']
                    and datetime.fromisoformat(s['observedAt'].replace('Z', '+00:00')).timestamp() >= return_completed
                    and abs(angle_error(s['yaw'], after['yaw'])) > .001, .5)
    return_delta = angle_error(returned['yaw'], after['yaw'])
    assert .18 < abs(return_delta) < .5 and abs(return_delta + delta) < .02, 'Return look input did not preserve mouse sensitivity'
    passed('actual Ward13Pawn, fresh chapter and responsive look input', mouseRadiansPerPixel=mouse_scale, initialMouseResponseSeconds=mouse_response, firstViewSettleSeconds=first_view_settle, warmMouseResponseSeconds=time.monotonic()-return_sent, stageComponents=state['stageComponents'], width=state['width'], height=state['height'])
    start_frame, frame_start = observe()['frame'], time.monotonic()
    time.sleep(2)
    frame_state = observe()
    measured_fps = (frame_state['frame'] - start_frame) / (time.monotonic() - frame_start)
    assert measured_fps >= 30, 'The actual engine is too slow: ' + str(measured_fps) + ' FPS'
    passed('actual engine frame rate remains responsive on the RTX 4060', engineFPS=measured_fps, deltaSeconds=frame_state['deltaSeconds'])

    go(-6.3, 14.1, 'zx');use('bar', -6.3, 13.05)
    wait(lambda s: s['held'] == 'bar' and s.get('heldToolInFrame'))
    capture('pry-bar')
    go(-3, 12.2);use('recovery-door', -3, 11)
    wait(lambda s: s['doors']['recovery-door']['amount'] > .98)
    go(-5.4, 12.2);note('arrival', -5.4, 11.17)
    go(-3, 4.6)
    assert observe()['y'] == 0
    capture('stairs')
    passed('pry bar, recovery door, readable message, frozen reading and fifteen physical stairs')

    go(0, 4.6);go(2.15, 7.25, 'zx');use('supply-door', 3, 7.25)
    wait(lambda s: s['doors']['supply-door']['amount'] > .98)
    go(7.1, 8.1);use('cabinet', 7.1, 9.08);use('fuse', 7.1, 9.1)
    state = wait(lambda s: s['held'] == 'fuse');assert state['items']['bar']
    capture('medical-stores')
    go(7.1, 7.25);go(0, 7.25);go(0, 4.5);use('power', -.88, 3.72)
    state = wait(lambda s: s['mode'] == 'power')
    assert state['flags']['fuseInstalled'] and state['held'] == '' and state['items']['fuse'] is None
    time.sleep(.2);assert observe()['time'] == state['time']
    key('1');key('2');key('Return')
    # The read-only engine observation is copied every 100 ms. A cold deferred
    # pipeline can delay that copy beyond key()'s input settle; await the actual
    # applied response before inspecting it or sending the next switches.
    state = wait(lambda s: 'OVERLOAD' in s['panelMessage'], 2)
    assert not state['flags']['sterilePowered'] and state['circuits'] == [False, False, False]
    key('1');key('3');key('Return')
    state = wait(lambda s: s['panelMessage'].startswith('6 / 6 A.'), 2)
    assert state['circuits'] == [True, False, True] and state['flags']['alarmMuted']
    capture('safe-circuits')
    key('3'); key('Return')
    state = wait(lambda s: s['panelMessage'].startswith('4 / 6 A.'), 2)
    assert state['circuits'] == [True, False, False] and state['flags']['sterilePowered'] and state['flags']['alarmMuted']
    capture('safe-four-amp-circuits')
    key('3'); key('Return')
    wait(lambda s: s['circuits'] == [True, False, True]
         and s['panelMessage'].startswith('6 / 6 A.'), 2)
    click('Close');wait(lambda s: s['mode'] == 'play')
    wait(lambda s: s['doors']['sterile-door']['amount'] > .98)
    passed('physical cabinet, reachable dropped tool, consumed fuse, overload and safe six-amp switches')

    key('Escape');state=wait(lambda s: s['mode']=='pause');time.sleep(.2);assert observe()['time']==state['time']
    brightness_before, motion_before = state['brightness'], state['reducedMotion']
    click('Brightness');wait(lambda s: .8 - .001 <= s['brightness'] <= 1.6 + .001
                            and abs(s['brightness'] - brightness_before) > .05)
    click('Motion');wait(lambda s: s['reducedMotion'] != motion_before)
    click('Title');wait(lambda s: s['mode']=='menu');click('Enter')
    state=wait(lambda s: s['mode']=='play');assert state['flags']['fuseInstalled'] and state['items']['fuse'] is None
    if page:
        saved = {name: state[name] for name in ['flags', 'circuits', 'held', 'items',
                                               'notes', 'brightness', 'reducedMotion', 'difficulty']}
        assert state['persistentSaveAvailable'], 'The normal browser cannot persist checkpoints'
        page.reload(wait_until='domcontentloaded')
        start_wasm_page()
        wait(lambda s:s['mode'] == 'play')
        state = observe()
        for name, value in saved.items():
            assert state[name] == value, 'Page reload lost saved ' + name
        assert state['persistentSaveAvailable']
        passed('a real page reload preserves repairs, consumed and dropped tools, circuits, clues and settings')
        # Playwright normally forces Chromium pages to appear focused. Remove
        # that override while testing an actual switch to another browser tab.
        cdp.send('Emulation.setFocusEmulationEnabled', {'enabled': False})
        foreground = page
        other = context.new_page()
        other.goto('about:blank'); other.bring_to_front()
        page.wait_for_function('!document.hasFocus()', timeout=12000)
        paused = wait(lambda s:s['mode'] == 'pause')
        page.wait_for_timeout(250)
        assert observe()['time'] == paused['time'], 'Backgrounding did not pause the actual game'
        other.close(); foreground.bring_to_front()
        page.wait_for_function('document.hasFocus()', timeout=12000)
        click('Enter'); wait(lambda s:s['mode'] == 'play')
        cdp.send('Emulation.setFocusEmulationEnabled', {'enabled': True})
        passed('real browser focus loss pauses danger and returning requires a genuine resume tap')
    key('Escape');wait(lambda s:s['mode'] == 'pause')
    if observe()['reducedMotion']:
        click('Motion');wait(lambda s:not s['reducedMotion'])
    click('Enter');wait(lambda s:s['mode'] == 'play')
    passed('actual pause, brightness, motion setting, title and checkpoint continuation')

    go(0, 1);go(-7, 1);use('cutters', -7, 2.1)
    wait(lambda s: s['held'] == 'cutters')
    go(-9.6, 1.9, 'zx');note('mute', -10.82, 1.9)
    capture('sterilization')
    light(False);go(-7, 1.9);go(-7, -2.35);stance(True);go(-7, -4);stance(False)
    go(-3, -6.45, 'zx');sprint(True);go(.4, -6.45);use('ward-door', 1.6, -6.45)
    wait(lambda s: s['doors']['ward-door']['amount'] > .98)
    go(4.65, -6.45);go(4.65, -7.45);sprint(False);use('mara', 5.8, -7.45)
    state=wait(lambda s: s['mode']=='rescue');assert state['flags']['freed'] and state['mara'] and 'release' in state['notes']
    capture('mara-rescue');click('Close');wait(lambda s: s['mode']=='play')
    passed('real service passage, cutters, observation chain and rescued Mara')

    sprint(True);go(3.8, -4, 'zx');sprint(False);stance(True);go(3.8, -1)
    wait(lambda s: s['dead'] or s['mara']['z'] > -2.65)
    assert not observe()['dead'];capture('patient-transfer');stance(False);light(True)
    go(7.6, -1.6);note('evacuate', 7.6, -2.82);go(5.8, 1, 'zx');use('splice', 5.8, 1.84)
    wait(lambda s: s['mode']=='film')
    key('3');key('1');key('2');key('Return')
    assert not observe()['flags']['filmRestored'] and 'out of order' in observe()['panelMessage']
    key('1');key('2');key('BackSpace');key('2');key('3');key('Return')
    state=wait(lambda s: s['mode']=='playback' and s['flags']['filmRestored'])
    capture('restored-film');time.sleep(.3);assert observe()['time']==state['time'];click('Close')
    wait(lambda s: s['mode']=='play')
    passed('following companion, low transfer route, retained clues, wrong splice, undo and restored announcement')

    assert observe()["objective"]=="patient-transfer"
    # Use the announcement's finite listening interval to reach the low
    # opening. Crouching across the exposed records floor lets a pursuer catch
    # the player before cover; crouch only for the passage itself.
    light(False);sprint(True);go(3.8,-2.35,"zx");sprint(False);stance(True);go(3.8,-3)
    # Wait under the low opening, which breaks the Orderly's sight. Standing
    # in Observation 13 and waiting for a pursuing attacker to leave is unsafe.
    # A patrol in the far wing or records leaves time for Mara to cross before
    # we leave through the observation door, including slower touch turns.
    wait(lambda s:s["dead"] or s["hunter"]["x"]<-4.5 or s["hunter"]["z"]>-.5,90)
    assert not observe()["dead"]
    go(3.8,-4.8)
    wait(lambda s:s["dead"] or s["mara"]["z"]<-3.4);assert not observe()["dead"]
    stance(False)
    # Walk clearly past the discharge threshold. Touch-event latency and the
    # bounded position correction can otherwise stop just outside the ending.
    sprint(True);go(3.8,-5.97);go(.85,-5.97);go(.85,-12);go(0,-12);go(0,-17.2);sprint(False)
    state=wait(lambda s: s['dead'] or s['completed'],30)
    assert state['completed'] and not state['dead'], 'The player must actually escape with Mara'
    assert not state['input']['sprint'] and all(state['input'][name] == 0 for name in ('forward', 'right', 'touchX', 'touchY')), 'The rescue ending must clear movement and sprint'
    ending_frame = state['frame']
    # Completion changes the camera component during the pawn tick. Unreal's
    # player-camera projection cache is refreshed later in the frame, so the
    # first completed snapshot can still project through the preceding view.
    # Require a subsequent rendered view without moving either character.
    state=wait(lambda s: s['dead'] or (s['frame'] > ending_frame
               and s['mode'] == 'end' and s['maraVisible'] and s.get('maraInFrame')),3)
    assert state['mode']=='end' and state['maraVisible'] and state.get('maraInFrame') and math.hypot(state['mara']['x']-state['x'],state['mara']['z']-state['z'])<=2.2, 'Ending must show the actual rescued companion through a clear camera view'
    capture('ambulance-ending')
    passed('complete actual engine rescue with Mara physically beside the player at the ambulance', seconds=state['time'])
    if not page:
        # Leave the real ending on screen for the native recording before the
        # optional-action run restarts. No characters or observations change.
        time.sleep(3)

    click('New');wait(lambda s: s['mode']=='play')
    key('space');wait(lambda s: not s['grounded']);assert observe()['jumps']>=1
    wait(lambda s:s['grounded']);stance(True);assert observe()['crouched'];stance(False)
    light(False);assert not observe()['flashlight'];light(True)
    key('h');assert observe()['message'];key('j');wait(lambda s:s['mode']=='journal');key('Return')
    key('Escape');click('Title');click('Survival');click('New')
    wait(lambda s:s['mode']=='play')
    sprint(True)
    for i in range(18):
        if observe()['exhausted']:break
        travel('x',-3.5 if i%2 else 0)
    assert observe()['exhausted']
    wait(lambda s:s['stamina']>=99.99,25)
    assert not observe()['sprinting']
    capture('full-stamina-release-run');sprint(False);wait(lambda s:not s['exhausted'])
    before=observe();sprint(True)
    travel('x',-3 if before['x']>-1.3 else 0)
    sprint(False)
    after=observe()
    assert abs(after['x']-before['x'])>1 and after['stamina']<before['stamina'], 'Recovered sprint must cover real distance and consume stamina'
    passed('actual jump, landing, crouch, flashlight, hints, journal, exhaustion and full recovery')

    # Earn the same early checkpoint, then let the active enemy capture through real movement.
    key('r');wait(lambda s:s['time']<1);go(-6.3,14.1,'zx');use('bar',-6.3,13.05);go(-3,12.2);use('recovery-door',-3,11)
    wait(lambda s:s['doors']['recovery-door']['amount']>.98);go(-3,4.6);go(0,4.6)
    xdo('keydown','w')
    try:state=wait(lambda s:s['dead'],100)
    finally:xdo('keyup','w')
    assert state['mode']=='capture' and state['flags']['pried'];capture('capture')
    click('Enter');state=wait(lambda s:s['mode']=='play');assert not state['dead'] and state['flags']['pried'] and state['held']=='bar' and state['deaths']>=1
    key('Escape');capture('retry-checkpoint')
    passed('active Orderly captures through actual movement; retry preserves earned door and tool')
    optional_features()
    if page and not args.touch and args.tier == 'forward':
        save_key = 'cutaway-ward13-unreal-save-v1'
        # Deliberately corrupt storage as a fault fixture. All gameplay actions
        # still enter through actual input; the QA observer only reads state.
        for label, invalid in [('malformed', '{broken'), ('oversized', 'x' * 131073)]:
            page.evaluate('entry => localStorage.setItem(entry.key, entry.value)',
                          {'key': save_key, 'value': invalid})
            page.reload(wait_until='domcontentloaded')
            start_wasm_page()
            state = wait(lambda s: s['mode'] == 'play')
            assert not state['flags']['pried'] and not state['flags']['fuseInstalled']
            assert state['held'] == '' and state['items']['fuse'] is not None
            assert state['persistentSaveAvailable']
            passed(label + ' browser save recovers into a playable fresh chapter')

        page.add_init_script('''(() => {
          const set = Storage.prototype.setItem;
          Storage.prototype.setItem = function(key, value) {
            if (key === 'cutaway-ward13-unreal-save-v1')
              throw new DOMException('Save storage denied by the test fixture', 'SecurityError');
            return set.call(this, key, value);
          };
        })();''')
        page.reload(wait_until='domcontentloaded')
        start_wasm_page()
        state = wait(lambda s:s['mode'] == 'play' and not s['persistentSaveAvailable'])
        assert "couldn't save progress" in state['message']
        go(-6.3,14.1,'zx');use('bar',-6.3,13.05)
        go(-3,12.2);use('recovery-door',-3,11)
        wait(lambda s:s['flags']['pried'])
        key('Escape');wait(lambda s:s['mode'] == 'pause')
        assert "couldn't save progress" in observe()['dialogText']
        click('Title');wait(lambda s:s['mode'] == 'menu');click('Enter')
        state = wait(lambda s:s['mode'] == 'play')
        assert not state['persistentSaveAvailable'] and state['flags']['pried'] and state['held'] == 'bar'
        passed('denied browser storage reports the failure and keeps earned checkpoints usable in the session')
    for name,digest in fingerprints.items():assert hashlib.sha256((ROOT/name).read_bytes()).hexdigest()==digest,'Source changed during test'
except Exception as error:
    checks.append({'name':'actual engine execution','passed':False,'error':str(error)})
    print('FAIL',error,flush=True)
    try:capture('failure');(CAPTURES/'failure-state.json').write_text(json.dumps(observe(),indent=2))
    except Exception:pass
    raise
finally:
    for key_name in ('w','a','s','d','Shift_L'):
        try:xdo('keyup',key_name)
        except Exception:pass
    report={'schema':'cutaway-ward13-unreal-runtime-proof-v1','passed':bool(checks) and all(c['passed'] for c in checks),'manifestSha256':editor['manifestSha256'],'fingerprints':fingerprints,'engineVersion':editor['engineVersion'],'binarySha256':editor['binarySha256'],'actualEngineInput':True,'observerReadOnly':True,'configuration':'Development editor game','width':expected_width,'height':expected_height,'count':len(checks),'checks':checks,'inputTrace':trace,'createdUTC':datetime.now(timezone.utc).isoformat(),'scope':'Actual Linux UnrealEditor -game runtime, real X11 keyboard/mouse and read-only observation. This is not a Shipping package test or physical Android verification.'}
    if page:
        errors = [line for line in boot_console if 'UE_RUN ERROR' in line or line.startswith('PAGEERROR')]
        report.update({'schema':'cutaway-ward13-wasm-gameplay-proof-v1','configuration':'Shipping',
                       'requestedTier':args.tier,'touchEmulated':args.touch,'stageFingerprints':stage_fingerprints,
                       'ranTier':renderer_tier,
                       'bootVerified':any('UE_RUN READY' in line for line in boot_console),
                       'errors':errors,'binarySha256':next(value for name,value in stage_fingerprints.items() if name.endswith('.wasm')),
                       'scope':'Actual packaged Unreal Shipping WebGPU game with browser input and copied, read-only engine observations. Touch uses Chromium emulation on the RTX 4060 and its BC textures; physical Android Brave and ASTC rendering are unverified.'})
        report['passed'] = report['passed'] and report['bootVerified'] and not errors
        (CAPTURES/'console.log').write_text('\n'.join(boot_console)+'\n')
    REPORT.write_text(json.dumps(report,indent=2)+'\n')
    if browser: browser.close()
    if playwright: playwright.stop()
    if server:
        server.terminate();server.wait(timeout=10);server_log.close()
