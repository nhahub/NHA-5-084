import { useEffect, useRef } from 'react'
import * as THREE from 'three'

/**
 * خلفية ثلاثية الأبعاد لصفحة الدخول: جوهرة فضية متعددة الأوجه تدور ببطء،
 * حطام فضي صغير يدور حولها، وغبار ضوئي في العمق.
 *
 * كل شيء مكتفٍ ذاتيًا (بلا ملفات HDR أو خطوط خارجية) ويُحرَّر بالكامل عند
 * إزالة المكوّن. يحترم "تقليل الحركة" في النظام فيرسم لقطة ثابتة بدل الحلقة.
 */
export default function SilverScene({ className }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    } catch {
      // لا WebGL؟ تبقى تدرجات CSS في اللوحة كخلفية بديلة
      return
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.display = 'block'
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
    camera.position.set(0, 0, 4.6)

    // بيئة استوديو إجرائية (تدرّج) — تعطي المعدن الفضي انعكاسات حقيقية بلا ملفات خارجية
    const envTexture = createStudioEnv()
    scene.environment = envTexture

    scene.add(new THREE.AmbientLight(0xffffff, 0.55))

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.4)
    keyLight.position.set(2.6, 3.6, 4.2)
    scene.add(keyLight)

    const violetRim = new THREE.PointLight(0x8b5cf6, 26, 14, 2)
    violetRim.position.set(-3.2, 1.6, 3.4)
    scene.add(violetRim)

    const silverFill = new THREE.PointLight(0xffffff, 16, 14, 2)
    silverFill.position.set(3.1, -2.2, 2.6)
    scene.add(silverFill)

    const gemGroup = new THREE.Group()
    scene.add(gemGroup)

    const gemGeo = new THREE.IcosahedronGeometry(1.12, 1)
    const gemMat = new THREE.MeshStandardMaterial({
      color: 0xf4f1fb,
      metalness: 1,
      roughness: 0.16,
      flatShading: true,
    })
    gemGroup.add(new THREE.Mesh(gemGeo, gemMat))

    const shellGeo = new THREE.IcosahedronGeometry(1.52, 1)
    const shellMat = new THREE.MeshBasicMaterial({
      color: 0xc4b5fd,
      wireframe: true,
      transparent: true,
      opacity: 0.16,
    })
    gemGroup.add(new THREE.Mesh(shellGeo, shellMat))

    // حطام فضي يدور في مدارات مختلفة
    const SHARD_COUNT = 54
    const shardGeo = new THREE.OctahedronGeometry(0.075, 0)
    const shardMat = new THREE.MeshStandardMaterial({
      color: 0xe9e4f6,
      metalness: 1,
      roughness: 0.24,
      flatShading: true,
    })
    const shards = new THREE.InstancedMesh(shardGeo, shardMat, SHARD_COUNT)
    shards.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    scene.add(shards)

    const orbits = Array.from({ length: SHARD_COUNT }, (_, i) => ({
      radius: 1.75 + Math.random() * 1.45,
      speed: (0.06 + Math.random() * 0.16) * (i % 2 === 0 ? 1 : -1),
      phase: Math.random() * Math.PI * 2,
      tilt: (Math.random() - 0.5) * 1.1,
      spin: Math.random() * Math.PI,
    }))

    // غبار ضوئي ناعم في العمق
    const DUST_COUNT = 420
    const dustPositions = new Float32Array(DUST_COUNT * 3)
    for (let i = 0; i < DUST_COUNT; i++) {
      const radius = 2.4 + Math.random() * 4.2
      const theta = Math.random() * Math.PI * 2
      const phi = Math.acos(2 * Math.random() - 1)
      dustPositions[i * 3] = radius * Math.sin(phi) * Math.cos(theta)
      dustPositions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta) * 0.65
      dustPositions[i * 3 + 2] = radius * Math.cos(phi) - 1.5
    }
    const dustGeo = new THREE.BufferGeometry()
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3))
    const dustMat = new THREE.PointsMaterial({
      color: 0xc4b5fd,
      size: 0.035,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    })
    const dust = new THREE.Points(dustGeo, dustMat)
    scene.add(dust)

    // ———— حالة الحركة ————
    const matrix = new THREE.Matrix4()
    const quaternion = new THREE.Quaternion()
    const euler = new THREE.Euler()
    const position = new THREE.Vector3()
    const scale = new THREE.Vector3(1, 1, 1)

    const pointer = { x: 0, y: 0 }
    const target = { x: 0, y: 0 }

    const draw = (t: number) => {
      pointer.x += (target.x - pointer.x) * 0.045
      pointer.y += (target.y - pointer.y) * 0.045

      gemGroup.rotation.y = t * 0.22 + pointer.x * 0.42
      gemGroup.rotation.x = -0.1 + pointer.y * 0.24 + Math.sin(t * 0.35) * 0.05
      gemGroup.position.y = Math.sin(t * 0.55) * 0.08

      for (let i = 0; i < SHARD_COUNT; i++) {
        const orbit = orbits[i]
        const angle = orbit.phase + t * orbit.speed
        position.set(
          Math.cos(angle) * orbit.radius,
          Math.sin(angle * 1.6 + orbit.phase) * orbit.tilt * 0.9,
          Math.sin(angle) * orbit.radius,
        )
        euler.set(t * 0.6 + orbit.phase, angle * 1.2, orbit.spin)
        quaternion.setFromEuler(euler)
        matrix.compose(position, quaternion, scale)
        shards.setMatrixAt(i, matrix)
      }
      shards.instanceMatrix.needsUpdate = true

      dust.rotation.y = t * 0.028
      dust.rotation.x = Math.sin(t * 0.1) * 0.05

      renderer.render(scene, camera)
    }

    let raf = 0
    let startedAt = performance.now()
    let pausedAt = 0

    const loop = () => {
      raf = window.requestAnimationFrame(loop)
      draw((performance.now() - startedAt) / 1000)
    }

    const resize = () => {
      const width = Math.max(1, host.clientWidth)
      const height = Math.max(1, host.clientHeight)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setSize(width, height, false)
      if (reducedMotion) draw(0.8)
    }

    const onPointerMove = (event: PointerEvent) => {
      target.x = (event.clientX / window.innerWidth) * 2 - 1
      target.y = (event.clientY / window.innerHeight) * 2 - 1
    }

    const onVisibilityChange = () => {
      if (document.hidden) {
        pausedAt = performance.now()
        window.cancelAnimationFrame(raf)
        raf = 0
      } else if (!reducedMotion && !raf) {
        // نُواصل من نفس اللحظة بدل القفز للأمام بعد فترة التوقف
        startedAt += performance.now() - pausedAt
        loop()
      }
    }

    const observer = new ResizeObserver(resize)
    observer.observe(host)
    resize()

    if (reducedMotion) {
      draw(0.8)
    } else {
      window.addEventListener('pointermove', onPointerMove, { passive: true })
      document.addEventListener('visibilitychange', onVisibilityChange)
      loop()
    }

    return () => {
      window.cancelAnimationFrame(raf)
      observer.disconnect()
      window.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('visibilitychange', onVisibilityChange)

      gemGeo.dispose()
      gemMat.dispose()
      shellGeo.dispose()
      shellMat.dispose()
      shardGeo.dispose()
      shardMat.dispose()
      dustGeo.dispose()
      dustMat.dispose()
      envTexture.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    }
  }, [])

  return <div ref={hostRef} aria-hidden className={className} />
}

/** تدرّج استوديو على شكل خريطة بيئة كروية — يمنح الفضة انعكاسات ناعمة */
function createStudioEnv(): THREE.Texture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')

  if (ctx) {
    const base = ctx.createLinearGradient(0, 0, 0, canvas.height)
    base.addColorStop(0, '#241636')
    base.addColorStop(0.45, '#6d4aa3')
    base.addColorStop(0.72, '#cfc4e8')
    base.addColorStop(1, '#f7f4fd')
    ctx.fillStyle = base
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    const glows: Array<[number, number, number, string]> = [
      [120, 60, 120, 'rgba(255,255,255,0.75)'],
      [386, 46, 96, 'rgba(196,181,253,0.7)'],
      [250, 196, 150, 'rgba(255,255,255,0.55)'],
    ]
    for (const [x, y, radius, color] of glows) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius)
      glow.addColorStop(0, color)
      glow.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
  }

  const texture = new THREE.CanvasTexture(canvas)
  texture.mapping = THREE.EquirectangularReflectionMapping
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}
