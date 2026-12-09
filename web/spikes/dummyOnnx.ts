/**
 * Gera em memória um modelo ONNX com pesos aleatórios e o formato previsto no ADR-0006,
 * para medir o tempo de inferência antes de existir o modelo treinado (spike #2).
 *
 * Arquitetura (entrada [1, T, F]):
 *   Transpose → [1, F, T]
 *   Conv1d F→C (k=5) → Relu → Conv1d C→C (k=5) → Relu
 *   Transpose → [T, 1, C] → GRU bidirecional (H) → estado final [2, 1, H]
 *   Reshape [1, 2H] → MatMul [2H, K] → Add → logits [1, K]
 *
 * Com os valores padrão (T=30, F=150, C=128, H=384, K=21): ~1,4 M parâmetros, ~5,6 MB.
 * O protobuf é escrito à mão: são poucos campos e assim o spike não depende de Python.
 */

export interface DummyModelSpec {
  frames: number
  features: number
  channels: number
  hidden: number
  classes: number
}

export const DEFAULT_SPEC: DummyModelSpec = { frames: 30, features: 150, channels: 128, hidden: 384, classes: 21 }

// ---------- protobuf mínimo ----------

class Writer {
  #chunks: Uint8Array[] = []
  #size = 0

  #push(bytes: Uint8Array) {
    this.#chunks.push(bytes)
    this.#size += bytes.length
  }

  varint(value: number | bigint) {
    let v = BigInt.asUintN(64, BigInt(value))
    const out: number[] = []
    while (v >= 0x80n) {
      out.push(Number((v & 0x7fn) | 0x80n))
      v >>= 7n
    }
    out.push(Number(v))
    this.#push(Uint8Array.from(out))
    return this
  }

  tag(field: number, wire: 0 | 2 | 5) {
    return this.varint((field << 3) | wire)
  }

  int(field: number, value: number) {
    return this.tag(field, 0).varint(value)
  }

  bytes(field: number, value: Uint8Array) {
    this.tag(field, 2).varint(value.length)
    this.#push(value)
    return this
  }

  string(field: number, value: string) {
    return this.bytes(field, new TextEncoder().encode(value))
  }

  message(field: number, build: (w: Writer) => void) {
    const inner = new Writer()
    build(inner)
    return this.bytes(field, inner.finish())
  }

  finish(): Uint8Array {
    const out = new Uint8Array(this.#size)
    let offset = 0
    for (const chunk of this.#chunks) {
      out.set(chunk, offset)
      offset += chunk.length
    }
    return out
  }
}

// ---------- ONNX ----------

const FLOAT = 1
const INT64 = 7
const ATTR_INT = 2
const ATTR_STRING = 3
const ATTR_INTS = 7

type Attr = { name: string; int?: number; ints?: number[]; string?: string }

interface Node {
  op: string
  inputs: string[]
  outputs: string[]
  attrs?: Attr[]
}

interface Tensor {
  name: string
  dims: number[]
  type: typeof FLOAT | typeof INT64
  data: Float32Array | BigInt64Array
}

function writeAttr(w: Writer, a: Attr) {
  w.string(1, a.name)
  if (a.int !== undefined) w.int(3, a.int).int(20, ATTR_INT)
  else if (a.ints) {
    for (const v of a.ints) w.int(8, v)
    w.int(20, ATTR_INTS)
  } else if (a.string !== undefined) w.string(4, a.string).int(20, ATTR_STRING)
}

function writeValueInfo(w: Writer, name: string, dims: number[]) {
  w.string(1, name)
  w.message(2, (type) =>
    type.message(1, (tensor) => {
      tensor.int(1, FLOAT)
      tensor.message(2, (shape) => {
        for (const d of dims) shape.message(1, (dim) => dim.int(1, d))
      })
    }),
  )
}

