// 사진은 메모리에만 둡니다. localStorage에는 설정과 인쇄 횟수만 저장합니다.
const $ = id => document.getElementById(id);
const cfg = Object.assign({ name: '우리 학교 네컷', sec: 5, face: 'user', auto: false, count: 0, layout: 'grid' }, load());
function load() { try { return JSON.parse(localStorage.booth || '{}'); } catch { return {}; } }
function save() { try { localStorage.booth = JSON.stringify(cfg); } catch {} }

const COLORS = [['#c91c35', '빨강'], ['#ffffff', '하양'], ['#1b1416', '검정'], ['#9fd8f5', '하늘'], ['#ffd23f', '노랑'], ['#ffc2d4', '분홍']];
const W = 1200, H = 1776, PAD = 54;            // 100x148mm, PAD는 인쇄 때 잘리는 가장자리 여유
const CELL = { grid: [534, 727], strip: [510, 359] };
let shots = [], color = 0, url = null, stream = null, run = 0, idle = 0, screen = 'home', lock = null;

function show(id) {
  screen = id;
  document.querySelectorAll('section').forEach(s => s.classList.toggle('on', s.id === id));
  idle = id === 'review' ? 120 : id === 'done' ? 90 : 0;
  tick();
}
function tick() {
  $('left').textContent = `${idle}초 뒤에 사진이 지워지고 처음으로 돌아가요.`;
  $('left2').textContent = `${idle}초 뒤에 자동으로 지워져요.`;
}
setInterval(() => {                             // 인쇄 창에 가려진 동안에는 멈춥니다
  if (!idle || document.hidden) return;
  idle--; tick();
  if (!idle) reset();
}, 1000);

function dropUrl() {
  $('shot').removeAttribute('src'); $('paper').removeAttribute('src');
  if (url) URL.revokeObjectURL(url);
  url = null;
}
function wipe() { shots.forEach(c => { c.width = c.height = 0; }); shots = []; dropUrl(); }
function stopCam() { stream?.getTracks().forEach(t => t.stop()); stream = null; $('cam').srcObject = null; }
function reset() { run++; stopCam(); wipe(); color = 0; show('home'); }
function fail(t) { $('err').textContent = t; $('err').style.display = 'block'; setTimeout(() => $('err').style.display = 'none', 7000); }
const wait = ms => new Promise(r => setTimeout(r, ms));

function fit() {
  const [w, h] = CELL[cfg.layout], k = Math.min((innerWidth - 24) / w, (innerHeight - 100) / h);
  $('stage').style.width = w * k + 'px'; $('stage').style.height = h * k + 'px';
}
addEventListener('resize', fit);

let audio;
function beep(f, d) {
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = f; g.gain.setValueAtTime(.15, audio.currentTime); g.gain.exponentialRampToValueAtTime(.001, audio.currentTime + d);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + d);
  } catch {}
}

async function awake() { try { lock = await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => { if (!document.hidden) awake(); });

async function shoot() {
  const me = ++run;
  wipe(); fit(); awake();
  $('num').textContent = ''; $('dots').textContent = '○○○○'; $('msg').textContent = '카메라를 켜는 중';
  show('shoot');
  let s;
  try {
    s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: cfg.face, width: { ideal: 1920 }, height: { ideal: 1440 } } });
    if (me !== run) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s; $('cam').srcObject = s; $('cam').classList.toggle('m', cfg.face === 'user');
    await $('cam').play();
  } catch (e) {
    if (me !== run) return;
    reset();
    return fail(e.name === 'NotAllowedError' ? '카메라 권한이 꺼져 있어요. 크롬의 사이트 설정에서 카메라를 허용해 주세요.' : '카메라를 켤 수 없어요. 카메라를 쓰는 다른 앱을 닫고 다시 해 주세요.');
  }
  for (let i = 0; i < 4; i++) {
    $('msg').textContent = `${i + 1}번째 사진`;
    for (let n = cfg.sec; n; n--) {
      $('num').textContent = n; beep(660, .12);
      await wait(1000);
      if (me !== run) return;
    }
    $('num').textContent = '';
    shots.push(grab()); beep(1200, .2);
    $('flash').className = ''; void $('flash').offsetWidth; $('flash').className = 'f';
    $('dots').textContent = '●'.repeat(i + 1) + '○'.repeat(3 - i);
    await wait(700);
    if (me !== run) return;
  }
  stopCam();
  await compose();
  if (me !== run) return;
  show('review');
  if (cfg.auto) sendPrint();
}

