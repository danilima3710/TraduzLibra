/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MEDIAPIPE_VERSION, ONNXRUNTIME_VERSION } from './assets'

// O vitest roda a partir de web/.
const installed = (name: string) =>
  JSON.parse(readFileSync(join(process.cwd(), 'node_modules', name, 'package.json'), 'utf8')).version

describe('assets', () => {
  it('os endereços do WASM usam a mesma versão dos pacotes instalados', () => {
    expect(MEDIAPIPE_VERSION).toBe(installed('@mediapipe/tasks-vision'))
    expect(ONNXRUNTIME_VERSION).toBe(installed('onnxruntime-web'))
  })
})
