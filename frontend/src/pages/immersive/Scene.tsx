import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html } from '@react-three/drei'
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
export type ScenePhases = { hero: number; process: number; globe: number; demo: number; product: number; final: number; processProgress: number }
type SceneProps = {
  stages: React.MutableRefObject<ScenePhases>
  pointer: React.MutableRefObject<{ x: number; y: number }>
  globeRotation: React.MutableRefObject<number>
  processVisual: React.RefObject<HTMLDivElement | null>
  globeVisual: React.RefObject<HTMLDivElement | null>
  reducedMotion: boolean
  renderActive: boolean
  onContextLost: () => void
}
const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value))
const smooth = (a: number, b: number, value: number) => { const t = clamp((value - a) / (b - a)); return t * t * (3 - 2 * t) }
function anchor(group: THREE.Group | null, element: HTMLDivElement | null, camera: THREE.Camera, size: { width: number; height: number }, widthInWorld: number) {
  if (!group || !element || !(camera instanceof THREE.PerspectiveCamera)) return false
  const rect = element.getBoundingClientRect()
  if (rect.bottom < 0 || rect.top > size.height) return false
  const viewHeight = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z
  const scale = viewHeight / size.height
  group.position.set((rect.left + rect.width / 2 - size.width / 2) * scale, (size.height / 2 - rect.top - rect.height / 2) * scale, 0)
  group.scale.setScalar(Math.min(rect.width * scale / widthInWorld, rect.height * scale / (widthInWorld * 0.65), 1.2))
  return true
}
function seededRandom(seed: number) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296 } }
const particleVertex = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 aTarget;
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uAssembly;
  varying float vGlow;
  varying float vDepth;
  void main() {
    vec3 drift = aStart + vec3(
      sin(uTime * 0.24 + aPhase * 6.2831) * 0.20,
      cos(uTime * 0.19 + aPhase * 8.1) * 0.15,
      sin(uTime * 0.16 + aPhase * 5.3) * 0.12
    );
    vec3 p = mix(drift, aTarget, uAssembly);
    float envelope = pow(max(0.0, 1.0 - abs(aTarget.x) / 4.25), 0.65);
    p.y += sin(aTarget.x * 1.65 - uTime * 1.05 + aTarget.z * 0.72) * 0.14 * envelope * uAssembly;
    p.z += sin(aTarget.x * 0.85 + uTime * 0.5) * 0.055 * uAssembly;
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = min(7.0, aSize * (15.0 / max(1.0, -view.z)));
    vDepth = clamp((aTarget.z + 1.2) / 2.4, 0.0, 1.0);
    vGlow = (0.73 + 0.23 * vDepth) * uAssembly;
  }
`
const particleFragment = /* glsl */ `
  uniform float uAssembly;
  uniform float uOpacity;
  varying float vGlow;
  varying float vDepth;
  void main() {
    float radius = length(gl_PointCoord - vec2(0.5));
    float core = 1.0 - smoothstep(0.05, 0.27, radius);
    float halo = 1.0 - smoothstep(0.12, 0.50, radius);
    vec3 violet = mix(vec3(0.43, 0.22, 0.72), vec3(0.76, 0.65, 0.98), vDepth);
    gl_FragColor = vec4(violet * (core * 0.95 + halo * 0.14), halo * vGlow * uOpacity);
  }
