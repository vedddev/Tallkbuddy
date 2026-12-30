import { useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { captionBox, drawCall, loadCaptionImages, SCREEN_HEIGHT, SCREEN_WIDTH, type CaptionStep } from './callScreen'

const WIDTH = 3.24
const DEPTH = 2.24
const BASE_HEIGHT = 0.085
const LID_HEIGHT = 2.12
const PANEL_WIDTH = 3.1
const PANEL_HEIGHT = PANEL_WIDTH * SCREEN_HEIGHT / SCREEN_WIDTH

function slab(width: number, height: number, depth: number, radius: number, bevel = 0.014) {
  const x = width / 2 - bevel, y = height / 2 - bevel
  const shape = new THREE.Shape()
  shape.moveTo(-x + radius, -y)
  shape.lineTo(x - radius, -y); shape.absarc(x - radius, -y + radius, radius, -Math.PI / 2, 0)
  shape.lineTo(x, y - radius); shape.absarc(x - radius, y - radius, radius, 0, Math.PI / 2)
  shape.lineTo(-x + radius, y); shape.absarc(-x + radius, y - radius, radius, Math.PI / 2, Math.PI)
  shape.lineTo(-x, -y + radius); shape.absarc(-x + radius, -y + radius, radius, Math.PI, Math.PI * 1.5)
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 16 })
  geometry.translate(0, 0, bevel - depth / 2)
  return geometry
}

/** Key centers and widths, in rows from the hinge to the front. */
const keys = (() => {
  const rows = [
    Array(14).fill(1), [...Array(13).fill(1), 1.6], [1.5, ...Array(12).fill(1), 1.1], [1.8, ...Array(11).fill(1), 1.8],
    [2.3, ...Array(10).fill(1), 2.3], [1.2, 1, 1, 1.3, 5.2, 1.3, 1, 1, 1, 1],
  ] as number[][]
  const width = 2.74, gap = 0.028
  return rows.flatMap((row, index) => {
    const unit = (width - gap * (row.length - 1)) / row.reduce((sum, key) => sum + key, 0)
    let x = -width / 2
    return row.map((key) => {
      const size = key * unit
      const placed = { x: x + size / 2, z: -0.83 + index * 0.176, width: size }
      x += size + gap
      return placed
    })
  })
})()

function Keyboard() {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const geometry = useMemo(() => slab(0.2, 0.148, 0.022, 0.018, 0.005), [])
  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => {
    const placement = new THREE.Object3D()
    placement.rotation.x = -Math.PI / 2
    keys.forEach((key, index) => {
      placement.position.set(key.x, BASE_HEIGHT + 0.003, key.z)
      placement.scale.set(key.width / 0.2, 1, 1)
      placement.updateMatrix()
      mesh.current!.setMatrixAt(index, placement.matrix)
    })
    mesh.current!.instanceMatrix.needsUpdate = true
  }, [])
  return <instancedMesh ref={mesh} args={[geometry, undefined, keys.length]} frustumCulled={false}>
    <meshStandardMaterial color="#1d1e23" roughness={0.62} />
  </instancedMesh>
}

/** Soft contact shadow, painted once instead of rendered every frame. */
function useShadowTexture() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 512
    const context = canvas.getContext('2d')!
    context.shadowOffsetX = 1000
    for (const [blur, alpha, inset] of [[90, 0.34, 120], [28, 0.42, 104]]) {
      context.shadowBlur = blur
      context.shadowColor = `rgba(24, 22, 40, ${alpha})`
      context.fillRect(inset - 1000, inset, 512 - inset * 2, 512 - inset * 2)
    }
    return new THREE.CanvasTexture(canvas)
  }, [])
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

const CAPTION_WIDTH = captionBox.width / SCREEN_WIDTH * PANEL_WIDTH
const CAPTION_HEIGHT = captionBox.height / SCREEN_HEIGHT * PANEL_HEIGHT
const captionPlace = {
  x: ((captionBox.x + captionBox.width / 2) / SCREEN_WIDTH - 0.5) * PANEL_WIDTH,
  y: LID_HEIGHT / 2 + (0.5 - (captionBox.y + captionBox.height / 2) / SCREEN_HEIGHT) * PANEL_HEIGHT,
}

