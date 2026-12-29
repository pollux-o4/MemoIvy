'use strict';
// X11 포인터 탐침: 화면 전체를 덮는 완전 투명 창을 잠깐 띄워 XWayland가 포인터의 전역 좌표를 알게 하고 읽는다.
// Wayland는 앱에 창 위치도 전역 포인터 위치도 알려 주지 않지만, X11 창 위의 포인터는 전역 좌표로 알려 준다(window_locator.cjs가 이 둘을 합친다).
// Electron 창으로 대신하면 프로세스 기동(약 1초) 동안 포인터가 움직여 어긋나므로, X11 요청 네 가지만 소켓으로 직접 보낸다(수 ms).

const fs = require('node:fs');
const net = require('node:net');

const OP = { createWindow: 1, mapWindow: 8, queryPointer: 38, createColormap: 78 };
const EVENT = { motion: 6, enter: 7 };
const TRUE_COLOR = 4;
const align4 = (n) => (n + 3) & ~3;

/** Xauthority에서 이 디스플레이 번호의 인증 항목을 고른다(번호가 빈 항목은 모든 디스플레이용). */
function findCookie(bytes, display) {
  let offset = 0;
  const field = () => {
    const start = offset + 2;
    offset = start + bytes.readUInt16BE(offset);
    return bytes.subarray(start, offset);
  };
  while (offset + 2 < bytes.length) {
    offset += 2; // 주소 종류
    field(); // 주소
    const number = field().toString();
    const name = field();
    const data = field();
    if (number === display || number === '') return { name, data };
  }
  return { name: Buffer.alloc(0), data: Buffer.alloc(0) };
}

/** 연결 응답에서 첫 화면의 루트 창·크기와 투명 창에 쓸 32비트 비주얼을 읽는다. */
function parseSetup(reply) {
  const vendorLength = align4(reply.readUInt16LE(24));
  const screen = 40 + vendorLength + reply[29] * 8;
  const setup = { idBase: reply.readUInt32LE(12), root: reply.readUInt32LE(screen), width: reply.readUInt16LE(screen + 20), height: reply.readUInt16LE(screen + 22), visual: undefined };
  let offset = screen + 40;
  for (let depths = reply[screen + 39]; depths > 0; depths -= 1) {
    const depth = reply[offset];
    const visuals = reply.readUInt16LE(offset + 2);
    offset += 8;
    for (let i = 0; i < visuals; i += 1, offset += 24) {
      if (depth === 32 && reply[offset + 4] === TRUE_COLOR) setup.visual ??= reply.readUInt32LE(offset);
    }
  }
  return setup;
}

/** 요청 하나를 만든다. words는 4바이트 머리 뒤의 32비트 값들이다. */
function request(opcode, detail, words) {
  const out = Buffer.alloc(4 + words.length * 4);
  out[0] = opcode;
  out[1] = detail;
  out.writeUInt16LE(out.length / 4, 2);
  words.forEach((word, i) => { out.writeUInt32LE(word >>> 0, 4 + i * 4); });
  return out;
}

/** 소켓을 정해진 길이만큼 차례로 읽는다. 끊기면 기다리던 읽기를 실패시킨다. */
function byteReader(socket) {
  let buffered = Buffer.alloc(0);
  let waiting;
  let failure;
  const settle = () => {
    if (!waiting) return;
    const { size, resolve, reject } = waiting;
    if (buffered.length >= size) {
      waiting = undefined;
      const out = buffered.subarray(0, size);
      buffered = buffered.subarray(size);
      resolve(out);
    } else if (failure) { waiting = undefined; reject(failure); }
  };
  const fail = (error) => { failure ??= error; settle(); };
  socket.on('data', (chunk) => { buffered = Buffer.concat([buffered, chunk]); settle(); });
  socket.on('error', fail);
  socket.on('close', () => fail(new Error('X11 connection closed')));
  return (size) => new Promise((resolve, reject) => { waiting = { size, resolve, reject }; settle(); });
}

/**
 * X 서버에 연결한다. 위치는 모두 전역 좌표(물리 화소)다. close()하면 X 서버가 창을 함께 없앤다.
 * - pointer(): X 서버가 지금 아는 위치. Wayland 창 위의 움직임은 X 서버에 전달되지 않아 옛 값일 수 있다.
 * - show() 뒤 movedFrom(stale): 투명 창이 포인터를 넘겨받으며 알게 된 첫 새 위치. 띄운 직후 옛 위치로 오는 진입 알림은 거른다.
 * 창 관리자를 거치지 않는 창(override-redirect)이라 포커스·작업 표시줄·열기 애니메이션에 영향이 없다.
 */
async function openPointerProbe({ env = process.env, connect = net.connect, readFile = fs.readFileSync } = {}) {
  const display = /:(\d+)/.exec(env.DISPLAY ?? '')?.[1];
  if (display === undefined) throw new Error('DISPLAY is not set');
  let authority = Buffer.alloc(0);
  try { authority = readFile(env.XAUTHORITY); } catch { /* 인증 파일 없이도 같은 사용자는 허용될 수 있다. */ }
  const { name, data } = findCookie(authority, display);
  const socket = connect(`/tmp/.X11-unix/X${display}`);
  const read = byteReader(socket);
  try {
    const hello = Buffer.alloc(12 + align4(name.length) + align4(data.length));
    hello.write('l');
    hello.writeUInt16LE(11, 2);
    hello.writeUInt16LE(name.length, 6);
    hello.writeUInt16LE(data.length, 8);
    name.copy(hello, 12);
    data.copy(hello, 12 + align4(name.length));
    socket.write(hello);
    const head = Buffer.from(await read(8));
    const body = await read(head.readUInt16LE(6) * 4);
    if (head[0] !== 1) throw new Error('X11 connection was refused');
    const setup = parseSetup(Buffer.concat([head, body]));
    if (setup.visual === undefined) throw new Error('X11 has no transparent visual');
    return {
      show() {
        const colormap = setup.idBase + 1;
        const win = setup.idBase + 2;
        // 배경·테두리 0(완전 투명), override-redirect, 진입·이동 이벤트, 컬러맵.
        const attributes = (1 << 1) | (1 << 3) | (1 << 9) | (1 << 11) | (1 << 13);
        const events = (1 << 4) | (1 << 6);
        socket.write(Buffer.concat([
          request(OP.createColormap, 0, [colormap, setup.root, setup.visual]),
          request(OP.createWindow, 32, [win, setup.root, 0, (setup.height << 16) | setup.width, 1 << 16, setup.visual, attributes, 0, 0, 1, events, colormap]),
          request(OP.mapWindow, 0, [win]),
        ]));
      },
      async pointer() {
        socket.write(request(OP.queryPointer, 0, [setup.root]));
        const reply = await read(32);
        if (reply[0] !== 1) throw new Error(`X11 error ${reply[1]}`);
        return { x: reply.readInt16LE(16), y: reply.readInt16LE(18) };
      },
      async movedFrom(stale) {
        for (;;) {
          const event = await read(32);
          if (event[0] === 0) throw new Error(`X11 error ${event[1]}`);
          if (event[0] !== EVENT.enter && event[0] !== EVENT.motion) continue;
          const at = { x: event.readInt16LE(20), y: event.readInt16LE(22) };
          if (at.x !== stale.x || at.y !== stale.y) return at;
        }
      },
      close: () => socket.destroy(),
    };
  } catch (error) {
    socket.destroy();
    throw error;
  }
}

module.exports = { openPointerProbe, findCookie };
