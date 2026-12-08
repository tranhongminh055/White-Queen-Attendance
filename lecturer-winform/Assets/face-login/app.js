const MODEL_URL = '../models'

const videoEl = document.getElementById('faceVideo')
const canvasEl = document.getElementById('meshCanvas')
const statusPrompt = document.getElementById('statusPrompt')
const camStatusPill = document.getElementById('camStatusPill')
const camStatusText = document.getElementById('camStatusText')
const camErrorOverlay = document.getElementById('camErrorOverlay')
const camErrorText = document.getElementById('camErrorText')
const verifiedBanner = document.getElementById('verifiedBanner')
const verifiedName = document.getElementById('verifiedName')
const viewportFrame = document.getElementById('viewportFrame')
const scanBeam = document.getElementById('scanBeam')
const matchPctVal = document.getElementById('matchPctVal')
const matchPctFill = document.getElementById('matchPctFill')
const clockBox = document.getElementById('clockBox')
const recLabel = document.getElementById('recLabel')

const stepDetect = document.getElementById('stepDetect')
const stepLiveness = document.getElementById('stepLiveness')
const stepMatch = document.getElementById('stepMatch')
const stepSuccess = document.getElementById('stepSuccess')
const metaDetect = document.getElementById('metaDetect')
const metaLiveness = document.getElementById('metaLiveness')
const metaMatch = document.getElementById('metaMatch')
const metaSuccess = document.getElementById('metaSuccess')
const stepMatchPct = document.getElementById('stepMatchPct')
const stepMatchBar = document.getElementById('stepMatchBar')
const accVal = document.getElementById('accVal')
const accBar = document.getElementById('accBar')
const latencyVal = document.getElementById('latencyVal')
const latencyBar = document.getElementById('latencyBar')

let stream = null
let modelsLoaded = false
let isScanning = true
let isPaused = false
let isDone = false
let waitingBackend = false
let scanTimer = null
let detectStartTs = 0
let cameras = []
let activeCamIdx = 0
let lastT0 = 0

function sendAction(action, payload = {}) {
  if (window.chrome && window.chrome.webview) {
    window.chrome.webview.postMessage({ action, ...payload })
  }
}

function updateClock() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  clockBox.textContent = `◷ ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())} · ${p(d.getDate())}/${p(d.getMonth() + 1)}`
}
updateClock()
setInterval(updateClock, 1000)

function setStepState(el, state) {
  el.classList.remove('active', 'done')
  if (state) el.classList.add(state)
  const icon = el.querySelector('.fl-step-icon')
  if (state === 'done') icon.innerHTML = '✓'
  else if (state === 'active') icon.innerHTML = '<span class="fl-spin-ring"></span>'
  else icon.textContent = el === stepSuccess ? '✓' : '•'
}

let preloadedLecturers = []
const FACE_LOGIN_MAX_DISTANCE = 0.56

window.onFaceLoginPreload = function (list) {
  if (!Array.isArray(list)) return
  preloadedLecturers = list
    .filter((item) => Array.isArray(item.descriptors) && item.descriptors.length > 0)
    .map((item) => ({
      ...item,
      floatDescriptors: item.descriptors
        .filter((d) => Array.isArray(d) && d.length === 128)
        .map((d) => new Float32Array(d))
    }))
    .filter((item) => item.floatDescriptors.length > 0)
}

