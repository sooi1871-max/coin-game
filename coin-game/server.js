// ============================================================
//  코인 먹기 게임 서버 (v4)
//  실행 방법:  node server.js
//  접속 주소:  http://localhost:3000  (창을 여러 개 열어 보세요!)
//
//  v3에서 추가된 것:
//    - 맵에 코인이 뿌려지고, 닿으면 점수 +1 (판정은 서버가!)
//    - 60초 라운드 → 5초 결과 발표 → 새 라운드 반복
// ============================================================

const http = require("http");
const fs = require("fs");
const path = require("path");
const { attachWebSocketServer } = require("./websocket");

// 클라우드에서는 포트 번호를 클라우드가 정해서 환경변수 PORT로 알려줘요.
// 내 컴퓨터에서는 PORT가 없으니 3000을 써요.
const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, "public");

// ---- 게임 설정 (숫자를 바꿔서 게임 밸런스를 조절해 보세요) ----
const WORLD = { width: 800, height: 500 };
const PLAYER_RADIUS = 18;
const COIN_RADIUS = 10;
const COIN_COUNT = 8;        // 맵에 동시에 있는 코인 수
const SPEED = 220;           // 1초에 움직이는 거리 (픽셀)
const TICK_RATE = 30;        // 1초에 게임을 몇 번 계산할지
const ROUND_SECONDS = 60;    // 한 라운드 길이
const RESULT_SECONDS = 5;    // 결과 발표 시간
const MAX_PLAYERS = 20;      // 동시에 들어올 수 있는 최대 인원 (인터넷에 공개하니까 제한해요)
const COLORS = ["#e74c3c", "#3498db", "#2ecc71", "#9b59b6", "#e67e22", "#1abc9c", "#ff6b9d", "#ecf0f1"];

// ============================================================
//  게임 상태: 서버가 기억하는 "진짜 세상"
// ============================================================
const players = new Map(); // id → { id, name, color, x, y, score, input, conn }
let nextPlayerId = 1;

let coins = [];            // [{ id, x, y }]
let nextCoinId = 1;

const game = {
  phase: "playing",        // "playing"(게임 중) 또는 "result"(결과 발표)
  endsAt: 0,               // 지금 단계가 끝나는 시각
  winners: [],             // 이긴 사람 이름들
};

// 0 ~ max 사이에서, 가장자리(margin)를 피해 무작위 위치 고르기
function randomPosition(margin) {
  return {
    x: margin + Math.random() * (WORLD.width - margin * 2),
    y: margin + Math.random() * (WORLD.height - margin * 2),
  };
}

function spawnCoin() {
  coins.push({ id: nextCoinId++, ...randomPosition(COIN_RADIUS + 10) });
}

// 새 라운드 시작: 점수 0, 코인 새로 뿌리기
function startRound() {
  game.phase = "playing";
  game.endsAt = Date.now() + ROUND_SECONDS * 1000;
  game.winners = [];
  coins = [];
  for (let i = 0; i < COIN_COUNT; i++) spawnCoin();
  for (const p of players.values()) p.score = 0;
  console.log("🔔 새 라운드 시작!");
}

// 라운드 끝: 가장 점수가 높은 사람(들)을 찾아요
function endRound() {
  game.phase = "result";
  game.endsAt = Date.now() + RESULT_SECONDS * 1000;

  const list = [...players.values()];
  const best = Math.max(0, ...list.map((p) => p.score));
  game.winners = best > 0 ? list.filter((p) => p.score === best).map((p) => p.name) : [];

  console.log(`🏆 라운드 종료! 우승: ${game.winners.join(", ") || "없음"} (${best}점)`);
}

// 두 원이 겹쳤는지 확인하기 (충돌 판정)
// 두 중심 사이 거리 < 두 반지름의 합  →  겹침!
function isTouching(a, aRadius, b, bRadius) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const minDist = aRadius + bRadius;
  return dx * dx + dy * dy < minDist * minDist; // 제곱끼리 비교하면 계산이 빨라요
}

// ============================================================
//  1) 웹페이지 파일 보내기 (v3와 같아요)
// ============================================================
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
};

const server = http.createServer((req, res) => {
  // 클라우드가 "서버 살아 있어?" 하고 확인하는 주소 (health check)
  if (req.url === "/healthz") {
    res.writeHead(200, { "Content-Type": "text/plain" });
    return res.end("ok");
  }

  // 인터넷에는 이상한 주소를 보내는 사람도 있어요.
  // 해석할 수 없는 주소가 와도 서버가 멈추지 않게 try/catch로 감싸요.
  let urlPath;
  try {
    urlPath = req.url === "/" ? "/index.html" : decodeURIComponent(req.url.split("?")[0]);
  } catch {
    res.writeHead(400);
    return res.end();
  }
  const filePath = path.join(PUBLIC_DIR, urlPath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("404 - 페이지를 찾을 수 없어요");
    }
    res.writeHead(200, { "Content-Type": MIME_TYPES[path.extname(filePath)] || "application/octet-stream" });
    res.end(content);
  });
});