`

function ParticleField({ pointer, reducedMotion }: Pick<SceneProps, 'pointer' | 'reducedMotion'>) {
  const group = useRef<THREE.Group>(null)
  const points = useRef<THREE.Points>(null)
  const material = useRef<THREE.ShaderMaterial>(null)
  const { camera, size, invalidate } = useThree()
  const geometry = useMemo(() => {
    const count = window.innerWidth < 700 ? 1450 : 2800
    const random = seededRandom(0x7a1bbadd)
    const starts = new Float32Array(count * 3)
    const targets = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const phases = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const lane = i % 7 - 3
      const k = i * 3
      const angle = random() * Math.PI * 2
      const radius = 2 + Math.sqrt(random()) * 4
      starts[k] = Math.cos(angle) * radius
      starts[k + 1] = Math.sin(angle) * radius * 0.65
      starts[k + 2] = (random() - 0.5) * 3
      const x = ((Math.floor(i / 7) + random() * 0.72) / Math.ceil(count / 7) - 0.5) * 8.3
      const envelope = Math.pow(Math.max(0, 1 - Math.abs(x) / 4.25), 0.65)
      targets[k] = x
      targets[k + 1] = (Math.sin(x * 1.55 + lane * 0.19) * 0.88 + Math.sin(x * 3.2 + lane * 0.13) * 0.18) * envelope + lane * 0.12 + (random() - 0.5) * 0.075
      targets[k + 2] = lane * 0.34 + (random() - 0.5) * 0.12
      sizes[i] = 2.1 + random() * 1.5
      phases[i] = random()
    }
    const result = new THREE.BufferGeometry()
    result.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    result.setAttribute('aStart', new THREE.BufferAttribute(starts, 3))
    result.setAttribute('aTarget', new THREE.BufferAttribute(targets, 3))
    result.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    result.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    result.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30)
    return result
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || !size.width || !size.height) return
    // Frame the target bounds plus the shader's maximum displacement and pointer rotation.
    const bounds = new THREE.Box3().setFromBufferAttribute(geometry.getAttribute('aTarget') as THREE.BufferAttribute)
    const center = bounds.getCenter(new THREE.Vector3())
    const dimensions = bounds.getSize(new THREE.Vector3())
    const maxYaw = 0.065, maxPitch = 0.035, pointPadding = 0.12
    const halfWidth = dimensions.x / 2 + Math.sin(maxYaw) * dimensions.z / 2 + pointPadding
    const halfHeight = dimensions.y / 2 + 0.14 + Math.sin(maxPitch) * dimensions.z / 2 + pointPadding
    const frontDepth = bounds.max.z + Math.sin(maxYaw) * dimensions.x / 2 + Math.sin(maxPitch) * dimensions.y / 2 + 0.055 + pointPadding
    const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const distance = Math.max(halfHeight / tangent, halfWidth / (tangent * (size.width / size.height))) * 1.08
    camera.position.set(center.x, center.y, frontDepth + distance)
    camera.lookAt(center)
    camera.updateProjectionMatrix()
    invalidate()
  }, [camera, geometry, invalidate, size.height, size.width])
  useFrame((state, delta) => {
    if (!material.current || !group.current) return
    const damping = reducedMotion ? 1 : 1 - Math.exp(-delta * 3)
    group.current.rotation.y = THREE.MathUtils.lerp(group.current.rotation.y, reducedMotion ? 0 : pointer.current.x * 0.065, damping)
    group.current.rotation.x = THREE.MathUtils.lerp(group.current.rotation.x, reducedMotion ? 0 : pointer.current.y * 0.035, damping)
    material.current.uniforms.uAssembly.value = 1
    material.current.uniforms.uOpacity.value = 1
    material.current.uniforms.uTime.value = reducedMotion ? 0 : state.clock.elapsedTime
  })
  return <group ref={group}><points ref={points} geometry={geometry} frustumCulled={false}><shaderMaterial ref={material} vertexShader={particleVertex} fragmentShader={particleFragment}
    uniforms={{ uTime: { value: 0 }, uAssembly: { value: 1 }, uOpacity: { value: 1 } }} transparent depthWrite={false}
    blending={THREE.NormalBlending} toneMapped={false} /></points></group>
}

function CameraRig({ stages, reducedMotion }: Pick<SceneProps, 'stages' | 'reducedMotion'>) {
  const { camera } = useThree()
  const destination = useMemo(() => new THREE.Vector3(), [])
  useFrame((_, delta) => {
    const progress = stages.current.processProgress
    const x = 0
    const z = 13.5 - stages.current.process * Math.sin(progress * Math.PI) * 0.6
    const y = 0
    const damping = reducedMotion ? 1 : 1 - Math.exp(-delta * 3.5)
    camera.position.lerp(destination.set(x, y, z), damping)
    camera.lookAt(0, 0, 0)
  }, -1)
  return null
}

function SignalWaves({ stages, processVisual, reducedMotion }: Pick<SceneProps, 'stages' | 'processVisual' | 'reducedMotion'>) {
  const group = useRef<THREE.Group>(null)
  const count = 96
  const geometries = useMemo(() => Array.from({ length: 3 }, () => {
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
    return geometry
  }), [])
  const materials = useMemo(() => [0xa78bfa, 0x7542d9, 0xe3d5ff].map(color => new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })), [])
  const lines = useMemo(() => geometries.map((geometry, i) => new THREE.Line(geometry, materials[i])), [geometries, materials])
  useEffect(() => () => { geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose()) }, [geometries, materials])
  useFrame(state => {
    const visible = stages.current.process
    if (group.current) {
      group.current.visible = visible > 0.01 && anchor(group.current, processVisual.current, state.camera, state.size, 10)
      group.current.rotation.y = reducedMotion ? -0.08 : -0.08 + Math.sin(state.clock.elapsedTime * 0.35) * 0.04
    }
    if (visible < 0.001) {
      materials.forEach(material => { material.opacity = 0 })
      return
    }
    const merge = smooth(0.2, 0.8, stages.current.processProgress)
    const time = reducedMotion ? 0 : state.clock.elapsedTime
    geometries.forEach((geometry, lane) => {
      const positions = geometry.getAttribute('position') as THREE.BufferAttribute
      for (let i = 0; i < count; i++) {
        const x = (i / (count - 1) - 0.5) * 10
        const envelope = Math.exp(-x * x * 0.07)
        const individual = Math.sin(x * (2.1 + lane * 0.3) + time * 1.6) * envelope * 0.32
        const unified = Math.sin(x * 2.4 + time * 1.8) * envelope * 0.54
        positions.setXYZ(i, x, (lane - 1) * (1 - merge) * 1.25 + individual * (1 - merge) + unified * merge, -1.8 + lane * 0.35)
      }
      positions.needsUpdate = true
      materials[lane].opacity = visible * (lane === 2 ? 0.8 : 0.55)
    })
  })
  return <group ref={group} visible={false}>{lines.map((line, i) => <primitive key={i} object={line} />)}</group>
}

// Decorative greetings; this list is separate from live translation capabilities.
const greetings = [
  { language: 'English', text: 'Hello', lang: 'en' },
  { language: 'Hindi', text: 'नमस्ते', lang: 'hi' },
  { language: 'Marathi', text: 'नमस्कार', lang: 'mr' },
  { language: 'Japanese', text: 'こんにちは', lang: 'ja' },
  { language: 'French', text: 'Bonjour', lang: 'fr' },
  { language: 'German', text: 'Hallo', lang: 'de' },
  { language: 'Russian', text: 'Привет', lang: 'ru' },
  { language: 'Chinese', text: '你好', lang: 'zh' },
  { language: 'Korean', text: '안녕하세요', lang: 'ko' },
  { language: 'Spanish', text: 'Hola', lang: 'es' },
  { language: 'Arabic', text: 'مرحباً', lang: 'ar' },
  { language: 'Italian', text: 'Ciao', lang: 'it' },
] as const
const greetingPositions = greetings.map((_, index) => {
  const y = 1 - (index + 0.5) / greetings.length * 2
  const angle = index * 2.399963229728653 + 0.38
  const radius = Math.sqrt(1 - y * y) * 2.9
  return new THREE.Vector3(Math.cos(angle) * radius, y * 2.75, Math.sin(angle) * radius)
})

function Globe({ stages, pointer, globeRotation, globeVisual, reducedMotion }: Pick<SceneProps, 'stages' | 'pointer' | 'globeRotation' | 'globeVisual' | 'reducedMotion'>) {
  const group = useRef<THREE.Group>(null)
  const points = useRef<THREE.InstancedMesh>(null)
  const material = useRef<THREE.MeshBasicMaterial>(null)
  const wireMaterial = useRef<THREE.MeshBasicMaterial>(null)
  const ringMaterials = useRef<THREE.MeshBasicMaterial[]>([])
  const labels = useRef<Array<HTMLDivElement | null>>([])
  const lastLabelUpdate = useRef(-1)
  const projected = useMemo(() => new THREE.Vector3(), [])
  const rotated = useMemo(() => new THREE.Vector3(), [])
  useEffect(() => {
    if (!points.current) return
    const dummy = new THREE.Object3D()
    const total = points.current.count
    for (let i = 0; i < total; i++) {
      const y = 1 - (i / (total - 1)) * 2
      const radius = Math.sqrt(1 - y * y)
      const angle = i * 2.399963229728653
      dummy.position.set(Math.cos(angle) * radius * 2.08, y * 2.08, Math.sin(angle) * radius * 2.08)
      dummy.scale.setScalar(i % 8 === 0 ? 0.055 : 0.027)
      dummy.updateMatrix()
      points.current.setMatrixAt(i, dummy.matrix)
    }
    points.current.instanceMatrix.needsUpdate = true
  }, [])
  useFrame((state, delta) => {
    const visible = stages.current.globe
    if (visible < 0.001) {
      if (group.current) group.current.visible = false
      labels.current.forEach(label => { if (label) label.style.visibility = 'hidden' })
      return
    }
    if (group.current) {
      group.current.visible = visible > 0.01 && anchor(group.current, globeVisual.current, state.camera, state.size, 5.6)
      const target = globeRotation.current + (reducedMotion ? 0 : state.clock.elapsedTime * 0.09 + pointer.current.x * 0.2)
      group.current.rotation.y = reducedMotion ? target : THREE.MathUtils.damp(group.current.rotation.y, target, 2.5, delta)
      group.current.rotation.x = reducedMotion ? 0.16 : THREE.MathUtils.damp(group.current.rotation.x, 0.16 - pointer.current.y * 0.1, 2.5, delta)
    }
    if (material.current) material.current.opacity = visible * 0.9
    if (wireMaterial.current) wireMaterial.current.opacity = visible * 0.13
    ringMaterials.current.forEach(ring => { ring.opacity = visible * 0.42 })
    if (group.current?.visible && (reducedMotion || state.clock.elapsedTime - lastLabelUpdate.current >= 0.04)) {
      lastLabelUpdate.current = state.clock.elapsedTime
      group.current.updateMatrixWorld(true)
      const candidates: Array<{ index: number; depth: number; opacity: number; left: number; right: number; top: number; bottom: number }> = []
      for (let index = 0; index < greetings.length; index++) {
        const label = labels.current[index]
        if (!label) continue
        rotated.copy(greetingPositions[index]).applyQuaternion(group.current.quaternion)
        if (rotated.z < -0.25) continue
        projected.copy(greetingPositions[index]).applyMatrix4(group.current.matrixWorld).project(state.camera)
        const x = (projected.x + 1) * state.size.width / 2
        const y = (1 - projected.y) * state.size.height / 2
        label.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`
        const width = label.offsetWidth || 110
        const height = label.offsetHeight || 40
        const left = x - width / 2, right = x + width / 2, top = y - height / 2, bottom = y + height / 2
        if (left < 8 || right > state.size.width - 8 || top < 8 || bottom > state.size.height - 8) continue
        candidates.push({ index, depth: rotated.z, opacity: visible * smooth(-0.25, 1.1, rotated.z), left, right, top, bottom })
      }
      candidates.sort((a, b) => b.depth - a.depth)
      const selected: typeof candidates = []
      const limit = state.size.width < 600 ? 4 : 7
      for (const candidate of candidates) {
        if (selected.length >= limit) break
        if (selected.some(other => candidate.left < other.right + 10 && candidate.right + 10 > other.left && candidate.top < other.bottom + 10 && candidate.bottom + 10 > other.top)) continue
        selected.push(candidate)
      }
      labels.current.forEach((label, index) => {
        if (!label) return
        label.style.visibility = 'visible'
        label.style.opacity = String(selected.find(item => item.index === index)?.opacity ?? 0)
      })
    }
  })
  return <>
  <group ref={group} visible={false}>
    <mesh><sphereGeometry args={[2.02, 24, 16]} /><meshBasicMaterial ref={wireMaterial} color="#8d64ed" wireframe transparent opacity={0} depthWrite={false} /></mesh>
    <instancedMesh ref={points} args={[undefined, undefined, 180]}><sphereGeometry args={[1, 6, 6]} /><meshBasicMaterial ref={material} color="#c9adff" transparent opacity={0} depthWrite={false} /></instancedMesh>
    {[0, 1, 2].map((i) => <mesh key={i} rotation={[Math.PI * 0.25 + i * 0.55, i * 0.4, i * 0.35]}><torusGeometry args={[2.25, 0.009, 3, 96]} /><meshBasicMaterial ref={node => { if (node) ringMaterials.current[i] = node }} color={i === 1 ? '#bda8eb' : '#7950df'} transparent opacity={0} depthWrite={false} /></mesh>)}
  </group>
  <Html fullscreen style={{ pointerEvents: 'none' }}><div className="globe-label-layer">{greetings.map((greeting, index) => <div key={greeting.lang} ref={node => { labels.current[index] = node }} className="globe-word" data-greeting={greeting.lang} style={{ opacity: 0 }}><span lang={greeting.lang}>{greeting.text}</span><small>{greeting.language}</small></div>)}</div></Html>
  </>
}

