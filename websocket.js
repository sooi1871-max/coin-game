// ============================================================
//  websocket.js — 아주 작은 WebSocket 서버 구현
//
//  ※ 이 파일은 지금 다 이해하지 않아도 괜찮아요!
//    실제 프로젝트에서는 보통 `npm install ws` 같은 라이브러리를 써요.
//    여기서는 추가 설치 없이 돌아가도록 핵심 기능만 직접 만들었어요.
//
//  WebSocket이란?
//    처음에는 평범한 HTTP 요청으로 시작했다가
//    "이 연결을 끊지 말고 계속 쓰자(Upgrade)"로 바꾸는 통신 방식이에요.
//    한 번 연결되면 서버와 클라이언트가 언제든 서로 먼저 메시지를 보낼 수 있어요.
// ============================================================

const crypto = require("crypto");
const { EventEmitter } = require("events");

// WebSocket 규격(RFC 6455)에 정해진 고정 문자열
const MAGIC_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_MESSAGE_BYTES = 64 * 1024; // 너무 큰 메시지는 거절

// 메시지 종류 번호 (opcode)
const OP_TEXT = 0x1;
const OP_CLOSE = 0x8;
const OP_PING = 0x9;
const OP_PONG = 0xa;

class WebSocketConnection extends EventEmitter {
  constructor(socket) {
    super();
    this.socket = socket;
    this.buffer = Buffer.alloc(0);
    this.closed = false;

    socket.on("data", (chunk) => this._onData(chunk));
    socket.on("close", () => this._markClosed());
    socket.on("error", () => this._markClosed());
  }

  // 글자 메시지 보내기
  send(text) {
    this._sendFrame(OP_TEXT, Buffer.from(text, "utf8"));
  }

  // 연결 끊기
  close() {
    if (this.closed) return;
    this._sendFrame(OP_CLOSE, Buffer.alloc(0));
    this.socket.end();
    this._markClosed();
  }

  _markClosed() {
    if (this.closed) return;
    this.closed = true;
    this.emit("close");
  }

  // 받은 바이트를 WebSocket "프레임" 단위로 잘라서 해석해요.
  _onData(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);

    while (this.buffer.length >= 2) {
      const buf = this.buffer;
      const opcode = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let length = buf[1] & 0x7f;
      let offset = 2;

      if (length === 126) {
        if (buf.length < 4) return;
        length = buf.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (buf.length < 10) return;
        const big = buf.readBigUInt64BE(2);
        if (big > BigInt(MAX_MESSAGE_BYTES)) return this.close();
        length = Number(big);
        offset = 10;
      }
      if (length > MAX_MESSAGE_BYTES) return this.close();

      const maskBytes = masked ? 4 : 0;
      const frameEnd = offset + maskBytes + length;
      if (buf.length < frameEnd) return; // 아직 다 안 왔으면 기다리기

      let payload = Buffer.from(buf.subarray(offset + maskBytes, frameEnd));
      if (masked) {
        // 브라우저가 보낸 데이터는 "마스크"로 섞여 있어서 풀어줘야 해요.
        const mask = buf.subarray(offset, offset + 4);
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      }
      this.buffer = buf.subarray(frameEnd);

      if (opcode === OP_TEXT) this.emit("message", payload.toString("utf8"));
      else if (opcode === OP_CLOSE) return this.close();
      else if (opcode === OP_PING) this._sendFrame(OP_PONG, payload);
      // 그 밖의 종류는 이 데모에서 쓰지 않으니 무시해요.
    }
  }

  _sendFrame(opcode, payload) {
    if (this.closed || !this.socket.writable) return;
    let header;
    if (payload.length < 126) {
      header = Buffer.from([0x80 | opcode, payload.length]);
    } else if (payload.length < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x80 | opcode;
      header[1] = 126;
      header.writeUInt16BE(payload.length, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x80 | opcode;
      header[1] = 127;
      header.writeBigUInt64BE(BigInt(payload.length), 2);
    }
    this.socket.write(Buffer.concat([header, payload]));
  }
}

// HTTP 서버에 WebSocket 기능을 붙여요.
// 클라이언트가 `path` 주소로 "Upgrade"를 요청하면 onConnection이 실행돼요.
function attachWebSocketServer(httpServer, path, onConnection) {
  httpServer.on("upgrade", (req, socket) => {
    const isWebSocket = (req.headers.upgrade || "").toLowerCase() === "websocket";
    const key = req.headers["sec-websocket-key"];
    if (req.url !== path || !isWebSocket || !key) {
      socket.destroy();
      return;
    }

    // "연결 바꾸는 거 허락할게" 라는 답장 (악수, handshake)
    const accept = crypto.createHash("sha1").update(key + MAGIC_GUID).digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
    );
    socket.setNoDelay(true); // 작은 메시지를 모으지 말고 바로 보내기 (게임에 중요!)

    onConnection(new WebSocketConnection(socket), req);
  });
}

module.exports = { attachWebSocketServer };
