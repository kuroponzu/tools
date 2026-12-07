const display = document.getElementById("display");
const statusEl = document.getElementById("status");
const startBtn = document.getElementById("start");
const pauseBtn = document.getElementById("pause");
const resetBtn = document.getElementById("reset");
const presetButtons = document.querySelectorAll("[data-minutes]");

let endTime = null;
let remainingMs = null;
let intervalId = null;
let alarmIntervalId = null;
let audioCtx = null;
let currentState = "idle";
let editing = false;

const STORAGE_KEY = "work-timer-state";
const IDLE_SECONDS_KEY = "work-timer-idle-seconds";
const MAX_SECONDS = 600 * 60;

let idleSeconds = Number(localStorage.getItem(IDLE_SECONDS_KEY)) || 60 * 60;

function saveTimerState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadTimerState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function clearTimerState() {
  localStorage.removeItem(STORAGE_KEY);
}

function formatTime(totalSeconds) {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function renderIdleDisplay() {
  display.textContent = formatTime(idleSeconds);
}

function setIdleSeconds(seconds) {
  idleSeconds = seconds;
  localStorage.setItem(IDLE_SECONDS_KEY, String(idleSeconds));
  renderIdleDisplay();
}

// "25" (分のみ) または "5:30" (分:秒) を解釈し、合計秒数を返す。不正なら null。
function parseTimeInput(text) {
  const trimmed = text.trim();
  if (!trimmed) return null;

  let totalSeconds;
  if (trimmed.includes(":")) {
    const parts = trimmed.split(":");
    if (parts.length !== 2) return null;
    const m = Number(parts[0]);
    const s = Number(parts[1]);
    if (!Number.isInteger(m) || !Number.isInteger(s) || m < 0 || s < 0 || s > 59) {
      return null;
    }
    totalSeconds = m * 60 + s;
  } else {
    const m = Number(trimmed);
    if (!Number.isFinite(m) || m < 0) return null;
    totalSeconds = Math.round(m * 60);
  }

  if (totalSeconds <= 0 || totalSeconds > MAX_SECONDS) return null;
  return totalSeconds;
}

function startEditingDisplay() {
  if (currentState !== "idle" || editing) return;
  editing = true;
  let committed = false;

  const input = document.createElement("input");
  input.type = "text";
  input.inputMode = "numeric";
  input.className = "timer-display timer-display-input";
  input.value = formatTime(idleSeconds);
  display.replaceWith(input);
  input.focus();
  input.select();

  function commit(revert) {
    if (committed) return;
    committed = true;
    if (!revert) {
      const parsed = parseTimeInput(input.value);
      if (parsed !== null) {
        setIdleSeconds(parsed);
        statusEl.textContent = "";
      } else {
        statusEl.textContent =
          "時間の形式が正しくありません（例: 25 や 5:30 のように入力してください）";
      }
    }
    input.replaceWith(display);
    renderIdleDisplay();
    editing = false;
  }

  input.addEventListener("blur", () => commit(false));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      input.blur();
    } else if (e.key === "Escape") {
      e.preventDefault();
      commit(true);
    }
  });
}

function ensureAudioContext() {
  if (!audioCtx) {
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume();
  }
  return audioCtx;
}

function beep(frequency = 880, durationMs = 250, delayMs = 0) {
  const ctx = ensureAudioContext();
  const startAt = ctx.currentTime + delayMs / 1000;
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = "square";
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.exponentialRampToValueAtTime(0.4, startAt + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + durationMs / 1000);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(startAt);
  oscillator.stop(startAt + durationMs / 1000 + 0.05);
}

const ALARM_FREQUENCIES = [987.77, 783.99]; // B5, G5

function playAlarm() {
  let i = 0;
  beep(ALARM_FREQUENCIES[i], 180);
  alarmIntervalId = setInterval(() => {
    i = (i + 1) % ALARM_FREQUENCIES.length;
    beep(ALARM_FREQUENCIES[i], 180);
  }, 280);
}

