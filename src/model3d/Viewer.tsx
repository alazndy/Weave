import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { ModelMesh } from './occ';
import type { ModelPort } from '../types';
import { VIEWS, type View } from './ports';

interface ViewerProps {
  mesh: ModelMesh;
  theme: 'light' | 'dark';
  ports?: ModelPort[];
  /** While on, a click on the model reports the point and the surface direction there. */
  placing?: boolean;
  onPlace?: (p: [number, number, number], n: [number, number, number]) => void;
  view?: View;
  onViewChange?: (view: View) => void;
}

export const Viewer: React.FC<ViewerProps> = ({ mesh, theme, ports = [], placing = false, onPlace, view: current, onViewChange }) => {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const show = useRef<(view: View) => void>(() => {});
  const [failed, setFailed] = useState(false);
  const placingRef = useRef(placing);
  const onPlaceRef = useRef(onPlace);
  placingRef.current = placing;
  onPlaceRef.current = onPlace;
  const markers = useRef<(ports: ModelPort[]) => void>(() => {});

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

    // Port markers: small spheres sized to the model, hidden behind the part like anything else.
    const group = new THREE.Group();
    scene.add(group);
    const sphere = new THREE.SphereGeometry(radius * 0.025, 16, 12);
    const markerMaterial = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    markers.current = list => {
      group.clear();
      for (const port of list) {
        const marker = new THREE.Mesh(sphere, markerMaterial);
        marker.position.set(...port.p);
        group.add(marker);
      }
      draw();
    };

    // A click that did not move is a pick; a drag is the orbit control's.
    const raycaster = new THREE.Raycaster();
    const solidMesh = scene.children.find(c => c instanceof THREE.Mesh && c !== undefined) as THREE.Mesh;
    let down: [number, number] | null = null;
    const onDown = (e: PointerEvent) => { down = [e.clientX, e.clientY]; };
    const onUp = (e: PointerEvent) => {
      if (!down || !placingRef.current || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
      const box = renderer.domElement.getBoundingClientRect();
      raycaster.setFromCamera(new THREE.Vector2(((e.clientX - box.left) / box.width) * 2 - 1, -((e.clientY - box.top) / box.height) * 2 + 1), camera);
      const hit = raycaster.intersectObject(solidMesh)[0];
      if (!hit?.face) return;
      const normal = hit.face.normal.clone();
      if (normal.dot(raycaster.ray.direction) > 0) normal.negate(); // the side facing the viewer
      onPlaceRef.current?.([hit.point.x, hit.point.y, hit.point.z], [normal.x, normal.y, normal.z]);
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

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
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      sphere.dispose();
      markerMaterial.dispose();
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

  useEffect(() => { markers.current(ports); }, [ports, mesh, theme]);
  useEffect(() => { if (current) show.current(current); }, [current, mesh, theme]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1">
        {(Object.keys(VIEWS) as View[]).map(view => (
          <button key={view} type="button" aria-pressed={current === view} onClick={() => { show.current(view); onViewChange?.(view); }}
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
