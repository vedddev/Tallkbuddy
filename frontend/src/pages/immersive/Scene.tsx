import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Html, RoundedBox } from '@react-three/drei'
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { BRAND_BAR_HEIGHTS } from './BrandMark'

type ProductId = 'browser' | 'desktop' | 'widget' | 'intelligence'
type SceneProps = {
  scroll: React.MutableRefObject<number>
  stages: React.MutableRefObject<{ hero: number; process: number; globe: number; product: number; final: number }>
  pointer: React.MutableRefObject<{ x: number; y: number }>
  globeRotation: React.MutableRefObject<number>
  heroVisual: React.RefObject<HTMLDivElement | null>
  activeProduct: ProductId
  reducedMotion: boolean
  renderActive: boolean
  onContextLost: () => void
}
const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value))
const smooth = (a: number, b: number, value: number) => { const t = clamp((value - a) / (b - a)); return t * t * (3 - 2 * t) }
function seededRandom(seed: number) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) | 0; return (seed >>> 0) / 4294967296 } }
const particleVertex = /* glsl */ `
  attribute vec3 aStart;
  attribute vec3 aTarget;
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uAssembly;
  uniform float uScale;
  uniform float uOffsetX;
  uniform float uOffsetY;
  varying float vGlow;
  varying vec2 vScreen;
  void main() {
    vec3 drift = aStart + vec3(
      sin(uTime * 0.24 + aPhase * 6.2831) * 0.20,
      cos(uTime * 0.19 + aPhase * 8.1) * 0.15,
      sin(uTime * 0.16 + aPhase * 5.3) * 0.12
    );
    vec3 p = mix(drift, aTarget, uAssembly);
    p.x *= uScale;
    p.y *= uScale;
    p.xy += vec2(uOffsetX, uOffsetY);
    vec4 view = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * view;
    vScreen = gl_Position.xy / gl_Position.w;
    gl_PointSize = min(7.0, aSize * (15.0 / max(1.0, -view.z)));
    vGlow = 0.58 + 0.42 * uAssembly + 0.09 * sin(aPhase * 29.0 + uTime);
  }
`
const particleFragment = /* glsl */ `
  uniform float uAssembly;
  uniform float uOpacity;
  uniform float uClipActive;
  uniform vec4 uClipRect;
  varying float vGlow;
  varying vec2 vScreen;
  void main() {
    if (uClipActive > 0.5 && (
      vScreen.x < uClipRect.x || vScreen.x > uClipRect.y ||
      vScreen.y < uClipRect.z || vScreen.y > uClipRect.w
    )) discard;
    float radius = length(gl_PointCoord - vec2(0.5));
    float core = 1.0 - smoothstep(0.05, 0.27, radius);
    float halo = 1.0 - smoothstep(0.12, 0.50, radius);
    vec3 violet = mix(vec3(0.42, 0.25, 0.78), vec3(0.82, 0.69, 1.0), uAssembly);
    gl_FragColor = vec4(violet * (core * 1.35 + halo * 0.34), halo * vGlow * uOpacity);
  }
`