function stopAlarm() {
  if (alarmIntervalId) {
    clearInterval(alarmIntervalId);
    alarmIntervalId = null;
  }
}

function notify() {
  if (Notification && Notification.permission === "granted") {
    new Notification("タイマー終了", { body: "設定した時間が経過しました" });
  }
}

function setControlsState(state) {
  currentState = state;
  display.classList.toggle("editable", state === "idle");

  if (state === "idle") {
    startBtn.disabled = false;
    startBtn.textContent = "開始";
    pauseBtn.disabled = true;
    pauseBtn.textContent = "一時停止";
    resetBtn.disabled = true;
    resetBtn.textContent = "リセット";
  } else if (state === "running") {
    startBtn.disabled = true;
    pauseBtn.disabled = false;
    pauseBtn.textContent = "一時停止";
    resetBtn.disabled = false;
    resetBtn.textContent = "リセット";
  } else if (state === "paused") {
    startBtn.disabled = false;
    startBtn.textContent = "再開";
    pauseBtn.disabled = true;
    resetBtn.disabled = false;
    resetBtn.textContent = "リセット";
  } else if (state === "alarming") {
    startBtn.disabled = true;
    pauseBtn.disabled = true;
    resetBtn.disabled = false;
    resetBtn.textContent = "停止";
  }
}

function tick() {
  const remaining = (endTime - Date.now()) / 1000;
  if (remaining <= 0) {
    clearInterval(intervalId);
    intervalId = null;
    display.textContent = "00:00";
    display.classList.add("alarm");
    statusEl.textContent = "時間になりました（停止を押すまで鳴り続けます）";
    document.title = "⏰ 終了！ | 作業タイマー";
    playAlarm();
    notify();
    setControlsState("alarming");
    endTime = null;
    remainingMs = null;
    saveTimerState({ status: "alarming" });
    return;
  }
  display.textContent = formatTime(remaining);
  document.title = `${formatTime(remaining)} | 作業タイマー`;
}

function start() {
  ensureAudioContext();
  if (Notification && Notification.permission === "default") {
    Notification.requestPermission();
  }
  display.classList.remove("alarm");
  statusEl.textContent = "";

  if (remainingMs == null) {
    if (!idleSeconds || idleSeconds <= 0) {
      statusEl.textContent = "1秒以上の値を指定してください";
      return;
    }
    remainingMs = idleSeconds * 1000;
  }

  endTime = Date.now() + remainingMs;
  remainingMs = null;
  intervalId = setInterval(tick, 250);
  tick();
  setControlsState("running");
  saveTimerState({ status: "running", endTime });
}

function pause() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  if (endTime) {
    remainingMs = Math.max(0, endTime - Date.now());
    endTime = null;
  }
  statusEl.textContent = "一時停止中";
  document.title = "一時停止中 | 作業タイマー";
  setControlsState("paused");
  saveTimerState({ status: "paused", remainingMs });
}

function reset() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
  stopAlarm();
  endTime = null;
  remainingMs = null;
  display.classList.remove("alarm");
  statusEl.textContent = "";
  document.title = "作業タイマー | Dev Tools";
  renderIdleDisplay();
  setControlsState("idle");
  clearTimerState();
}

startBtn.addEventListener("click", start);
pauseBtn.addEventListener("click", pause);
resetBtn.addEventListener("click", reset);
display.addEventListener("click", startEditingDisplay);
presetButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    if (currentState !== "idle") return;
    setIdleSeconds(Number(btn.dataset.minutes) * 60);
  });
});

