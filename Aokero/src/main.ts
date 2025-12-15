import { defaultSettings, BUILD_TARGET } from './config';
import { detectCapabilities } from './capability';
import { runMicroBenchmark } from './benchmark';
import { detectContentFromCanvas } from './content';
import { route } from './router';
import { fetchModel, storageUsage, clearModelCache } from './cache';
import { createTiles, blendTile } from './tiling';
import { WorkerPool } from './workerPool';
import { ModelEntry, RouterDecision, ProgressInfo, ContentProfile } from './types';

const app = document.getElementById('app')!;
let currentImage: HTMLImageElement | null = null;
let originalCanvas: HTMLCanvasElement | null = null;
let outputCanvas: HTMLCanvasElement | null = null;
let workerPool: WorkerPool<any> | null = null;
let registry: ModelEntry[] = [];
let aborter: AbortController | null = null;
let paused = false;

async function loadRegistry() {
  const res = await fetch('/model-registry.json');
  registry = await res.json();
}

function createLayout() {
  app.innerHTML = `
    <div class="panel">
      <h1>Aokero Dual-Product On-Device Upscaler (${BUILD_TARGET})</h1>
      <div class="controls">
        <div><label>Mode</label><select id="mode"><option value="auto">Auto</option><option value="ultra">ULTRA</option><option value="essential">ESSENTIAL</option></select></div>
        <div><label>Content</label><select id="content"><option value="auto">Auto</option><option value="photo">Photo</option><option value="anime">Anime</option><option value="text-ui">Text/UI</option><option value="face">Face</option><option value="mixed">Mixed</option></select></div>
        <div><label>Priority</label><select id="priority"><option value="quality">Best Quality</option><option value="balanced" selected>Balanced</option><option value="fast">Fast</option></select></div>
        <div><label>Scale</label><select id="scale"><option value="auto">Auto</option><option value="2">x2</option><option value="4">x4</option></select></div>
      </div>
      <div class="controls">
        <div><label>Tile Size Override</label><input type="number" id="tile" placeholder="auto"></div>
        <div><label>Overlap Override</label><input type="number" id="overlap" placeholder="auto"></div>
        <div><label>Feather Override</label><input type="number" id="feather" placeholder="auto"></div>
        <div><label>Worker Count</label><input type="number" id="workers" value="${defaultSettings.workerCount}" min="1" max="8"></div>
      </div>
      <div class="controls">
        <div><label>Output format</label><select id="format"><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select></div>
        <div><label>JPEG Quality</label><input type="range" id="jpegQ" min="0.5" max="1" step="0.01" value="0.92"></div>
        <div><label>Two-pass</label><input type="checkbox" id="twoPass"></div>
      </div>
      <div class="controls">
        <div><label>Load image</label><input type="file" id="file" accept="image/*"></div>
        <div><label>Drag & drop</label><div id="drop" style="padding:12px;border:1px dashed #345; text-align:center">Drop image here</div></div>
        <div><label>Cache Control</label><button id="clearCache">Clear cached models</button></div>
      </div>
      <div class="status" id="status"></div>
      <div class="progress-bar"><span id="progress" style="width:0%"></span></div>
      <div class="preview">
        <div><h3>Original</h3><canvas id="orig"></canvas></div>
        <div><h3>Upscaled</h3><canvas id="out"></canvas></div>
      </div>
      <div class="alert" id="warnings"></div>
      <div class="alert" id="offline">Offline ready. Models cached stay on-device.</div>
      <div class="toggle-row"><input type="checkbox" id="seams"><label for="seams">Tile debug overlay</label></div>
    </div>
  `;
}

function updateStatus(text: string) {
  (document.getElementById('status')!).textContent = text;
}

function setProgress(done: number, total: number) {
  const pct = total === 0 ? 0 : Math.round(done / total * 100);
  (document.getElementById('progress') as HTMLElement).style.width = `${pct}%`;
}

async function handleFile(file: File) {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  await img.decode();
  currentImage = img;
  originalCanvas = document.getElementById('orig') as HTMLCanvasElement;
  const ctx = originalCanvas.getContext('2d')!;
  originalCanvas.width = img.naturalWidth;
  originalCanvas.height = img.naturalHeight;
  ctx.drawImage(img, 0, 0);
  outputCanvas = document.getElementById('out') as HTMLCanvasElement;
  outputCanvas.width = img.naturalWidth;
  outputCanvas.height = img.naturalHeight;
  updateStatus(`Loaded ${img.naturalWidth}x${img.naturalHeight}`);
}

async function loadModel(decision: RouterDecision): Promise<ModelEntry | null> {
  const entry = registry.find((m) => m.model_id === decision.model_id) || null;
  if (!entry || entry.file_path === 'builtin') return entry;
  await fetchModel(entry, (p) => setProgress(Math.round(p * 20), 100));
  return entry;
}