function ParticleField({ stages, reducedMotion, heroVisual }: Pick<SceneProps, 'stages' | 'reducedMotion' | 'heroVisual'>) {
  const points = useRef<THREE.Points>(null)
  const material = useRef<THREE.ShaderMaterial>(null)
  const projectedOrigin = useMemo(() => new THREE.Vector3(), [])
  const geometry = useMemo(() => {
    const count = window.innerWidth < 700 ? 1800 : 4800
    const random = seededRandom(0x7a1bbadd)
    const starts = new Float32Array(count * 3)
    const targets = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const phases = new Float32Array(count)
    for (let i = 0; i < count; i++) {
      const bar = i % BRAND_BAR_HEIGHTS.length
      const k = i * 3
      const angle = random() * Math.PI * 2
      const radius = 3 + Math.sqrt(random()) * 7
      starts[k] = Math.cos(angle) * radius
      starts[k + 1] = Math.sin(angle) * radius * 0.65
      starts[k + 2] = (random() - 0.5) * 12
      targets[k] = (bar - 2.5) * 0.86 + (random() - 0.5) * 0.19
      targets[k + 1] = (random() - 0.5) * BRAND_BAR_HEIGHTS[bar] / 5.5
      targets[k + 2] = (random() - 0.5) * 0.18
      sizes[i] = 2 + random() * 2.8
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
  useFrame(state => {
    if (!material.current) return
    const hero = stages.current.hero
    const final = stages.current.final
    const globe = stages.current.globe
    if (points.current) points.current.visible = globe < 0.99
    material.current.uniforms.uAssembly.value = Math.max(hero, final)
    material.current.uniforms.uOpacity.value = (1 - globe) * (state.size.width < 700
      ? Math.max(hero, 0.24 * (1 - final), 0.06 * final)
      : Math.max(hero, final * 0.7, 0.24))
    const rect = heroVisual.current?.getBoundingClientRect()
    let heroScale = 1
    if (rect && state.camera instanceof THREE.PerspectiveCamera) {
      const viewHeight = 2 * Math.tan(THREE.MathUtils.degToRad(state.camera.fov / 2)) * Math.abs(state.camera.position.z)
      const viewWidth = viewHeight * state.size.width / state.size.height
      projectedOrigin.set(0, 0, 0).project(state.camera)
      const targetX = (rect.left + rect.width / 2) / state.size.width * 2 - 1
      const targetY = 1 - (rect.top + rect.height / 2) / state.size.height * 2
      material.current.uniforms.uOffsetX.value = hero * (targetX - projectedOrigin.x) * viewWidth / 2
      material.current.uniforms.uOffsetY.value = hero * (targetY - projectedOrigin.y) * viewHeight / 2
      heroScale = Math.min(1, (rect.width - 32) / (4.5 / viewHeight * state.size.height), (rect.height - 32) / (3.4 / viewHeight * state.size.height))
      material.current.uniforms.uClipRect.value.set(rect.left / state.size.width * 2 - 1, rect.right / state.size.width * 2 - 1, 1 - rect.bottom / state.size.height * 2, 1 - rect.top / state.size.height * 2)
      material.current.uniforms.uClipActive.value = rect.bottom > 0 && rect.top < state.size.height && hero > 0.05 ? 1 : 0
    }
    material.current.uniforms.uScale.value = hero * Math.max(0.55, heroScale) + (1 - hero) * (0.4 + final * 0.6)
    material.current.uniforms.uTime.value = reducedMotion ? 0 : state.clock.elapsedTime
  })
  return <points ref={points} geometry={geometry} frustumCulled={false}><shaderMaterial ref={material} vertexShader={particleVertex} fragmentShader={particleFragment}
    uniforms={{ uTime: { value: 0 }, uAssembly: { value: 1 }, uOpacity: { value: 1 }, uScale: { value: 1 }, uOffsetX: { value: 0 }, uOffsetY: { value: 0 }, uClipActive: { value: 0 }, uClipRect: { value: new THREE.Vector4() } }} transparent depthWrite={false}
    blending={THREE.AdditiveBlending} toneMapped={false} /></points>
}

function CameraRig({ scroll, pointer, reducedMotion }: Pick<SceneProps, 'scroll' | 'pointer' | 'reducedMotion'>) {
  const { camera } = useThree()
  const destination = useMemo(() => new THREE.Vector3(), [])
  useFrame((_, delta) => {
    const p = scroll.current
    const flight = smooth(0.12, 0.31, p)
    const back = smooth(0.31, 0.44, p)
    const x = flight * (1 - back) * 1.2 + (reducedMotion ? 0 : pointer.current.x * 0.16)
    const z = 13.5 - flight * 10.3 + back * 10.3
    const y = (reducedMotion ? 0 : pointer.current.y * 0.12) + Math.sin(p * Math.PI * 3) * 0.18
    const damping = reducedMotion ? 1 : 1 - Math.exp(-delta * 3.5)
    camera.position.lerp(destination.set(x, y, z), damping)
    camera.lookAt(0, 0, -3 * flight)
  }, -1)
  return null
}

function SignalWaves({ stages, scroll, reducedMotion }: Pick<SceneProps, 'stages' | 'scroll' | 'reducedMotion'>) {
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
    const p = scroll.current
    const visible = stages.current.process
    if (visible < 0.001) {
      materials.forEach(material => { material.opacity = 0 })
      return
    }
    const merge = smooth(0.25, 0.35, p)
    const time = reducedMotion ? 0 : state.clock.elapsedTime
    geometries.forEach((geometry, lane) => {
      const positions = geometry.getAttribute('position') as THREE.BufferAttribute
      for (let i = 0; i < count; i++) {
        const x = (i / (count - 1) - 0.5) * 10
        const envelope = Math.exp(-x * x * 0.07)
        const individual = Math.sin(x * (2.1 + lane * 0.3) + time * 1.6) * envelope * 0.32
        const unified = Math.sin(x * 2.4 + time * 1.8) * envelope * 0.54
        positions.setXYZ(i, x, (lane - 1) * (1 - merge) * 1.25 + individual * (1 - merge) + unified * merge, -1.8)
      }
      positions.needsUpdate = true
      materials[lane].opacity = visible * (lane === 2 ? 0.8 : 0.55)
    })
  })
  return <group>{lines.map((line, i) => <primitive key={i} object={line} />)}</group>
}

function Globe({ stages, pointer, globeRotation, reducedMotion }: Pick<SceneProps, 'stages' | 'pointer' | 'globeRotation' | 'reducedMotion'>) {
  const group = useRef<THREE.Group>(null)
  const points = useRef<THREE.InstancedMesh>(null)
  const material = useRef<THREE.MeshBasicMaterial>(null)
  const labels = useRef<Array<HTMLDivElement | null>>([])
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
      group.current.visible = visible > 0.01
      const target = globeRotation.current + (reducedMotion ? 0 : state.clock.elapsedTime * 0.09 + pointer.current.x * 0.2)
      group.current.rotation.y = THREE.MathUtils.damp(group.current.rotation.y, target, 2.5, delta)
      group.current.rotation.x = THREE.MathUtils.damp(group.current.rotation.x, reducedMotion ? 0.16 : 0.16 - pointer.current.y * 0.1, 2.5, delta)
      group.current.scale.setScalar((0.92 + visible * 0.08) * (state.size.width < 900 ? 0.75 : 1))
    }
    if (material.current) material.current.opacity = visible * 0.9
    labels.current.forEach(label => { if (label) { label.style.opacity = String(visible); label.style.visibility = visible < 0.01 ? 'hidden' : 'visible' } })
  })
  return <group ref={group} position={[window.innerWidth < 900 ? 0 : 2.6, window.innerWidth < 900 ? -2 : 0, -1]} visible={false}>
    <mesh><sphereGeometry args={[2.02, 24, 16]} /><meshBasicMaterial color="#8d64ed" wireframe transparent opacity={0.13} depthWrite={false} /></mesh>
    <instancedMesh ref={points} args={[undefined, undefined, 180]}><sphereGeometry args={[1, 6, 6]} /><meshBasicMaterial ref={material} color="#c9adff" transparent opacity={0} depthWrite={false} /></instancedMesh>
    {[0, 1, 2].map((i) => <mesh key={i} rotation={[Math.PI * 0.25 + i * 0.55, i * 0.4, i * 0.35]}><torusGeometry args={[2.25, 0.009, 3, 96]} /><meshBasicMaterial color={i === 1 ? '#ddd0ff' : '#7950df'} transparent opacity={0.42} depthWrite={false} /></mesh>)}
    <Html center position={[-2.8, 1.8, 0]} style={{ pointerEvents: 'none' }}><div ref={node => { labels.current[0] = node }} className="globe-word" style={{ visibility: 'hidden' }}>HELLO <span>EN</span></div></Html>
    <Html center position={[2.3, 1.4, 0]} style={{ pointerEvents: 'none' }}><div ref={node => { labels.current[1] = node }} className="globe-word" style={{ visibility: 'hidden' }}>नमस्ते <span>HI</span></div></Html>
    <Html center position={[-2.5, -1.7, 0]} style={{ pointerEvents: 'none' }}><div ref={node => { labels.current[2] = node }} className="globe-word" style={{ visibility: 'hidden' }}>こんにちは <span>JA</span></div></Html>
    <Html center position={[2.4, -1.6, 0]} style={{ pointerEvents: 'none' }}><div ref={node => { labels.current[3] = node }} className="globe-word" style={{ visibility: 'hidden' }}>BONJOUR <span>FR</span></div></Html>
  </group>
}