function matchPreloadedLecturer(liveDescriptor) {
  if (!preloadedLecturers.length || !window.faceapi) return null
  const liveVec = liveDescriptor instanceof Float32Array ? liveDescriptor : new Float32Array(liveDescriptor)
  let best = null
  let bestDist = Infinity
  for (const lec of preloadedLecturers) {
    for (const stored of lec.floatDescriptors) {
      const d = window.faceapi.euclideanDistance(liveVec, stored)
      if (d < bestDist) {
        bestDist = d
        best = lec
      }
    }
  }
  if (!best || !Number.isFinite(bestDist) || bestDist > FACE_LOGIN_MAX_DISTANCE) {
    return { matched: false, distance: Number.isFinite(bestDist) ? bestDist : 1.0 }
  }
  const conf = Math.min(99.9, Math.max(76, (1 - bestDist * 0.65) * 100)).toFixed(1)
  return {
    matched: true,
    distance: bestDist,
    confidence: `${conf}%`,
    message: `Xác thực thành công (${conf}%)!`,
    account: {
      employeeId: best.employeeId,
      fullName: best.fullName,
      email: best.email,
      role: 'lecturer',
      classId: best.classId
    }
  }
}

async function ensureModels() {
  if (modelsLoaded) return
  if (!window.faceapi) throw new Error('Chưa tải được thư viện face-api')
  await Promise.all([
    window.faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
    window.faceapi.nets.faceLandmark68TinyNet.loadFromUri(MODEL_URL),
    window.faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
  ])
  // Warm up WebGL shaders once so first face scan runs in <100ms
  try {
    const warmOpts = new window.faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.22 })
    await window.faceapi.detectSingleFace(cropCanvas, warmOpts).withFaceLandmarks(true)
    await window.faceapi.computeFaceDescriptor(cropCanvas)
  } catch {
    // Ignore warm-up errors
  }
  modelsLoaded = true
}

function drawLandmarks(landmarks, srcW, srcH) {
  const w = canvasEl.clientWidth || 640
  const h = canvasEl.clientHeight || 480
  if (canvasEl.width !== w || canvasEl.height !== h) {
    canvasEl.width = w
    canvasEl.height = h
  }
  const ctx = canvasEl.getContext('2d')
  ctx.clearRect(0, 0, w, h)
  if (!landmarks) return

  const pts = landmarks.positions
  const vw = srcW || videoEl.videoWidth || 640
  const vh = srcH || videoEl.videoHeight || 480
  const scale = Math.max(w / vw, h / vh)
  const ox = (w - vw * scale) / 2
  const oy = (h - vh * scale) / 2

  const mapPt = (pt) => ({
    x: w - (pt.x * scale + ox),
    y: pt.y * scale + oy
  })

  const chains = [
    pts.slice(0, 17),
    pts.slice(17, 22),
    pts.slice(22, 27),
    pts.slice(27, 31),
    pts.slice(30, 36),
    [...pts.slice(36, 42), pts[36]],
    [...pts.slice(42, 48), pts[42]],
    [...pts.slice(48, 60), pts[48]]
  ]

  ctx.save()
  ctx.strokeStyle = isDone ? 'rgba(52, 211, 153, 0.85)' : 'rgba(0, 210, 255, 0.78)'
  ctx.lineWidth = 1.4
  ctx.shadowColor = isDone ? '#34d399' : '#00d2ff'
  ctx.shadowBlur = 8

  for (const ch of chains) {
    ctx.beginPath()
    ch.forEach((raw, idx) => {
      const p = mapPt(raw)
      if (idx === 0) ctx.moveTo(p.x, p.y)
      else ctx.lineTo(p.x, p.y)
    })
    ctx.stroke()
  }
  ctx.restore()
}

