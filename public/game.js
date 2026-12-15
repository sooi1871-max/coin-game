// ============================================================
//  코인 게임 클라이언트 (브라우저에서 실행)
//  역할: 키 입력 보내기 + 서버가 보내준 세상 그리기 + 효과 보여주기
//  ※ 점수 계산은 여기서 하지 않아요! 서버가 알려준 점수를 보여주기만 해요.
// ============================================================

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const statusEl = document.getElementById("status");
const joinForm = document.getElementById("joinForm");
const nameInput = document.getElementById("nameInput");
const countEl = document.getElementById("count");
const scoreboardEl = document.getElementById("scoreboard");
const timerEl = document.getElementById("timer");

let socket = null;
let myId = null;
let playerRadius = 18;
let coinRadius = 10;

// 서버가 보내준 최신 상태
let state = { phase: "playing", timeLeft: 0, winners: [], coins: [], players: [] };
const drawPositions = new Map(); // 부드럽게 그리기용 위치
const effects = [];              // "+1" 같은 떠오르는 글자 효과

// ---- 1) 입장하기 ------------------------------------------------
joinForm.addEventListener("submit", (event) => {
  event.preventDefault();
  connect(nameInput.value);
});

function connect(name) {
  const protocol = location.protocol === "https:" ? "wss" : "ws";
  socket = new WebSocket(`${protocol}://${location.host}/game`);
  setStatus("연결 중...", "");

  socket.addEventListener("open", () => {
    socket.send(JSON.stringify({ type: "join", name }));
  });

  socket.addEventListener("message", (event) => {
    const msg = JSON.parse(event.data);

    if (msg.type === "welcome") {
      myId = msg.id;
      playerRadius = msg.playerRadius;
      coinRadius = msg.coinRadius;
      joinForm.classList.add("hidden");
      setStatus("● 접속됨", "online");
    }

    if (msg.type === "full") {
      setStatus("● 방이 가득 찼어요. 잠시 후 다시 시도해 주세요.", "offline");
      return;
    }

    if (msg.type === "state") {
      state = msg;
      // 서버가 알려준 사건(코인 먹음)마다 효과 만들기
      for (const ev of msg.events) {
        if (ev.type === "coin") {
          effects.push({ x: ev.x, y: ev.y, text: "+1", mine: ev.playerId === myId, born: performance.now() });
        }
      }
      updateSidebar();
    }
  });

  socket.addEventListener("close", () => {
    if (statusEl.textContent.includes("가득")) return;
    setStatus("● 연결 끊김: 서버를 켜고 새로고침해 주세요.", "offline");
  });
}

function setStatus(text, className) {
  statusEl.textContent = text;
  statusEl.className = "status " + className;
}

// ---- 2) 키 입력 (v3와 같아요) -------------------------------------
const keys = { up: false, down: false, left: false, right: false };
const KEY_MAP = {
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
};

function setKey(code, pressed) {
  const dir = KEY_MAP[code];
  if (!dir || keys[dir] === pressed) return;
  keys[dir] = pressed;
  sendInput();
}

function sendInput() {
  if (socket && socket.readyState === WebSocket.OPEN && myId) {
    socket.send(JSON.stringify({ type: "input", ...keys }));
  }
}

window.addEventListener("keydown", (e) => {
  if (document.activeElement === nameInput) return;
  if (KEY_MAP[e.code]) e.preventDefault();
  setKey(e.code, true);
});
window.addEventListener("keyup", (e) => setKey(e.code, false));
window.addEventListener("blur", () => {
  for (const dir in keys) keys[dir] = false;
  sendInput();
});

// ---- 3) 그리기: 매 프레임 백지에 다시 그려요 -----------------------
function draw(now) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  for (const coin of state.coins) drawCoin(coin, now);

  const alive = new Set();
  for (const p of state.players) {
    alive.add(p.id);
    let pos = drawPositions.get(p.id) || { x: p.x, y: p.y };
    pos.x += (p.x - pos.x) * 0.35;
    pos.y += (p.y - pos.y) * 0.35;
    drawPositions.set(p.id, pos);
    drawPlayer(p, pos, p.id === myId);
  }
  for (const id of drawPositions.keys()) if (!alive.has(id)) drawPositions.delete(id);

  drawEffects(now);
  if (state.phase === "result") drawResult();

  requestAnimationFrame(draw);
}