function AdaptiveDpr() {
  const setDpr = useThree(state => state.setDpr)
  const maxDpr = window.innerWidth < 700 ? 1.2 : 1.5
  const sample = useRef({ frames: 0, seconds: 0, dpr: Math.min(window.devicePixelRatio || 1, maxDpr), slow: 0, fast: 0 })
  useFrame((_, delta) => {
    const state = sample.current
    state.frames++; state.seconds += delta
    if (state.seconds < 2) return
    const fps = state.frames / state.seconds
    state.slow = fps < 43 ? state.slow + 1 : 0
    state.fast = fps > 57 ? state.fast + 1 : 0
    if (state.slow >= 2 && state.dpr > 1) { state.dpr = Math.max(1, state.dpr - 0.25); setDpr(state.dpr); state.slow = 0 }
    if (state.fast >= 4 && state.dpr < Math.min(window.devicePixelRatio || 1, maxDpr)) { state.dpr = Math.min(maxDpr, state.dpr + 0.25); setDpr(state.dpr); state.fast = 0 }
    state.frames = 0; state.seconds = 0
  })
  return null
}

function Bloom() {
  const { gl, scene, camera, size, viewport } = useThree()
  const composer = useMemo(() => {
    const result = new EffectComposer(gl)
    result.addPass(new RenderPass(scene, camera))
    result.addPass(new UnrealBloomPass(new THREE.Vector2(size.width, size.height), 0.16, 0.18, 0.52))
    return result
  }, [gl, scene, camera])
  useEffect(() => { composer.setPixelRatio(Math.min(viewport.dpr, 1)); composer.setSize(size.width, size.height) }, [composer, size.width, size.height, viewport.dpr])
  useEffect(() => () => composer.dispose(), [composer])
  useFrame((_, delta) => composer.render(delta), 1)
  return null
}