function restoreTimerState() {
  const saved = loadTimerState();

  if (saved?.status === "running") {
    const remaining = saved.endTime - Date.now();
    if (remaining > 0) {
      endTime = saved.endTime;
      intervalId = setInterval(tick, 250);
      tick();
      setControlsState("running");
      return;
    }
    // ページを離れている間に終了していた場合はアラーム状態から再開する
    display.textContent = "00:00";
    display.classList.add("alarm");
    statusEl.textContent = "時間になりました（停止を押すまで鳴り続けます）";
    document.title = "⏰ 終了！ | 作業タイマー";
    setControlsState("alarming");
    ensureAudioContext();
    playAlarm();
    notify();
    saveTimerState({ status: "alarming" });
    return;
  }

  if (saved?.status === "paused") {
    remainingMs = saved.remainingMs;
    display.textContent = formatTime(remainingMs / 1000);
    statusEl.textContent = "一時停止中";
    setControlsState("paused");
    return;
  }

  if (saved?.status === "alarming") {
    display.textContent = "00:00";
    display.classList.add("alarm");
    statusEl.textContent = "時間になりました（停止を押すまで鳴り続けます）";
    document.title = "⏰ 終了！ | 作業タイマー";
    setControlsState("alarming");
    return;
  }

  renderIdleDisplay();
  setControlsState("idle");
}

restoreTimerState();

// --- 稼働状況 ---

const WORK_START_HOUR = 9;
const WORK_END_HOUR = 18;
const WORK_HOURS_PER_DAY = WORK_END_HOUR - WORK_START_HOUR;
const remainingTodayEl = document.getElementById("remaining-today");
const remainingWeekEl = document.getElementById("remaining-week");
const remainingMonthEl = document.getElementById("remaining-month");
const remainingYearEl = document.getElementById("remaining-year");

function isWeekday(date) {
  const day = date.getDay();
  return day >= 1 && day <= 5;
}

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

// 指定日の残り稼働時間(ms)。平日以外は0。
function remainingWorkMsOnDay(now) {
  if (!isWeekday(now)) return 0;
  const start = new Date(now);
  start.setHours(WORK_START_HOUR, 0, 0, 0);
  const end = new Date(now);
  end.setHours(WORK_END_HOUR, 0, 0, 0);
  if (now <= start) return end - start;
  if (now >= end) return 0;
  return end - now;
}

// from(含む)からto(含む)までの平日数 × 1日あたりの稼働時間(ms)
function fullWorkMsBetween(from, to) {
  if (from > to) return 0;
  let count = 0;
  let d = startOfDay(from);
  const last = startOfDay(to);
  while (d <= last) {
    if (isWeekday(d)) count++;
    d = addDays(d, 1);
  }
  return count * WORK_HOURS_PER_DAY * 60 * 60 * 1000;
}

function endOfThisWeekFriday(now) {
  const day = now.getDay();
  if (day === 0 || day === 6) return null; // 土日は今週の稼働日は残っていない
  const offset = 5 - day;
  return startOfDay(addDays(now, offset));
}

function endOfThisMonth(now) {
  return new Date(now.getFullYear(), now.getMonth() + 1, 0);
}

function endOfThisYear(now) {
  return new Date(now.getFullYear(), 11, 31);
}

function formatWorkDuration(ms) {
  const totalMinutes = Math.max(0, Math.round(ms / 60000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return `${hours}時間${String(minutes).padStart(2, "0")}分`;
}

function remainingWorkMsUntil(now, endDate) {
  const todayMs = remainingWorkMsOnDay(now);
  if (!endDate) return todayMs;
  const tomorrow = startOfDay(addDays(now, 1));
  if (tomorrow > endDate) return todayMs;
  return todayMs + fullWorkMsBetween(tomorrow, endDate);
}

function updateWorkStatus() {
  const now = new Date();

  remainingTodayEl.textContent = isWeekday(now)
    ? formatWorkDuration(remainingWorkMsOnDay(now))
    : "本日は稼働日ではありません";

  remainingWeekEl.textContent = formatWorkDuration(
    remainingWorkMsUntil(now, endOfThisWeekFriday(now))
  );
  remainingMonthEl.textContent = formatWorkDuration(
    remainingWorkMsUntil(now, endOfThisMonth(now))
  );
  remainingYearEl.textContent = formatWorkDuration(
    remainingWorkMsUntil(now, endOfThisYear(now))
  );
}

updateWorkStatus();
setInterval(updateWorkStatus, 30000);
