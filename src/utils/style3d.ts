import * as THREE from 'three';
import { RenderStyle } from '../types';

/**
 * Restyles a built (realistic) 3D scene to match the 2D render styles.
 * Materials are replaced, never edited, because the builders share them through a cache.
 */
export function applyRenderStyle3D(scene: THREE.Scene, style: RenderStyle) {
  if (style === 'realistic' || style === 'blueprint') return;

  const meshes: THREE.Mesh[] = [];
  const lights: THREE.Light[] = [];
  scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) meshes.push(obj as THREE.Mesh);
    else if ((obj as THREE.Light).isLight) lights.push(obj as THREE.Light);
  });

  if (style === 'night') {
    scene.background = new THREE.Color(0x04060f);
    scene.fog = new THREE.FogExp2(0x04060f, 0.014);
    lights.forEach((light) => {
      light.intensity *= 0.22;
      light.color.set(0x7f9cff);
    });
    // Warm lamps above the first few rooms
    scene.updateMatrixWorld(true);
    scene.children
      .filter((child) => child.userData.elementId && child.type === 'Group')
      .slice(0, 8)
      .forEach((room) => {
        const centre = new THREE.Box3().setFromObject(room).getCenter(new THREE.Vector3());
        const lamp = new THREE.PointLight(0xffb45e, 9, 9, 1.6);
        lamp.position.set(centre.x, 2.1, centre.z);
        scene.add(lamp);
      });
    return;
  }

  const look = {
    wireframe: { bg: 0x02050a, line: 0x67e8f9 },
    sketch: { bg: 0xf3eee1, line: 0x2b2b2b },
    xray: { bg: 0x050b16, line: 0xbfe9ff },
  }[style];

  scene.background = new THREE.Color(look.bg);
  scene.fog = null;

  // Sketch shades each face by the way it looks, so that walls, floor and furniture stay apart indoors
  const pencil = new Map<number, THREE.ShaderMaterial>();
  const pencilFill = (tone: number) => {
    const key = Math.round(tone * 10);
    let material = pencil.get(key);
    if (!material) {
      material = new THREE.ShaderMaterial({
        uniforms: { tone: { value: key / 10 } },
        vertexShader: `
          varying vec3 vNormalW;
          varying vec3 vWorld;
          void main() {
            vNormalW = normalize(mat3(modelMatrix) * normal);
            vec4 world = modelMatrix * vec4(position, 1.0);
            vWorld = world.xyz;
            gl_Position = projectionMatrix * viewMatrix * world;
          }`,
        fragmentShader: `
          uniform float tone;
          varying vec3 vNormalW;
          varying vec3 vWorld;
          void main() {
            vec3 n = normalize(vNormalW);
            float side = mix(0.95, 0.82, abs(n.x));
            float face = abs(n.y) > 0.5 ? 0.90 : side;
            // Floor tiles, 1m apart, give a sense of depth inside a room
            vec2 cell = abs(fract(vWorld.xz) - 0.5);
            float joint = n.y > 0.5 && vWorld.y < 0.2 && max(cell.x, cell.y) > 0.49 ? 0.86 : 1.0;
            vec3 paper = vec3(0.985, 0.972, 0.935);
            gl_FragColor = vec4(paper * face * joint * mix(0.68, 1.0, tone), 1.0);
          }`,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      });
      pencil.set(key, material);
    }
    return material;
  };

  // Writes nothing: only the outline of the mesh is seen
  const unfilled = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  const fill =
    style === 'sketch'
      ? unfilled
      : style === 'xray'
        ? new THREE.MeshBasicMaterial({ color: 0x5cc8ff, transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide })
        : unfilled;
  const line = new THREE.LineBasicMaterial({
    color: look.line,
    toneMapped: false,
    transparent: style === 'xray',
    opacity: style === 'xray' ? 0.6 : 1,
  });

  meshes.forEach((mesh) => {
    // Drawn solid, the setback tint would bury the house; its outline is a separate line and stays
    if (mesh.userData.isGuide) {
      mesh.visible = false;
      return;
    }

    // The site ground plane would cover the drawing in line styles
    const size = (mesh.geometry as THREE.PlaneGeometry).parameters?.width;
    if (mesh.geometry.type === 'PlaneGeometry' && size === 120) {
      mesh.visible = false;
      return;
    }
    const original = mesh.material as THREE.MeshStandardMaterial;
    if (style !== 'sketch') {
      mesh.material = fill;
    } else if (original.transparent && original.opacity < 0.5) {
      mesh.material = unfilled; // glass stays see-through
    } else {
      const { r, g, b } = original.color ?? new THREE.Color(1, 1, 1);
      mesh.material = pencilFill(Math.min(1, Math.sqrt(0.3 * r + 0.6 * g + 0.1 * b)));
    }
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 20), line));
  });
}
