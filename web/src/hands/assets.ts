/**
 * Onde buscar os arquivos pesados do MediaPipe e do ONNX Runtime (ADR-0005, ADR-0006).
 *
 * WASM e modelos não entram no bundle: são baixados só quando a câmera liga e ficam no
 * cache do navegador. As versões dos endereços precisam ser as mesmas dos pacotes npm
 * (assets.test.ts confere). Os domínios estão listados na CSP do ADR-0011.
 */

export const MEDIAPIPE_VERSION = '1.3.0'
export const ONNXRUNTIME_VERSION = '1.31.1'

export const MEDIAPIPE_WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`
export const ONNXRUNTIME_WASM_URL = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ONNXRUNTIME_VERSION}/dist/`

const MODELS = 'https://storage.googleapis.com/mediapipe-models'
export const HAND_MODEL_URL = `${MODELS}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`
export const POSE_MODEL_URL = `${MODELS}/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task`
