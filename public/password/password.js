const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const DIGITS = "0123456789";
const SYMBOLS = "!@#$%^&*()_+-=[]{}|;:,.<>?";
const AMBIGUOUS = new Set(["0", "O", "1", "l", "I", "|"]);

const lengthInput = document.getElementById("length");
const lengthValueEl = document.getElementById("length-value");
const optLower = document.getElementById("opt-lower");
const optUpper = document.getElementById("opt-upper");
const optDigits = document.getElementById("opt-digits");
const optSymbols = document.getElementById("opt-symbols");
const optExcludeAmbiguous = document.getElementById("opt-exclude-ambiguous");
const passwordTextEl = document.getElementById("password-text");
const statusEl = document.getElementById("status");
const strengthEl = document.getElementById("strength");
const copyBtn = document.getElementById("copy-btn");
const generateBtn = document.getElementById("generate-btn");

function withoutAmbiguous(chars) {
  return chars.filter((c) => !AMBIGUOUS.has(c));
}

function activeGroups() {
  const groups = [];
  if (optLower.checked) groups.push([...LOWER]);
  if (optUpper.checked) groups.push([...UPPER]);
  if (optDigits.checked) groups.push([...DIGITS]);
  if (optSymbols.checked) groups.push([...SYMBOLS]);

  if (optExcludeAmbiguous.checked) {
    return groups.map(withoutAmbiguous).filter((g) => g.length > 0);
  }
  return groups;
}

// crypto.getRandomValues を使い、モジュロバイアスのない範囲 [0, max) の整数を返す
function randomInt(max) {
  const range = 256 - (256 % max);
  const buf = new Uint8Array(1);
  let r;
  do {
    crypto.getRandomValues(buf);
    r = buf[0];
  } while (r >= range);
  return r % max;
}

function pickRandom(chars) {
  return chars[randomInt(chars.length)];
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function generatePassword(length, groups) {
  const all = groups.flat();
  const result = groups.map((g) => pickRandom(g));
  for (let i = result.length; i < length; i++) {
    result.push(pickRandom(all));
  }
  return shuffle(result).slice(0, length).join("");
}

function strengthLabel(length, charsetSize) {
  const bits = length * Math.log2(charsetSize);
  if (bits < 40) return { label: "弱い", className: "weak" };
  if (bits < 60) return { label: "普通", className: "fair" };
  if (bits < 80) return { label: "強い", className: "strong" };
  return { label: "非常に強い", className: "very-strong" };
}

function update() {
  lengthValueEl.textContent = lengthInput.value;

  const groups = activeGroups();
  if (groups.length === 0) {
    passwordTextEl.textContent = "-";
    statusEl.textContent = "文字種を1つ以上選択してください";
    strengthEl.textContent = "";
    strengthEl.className = "strength";
    return;
  }

  const length = Math.max(
    Number(lengthInput.value),
    groups.length, // 各グループを最低1文字含めるため
  );
  const password = generatePassword(length, groups);

  passwordTextEl.textContent = password;
  statusEl.textContent = "";

  const charsetSize = groups.flat().length;
  const { label, className } = strengthLabel(password.length, charsetSize);
  strengthEl.textContent = `強度: ${label}`;
  strengthEl.className = `strength ${className}`;
}

async function copyPassword() {
  const text = passwordTextEl.textContent;
  if (!text || text === "-") return;
  try {
    await navigator.clipboard.writeText(text);
    statusEl.textContent = "コピーしました";
  } catch {
    statusEl.textContent = "コピーに失敗しました";
  }
}

lengthInput.addEventListener("input", update);
[optLower, optUpper, optDigits, optSymbols, optExcludeAmbiguous].forEach(
  (el) => el.addEventListener("change", update),
);
generateBtn.addEventListener("click", update);
copyBtn.addEventListener("click", copyPassword);

update();
