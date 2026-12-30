"""격리된 GNOME Shell(가상 모니터)을 띄우고 표준 입력의 JSON 한 줄마다 명령 하나를 실행한다.

사용자의 화면·입력·세션 버스와 분리된다. 시스템 버스도 빈 버스로 바꿔 실제 로그인 세션(GDM·logind)을 건드리지 않는다.
사용: dbus-run-session -- /usr/bin/python3 session.py <실행 폴더>
"""
import json
import os
import subprocess
import sys
import time

import gi

gi.require_version("Gio", "2.0")
gi.require_version("GdkPixbuf", "2.0")
from gi.repository import GdkPixbuf, Gio, GLib  # noqa: E402

REMOTE = "org.gnome.Mutter.RemoteDesktop"
LEFT_BUTTON = 272
START_TIMEOUT_S = 20

run_dir = sys.argv[1]
bus = Gio.bus_get_sync(Gio.BusType.SESSION)


def call(name, path, interface, method, signature=None, *args):
    params = GLib.Variant(signature, args) if signature else None
    return bus.call_sync(name, path, interface, method, params, None, 0, 10_000, None).unpack()


def shell_eval(code):
    ok, value = call("org.gnome.Shell", "/org/gnome/Shell", "org.gnome.Shell", "Eval", "(s)", code)
    if not ok:
        raise RuntimeError(value)
    return json.loads(value) if value else None


def wait_until(ready):
    deadline = time.monotonic() + START_TIMEOUT_S
    while True:
        try:
            if ready():
                return
        except (GLib.Error, RuntimeError):
            pass
        if time.monotonic() > deadline:
            raise TimeoutError("GNOME Shell did not start")
        time.sleep(0.05)


def session(method, signature, *args):
    call(REMOTE, remote_path, f"{REMOTE}.Session", method, signature, *args)


def move(x, y, steps=4):
    for left in range(steps, 0, -1):
        now_x, now_y, _ = shell_eval("global.get_pointer()")
        session("NotifyPointerMotionRelative", "(dd)", (x - now_x) / left, (y - now_y) / left)
        time.sleep(0.01)


def click(x, y):
    move(x, y)
    for pressed in (True, False):
        session("NotifyPointerButton", "(ib)", LEFT_BUTTON, pressed)
        time.sleep(0.02)


def type_text(text):
    """영문 소문자를 실제 키 입력으로 넣는다."""
    for char in text:
        for pressed in (True, False):
            session("NotifyKeyboardKeysym", "(ub)", ord(char), pressed)
        time.sleep(0.01)


def shot(x, y, width, height, path):
    call("org.gnome.Shell.Screenshot", "/org/gnome/Shell/Screenshot", "org.gnome.Shell.Screenshot", "ScreenshotArea", "(iiiibs)", x, y, width, height, False, path)


def pixel(x, y):
    """합성이 끝난 화면의 색 한 점. 창 상태가 아니라 사용자가 실제로 보는 결과다."""
    path = os.path.join(run_dir, "pixel.png")
    shot(x, y, 1, 1, path)
    return list(GdkPixbuf.Pixbuf.new_from_file(path).get_pixels()[:3])


system_bus = subprocess.Popen(["dbus-daemon", "--session", "--nofork", "--print-address"], stdout=subprocess.PIPE, text=True)
shell = subprocess.Popen(
    ["gnome-shell", "--headless", "--wayland", "--wayland-display", "memoivy-test", "--virtual-monitor", "1920x1080", "--unsafe-mode", "--force-animations"],
    env={**os.environ, "DBUS_SYSTEM_BUS_ADDRESS": system_bus.stdout.readline().strip()},
    stdout=open(os.path.join(run_dir, "shell.log"), "w"),
    stderr=subprocess.STDOUT,
)
try:
    wait_until(lambda: shell_eval("global.settings.set_string('welcome-dialog-last-shown-version', '999'); Main.layoutManager._startingUp === false"))
    # 개요 화면은 시작할 때와 첫 포인터 장치가 생길 때 열린다. 열릴 때마다 닫게 해 두면 순서와 상관없다.
    shell_eval("Main.overview.connect('shown', () => Main.overview.hide()); Main.overview.hide()")
    remote_path = call(REMOTE, "/org/gnome/Mutter/RemoteDesktop", REMOTE, "CreateSession")[0]
    session("Start", None)
    move(400, 400)  # 첫 이동이 가상 포인터 장치를 만든다. 앱보다 먼저 있어야 한다.
    getenv = "imports.gi.GLib.getenv"
    print(json.dumps({"display": shell_eval(f'{getenv}("DISPLAY")'), "xauthority": shell_eval(f'{getenv}("XAUTHORITY")'), "wayland": "memoivy-test"}), flush=True)
    commands = {"eval": shell_eval, "move": move, "click": click, "type": type_text, "shot": shot, "pixel": pixel}
    for line in sys.stdin:
        name, *args = json.loads(line)
        try:
            print(json.dumps({"result": commands[name](*args)}), flush=True)
        except Exception as error:  # 명령 하나의 실패는 호출한 테스트에 알린다
            print(json.dumps({"error": str(error)}), flush=True)
finally:
    shell.terminate()
    shell.wait(10)
    system_bus.terminate()