function ProductModel({ stages, activeProduct, pointer, reducedMotion }: Pick<SceneProps, 'stages' | 'activeProduct' | 'pointer' | 'reducedMotion'>) {
  const group = useRef<THREE.Group>(null)
  const frame = useRef<THREE.Mesh>(null)
  useFrame((state, delta) => {
    const visible = stages.current.product
    if (!group.current) return
    group.current.visible = visible > 0.01 && state.size.width >= 760
    if (!group.current.visible) return
    group.current.rotation.y = THREE.MathUtils.damp(group.current.rotation.y, reducedMotion ? -0.18 : -0.18 + pointer.current.x * 0.12, 2, delta)
    group.current.rotation.x = THREE.MathUtils.damp(group.current.rotation.x, reducedMotion ? 0.08 : 0.08 + pointer.current.y * 0.06, 2, delta)
    group.current.scale.setScalar(0.7 + visible * 0.3)
    if (frame.current) frame.current.position.y = reducedMotion ? 0 : Math.sin(state.clock.elapsedTime * 0.7) * 0.08
  })
  return <group ref={group} position={[window.innerWidth < 900 ? 0 : 2.7, 0, 0]} visible={false}>
    <RoundedBox ref={frame} args={[5.0, activeProduct === 'widget' ? 1.5 : 3.15, 0.23]} radius={0.24} smoothness={4}>
      <meshStandardMaterial color={activeProduct === 'desktop' ? '#191621' : '#15111e'} metalness={0.16} roughness={0.35} />
    </RoundedBox>
    <mesh position={[0, activeProduct === 'widget' ? 0 : 1.32, 0.15]}><planeGeometry args={[4.35, 0.025]} /><meshBasicMaterial color="#7653bc" /></mesh>
    <mesh position={[-1.95, 0.87, 0.17]}><sphereGeometry args={[0.07, 8, 8]} /><meshBasicMaterial color="#a985ff" /></mesh>
    <mesh position={[-1.71, 0.87, 0.17]}><sphereGeometry args={[0.07, 8, 8]} /><meshBasicMaterial color="#4e3a6e" /></mesh>
    <mesh position={[-1.47, 0.87, 0.17]}><sphereGeometry args={[0.07, 8, 8]} /><meshBasicMaterial color="#4e3a6e" /></mesh>
    <mesh position={[-0.4, 0.12, 0.18]}><planeGeometry args={[3.25, 0.10]} /><meshBasicMaterial color="#8a6ac4" /></mesh>
    <mesh position={[-0.8, -0.32, 0.18]}><planeGeometry args={[2.45, 0.07]} /><meshBasicMaterial color="#51426d" /></mesh>
    <mesh position={[-0.55, -0.71, 0.18]}><planeGeometry args={[2.95, 0.07]} /><meshBasicMaterial color="#51426d" /></mesh>
  </group>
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
    result.addPass(new UnrealBloomPass(new THREE.Vector2(size.width, size.height), 0.35, 0.28, 0.35))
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
  return <Canvas className="site-canvas" frameloop={props.renderActive ? (props.reducedMotion ? 'demand' : 'always') : 'never'} dpr={[1, window.innerWidth < 700 ? 1.2 : 1.5]} camera={{ fov: 44, near: 0.05, far: 80, position: [2, 0, 13.5] }}
    gl={{ alpha: false, antialias: false, powerPreference: 'high-performance' }}>
    <color attach="background" args={['#08070d']} />
    <ambientLight intensity={1.2} />
    <pointLight position={[3, 3, 5]} intensity={20} color="#aa7aff" />
    <ParticleField stages={props.stages} reducedMotion={props.reducedMotion} heroVisual={props.heroVisual} />
    <SignalWaves scroll={props.scroll} stages={props.stages} reducedMotion={props.reducedMotion} />
    <Globe stages={props.stages} pointer={props.pointer} globeRotation={props.globeRotation} reducedMotion={props.reducedMotion} />
    <ProductModel stages={props.stages} activeProduct={props.activeProduct} pointer={props.pointer} reducedMotion={props.reducedMotion} />
    <CameraRig scroll={props.scroll} pointer={props.pointer} reducedMotion={props.reducedMotion} />
    <SceneRefresh reducedMotion={props.reducedMotion} />
    <ContextLossFallback onContextLost={props.onContextLost} />
    <AdaptiveDpr />
    <Bloom />
  </Canvas>
}
