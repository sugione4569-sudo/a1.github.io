/**
 * 카드 짝 맞추기 - Deck of Cards API 사용
 * Fetch API: Context7(MDN) 기준 - async/await, response.ok, try/catch
 * API: https://www.deckofcardsapi.com/
 */

const API_BASE = 'https://www.deckofcardsapi.com/api';
const CARD_BACK_URL = 'https://deckofcardsapi.com/static/img/back.png';

let canvas, ctx;
let MARGIN_X, MARGIN_Y;

const COLS = 4;
const ROWS = 4;
const PAIRS = 8;
const CARD_W = 80;
const CARD_H = 110;
const PAD = 12;

let board = [];
let flipped = [];
let matched = [];
let moves = 0;
let animating = false;
let cardBackImg = null;
let imageCache = {};

/**
 * Fetch API 사용 (MDN/Context7 권장: async/await + response.ok + try/catch)
 */
async function fetchJson(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }
    return await response.json();
  } catch (error) {
    console.error('Fetch problem:', error.message);
    throw error;
  }
}

/**
 * 새 덱 셔플 후 deck_id 반환
 */
async function createShuffledDeck() {
  const data = await fetchJson(`${API_BASE}/deck/new/shuffle/?deck_count=1`);
  if (!data.success || !data.deck_id) throw new Error('덱을 만들 수 없습니다.');
  return data.deck_id;
}

/**
 * 덱에서 카드 N장 뽑기
 */
async function drawCards(deckId, count) {
  const data = await fetchJson(`${API_BASE}/deck/${deckId}/draw/?count=${count}`);
  if (!data.success || !data.cards) throw new Error('카드를 뽑을 수 없습니다.');
  return data.cards;
}

/**
 * API에서 8쌍(16장)용 카드 준비: 8장 뽑아서 각각 2장씩 복제 후 셔플
 */