function drawGrid() {
  ctx.strokeStyle = "#262a3a";
  ctx.lineWidth = 1;
  for (let x = 0; x <= canvas.width; x += 50) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, canvas.height); ctx.stroke();
  }
  for (let y = 0; y <= canvas.height; y += 50) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(canvas.width, y); ctx.stroke();
  }
}

function drawCoin(coin, now) {
  // 시간에 따라 크기가 살짝 커졌다 작아졌다 (반짝이는 느낌)
  const pulse = 1 + Math.sin(now / 200 + coin.id) * 0.08;
  const r = coinRadius * pulse;

  ctx.beginPath();
  ctx.arc(coin.x, coin.y, r, 0, Math.PI * 2);
  ctx.fillStyle = "#f5c542";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#c99a1c";
  ctx.stroke();

  // 반짝이는 하이라이트
  ctx.beginPath();
  ctx.arc(coin.x - r * 0.3, coin.y - r * 0.3, r * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.fill();
}

function drawPlayer(p, pos, isMe) {
  ctx.beginPath();
  ctx.arc(pos.x, pos.y, playerRadius, 0, Math.PI * 2);
  ctx.fillStyle = p.color;
  ctx.fill();
  if (isMe) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
  }

  ctx.fillStyle = "#14161f";
  ctx.beginPath(); ctx.arc(pos.x - 6, pos.y - 4, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(pos.x + 6, pos.y - 4, 3, 0, Math.PI * 2); ctx.fill();

  ctx.font = "bold 13px 'Malgun Gothic', sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = "#e8e8ee";
  ctx.fillText(`${p.name} · ${p.score}`, pos.x, pos.y - playerRadius - 8);
}

// "+1" 글자가 위로 떠오르면서 사라지는 효과 (0.8초)
function drawEffects(now) {
  for (let i = effects.length - 1; i >= 0; i--) {
    const fx = effects[i];
    const age = (now - fx.born) / 800; // 0 → 1
    if (age >= 1) { effects.splice(i, 1); continue; }
    ctx.globalAlpha = 1 - age;
    ctx.font = `bold ${fx.mine ? 22 : 16}px 'Malgun Gothic', sans-serif`;
    ctx.textAlign = "center";
    ctx.fillStyle = fx.mine ? "#f5c542" : "#c8cbe0";
    ctx.fillText(fx.text, fx.x, fx.y - 10 - age * 30);
    ctx.globalAlpha = 1;
  }
}

// 라운드가 끝나면 결과 화면을 캔버스 위에 덮어 그려요
function drawResult() {
  ctx.fillStyle = "rgba(10, 11, 18, 0.75)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";

  ctx.fillStyle = "#f5c542";
  ctx.font = "bold 40px 'Malgun Gothic', sans-serif";
  ctx.fillText("🏆 라운드 종료!", canvas.width / 2, canvas.height / 2 - 40);

  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px 'Malgun Gothic', sans-serif";
  const text = state.winners.length ? `우승: ${state.winners.join(", ")}` : "아무도 코인을 먹지 못했어요";
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 10);

  ctx.fillStyle = "#9aa0b4";
  ctx.font = "16px 'Malgun Gothic', sans-serif";
  ctx.fillText(`${state.timeLeft}초 뒤 새 라운드가 시작돼요`, canvas.width / 2, canvas.height / 2 + 50);
}

// ---- 4) 오른쪽 점수판과 타이머 --------------------------------------
function updateSidebar() {
  timerEl.textContent = state.phase === "playing" ? `${state.timeLeft}초` : "결과 발표";
  timerEl.parentElement.classList.toggle("hurry", state.phase === "playing" && state.timeLeft <= 10);
  countEl.textContent = state.players.length;

  // 점수가 높은 순서로 정렬
  const sorted = [...state.players].sort((a, b) => b.score - a.score);
  scoreboardEl.innerHTML = "";
  for (const p of sorted) {
    const li = document.createElement("li");
    if (p.id === myId) li.className = "me";
    const dot = document.createElement("span");
    dot.className = "dot";
    dot.style.background = p.color;
    const name = document.createElement("span");
    name.textContent = p.id === myId ? `${p.name} (나)` : p.name;
    const score = document.createElement("span");
    score.className = "score";
    score.textContent = p.score;
    li.append(dot, name, score);
    scoreboardEl.appendChild(li);
  }
}

requestAnimationFrame(draw);