async function runUpscale() {
  if (!currentImage || !originalCanvas) return;
  paused = false;
  aborter = new AbortController();
  updateStatus('Detecting device capabilities...');
  const capability = await detectCapabilities();
  const bench = await runMicroBenchmark(capability.webgpu ? 'webgpu' : 'wasm');
  const content = detectContentFromCanvas(originalCanvas);
  const mode = (document.getElementById('mode') as HTMLSelectElement).value as any;
  const requestedScale = (document.getElementById('scale') as HTMLSelectElement).value as any;
  const priority = (document.getElementById('priority') as HTMLSelectElement).value as any;
  const decision = route({
    capability,
    mode,
    benchmark: bench,
    registry,
    content,
    requestedScale: requestedScale === 'auto' ? 'auto' : Number(requestedScale) as any,
    priority,
    image: { width: currentImage.naturalWidth, height: currentImage.naturalHeight }
  });
  const tileOverride = Number((document.getElementById('tile') as HTMLInputElement).value) || decision.tiling.tile_size;
  decision.tiling.tile_size = tileOverride;
  const overlapOverride = Number((document.getElementById('overlap') as HTMLInputElement).value);
  if (!isNaN(overlapOverride)) decision.tiling.overlap = overlapOverride;
  const featherOverride = Number((document.getElementById('feather') as HTMLInputElement).value);
  if (!isNaN(featherOverride)) decision.tiling.feather = featherOverride;
  const warningsDiv = document.getElementById('warnings')!;
  warningsDiv.textContent = decision.warnings.join(' ') || 'No warnings';
  updateStatus(`Chosen ${decision.product} / ${decision.backend} / ${decision.model_id} scale x${decision.scale}`);
  const model = await loadModel(decision);
  const tiles = createTiles((originalCanvas.getContext('2d')!).getImageData(0,0,originalCanvas.width,originalCanvas.height), decision);
  const total = tiles.length;
  let done = 0;
  const outCtx = outputCanvas!.getContext('2d')!;
  const temp = outCtx.createImageData(outputCanvas!.width, outputCanvas!.height);
  const size = Number((document.getElementById('workers') as HTMLInputElement).value) || defaultSettings.workerCount;
  workerPool?.terminate();
  workerPool = new WorkerPool(new URL('./workers/inferenceWorker.ts', import.meta.url).toString(), size);
  const promises = tiles.map((tile, idx) => workerPool!.run({ id: `${idx}`, tile: tile.data, config: decision, model }));
  for await (const res of promises) {
    if (aborter?.signal.aborted) break;
    if (paused) {
      await new Promise((r) => {
        const i = setInterval(() => { if (!paused) { clearInterval(i); r(null); } }, 200);
      });
    }
    blendTile(temp, res.tile, tiles[Number(res.id)], decision.tiling.feather);
    done++;
    setProgress(done, total);
    updateStatus(`Processing ${done}/${total} tiles`);
  }
  outCtx.putImageData(temp, 0, 0);
  updateStatus('Upscale complete');
}

function setupInteractions() {
  const fileInput = document.getElementById('file') as HTMLInputElement;
  fileInput.onchange = () => { if (fileInput.files?.[0]) handleFile(fileInput.files[0]); };
  const drop = document.getElementById('drop')!;
  drop.ondragover = (e) => { e.preventDefault(); drop.style.borderColor = '#6ee7b7'; };
  drop.ondragleave = () => { drop.style.borderColor = '#345'; };
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.style.borderColor = '#345';
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  };
  document.getElementById('clearCache')!.onclick = async () => {
    await clearModelCache();
    updateStatus('Cache cleared');
  };
  const startBtn = document.createElement('button');
  startBtn.textContent = 'Run Upscale';
  startBtn.onclick = () => runUpscale();
  const pauseBtn = document.createElement('button');
  pauseBtn.textContent = 'Pause/Resume';
  pauseBtn.onclick = () => { paused = !paused; };
  const cancelBtn = document.createElement('button');
  cancelBtn.textContent = 'Cancel';
  cancelBtn.onclick = () => { aborter?.abort(); workerPool?.terminate(); updateStatus('Cancelled'); };
  const status = document.getElementById('status')!;
  status.parentElement?.append(startBtn, pauseBtn, cancelBtn);
}

async function init() {
  createLayout();
  setupInteractions();
  await loadRegistry();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/service-worker.js');
  }
  const usage = await storageUsage();
  document.getElementById('warnings')!.insertAdjacentText('beforeend', ` | Cached model size ${(usage/1024/1024).toFixed(1)} MB`);
}

init();