function encodeModel(nodes: Node[], tensors: Tensor[], input: [string, number[]], output: [string, number[]]) {
  const w = new Writer()
  w.int(1, 8) // ir_version
  w.string(2, 'traduzlibra-spike')
  w.message(8, (op) => op.string(1, '').int(2, 17)) // opset 17
  w.message(7, (g) => {
    for (const n of nodes) {
      g.message(1, (nw) => {
        for (const i of n.inputs) nw.string(1, i)
        for (const o of n.outputs) nw.string(2, o)
        nw.string(4, n.op)
        for (const a of n.attrs ?? []) nw.message(5, (aw) => writeAttr(aw, a))
      })
    }
    g.string(2, 'dummy')
    for (const t of tensors) {
      g.message(5, (tw) => {
        for (const d of t.dims) tw.int(1, d)
        tw.int(2, t.type)
        tw.string(8, t.name)
        tw.bytes(9, new Uint8Array(t.data.buffer, t.data.byteOffset, t.data.byteLength))
      })
    }
    g.message(11, (vi) => writeValueInfo(vi, ...input))
    g.message(12, (vi) => writeValueInfo(vi, ...output))
  })
  return w.finish()
}

function randomWeights(name: string, dims: number[]): Tensor {
  const size = dims.reduce((a, b) => a * b, 1)
  const data = new Float32Array(size)
  const scale = 1 / Math.sqrt(dims[dims.length - 1])
  for (let i = 0; i < size; i++) data[i] = (Math.random() * 2 - 1) * scale
  return { name, dims, type: FLOAT, data }
}

export interface DummyModel {
  bytes: Uint8Array
  parameters: number
  inputName: string
  inputDims: number[]
  outputName: string
}

export function buildDummyModel(spec: DummyModelSpec = DEFAULT_SPEC): DummyModel {
  const { frames: T, features: F, channels: C, hidden: H, classes: K } = spec

  const tensors: Tensor[] = [
    randomWeights('conv1_w', [C, F, 5]),
    randomWeights('conv1_b', [C]),
    randomWeights('conv2_w', [C, C, 5]),
    randomWeights('conv2_b', [C]),
    randomWeights('gru_w', [2, 3 * H, C]),
    randomWeights('gru_r', [2, 3 * H, H]),
    randomWeights('gru_b', [2, 6 * H]),
    randomWeights('fc_w', [2 * H, K]),
    randomWeights('fc_b', [K]),
    { name: 'flat_shape', dims: [2], type: INT64, data: BigInt64Array.from([1n, BigInt(2 * H)]) },
  ]

  const conv = (x: string, w: string, b: string, y: string): Node => ({
    op: 'Conv',
    inputs: [x, w, b],
    outputs: [y],
    attrs: [
      { name: 'kernel_shape', ints: [5] },
      { name: 'pads', ints: [2, 2] },
    ],
  })

  const nodes: Node[] = [
    { op: 'Transpose', inputs: ['points'], outputs: ['x_nct'], attrs: [{ name: 'perm', ints: [0, 2, 1] }] },
    conv('x_nct', 'conv1_w', 'conv1_b', 'c1'),
    { op: 'Relu', inputs: ['c1'], outputs: ['r1'] },
    conv('r1', 'conv2_w', 'conv2_b', 'c2'),
    { op: 'Relu', inputs: ['c2'], outputs: ['r2'] },
    { op: 'Transpose', inputs: ['r2'], outputs: ['x_tnc'], attrs: [{ name: 'perm', ints: [2, 0, 1] }] },
    {
      op: 'GRU',
      inputs: ['x_tnc', 'gru_w', 'gru_r', 'gru_b'],
      outputs: ['', 'gru_h'],
      attrs: [
        { name: 'hidden_size', int: H },
        { name: 'direction', string: 'bidirectional' },
      ],
    },
    { op: 'Reshape', inputs: ['gru_h', 'flat_shape'], outputs: ['flat'] },
    { op: 'MatMul', inputs: ['flat', 'fc_w'], outputs: ['fc'] },
    { op: 'Add', inputs: ['fc', 'fc_b'], outputs: ['logits'] },
  ]

  const parameters = tensors.filter((t) => t.type === FLOAT).reduce((n, t) => n + t.data.length, 0)
  const inputDims = [1, T, F]
  return {
    bytes: encodeModel(nodes, tensors, ['points', inputDims], ['logits', [1, K]]),
    parameters,
    inputName: 'points',
    inputDims,
    outputName: 'logits',
  }
}
