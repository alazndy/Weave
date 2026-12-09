import * as THREE from 'three';
import type { ModelMesh } from './occ';
import { VIEWS, viewBasis, type Bounds, type View } from './ports';

/** A transparent picture of the model from one view, covering exactly `bounds` (see `projectBounds`). */
export function renderView(mesh: ModelMesh, view: View, bounds: Bounds, maxSide = 900): string {
  const w = bounds.umax - bounds.umin, h = bounds.vmax - bounds.vmin;
  const width = Math.max(1, Math.round(w >= h ? maxSide : (maxSide * w) / h));
  const height = Math.max(1, Math.round(w >= h ? (maxSide * h) / w : maxSide));
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  const solid = new THREE.BufferGeometry();
  const lines = new THREE.BufferGeometry();
  const solidMaterial = new THREE.MeshLambertMaterial({ color: 0x9aa8ba, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const lineMaterial = new THREE.LineBasicMaterial({ color: 0x27272a });
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(width, height);
    renderer.setClearColor(0x000000, 0);
    solid.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    solid.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
    solid.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    lines.setAttribute('position', new THREE.BufferAttribute(mesh.edges, 3));
    const scene = new THREE.Scene();
    scene.add(new THREE.Mesh(solid, solidMaterial), new THREE.LineSegments(lines, lineMaterial), new THREE.AmbientLight(0xffffff, 1.2));

    // The camera looks at the point that sits at the middle of the bounds, so the bounds map straight to the picture.
    const { toward, right, up } = viewBasis(view);
    solid.computeBoundingSphere();
    const { center, radius } = solid.boundingSphere!;
    const centre = new THREE.Vector3(...right).multiplyScalar((bounds.umin + bounds.umax) / 2)
      .addScaledVector(new THREE.Vector3(...up), (bounds.vmin + bounds.vmax) / 2)
      .addScaledVector(new THREE.Vector3(...toward), center.dot(new THREE.Vector3(...toward)));
    const camera = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 0, radius * 20);
    camera.up.set(0, 0, 1);
    camera.position.copy(centre).addScaledVector(new THREE.Vector3(...VIEWS[view]).normalize(), radius * 10);
    camera.lookAt(centre);
    const light = new THREE.DirectionalLight(0xffffff, 1.6);
    light.position.set(0.4, 0.6, 1);
    camera.add(light);
    scene.add(camera);
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL('image/png');
  } finally {
    solid.dispose(); lines.dispose(); solidMaterial.dispose(); lineMaterial.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