// ============================================================
//  2) WebSocket: 플레이어 접속 / 입력 / 퇴장
// ============================================================
attachWebSocketServer(server, "/game", (conn) => {
  let player = null;

  conn.on("message", (text) => {
    let msg;
    try { msg = JSON.parse(text); } catch { return; }

    // ---- 입장 ----
    if (msg.type === "join" && !player) {
      if (players.size >= MAX_PLAYERS) {
        conn.send(JSON.stringify({ type: "full" }));
        return conn.close();
      }
      const name = String(msg.name || "").trim().slice(0, 12) || `플레이어${nextPlayerId}`;
      player = {
        id: nextPlayerId,
        name,
        color: COLORS[(nextPlayerId - 1) % COLORS.length],
        ...randomPosition(PLAYER_RADIUS),
        score: 0,
        input: { up: false, down: false, left: false, right: false },
        conn,
      };
      nextPlayerId++;
      players.set(player.id, player);

      conn.send(JSON.stringify({
        type: "welcome",
        id: player.id,
        world: WORLD,
        playerRadius: PLAYER_RADIUS,
        coinRadius: COIN_RADIUS,
      }));
      console.log(`👋 ${player.name}님 입장 (현재 ${players.size}명)`);
      return;
    }

    // ---- 키 입력 (true/false만 받아요) ----
    if (msg.type === "input" && player) {
      player.input = {
        up: msg.up === true,
        down: msg.down === true,
        left: msg.left === true,
        right: msg.right === true,
      };
    }
  });

  conn.on("close", () => {
    if (!player) return;
    players.delete(player.id);
    console.log(`🚪 ${player.name}님 퇴장 (현재 ${players.size}명)`);
  });
});

// ============================================================
//  3) 게임 루프: 1초에 30번
// ============================================================
let lastTick = Date.now();

setInterval(() => {
  const now = Date.now();
  const dt = (now - lastTick) / 1000;
  lastTick = now;

  // 이번 tick에 일어난 일들 (클라이언트가 효과를 보여줄 때 써요)
  const events = [];

  // (1) 시간이 다 됐으면 단계 바꾸기
  if (now >= game.endsAt) {
    if (game.phase === "playing") endRound();
    else startRound();
  }

  for (const p of players.values()) {
    // (2) 움직이기 (v3와 같아요)
    let dx = (p.input.right ? 1 : 0) - (p.input.left ? 1 : 0);
    let dy = (p.input.down ? 1 : 0) - (p.input.up ? 1 : 0);
    if (dx !== 0 && dy !== 0) {
      dx *= Math.SQRT1_2;
      dy *= Math.SQRT1_2;
    }
    p.x = Math.max(PLAYER_RADIUS, Math.min(WORLD.width - PLAYER_RADIUS, p.x + dx * SPEED * dt));
    p.y = Math.max(PLAYER_RADIUS, Math.min(WORLD.height - PLAYER_RADIUS, p.y + dy * SPEED * dt));

    // (3) ★ 코인 판정: 게임 중일 때만, 서버가 직접 확인해요
    if (game.phase !== "playing") continue;
    for (let i = coins.length - 1; i >= 0; i--) {
      const coin = coins[i];
      if (isTouching(p, PLAYER_RADIUS, coin, COIN_RADIUS)) {
        p.score += 1;
        coins.splice(i, 1);  // 먹은 코인 없애고
        spawnCoin();         // 다른 곳에 새 코인 만들기
        events.push({ type: "coin", playerId: p.id, x: coin.x, y: coin.y });
      }
    }
  }

  // (4) 결과를 모두에게 보내기
  const snapshot = JSON.stringify({
    type: "state",
    phase: game.phase,
    timeLeft: Math.max(0, Math.ceil((game.endsAt - now) / 1000)),
    winners: game.winners,
    coins: coins.map((c) => ({ id: c.id, x: Math.round(c.x), y: Math.round(c.y) })),
    players: [...players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      x: Math.round(p.x),
      y: Math.round(p.y),
      score: p.score,
    })),
    events,
  });
  for (const p of players.values()) p.conn.send(snapshot);
}, 1000 / TICK_RATE);

// ============================================================
//  4) 서버 켜기
// ============================================================
startRound();
// "0.0.0.0" = 이 컴퓨터로 들어오는 모든 네트워크 요청을 받겠다는 뜻이에요.
// 클라우드에서는 바깥(인터넷)에서 들어오는 요청을 받아야 하니 꼭 필요해요.
server.listen(PORT, "0.0.0.0", () => {
  console.log("==========================================");
  console.log(` 코인 게임 서버가 켜졌어요! 포트 ${PORT}`);
  console.log(` 내 컴퓨터에서 실행 중이면: http://localhost:${PORT}`);
  console.log(" 브라우저 창을 여러 개 열어서 같이 해보세요.");
  console.log(" 끄려면 이 창에서 Ctrl + C 를 누르세요.");
  console.log("==========================================");
});
