// Browser-backed terminal for the visual audit. JSON requests arrive from run.py.
const path = require('node:path');
const readline = require('node:readline');
const { chromium } = require('playwright');
const pty = require('node-pty');

let browser, page, child, died, exited, writes, readError;
let generation = 0;
async function stop() {
  generation++;
  if (child && !died) {
    child.kill();
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {}
    }, 2000);
    try {
      await exited;
    } finally {
      clearTimeout(timer);
    }
  }
  if (page) await page.close();
  page = child = undefined;
}

async function start({ argv, env, cwd, cols, rows }) {
  await stop();
  if (!browser) browser = await chromium.launch();
  page = await browser.newPage({ viewport: { width: 1600, height: 2100 } });
  await page.setContent('<body style="margin:0;background:#000"><div id="screen"></div></body>');
  const entry = require.resolve('@xterm/xterm');
  await page.addStyleTag({ path: path.resolve(path.dirname(entry), '../css/xterm.css') });
  await page.addScriptTag({ path: entry });
  const token = generation;
  await page.exposeFunction('input', (s) => {
    if (child && token === generation) child.write(s);
  });
  await page.evaluate(
    ({ cols, rows }) => {
      window.term = new Terminal({
        cols,
        rows,
        fontSize: 14,
        fontFamily: 'monospace',
        cursorBlink: false,
        scrollback: 2000,
        theme: { background: '#000000', foreground: '#ffffff' },
      });
      term.open(document.querySelector('#screen'));
      term.onData(window.input);
      window.visibleLines = () => {
        const buffer = term.buffer.active;
        return Array.from(
          { length: term.rows },
          (_, row) => buffer.getLine(buffer.viewportY + row)?.translateToString(true, 0, term.cols) || '',
        );
      };
    },
    { cols, rows },
  );
  died = false;
  readError = undefined;
  writes = Promise.resolve();
  child = pty.spawn(argv[0], argv.slice(1), {
    name: 'xterm-256color',
    cols,
    rows,
    cwd,
    env: { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor' },
  });
  const owner = page;
  child.onData((chunk) => {
    if (generation !== token) return;
    writes = writes
      .then(() => owner.evaluate((chunk) => new Promise((resolve) => term.write(chunk, resolve)), chunk))
      .catch((error) => {
        if (generation === token) readError = error;
      });
  });
  exited = new Promise((resolve) =>
    child.onExit(() => {
      if (generation === token) died = true;
      resolve();
    }),
  );
}

async function handle(req) {
  if (req.op === 'start') {
    await start(req);
    return;
  }
  if (req.op === 'stop') {
    await stop();
    return;
  }
  if (readError) throw readError;
  if (req.op === 'write') {
    child.write(req.value);
    return;
  }
  if (req.op === 'resize') {
    await page.evaluate(([c, r]) => term.resize(c, r), [req.cols, req.rows]);
    child.resize(req.cols, req.rows);
    return;
  }
  if (req.op === 'read') {
    const text = await page.evaluate(() => visibleLines().join('\n'));
    return { text, died };
  }
  if (req.op === 'save') {
    const screen = page.locator('.xterm-screen');
    const png = await screen.screenshot({ path: req.file, timeout: 10000 });
    // Inspect pixels of cells that contain diagram text, after the browser has rasterized the font.
    // Sample rendered text and connector cells separately from their terminal character codes.
    return page.evaluate(
      async ({ base64, inspect, streaming }) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + base64;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const pixels = ctx.getImageData(0, 0, img.width, img.height).data;
        const w = img.width / term.cols,
          h = img.height / term.rows;
        const buf = term.buffer.active;
        const lines = visibleLines();
        const first = lines.findLastIndex((line) => line.trim().replace(/^[●•]\s*/, '') === 'MVA_BEGIN') + 1;
        let end = lines.findIndex((line, i) => i >= first && line.trim() === 'MVA_END');
        if (streaming && end < 0) {
          // The footer remains visible while the model writes. Measure the first drawing only.
          const label = lines.findIndex((line, i) => i >= first && line.includes('Sprocket'));
          end = lines.findIndex((line, i) => i > label && !line.trim());
        }
        const last = inspect && first ? (end < 0 ? term.rows - 1 : end - 1) : -1;
        let cells = 0,
          invisible = 0,
          examples = [];
        for (let r = first; r <= last && r < term.rows; r++) {
          const line = buf.getLine(buf.viewportY + r);
          for (let c = 0; c < term.cols; c++) {
            const glyph = line?.getCell(c)?.getChars();
            if (!glyph || !/^[A-Za-z0-9\u2190-\u21ff\u2500-\u257f▲▼▶◀►◄]$/u.test(glyph)) continue;
            let min = 255,
              max = 0;
            for (let y = Math.ceil(r * h); y < Math.floor((r + 1) * h); y++)
              for (let x = Math.ceil(c * w); x < Math.floor((c + 1) * w); x++) {
                const i = 4 * (y * img.width + x);
                const v = 0.2126 * pixels[i] + 0.7152 * pixels[i + 1] + 0.0722 * pixels[i + 2];
                min = Math.min(min, v);
                max = Math.max(max, v);
              }
            cells++;
            if (max - min < 12) {
              invisible++;
              if (examples.length < 4) examples.push({ r, c, glyph });
            }
          }
        }
        return { text: lines.join('\n'), cells, invisible, examples };
      },
      { base64: png.toString('base64'), inspect: req.inspect, streaming: req.streaming },
    );
  }
  throw new Error('Unknown terminal operation: ' + req.op);
}

(async () => {
  try {
    for await (const line of readline.createInterface({ input: process.stdin })) {
      let release;
      try {
        const request = JSON.parse(line);
        const previous = writes;
        if (request.op === 'save') {
          // Freeze terminal writes while Chromium rasterizes the frame and reads its cells.
          writes = new Promise((resolve) => {
            release = resolve;
          });
        }
        await previous;
        process.stdout.write(JSON.stringify({ ok: true, result: await handle(request) }) + '\n');
      } catch (err) {
        process.stdout.write(JSON.stringify({ ok: false, error: String(err) }) + '\n');
      } finally {
        if (release) release();
      }
    }
  } finally {
    await stop();
    if (browser) await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