function grab() {                               // 화면에 보인 그대로 잘라 냅니다
  const v = $('cam'), [w, h] = CELL[cfg.layout], c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = w; c.height = h;
  const k = Math.max(w / v.videoWidth, h / v.videoHeight), dw = v.videoWidth * k, dh = v.videoHeight * k;
  if (cfg.face === 'user') { x.translate(w, 0); x.scale(-1, 1); }
  x.drawImage(v, (w - dw) / 2, (h - dh) / 2, dw, dh);
  return c;
}

let job = 0;
async function compose() {
  const mine = ++job, r = run, c = document.createElement('canvas'), x = c.getContext('2d'), bg = COLORS[color][0];
  c.width = W; c.height = H;
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  const dark = color === 0 || color === 2, [w, h] = CELL[cfg.layout];
  const d = new Date(), date = `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
  const text = (t, cx, y, size, max) => {
    x.font = `${size}px Jua, sans-serif`;
    while (x.measureText(t).width > max && size > 16) x.font = `${--size}px Jua, sans-serif`;
    x.fillText(t, cx, y);
  };
  await document.fonts.load('60px Jua', cfg.name + date).catch(() => {});
  x.textAlign = 'center';
  if (cfg.layout === 'grid') {
    shots.forEach((s, i) => x.drawImage(s, PAD + (i % 2) * (w + 24), PAD + (i >> 1) * (h + 24)));
    x.fillStyle = dark ? '#fff' : '#2a0a10';
    text(cfg.name, W / 2, 1640, 78, 1000); text(date, W / 2, 1700, 36, 600);
  } else {
    for (const ox of [PAD, W - PAD - w]) {
      x.fillStyle = dark ? '#fff' : '#2a0a10';
      shots.forEach((s, i) => x.drawImage(s, ox, PAD + i * (h + 20)));
      text(cfg.name, ox + w / 2, 1640, 54, w - 20); text(date, ox + w / 2, 1694, 30, w);
    }
    x.strokeStyle = dark ? '#ffffff88' : '#00000044'; x.setLineDash([10, 14]); x.lineWidth = 2;
    x.beginPath(); x.moveTo(W / 2, 0); x.lineTo(W / 2, H); x.stroke();
  }
  const b = await new Promise(f => c.toBlob(f, 'image/jpeg', .95));
  c.width = c.height = 0;
  if (mine !== job || r !== run) return;
  dropUrl(); url = URL.createObjectURL(b);
  $('shot').src = $('paper').src = url;
  await Promise.all([$('shot').decode(), $('paper').decode()]).catch(() => {});
  drawColors();
}
function drawColors() {
  $('colors').innerHTML = COLORS.map(([c, n], i) => `<button aria-label="${n}" aria-pressed="${i === color}" data-i="${i}"></button>`).join('');
  $('colors').querySelectorAll('button').forEach((b, i) => { b.style.background = COLORS[i][0]; });
}
$('colors').onclick = e => { const b = e.target.closest('button'); if (b) { color = +b.dataset.i; idle = 120; compose(); } };

function sendPrint() {
  if (!url) return;
  cfg.count++; save(); show('done');
  setTimeout(() => window.print(), 100);
}
function drawHome() {
  $('title').textContent = cfg.name;
  document.querySelectorAll('#layouts button').forEach(b => b.setAttribute('aria-pressed', b.dataset.l === cfg.layout));
}
$('layouts').onclick = e => { const b = e.target.closest('button'); if (b) { cfg.layout = b.dataset.l; save(); drawHome(); } };
$('start').onclick = () => { document.documentElement.requestFullscreen?.().catch(() => {}); shoot(); };
$('cancel').onclick = $('finish').onclick = reset;
$('again').onclick = shoot;
$('print').onclick = $('reprint').onclick = sendPrint;

let hold;                                       // 오른쪽 위 모서리를 2초 누르면 담당자 설정
$('staff').onpointerdown = () => { hold = setTimeout(() => {
  $('s-name').value = cfg.name; $('s-sec').value = cfg.sec; $('s-face').value = cfg.face; $('s-auto').checked = cfg.auto; $('s-count').textContent = cfg.count;
  $('set').showModal();
}, 2000); };
$('staff').onpointerup = $('staff').onpointerleave = $('staff').onpointercancel = () => clearTimeout(hold);
$('s-zero').onclick = () => { cfg.count = 0; $('s-count').textContent = 0; save(); };
$('s-ok').onclick = () => { Object.assign(cfg, { name: $('s-name').value.trim() || '우리 학교 네컷', sec: +$('s-sec').value, face: $('s-face').value, auto: $('s-auto').checked }); save(); drawHome(); };
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('pagehide', wipe);
drawHome(); drawColors();
navigator.serviceWorker?.register('sw.js').catch(() => {});