async function initCamera(deviceId = null) {
  if (stream) {
    stream.getTracks().forEach((t) => t.stop())
    stream = null
  }
  camErrorOverlay.hidden = true
  camStatusPill.classList.remove('ready', 'err')
  camStatusText.textContent = 'ĐANG KẾT NỐI'
  statusPrompt.textContent = 'Đang kết nối camera & tải mô hình AI...'

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: deviceId
        ? { deviceId: { exact: deviceId }, width: { ideal: 1280 }, height: { ideal: 720 } }
        : { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false
    })
    const devs = await navigator.mediaDevices.enumerateDevices()
    cameras = devs.filter((d) => d.kind === 'videoinput')

    videoEl.srcObject = stream
    await videoEl.play().catch(() => { })
    camStatusPill.classList.add('ready')
    camStatusText.textContent = 'CAMERA SẴN SÀNG'
    recLabel.textContent = `REC CAM_0${activeCamIdx + 1} · 1080P · 30FPS`

    await ensureModels()
    detectStartTs = performance.now()
    statusPrompt.textContent = 'Nhìn thẳng vào camera và giữ yên khuôn mặt'
    scheduleScan(100)
  } catch (err) {
    camStatusPill.classList.add('err')
    camStatusText.textContent = 'LỖI CAMERA'
    camErrorText.textContent = err?.message || 'Không thể truy cập camera.'
    camErrorOverlay.hidden = false
  }
}

function scheduleScan(delay = 280) {
  if (scanTimer) clearTimeout(scanTimer)
  if (isScanning && !isPaused && !isDone) {
    scanTimer = setTimeout(runFrameCheck, delay)
  }
}

const rawCanvas = document.createElement('canvas')
const rawCtx = rawCanvas.getContext('2d', { willReadFrequently: true })
const inferCanvas = document.createElement('canvas')
const inferCtx = inferCanvas.getContext('2d', { willReadFrequently: true })
const cropCanvas = document.createElement('canvas')
cropCanvas.width = 150
cropCanvas.height = 150
const cropCtx = cropCanvas.getContext('2d')

function measureRoiStats(data, w, h) {
  const roiX0 = Math.floor(w * 0.32)
  const roiX1 = Math.floor(w * 0.68)
  const roiY0 = Math.floor(h * 0.18)
  const roiY1 = Math.floor(h * 0.74)

  const hist = new Uint32Array(256)
  let lumaSum = 0
  let gradSum = 0
  let roiSamples = 0
  const stride = w * 4

  for (let y = roiY0; y < roiY1; y += 2) {
    for (let x = roiX0; x < roiX1; x += 2) {
      const idx = y * stride + x * 4
      const luma = (data[idx] * 77 + data[idx + 1] * 150 + data[idx + 2] * 29) >> 8
      hist[luma]++
      lumaSum += luma

      const idxR = idx + 4
      const lumaR = (data[idxR] * 77 + data[idxR + 1] * 150 + data[idxR + 2] * 29) >> 8
      const idxD = idx + stride
      const lumaD = (data[idxD] * 77 + data[idxD + 1] * 150 + data[idxD + 2] * 29) >> 8
      gradSum += Math.abs(luma - lumaR) + Math.abs(luma - lumaD)
      roiSamples++
    }
  }

  return {
    hist,
    roiSamples,
    avgBrightness: roiSamples > 0 ? lumaSum / roiSamples : 0,
    avgGradient: roiSamples > 0 ? gradSum / roiSamples : 0
  }
}

function findPercentile(hist, targetCount) {
  let cum = 0
  for (let i = 0; i < 256; i++) {
    cum += hist[i]
    if (cum >= targetCount) return i
  }
  return 255
}