/** The call and the caption window are separate, so the captions can float above the screen. */
function useScreenTextures(step: CaptionStep, reducedMotion: boolean, onReady: () => void) {
  const { gl, invalidate } = useThree()
  const drawn = useRef<{ context: CanvasRenderingContext2D; images: Awaited<ReturnType<typeof loadCaptionImages>> } | null>(null)
  const [ready, setReady] = useState(false)
  const textures = useMemo(() => {
    const create = (width: number, height: number) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const result = new THREE.CanvasTexture(canvas)
      result.colorSpace = THREE.SRGBColorSpace
      result.anisotropy = gl.capabilities.getMaxAnisotropy()
      return result
    }
    return { call: create(SCREEN_WIDTH, SCREEN_HEIGHT), captions: create(1410, 1080) }
  }, [gl])
  useEffect(() => () => { textures.call.dispose(); textures.captions.dispose() }, [textures])

  useEffect(() => {
    let active = true
    void loadCaptionImages().then((images) => {
      if (!active) return
      drawCall((textures.call.image as HTMLCanvasElement).getContext('2d')!)
      textures.call.needsUpdate = true
      drawn.current = { context: (textures.captions.image as HTMLCanvasElement).getContext('2d')!, images }
      setReady(true)
      onReady()
    }).catch(() => undefined)
    return () => { active = false }
  }, [onReady, textures])

  const shown = useRef<CaptionStep | null>(null)
  useEffect(() => {
    if (!ready || !drawn.current) return
    const { context, images } = drawn.current
    const { width, height } = context.canvas
    const previous = shown.current
    shown.current = step
    let frame = 0
    const started = performance.now()
    const paint = () => {
      const mix = reducedMotion || !previous ? 1 : Math.min(1, (performance.now() - started) / 220)
      context.clearRect(0, 0, width, height)
      if (previous && mix < 1) context.drawImage(images[previous], 0, 0, width, height)
      context.globalAlpha = mix
      context.drawImage(images[step], 0, 0, width, height)
      context.globalAlpha = 1
      textures.captions.needsUpdate = true
      invalidate()
      if (mix < 1) frame = requestAnimationFrame(paint)
    }
    paint()
    return () => cancelAnimationFrame(frame)
  }, [invalidate, ready, reducedMotion, step, textures])
  return textures
}

/** Lift and rise move the caption window off the screen and up it. Where the laptop sits. Position is the screen's center, in fractions of the stage from its center. */
type Pose = { x: number; y: number; width: number; pitch: number; yaw: number; lid: number; lift: number; rise: number }

/** Scroll position within the story: 0 is the hero, 1 to 3 are the steps. */
export type StoryPosition = { progress: number; copyBottom: number }

function poseFor(progress: number, width: number, height: number, { copyBottom }: StoryPosition): Pose {
  const wide = width > 960
  const heroWidth = Math.min(0.54, 0.8 * height / width)
  const hero: Pose = wide
    ? { x: 0, y: 0.5 - copyBottom / height - 0.34 * heroWidth * width / height - 0.035, width: heroWidth, pitch: 0.12, yaw: -0.14, lid: 0.16, lift: 0.6, rise: 0.36 }
    : { x: 0, y: 0.5 - copyBottom / height - Math.min(0.37 * width / height, 0.3) - 0.025, width: 0.9, pitch: 0.24, yaw: -0.18, lid: 0.22, lift: 0.4, rise: 0.2 }
  const close = (extra: number): Pose => wide
    ? { x: 0.2, y: 0.02, width: Math.min(0.62 + extra, (1.22 + extra) * height / width), pitch: 0.06, yaw: -0.2, lid: 0.08, lift: 0.3, rise: 0 }
    : { x: -0.09, y: 0.2, width: 1.55, pitch: 0.05, yaw: -0.05, lid: 0.06, lift: 0.08, rise: 0 }
  const blend = (from: Pose, to: Pose, amount: number) =>
    Object.fromEntries((Object.keys(from) as Array<keyof Pose>).map((key) => [key, THREE.MathUtils.lerp(from[key], to[key], amount)])) as Pose
  if (progress <= 1) return blend(hero, close(0), THREE.MathUtils.smoothstep(progress, 0.08, 0.92))
  return blend(close(0), close(0.08), THREE.MathUtils.smoothstep(progress, 1, 3))
}

