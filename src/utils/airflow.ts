import * as THREE from 'three';

/** Short streaks that drift across the house in the wind direction (0° blows towards -Z). */
export function createAirflow(
  centre: THREE.Vector3,
  size: THREE.Vector3,
  wallHeight: number,
  directionDeg: number,
  speedKmh: number
) {
  const count = 70;
  const reach = Math.max(size.x, size.z, 12) * 1.4;
  const angle = (directionDeg * Math.PI) / 180;
  const dir = new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle));
  const side = new THREE.Vector3(-dir.z, 0, dir.x);
  const positions = new Float32Array(count * 6);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const object = new THREE.LineSegments(
    geometry,
    new THREE.LineBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.75 })
  );
  object.frustumCulled = false;
  // The streaks must not catch clicks meant for doors and lights
  object.raycast = () => {};

  const point = new THREE.Vector3();
  const update = (t: number) => {
    for (let i = 0; i < count; i++) {
      // Spread the streaks across and along the wind without any stored state
      const across = (((i * 0.618034) % 1) - 0.5) * reach;
      const along = (((i * 0.381966 + t * speedKmh * 0.006) % 1) - 0.5) * reach;
      const y = 0.3 + ((i * 0.754877) % 1) * (wallHeight + 0.8) + Math.sin(t * 2 + i) * 0.12;
      point.copy(centre).addScaledVector(side, across).addScaledVector(dir, along);
      positions.set([point.x, y, point.z, point.x + dir.x * 0.9, y, point.z + dir.z * 0.9], i * 6);
    }
    geometry.attributes.position.needsUpdate = true;
  };
  update(0);

  return { object, update };
}