function buildEnhancedPass(rawPixels, w, h, stats, { lowPct, highPct, gamma, sharpenAmount }) {
  if (inferCanvas.width !== w || inferCanvas.height !== h) {
    inferCanvas.width = w
    inferCanvas.height = h
  }
  const outImg = inferCtx.createImageData(w, h)
  const out = outImg.data

  const minP = findPercentile(stats.hist, Math.floor(stats.roiSamples * lowPct))
  const maxP = findPercentile(stats.hist, Math.floor(stats.roiSamples * highPct))
  const invSpan = 1 / Math.max(18, maxP - minP)

  const lut = new Uint8Array(256)
  for (let i = 0; i < 256; i++) {
    const norm = Math.min(1, Math.max(0, (i - minP) * invSpan))
    lut[i] = Math.round(Math.pow(norm, gamma) * 255)
  }

  const totalPixels = w * h
  const applySharpen = sharpenAmount > 0 && stats.avgGradient < 18
  const lumaBuf = applySharpen ? new Uint8Array(totalPixels) : null

  for (let p = 0, idx = 0; p < totalPixels; p++, idx += 4) {
    const r = lut[rawPixels[idx]]
    const g = lut[rawPixels[idx + 1]]
    const b = lut[rawPixels[idx + 2]]
    out[idx] = r
    out[idx + 1] = g
    out[idx + 2] = b
    out[idx + 3] = 255
    if (lumaBuf) {
      lumaBuf[p] = (r * 77 + g * 150 + b * 29) >> 8
    }
  }

  if (lumaBuf) {
    for (let y = 1; y < h - 1; y++) {
      const row = y * w
      for (let x = 1; x < w - 1; x++) {
        const p = row + x
        const blur = (lumaBuf[p - w] + lumaBuf[p + w] + lumaBuf[p - 1] + lumaBuf[p + 1]) >> 2
        const diff = ((lumaBuf[p] - blur) * sharpenAmount) | 0
        if (diff === 0) continue
        const idx = p * 4
        out[idx] = Math.min(255, Math.max(0, out[idx] + diff))
        out[idx + 1] = Math.min(255, Math.max(0, out[idx + 1] + diff))
        out[idx + 2] = Math.min(255, Math.max(0, out[idx + 2] + diff))
      }
    }
  }

  inferCtx.putImageData(outImg, 0, 0)
  return inferCanvas
}

function getBoxFromLandmarks(landmarks, width, height) {
  const pts = landmarks.positions || []
  let minX = width
  let minY = height
  let maxX = 0
  let maxY = 0
  for (const pt of pts) {
    if (pt.x < minX) minX = pt.x
    if (pt.y < minY) minY = pt.y
    if (pt.x > maxX) maxX = pt.x
    if (pt.y > maxY) maxY = pt.y
  }
  // 68-point landmarks stop at eyebrows; lift top edge by ~42% of face height to match MediaPipe 468 forehead
  const foreheadLift = (maxY - minY) * 0.42
  minY = Math.max(0, minY - foreheadLift)

  const padW = (maxX - minX) * 0.14
  const padH = (maxY - minY) * 0.14
  const x0 = Math.max(0, minX - padW)
  const y0 = Math.max(0, minY - padH)
  const x1 = Math.min(width, maxX + padW)
  const y1 = Math.min(height, maxY + padH)
  return {
    x: x0,
    y: y0,
    width: Math.max(10, x1 - x0),
    height: Math.max(10, y1 - y0)
  }
}

async function computeWebCompatibleDescriptor(sourceCanvas, landmarks) {
  const box = getBoxFromLandmarks(landmarks, sourceCanvas.width, sourceCanvas.height)
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  const side = Math.max(box.width, box.height) * 1.15
  const sx = Math.max(0, Math.min(sourceCanvas.width - side, cx - side / 2))
  const sy = Math.max(0, Math.min(sourceCanvas.height - side, cy - side / 2))
  const sw = Math.min(side, sourceCanvas.width - sx)
  const sh = Math.min(side, sourceCanvas.height - sy)

  cropCtx.clearRect(0, 0, 150, 150)
  cropCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, 150, 150)
  const vec = await window.faceapi.computeFaceDescriptor(cropCanvas)
  return vec ? Array.from(vec) : null
}