async function fetchDeckForGame() {
  const deckId = await createShuffledDeck();
  const cards = await drawCards(deckId, PAIRS);
  const paired = cards.flatMap((c) => [{ ...c }, { ...c }]);
  return shuffle(paired);
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function updateMargins() {
  if (!canvas) return;
  MARGIN_X = (canvas.width - (COLS * (CARD_W + PAD) - PAD)) / 2;
  MARGIN_Y = (canvas.height - (ROWS * (CARD_H + PAD) - PAD)) / 2;
}

/**
 * 이미지 URL을 로드해 Image 객체로 캐시 (Promise 반환)
 */
function loadImage(url) {
  if (imageCache[url]) return imageCache[url];
  const img = new Image();
  img.crossOrigin = 'anonymous';
  const p = new Promise((resolve, reject) => {
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load: ${url}`));
  });
  imageCache[url] = p;
  img.src = url;
  return p;
}

/**
 * 카드 이미지들 + 뒷면 미리 로드
 */
async function preloadImages(cards) {
  const urls = new Set([CARD_BACK_URL]);
  cards.forEach((c) => {
    if (c.image) urls.add(c.image);
  });
  await Promise.all([...urls].map(loadImage));
  cardBackImg = await loadImage(CARD_BACK_URL);
}

function getCardRect(index) {
  const col = index % COLS;
  const row = Math.floor(index / COLS);
  const x = MARGIN_X + col * (CARD_W + PAD);
  const y = MARGIN_Y + row * (CARD_H + PAD);
  return { x, y, w: CARD_W, h: CARD_H, index };
}

function hitTest(mx, my) {
  for (let i = 0; i < board.length; i++) {
    const r = getCardRect(i);
    if (mx >= r.x && mx <= r.x + r.w && my >= r.y && my <= r.y + r.h && !board[i].matched && !board[i].flipped) {
      return i;
    }
  }
  return -1;
}

function drawCardBack(x, y) {
  ctx.save();
  ctx.beginPath();
  if (cardBackImg && cardBackImg.width) {
    ctx.drawImage(cardBackImg, x, y, CARD_W, CARD_H);
  } else {
    ctx.fillStyle = '#1e3a5f';
    if (ctx.roundRect) {
      ctx.roundRect(x, y, CARD_W, CARD_H, 8);
      ctx.fill();
    } else {
      ctx.fillRect(x, y, CARD_W, CARD_H);
    }
    ctx.fillStyle = '#5d9cec';
    ctx.font = 'bold 28px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', x + CARD_W / 2, y + CARD_H / 2);
  }
  ctx.restore();
}

function drawCardFaceSync(x, y, img, card) {
  ctx.save();
  ctx.beginPath();
  if (img && img.width) {
    ctx.drawImage(img, x, y, CARD_W, CARD_H);
  } else {
    ctx.fillStyle = '#fefefe';
    if (ctx.roundRect) {
      ctx.roundRect(x, y, CARD_W, CARD_H, 8);
      ctx.fill();
    } else {
      ctx.fillRect(x, y, CARD_W, CARD_H);
    }
    if (card) {
      ctx.fillStyle = '#2c3e50';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText((card.value || '') + ' ' + (card.suit || ''), x + 6, y + 6);
    }
  }
  ctx.restore();
}

function drawMatchedOverlay(x, y) {
  ctx.save();
  ctx.beginPath();
  // 이 카드 영역으로만 잘라서, 맞춘 카드 한 장만 흐리게
  if (ctx.roundRect) {
    ctx.roundRect(x, y, CARD_W, CARD_H, 8);
  } else {
    ctx.rect(x, y, CARD_W, CARD_H);
  }
  ctx.clip();
  ctx.globalAlpha = 0.4;
  ctx.fillStyle = '#27ae60';
  ctx.fillRect(x, y, CARD_W, CARD_H);
  ctx.restore();
}

let faceImages = []; // draw 시 사용할 미리 로드된 이미지 배열

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < board.length; i++) {
    const r = getCardRect(i);
    const card = board[i];
    if (card.matched) {
      drawCardFaceSync(r.x, r.y, faceImages[i] || null, card);
      drawMatchedOverlay(r.x, r.y);
    } else if (card.flipped) {
      drawCardFaceSync(r.x, r.y, faceImages[i] || null, card);
    } else {
      drawCardBack(r.x, r.y);
    }
  }

  requestAnimationFrame(draw);
}

function updateUI() {
  const movesEl = document.getElementById('moves');
  const pairsEl = document.getElementById('pairs');
  if (movesEl) movesEl.textContent = '이동: ' + moves;
  if (pairsEl) pairsEl.textContent = '맞춤: ' + matched.length + ' / ' + PAIRS;
}

function pairsMatch(a, b) {
  return a.code === b.code && a.suit === b.suit && a.value === b.value;
}

function checkMatch() {
  if (flipped.length !== 2) return;
  animating = true;
  moves++;
  updateUI();
  const [a, b] = flipped;
  const cardA = board[a];
  const cardB = board[b];
  if (pairsMatch(cardA, cardB)) {
    cardA.matched = true;
    cardB.matched = true;
    matched.push(a, b);
    flipped.length = 0;
    updateUI();
    if (matched.length === PAIRS * 2) {
      setTimeout(() => alert('축하합니다! ' + moves + '번 만에 모두 맞췄어요.'), 300);
    }
  } else {
    setTimeout(() => {
      cardA.flipped = false;
      cardB.flipped = false;
      flipped.length = 0;
    }, 800);
  }
  setTimeout(() => { animating = false; }, 850);
}

function setLoading(show) {
  const el = document.getElementById('loading');
  if (el) el.classList.toggle('active', !!show);
}

function setError(msg) {
  const el = document.getElementById('error');
  if (el) {
    el.textContent = msg || '';
    el.classList.toggle('active', !!msg);
  }
}

async function init() {
  if (!canvas || !ctx) return;

  setError('');
  setLoading(true);
  const restartBtn = document.getElementById('restart');
  if (restartBtn) restartBtn.disabled = true;

  try {
    const deck = await fetchDeckForGame();
    await preloadImages(deck);

    board = deck.map((card, i) => ({
      ...card,
      index: i,
      flipped: false,
      matched: false,
    }));
    faceImages = await Promise.all(
      board.map((c) => (c.image ? loadImage(c.image) : Promise.resolve(null)))
    );
    flipped = [];
    matched = [];
    moves = 0;
    animating = false;
    updateMargins();
    updateUI();
  } catch (error) {
    setError('카드를 불러오지 못했습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.');
    console.error(error);
    board = [];
    faceImages = [];
  } finally {
    setLoading(false);
    if (restartBtn) restartBtn.disabled = false;
  }

  draw();
}

function startGame() {
  canvas = document.getElementById('canvas');
  const restartBtn = document.getElementById('restart');
  if (!canvas || !restartBtn) return;
  ctx = canvas.getContext('2d');
  if (!ctx) return;

  updateMargins();

  canvas.addEventListener('click', (e) => {
    if (animating || board.length === 0) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    const mx = (e.clientX - rect.left) * scaleX;
    const my = (e.clientY - rect.top) * scaleY;
    const idx = hitTest(mx, my);
    if (idx === -1) return;
    board[idx].flipped = true;
    flipped.push(idx);
    if (flipped.length === 2) checkMatch();
  });

  restartBtn.addEventListener('click', init);
  init();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', startGame);
} else {
  startGame();
}
