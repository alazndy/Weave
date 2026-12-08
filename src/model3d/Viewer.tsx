import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ModelMesh } from './occ';

// Z is up (CAD convention). Top and bottom lean a hair so the orbit axis stays defined.
const VIEWS = {
  iso: [1, -1, 1],
  front: [0, -1, 0],
  back: [0, 1, 0],
  left: [-1, 0, 0],
  right: [1, 0, 0],
  top: [0, -1e-4, 1],
  bottom: [0, -1e-4, -1],
} as const;
type View = keyof typeof VIEWS;

export const Viewer: React.FC<{ mesh: ModelMesh; theme: 'light' | 'dark' }> = ({ mesh, theme }) => {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const show = useRef<(view: View) => void>(() => {});
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch (error) {
      console.error('WebGL unavailable', error);
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(window.devicePixelRatio);
    el.appendChild(renderer.domElement);

    const dark = theme === 'dark';
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(dark ? 0x111827 : 0xf4f4f5);

    const solid = new THREE.BufferGeometry();
    solid.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
    solid.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
    solid.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
    const solidMaterial = new THREE.MeshLambertMaterial({
      color: 0x9aa8ba, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    });
    const lines = new THREE.BufferGeometry();
    lines.setAttribute('position', new THREE.BufferAttribute(mesh.edges, 3));
    const lineMaterial = new THREE.LineBasicMaterial({ color: dark ? 0x0b111e : 0x27272a });
    scene.add(new THREE.Mesh(solid, solidMaterial), new THREE.LineSegments(lines, lineMaterial));

    solid.computeBoundingSphere();
    const { center, radius } = solid.boundingSphere!;
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, radius * 20);
    camera.up.set(0, 0, 1);
    const light = new THREE.DirectionalLight(0xffffff, 1.6);
    light.position.set(0.4, 0.6, 1);
    camera.add(light); // follows the view, so no face is ever left in the dark
    scene.add(camera, new THREE.AmbientLight(0xffffff, 1.2));

    const controls = new OrbitControls(camera, renderer.domElement);
    const draw = () => renderer.render(scene, camera);
    controls.addEventListener('change', draw);

    const resize = () => {
      const w = el.clientWidth || 1, h = el.clientHeight || 1;
      const half = radius * 1.15;
      camera.left = -half * Math.max(1, w / h);
      camera.right = -camera.left;
      camera.top = half * Math.max(1, h / w);
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      draw();
    };
    show.current = view => {
      const direction = new THREE.Vector3(...VIEWS[view]).normalize();
      camera.position.copy(center).addScaledVector(direction, radius * 10);
      camera.zoom = 1;
      camera.updateProjectionMatrix();
      controls.target.copy(center);
      controls.update();
      draw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    show.current('iso');

    return () => {
      observer.disconnect();
      controls.dispose();
      solid.dispose();
      lines.dispose();
      solidMaterial.dispose();
      lineMaterial.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [mesh, theme]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1">
        {(Object.keys(VIEWS) as View[]).map(view => (
          <button key={view} type="button" onClick={() => show.current(view)}
            className="rounded border border-border px-2 py-1 text-xs hover:bg-accent">
            {t(`models3d.view.${view}`)}
          </button>
        ))}
        <span className="ml-auto text-xs text-muted-foreground">
          {mesh.size.map(v => Number(v.toFixed(1))).join(' × ')} mm
        </span>
      </div>
      {failed && <p role="alert" className="text-sm text-red-500">{t('models3d.noWebgl')}</p>}
      <div ref={host} className="min-h-0 flex-1 overflow-hidden rounded-md" />
    </div>
  );
};