type LaptopProps = { step: CaptionStep; story: { readonly current: StoryPosition }; reducedMotion: boolean; onReady: () => void }

function Laptop({ step, story, reducedMotion, onReady }: LaptopProps) {
  const [ready, setReady] = useState(false)
  const textures = useScreenTextures(step, reducedMotion, useMemo(() => () => { setReady(true); onReady() }, [onReady]))
  const shadow = useShadowTexture()
  const body = useRef<THREE.Group>(null)
  const lid = useRef<THREE.Group>(null)
  const captions = useRef<THREE.Mesh>(null)
  const captionShadow = useRef<THREE.Mesh>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const current = useRef<(Pose & { open: number; px: number; py: number }) | null>(null)
  const { camera, size, invalidate } = useThree()
  const geometry = useMemo(() => ({
    base: slab(WIDTH, DEPTH, BASE_HEIGHT, 0.13), well: slab(2.82, 1.1, 0.01, 0.04, 0.003), pad: slab(1.16, 0.74, 0.008, 0.045, 0.003),
    lid: slab(WIDTH, LID_HEIGHT, 0.055, 0.13), glass: slab(WIDTH - 0.03, LID_HEIGHT - 0.03, 0.012, 0.115, 0.004),
  }), [])
  useEffect(() => () => Object.values(geometry).forEach((item) => item.dispose()), [geometry])

  useEffect(() => {
    if (reducedMotion) return
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      pointer.current = { x: event.clientX / window.innerWidth * 2 - 1, y: event.clientY / window.innerHeight * 2 - 1 }
      invalidate()
    }
    const scroll = () => invalidate()
    window.addEventListener('pointermove', move, { passive: true })
    window.addEventListener('scroll', scroll, { passive: true })
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('scroll', scroll) }
  }, [invalidate, reducedMotion])
  useEffect(() => { invalidate() }, [invalidate, ready, size])

  useFrame((_, rawDelta) => {
    if (!body.current || !lid.current || !captions.current || !captionShadow.current || !(camera instanceof THREE.PerspectiveCamera)) return
    const progress = reducedMotion ? Math.round(Math.min(story.current.progress, 1)) : story.current.progress
    const goal = { ...poseFor(progress, size.width, size.height, story.current), open: ready ? 1 : 0, px: pointer.current.x, py: pointer.current.y }
    if (!current.current || reducedMotion) current.current = { ...goal, open: reducedMotion ? goal.open : 0 }
    const pose = current.current
    // Frames are drawn on demand, so the first one after a rest can report a long gap.
    const delta = Math.min(rawDelta, 1 / 30)
    let moving = false
    for (const key of Object.keys(goal) as Array<keyof typeof goal>) {
      const next = THREE.MathUtils.damp(pose[key], goal[key], key === 'open' ? 2.6 : key === 'px' || key === 'py' ? 3.5 : 9, delta)
      if (Math.abs(goal[key] - next) > 0.0004) moving = true
      pose[key] = moving || Math.abs(goal[key] - next) > 0.0004 ? next : goal[key]
    }
    const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const aspect = size.width / size.height
    const distance = WIDTH / (2 * tangent * aspect * pose.width)
    const pitch = pose.pitch + pose.py * 0.025
    // Lid angle from upright; it starts folded forward over the keyboard.
    const tilt = -pose.lid + (1 - pose.open) * 1.62
    const center = new THREE.Vector3(0, LID_HEIGHT / 2, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), -pose.lid)
      .add(new THREE.Vector3(0, BASE_HEIGHT, -DEPTH / 2))
    body.current.rotation.set(pitch, pose.yaw + pose.px * 0.05, 0)
    center.applyEuler(body.current.rotation)
    body.current.position.set(pose.x * 2 * tangent * distance * aspect - center.x, pose.y * 2 * tangent * distance - center.y, -distance - center.z)
    lid.current.rotation.x = tilt
    // The caption window leaves the screen once the lid is nearly open.
    const lift = pose.lift * THREE.MathUtils.smoothstep(pose.open, 0.75, 1)
    captions.current.position.set(captionPlace.x, captionPlace.y + pose.rise, 0.012 + lift)
    captionShadow.current.position.set(captionPlace.x + lift * 0.12, captionPlace.y + pose.rise - lift * 0.22, 0.01)
    if (moving && !reducedMotion) invalidate()
  })

  return <group ref={body}>
    <mesh position={[0, -0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[5.4, 3.75, 1]}>
      <planeGeometry /><meshBasicMaterial map={shadow} transparent depthWrite={false} toneMapped={false} />
    </mesh>
    <mesh geometry={geometry.base} position={[0, BASE_HEIGHT / 2, 0]} rotation={[-Math.PI / 2, 0, 0]}><meshStandardMaterial color="#c3c5cb" metalness={0.75} roughness={0.42} /></mesh>
    <mesh geometry={geometry.well} position={[0, BASE_HEIGHT, -0.39]} rotation={[-Math.PI / 2, 0, 0]}><meshStandardMaterial color="#8f9198" metalness={0.6} roughness={0.55} /></mesh>
    <Keyboard />
    <mesh geometry={geometry.pad} position={[0, BASE_HEIGHT, 0.66]} rotation={[-Math.PI / 2, 0, 0]}><meshStandardMaterial color="#b3b5bc" metalness={0.65} roughness={0.36} /></mesh>
    <mesh position={[0, BASE_HEIGHT * 0.8, -DEPTH / 2 + 0.01]} rotation={[0, 0, Math.PI / 2]}><cylinderGeometry args={[0.035, 0.035, WIDTH * 0.8, 20]} /><meshStandardMaterial color="#3a3b41" metalness={0.5} roughness={0.5} /></mesh>
    <group ref={lid} position={[0, BASE_HEIGHT, -DEPTH / 2]}>
      <mesh geometry={geometry.lid} position={[0, LID_HEIGHT / 2, -0.03]}><meshStandardMaterial color="#c3c5cb" metalness={0.75} roughness={0.42} /></mesh>
      <mesh geometry={geometry.glass} position={[0, LID_HEIGHT / 2, 0]}><meshStandardMaterial color="#0b0b0e" roughness={0.35} /></mesh>
      <mesh position={[0, LID_HEIGHT / 2, 0.0075]}><planeGeometry args={[PANEL_WIDTH, PANEL_HEIGHT]} /><meshBasicMaterial map={textures.call} toneMapped={false} /></mesh>
      <mesh ref={captionShadow} renderOrder={1} position={[captionPlace.x, captionPlace.y, 0.01]} scale={[CAPTION_WIDTH * 1.72, CAPTION_HEIGHT * 1.72, 1]}>
        <planeGeometry /><meshBasicMaterial map={shadow} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={captions} renderOrder={2} position={[captionPlace.x, captionPlace.y, 0.012]}>
        <planeGeometry args={[CAPTION_WIDTH, CAPTION_HEIGHT]} /><meshBasicMaterial map={textures.captions} transparent toneMapped={false} />
      </mesh>
    </group>
  </group>
}