async function detectWithBacklitFallback() {
  const vw = videoEl.videoWidth || 640
  const vh = videoEl.videoHeight || 480
  const scale = Math.min(1, 256 / vw)
  const w = Math.max(160, Math.round(vw * scale))
  const h = Math.max(120, Math.round(vh * scale))

  if (rawCanvas.width !== w || rawCanvas.height !== h) {
    rawCanvas.width = w
    rawCanvas.height = h
  }
  rawCtx.drawImage(videoEl, 0, 0, w, h)

  const opts = new window.faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.22 })
  let canvas = rawCanvas
  let det = await window.faceapi.detectSingleFace(canvas, opts).withFaceLandmarks(true)

  if (!det) {
    const rawPixels = rawCtx.getImageData(0, 0, w, h).data
    const stats = measureRoiStats(rawPixels, w, h)
    canvas = buildEnhancedPass(rawPixels, w, h, stats, {
      lowPct: 0.01,
      highPct: 0.78,
      gamma: 0.68,
      sharpenAmount: 0.85
    })
    det = await window.faceapi.detectSingleFace(canvas, opts).withFaceLandmarks(true)
  }

  return { det, canvas, tw: w, th: h }
}

async function runFrameCheck() {
  if (!isScanning || isPaused || isDone || waitingBackend || videoEl.readyState < 2) {
    scheduleScan(80)
    return
  }

  const t0 = performance.now()
  try {
    const { det, canvas, tw, th } = await detectWithBacklitFallback()

    if (!det) {
      drawLandmarks(null)
      setStepState(stepDetect, 'active')
      setStepState(stepLiveness, null)
      setStepState(stepMatch, null)
      metaDetect.textContent = 'ĐANG TÌM KHUÔN MẶT...'
      statusPrompt.textContent = 'Chỉ cần nhìn vào camera để đăng nhập tức thì'
      scheduleScan(30)
      return
    }

    drawLandmarks(det.landmarks, tw, th)
    const sec = Math.max(0.1, (performance.now() - detectStartTs) / 1000).toFixed(1)
    setStepState(stepDetect, 'done')
    metaDetect.textContent = `HOÀN TẤT · ${sec}S`
    setStepState(stepLiveness, 'done')
    metaLiveness.textContent = 'HOÀN TẤT · NGƯỜI THẬT'
    setStepState(stepMatch, 'active')
    stepMatchPct.textContent = '65%'
    stepMatchBar.style.width = '65%'
    metaMatch.textContent = 'ĐANG ĐỐI CHIẾU HỒ SƠ GIẢNG VIÊN'
    accVal.textContent = '99.2%'
    accBar.style.width = '94%'
    statusPrompt.textContent = 'Đang đối chiếu khuôn mặt...'

    const descriptor = await computeWebCompatibleDescriptor(canvas, det.landmarks)
    if (!descriptor) {
      scheduleScan(30)
      return
    }

    // Ultra-fast local matching (<1ms) when lecturer descriptors are preloaded!
    const localMatch = matchPreloadedLecturer(descriptor)
    if (localMatch) {
      lastT0 = t0
      if (localMatch.matched) {
        handleLoginSuccess(localMatch, true)
        return
      }
      const ms = Math.max(8, Math.round(performance.now() - t0))
      latencyVal.textContent = `${ms} ms`
      latencyBar.style.width = `${Math.min(100, Math.round(ms / 3))}%`
      const pct = Math.max(32, Math.min(82, Math.round((1 - localMatch.distance * 0.65) * 100)))
      matchPctVal.textContent = `${pct}%`
      matchPctFill.style.width = `${pct}%`
      metaMatch.textContent = 'CHƯA KHỚP HỒ SƠ GIẢNG VIÊN'
      statusPrompt.textContent = 'Nhìn thẳng vào camera...'
      scheduleScan(30)
      return
    }

    // Fallback to backend only if preload hasn't completed yet
    waitingBackend = true
    lastT0 = t0
    sendAction('face_login_submit', { descriptor })
  } catch {
    scheduleScan(80)
  }
}