function SceneRefresh({ reducedMotion }: { reducedMotion: boolean }) {
  const invalidate = useThree(state => state.invalidate)
  useEffect(() => {
    if (!reducedMotion) return
    const refresh = () => invalidate()
    window.addEventListener('talkbuddy:scene-update', refresh)
    return () => window.removeEventListener('talkbuddy:scene-update', refresh)
  }, [invalidate, reducedMotion])
  return null
}

function ContextLossFallback({ onContextLost }: { onContextLost: () => void }) {
  const gl = useThree(state => state.gl)
  useEffect(() => {
    const lost = (event: Event) => { event.preventDefault(); onContextLost() }
    gl.domElement.addEventListener('webglcontextlost', lost)
    return () => gl.domElement.removeEventListener('webglcontextlost', lost)
  }, [gl, onContextLost])
  return null
}

export function Scene(props: SceneProps) {
  return <Canvas className="site-canvas" frameloop={props.renderActive ? (props.reducedMotion ? 'demand' : 'always') : 'never'} dpr={[1, window.innerWidth < 700 ? 1.2 : 1.5]} camera={{ fov: 44, near: 0.05, far: 80, position: [0, 0, 13.5] }}
    gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }}>
    <ambientLight intensity={0.6} />
    <pointLight position={[3, 3, 5]} intensity={4} color="#aa7aff" />
    <SignalWaves processVisual={props.processVisual} stages={props.stages} reducedMotion={props.reducedMotion} />
    <Globe stages={props.stages} pointer={props.pointer} globeRotation={props.globeRotation} globeVisual={props.globeVisual} reducedMotion={props.reducedMotion} />
    <CameraRig stages={props.stages} reducedMotion={props.reducedMotion} />
    <SceneRefresh reducedMotion={props.reducedMotion} />
    <ContextLossFallback onContextLost={props.onContextLost} />
    <AdaptiveDpr />
    <Bloom />
  </Canvas>
}

export function HeroWaveform({ pointer, reducedMotion, renderActive, onContextLost }: Pick<SceneProps, 'pointer' | 'reducedMotion' | 'renderActive' | 'onContextLost'>) {
  return <Canvas className="hero-canvas" frameloop={renderActive ? (reducedMotion ? 'demand' : 'always') : 'never'} dpr={[1, window.innerWidth < 700 ? 1.2 : 1.5]}
    camera={{ fov: 44, near: 0.05, far: 80, position: [0, 0, 13.5] }} gl={{ alpha: true, antialias: false, powerPreference: 'high-performance' }}>
    <ParticleField pointer={pointer} reducedMotion={reducedMotion} />
    <SceneRefresh reducedMotion={reducedMotion} />
    <ContextLossFallback onContextLost={onContextLost} />
    <AdaptiveDpr />
  </Canvas>
}
