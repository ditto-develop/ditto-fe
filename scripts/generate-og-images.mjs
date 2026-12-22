/**
 * 링크 미리보기(Open Graph·X 카드) 이미지 생성기.
 *
 *   npm run assets:og
 *
 * 결과는 `public/assets/og/` 에 쓰고 커밋한다(메타 태그가 이 주소를 가리킨다). 앱과 같은 Pretendard 로
 * 글자를 그리려고 HTML 을 Chrome headless 로 찍는다 — sharp(librsvg)는 woff2 웹폰트를 쓰지 못한다.
 * Chrome 이 다른 곳에 있으면 CHROME_PATH 로 알려 준다.
 *
 * 문구는 화면에 이미 쓰는 것만 쓴다(다운로드 안내 히어로·웹 퀴즈 시작 화면). 바꾸면 화면과 함께 바꾼다.
 * 웹 퀴즈 이미지에는 참여 인원이 보이는 그림을 넣지 않는다(IMP-3: 화면 어디에도 인원 수를 쓰지 않는다).
 */
import { execFileSync } from "node:child_process";
import { existsSync, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "public/assets/og");
const WIDTH = 1200;
const HEIGHT = 630;
const SCALE = 2;

const CHROME_PATH =
  process.env.CHROME_PATH ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

let sharp;
try {
  sharp = (await import("sharp")).default;
} catch {
  console.error("sharp 를 찾을 수 없다. next 가 의존성으로 끌고 오므로 보통은 `npm ci` 로 해결된다.");
  process.exit(1);
}

if (!existsSync(CHROME_PATH)) {
  console.error(`Chrome 을 찾을 수 없다: ${CHROME_PATH}\nCHROME_PATH=/path/to/chrome npm run assets:og`);
  process.exit(1);
}

/** 디자인 토큰 값(src/styles/token/atomic.css). 바꾸면 함께 바꾼다. */
const COLOR = {
  neutral99: "#F3F1EF", // --color-atomic-neutral-99 (웹 퀴즈 배경)
  neutral95: "#E9E6E2", // --color-atomic-neutral-95 (앱 배경·아이콘 타일)
  neutral30: "#2F2B27", // --color-atomic-neutral-30 (보조 글자)
  common0: "#000000", // --color-atomic-common-0 (강한 글자)
  brickRed60: "#C93D2E", // --color-atomic-brickRed-60 (결과 확률)
};

async function dataUri(relativePath, mime) {
  const buffer = await fs.readFile(path.join(ROOT, relativePath));
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

const font = await dataUri("src/styles/fonts/pretendard/PretendardJPVariable.woff2", "font/woff2");
const wordmark = await dataUri("public/assets/logo/ditto.svg", "image/svg+xml");

function page(body, background) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>
    @font-face { font-family: Pretendard; src: url(${font}) format("woff2"); font-weight: 100 900; }
    * { box-sizing: border-box; margin: 0; }
    html, body { width: ${WIDTH}px; height: ${HEIGHT}px; overflow: hidden; }
    body { position: relative; background: ${background}; font-family: Pretendard, sans-serif;
      color: ${COLOR.common0}; word-break: keep-all; -webkit-font-smoothing: antialiased; }
    .copy { position: absolute; left: 88px; top: 0; bottom: 0; width: 600px;
      display: flex; flex-direction: column; justify-content: center; gap: 28px; }
    .eyebrow { font-size: 26px; font-weight: 600; color: ${COLOR.neutral30}; letter-spacing: -0.01em; }
    .title { font-size: 68px; font-weight: 800; line-height: 1.22; letter-spacing: -0.03em; }
    .body { font-size: 28px; font-weight: 500; line-height: 1.55; color: ${COLOR.neutral30}; letter-spacing: -0.01em; }
    .accent { color: ${COLOR.brickRed60}; }
    .wordmark { width: 128px; height: auto; display: block; }
  </style></head><body>${body}</body></html>`;
}

/** 웹 퀴즈(/play). 시작 화면의 일러스트와 말풍선 속 워드마크를 그대로 옮긴다(WebQuizFlow IntroArtwork 와 같은 비율). */
async function webQuizPage() {
  const intro = await dataUri("public/assets/web-quiz/intro.png", "image/png");
  return page(
    `<div class="copy">
       <img class="wordmark" src="${wordmark}" alt="">
       <div class="title">디토 질문,<br>먼저 <span class="accent">풀어보기</span></div>
       <div class="body">지난주 디토 유저들이 답한 질문 12개.<br>나와 같은 답을 한 사람, 얼마나 될까요?</div>
       <div class="eyebrow">앱 설치 없이 · ditto.pics</div>
     </div>
     <div style="position:absolute; right:56px; top:50%; width:500px; transform:translateY(-50%);">
       <img src="${intro}" alt="" style="display:block; width:100%; height:auto;">
       <img src="${wordmark}" alt="" style="position:absolute; top:26%; left:47%; width:${Math.round((52 / 351) * 500)}px;
         transform:translate(-50%,-50%) rotate(-7deg);">
     </div>`,
    COLOR.neutral99,
  );
}

/** 기본(/ 와 그 밖의 경로). 다운로드 안내 히어로 문구와 퀴즈·매칭 화면. */
async function defaultPage() {
  const quiz = await dataUri("public/assets/download/phone-quiz.webp", "image/webp");
  const match = await dataUri("public/assets/download/phone-match.webp", "image/webp");
  const phone = (src, style) =>
    `<img src="${src}" alt="" style="position:absolute; width:300px; height:auto;
       filter: drop-shadow(0 24px 40px rgba(26,24,21,0.18)); ${style}">`;
  return page(
    `<div class="copy" style="width:560px;">
       <img class="wordmark" src="${wordmark}" alt="">
       <div class="title">퀴즈로 만나는<br>새로운 인연</div>
       <div class="body">매주 12개의 질문에 답하면,<br>나와 같은 답을 고른 사람과<br>대화가 시작돼요.</div>
     </div>
     ${phone(match, "right:64px; top:112px; transform:rotate(6deg);")}
     ${phone(quiz, "right:300px; top:64px; transform:rotate(-4deg);")}`,
    COLOR.neutral95,
  );
}

async function render(name, html) {
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "ditto-og-"));
  const htmlPath = path.join(workDir, `${name}.html`);
  const shotPath = path.join(workDir, `${name}.png`);
  await fs.writeFile(htmlPath, html);

  execFileSync(CHROME_PATH, [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    `--force-device-scale-factor=${SCALE}`,
    `--window-size=${WIDTH},${HEIGHT}`,
    "--virtual-time-budget=5000",
    `--screenshot=${shotPath}`,
    `file://${htmlPath}`,
  ], { stdio: "ignore" });

  await fs.mkdir(OUT_DIR, { recursive: true });
  const outPath = path.join(OUT_DIR, `${name}.png`);
  // 2배로 찍어 줄이면 글자 가장자리가 고르다. 미리보기 규격 1200×630 으로 맞춘다.
  await sharp(shotPath)
    .resize(WIDTH, HEIGHT, { fit: "cover", position: "top" })
    .png({ compressionLevel: 9, palette: false })
    .toFile(outPath);
  await fs.rm(workDir, { recursive: true, force: true });

  const { size } = await fs.stat(outPath);
  console.log(`  public/assets/og/${name}.png  ${WIDTH}×${HEIGHT}  ${Math.round(size / 1024)}KB`);
}

console.log("Open Graph 이미지:");
await render("web-quiz", await webQuizPage());
await render("ditto", await defaultPage());