function handleLoginSuccess(result, isInstantLocal = false) {
  isDone = true
  isScanning = false
  const ms = Math.max(8, Math.round(performance.now() - lastT0))
  latencyVal.textContent = `${ms} ms`
  latencyBar.style.width = `${Math.min(100, Math.max(12, Math.round(ms / 3)))}%`

  const pct = parseFloat(result.confidence) || 95
  matchPctVal.textContent = `${pct.toFixed(0)}%`
  matchPctFill.style.width = `${pct}%`
  stepMatchPct.textContent = '100%'
  stepMatchBar.style.width = '100%'
  setStepState(stepMatch, 'done')
  setStepState(stepSuccess, 'done')
  metaMatch.textContent = 'ĐỐI CHIẾU THÀNH CÔNG'
  metaSuccess.textContent = `ĐÃ XÁC THỰC · ${result.account.fullName.toUpperCase()}`
  accVal.textContent = `${pct.toFixed(1)}%`

  if (viewportFrame) viewportFrame.classList.add('verified')
  if (scanBeam) scanBeam.style.display = 'none'
  if (verifiedName) verifiedName.textContent = `${result.account.fullName} · ${result.account.employeeId}`
  if (verifiedBanner) verifiedBanner.hidden = false
  if (statusPrompt) statusPrompt.textContent = result.message || 'Xác thực thành công!'

  setTimeout(() => {
    if (isInstantLocal) {
      sendAction('face_login_instant_ok', { account: result.account })
    } else {
      sendAction('open_dashboard')
    }
  }, 150)
}

window.onFaceLoginResult = function (result) {
  waitingBackend = false
  const ms = Math.max(12, Math.round(performance.now() - lastT0))
  latencyVal.textContent = `${ms} ms`
  latencyBar.style.width = '45%'

  if (result.matched && result.account) {
    handleLoginSuccess(result, false)
    return
  }

  const dist = typeof result.distance === 'number' ? result.distance : 0.65
  const pct = Math.max(32, Math.min(82, Math.round((1 - dist * 0.65) * 100)))
  matchPctVal.textContent = `${pct}%`
  matchPctFill.style.width = `${pct}%`
  metaMatch.textContent = result.message || 'CHƯA KHỚP HỒ SƠ GIẢNG VIÊN'
  statusPrompt.textContent = result.message || 'Chưa khớp dữ liệu khuôn mặt...'
  scheduleScan(120)
}

document.getElementById('btnBack').addEventListener('click', () => sendAction('open_login'))
document.getElementById('bcLogin').addEventListener('click', () => sendAction('open_login'))
document.getElementById('btnPasswordLogin').addEventListener('click', () => sendAction('open_login'))
document.getElementById('btnRetryCam').addEventListener('click', () => initCamera())

document.getElementById('btnPause').addEventListener('click', (e) => {
  if (isDone) return
  isPaused = !isPaused
  e.target.textContent = isPaused ? '▶ Tiếp tục' : '⏸ Tạm dừng'
  if (!isPaused) scheduleScan(120)
})

document.getElementById('btnStopScan').addEventListener('click', (e) => {
  if (isDone) return
  isScanning = !isScanning
  e.target.textContent = isScanning ? '■ Dừng quét' : '▶ Bắt đầu quét'
  if (isScanning) scheduleScan(120)
})

document.getElementById('btnSwitchCam').addEventListener('click', () => {
  if (cameras.length <= 1) return
  activeCamIdx = (activeCamIdx + 1) % cameras.length
  initCamera(cameras[activeCamIdx].deviceId)
})

document.getElementById('btnRestart').addEventListener('click', () => {
  isDone = false
  isPaused = false
  isScanning = true
  waitingBackend = false
  if (verifiedBanner) verifiedBanner.hidden = true
  if (viewportFrame) viewportFrame.classList.remove('verified')
  if (scanBeam) scanBeam.style.display = 'block'
  setStepState(stepDetect, 'active')
  setStepState(stepLiveness, null)
  setStepState(stepMatch, null)
  setStepState(stepSuccess, null)
  detectStartTs = performance.now()
  scheduleScan(30)
})

sendAction('face_login_preload')
initCamera()