function Studio({ onContextLost }: { onContextLost: () => void }) {
  const { gl, scene, invalidate } = useThree()
  useEffect(() => {
    const generator = new THREE.PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const target = generator.fromScene(room, 0.04)
    scene.environment = target.texture
    scene.environmentIntensity = 0.75
    invalidate()
    return () => { scene.environment = null; target.dispose(); generator.dispose(); room.dispose() }
  }, [gl, invalidate, scene])
  useEffect(() => {
    const lost = (event: Event) => { event.preventDefault(); onContextLost() }
    gl.domElement.addEventListener('webglcontextlost', lost)
    return () => gl.domElement.removeEventListener('webglcontextlost', lost)
  }, [gl, onContextLost])
  return null
}

/** Draws only when something moves, so a resting page uses no GPU time. */
export function LaptopCanvas({ renderActive, onContextLost, ...laptop }: LaptopProps & { renderActive: boolean; onContextLost: () => void }) {
  return <Canvas className="lp-canvas" dpr={[1, 2]} camera={{ fov: 26, near: 0.1, far: 80, position: [0, 0, 0] }} frameloop={renderActive ? 'demand' : 'never'} gl={{ alpha: true, antialias: true }}>
    <directionalLight position={[-3, 6, 4]} intensity={1.6} />
    <Laptop {...laptop} />
    <Studio onContextLost={onContextLost} />
  </Canvas>
}
