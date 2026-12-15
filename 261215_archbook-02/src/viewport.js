import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { geometryOf } from './dataset.js';
import { containsModel, modelColor } from './view.js';

export function createViewport(host, pick) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  host.append(renderer.domElement);
  const scene = new THREE.Scene();
  const group = new THREE.Group();
  scene.add(group, new THREE.HemisphereLight(0xffffff, 0x70777e, 2.5));
  const light = new THREE.DirectionalLight(0xffffff, 2);
  light.position.set(4, -6, 8);
  scene.add(light);
  const perspective = new THREE.PerspectiveCamera(42, 1, 0.01, 1000);
  const orthographic = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.01, 1000);
  let camera = perspective;
  let activeView;
  let viewKey = '';
  let scale = 25;
  let aspect = 1;
  let freeCamera;
  camera.up.set(0, 0, 1);
  camera.position.set(12, -18, 12);
  const orbit = new OrbitControls(camera, renderer.domElement);
  const ray = new THREE.Raycaster();
  const draw = () => renderer.render(scene, camera);
  orbit.addEventListener('change', draw);
  function resize() {
    if (!host.clientWidth || !host.clientHeight) return;
    renderer.setSize(host.clientWidth, host.clientHeight, false);
    aspect = host.clientWidth / host.clientHeight;
    if (camera.isOrthographicCamera) {
      camera.left = -scale * aspect / 2;
      camera.right = scale * aspect / 2;
      camera.top = scale / 2;
      camera.bottom = -scale / 2;
    } else camera.aspect = aspect;
    camera.updateProjectionMatrix();
    draw();
  }
  new ResizeObserver(resize).observe(host);
  function theme() {
    scene.background = new THREE.Color(getComputedStyle(host).backgroundColor);
    draw();
  }
  document.addEventListener('testlab:themechange', theme);
  window.addEventListener('testlab:themechange', theme);
  theme();
  let down;
  renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  renderer.domElement.addEventListener('pointerup', e => {
    if (e.button || !down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
    const rect = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2((e.clientX - rect.left) / rect.width * 2 - 1,
      -(e.clientY - rect.top) / rect.height * 2 + 1), camera);
    const hits = ray.intersectObjects(group.children);
    const hit = hits.find(item => item.object.isLine) ?? hits[0];
    if (hit) pick(hit.object.userData, e.shiftKey || e.ctrlKey);
  });
  function frame(matches = () => true) {
    const box = new THREE.Box3();
    for (const shape of group.children) {
      if (shape.visible && matches(shape.userData)) box.expandByObject(shape);
    }
    if (box.isEmpty()) return false;
    const center = box.getCenter(new THREE.Vector3());
    const radius = box.getSize(new THREE.Vector3()).length() / 2 || 1;
    const direction = camera.position.clone().sub(orbit.target).normalize();
    orbit.target.copy(center);
    camera.position.copy(center).addScaledVector(direction, radius * 3.2 / Math.min(1, aspect));
    scale = radius * 2.2 / Math.min(1, aspect);
    camera.near = activeView?.clip?.[0] ?? radius * .001;
    camera.far = activeView?.clip?.[1] ?? radius * 100;
    camera.updateProjectionMatrix();
    ray.params.Line.threshold = radius * .012;
    orbit.update();
    resize();
    return true;
  }
  function primitive(points, material, lines, ids) {
    const geometry = new THREE.BufferGeometry().setFromPoints(points.map(p => new THREE.Vector3(...p)));
    if (!lines) geometry.computeVertexNormals();
    const shape = lines ? new THREE.Line(geometry, material) : new THREE.Mesh(geometry, material);
    shape.userData = ids;
    group.add(shape);
  }
  function configure(view) {
    const key = JSON.stringify(view ?? {});
    if (key === viewKey) return;
    viewKey = key;
    if (!activeView) freeCamera = { position: perspective.position.clone(), target: orbit.target.clone() };
    activeView = view;
    camera = view?.projection === 'orthographic' ? orthographic : perspective;
    orbit.object = camera;
    camera.zoom = 1;
    if (view) {
      const direction = new THREE.Vector3(...view.direction).normalize();
      camera.up.set(0, Math.abs(direction.z) > .99 ? 1 : 0, Math.abs(direction.z) > .99 ? 0 : 1);
      scale = view.scale ?? 25;
      orbit.target.set(...(view.target ?? [0,0,0]));
      camera.position.copy(orbit.target).addScaledVector(direction, view.distance ?? scale * 2);
      camera.near = Math.max(.001, view.clip?.[0] ?? .01);
      camera.far = view.clip?.[1] ?? 1000;
    } else {
      camera.up.set(0,0,1);
      if (freeCamera) {
        camera.position.copy(freeCamera.position);
        orbit.target.copy(freeCamera.target);
      }
      camera.near = .01;
      camera.far = 1000;
    }
    orbit.update();
    resize();
  }
  function update(models, isSelected, isVisible, view) {
    configure(view);
    for (const shape of group.children) {
      shape.geometry.dispose();
      shape.material.dispose();
    }
    group.clear();
    for (const [objectId, data] of models) {
      if (!containsModel(view, objectId)) continue;
      for (const element of data.elements ?? []) {
        const ids = { objectId, elementId: element.id };
        if (!isVisible(ids)) continue;
        const active = isSelected(ids);
        for (const body of geometryOf(data, element)) {
          if (body.triangles.length && view?.style !== 'wireframe') primitive(body.triangles, new THREE.MeshStandardMaterial({
            color: active ? 0xe5a54f : modelColor(view, data, element, 0x8a9db1), side: THREE.DoubleSide,
          }), false, ids);
          for (const line of view?.showEdges === false && view.style !== 'wireframe' && body.triangles.length ? [] : body.lines) primitive(line, new THREE.LineBasicMaterial({
            color: active ? 0xe5a54f : modelColor(view, data, element, 0x526777),
          }), true, ids);
        }
      }
    }
    draw();
  }
  return { frame, update };
}
