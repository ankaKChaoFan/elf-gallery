import * as T from 'three';

// Long strips share one material over the entire climb. Keep a single draw
// per strip but restrict its index range to the visible span for EACH eye.
// Only for unshared, indexed, opaque meshes aligned with the path (local Z).
export function trimPath(root, shift) {
  const matrix = new T.Matrix4(),
    frustum = new T.Frustum(),
    point = new T.Vector3();
  root.traverse((mesh) => {
    if (!mesh.isMesh || mesh.material.transparent) return;
    const geometry = mesh.geometry,
      index = geometry.index;
    if (!index || index.count < 3000 || geometry.groups.length) return;
    const { position, _pivot } = geometry.attributes;
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    if (max.z - min.z < 10) return;

    // Stable metre bins. Bound every corner, including faces spanning bins.
    // Sway is a rotation around the holdfast, so its sphere encloses all tides.
    const bins = new Map(),
      pivot = new T.Vector3();
    for (let i = 0; i < index.count; i += 3) {
      const key = Math.floor(position.getZ(index.getX(i)));
      if (!bins.has(key)) bins.set(key, { bounds: new T.Box3(), indices: [] });
      const bin = bins.get(key);
      for (let j = i; j < i + 3; j++) {
        const vertex = index.getX(j);
        bin.indices.push(vertex);
        point.fromBufferAttribute(position, vertex);
        if (_pivot) {
          pivot.fromBufferAttribute(_pivot, vertex);
          const radius = point.distanceTo(pivot);
          bin.bounds.expandByPoint(point.copy(pivot).addScalar(-radius));
          point.copy(pivot).addScalar(radius);
        }
        bin.bounds.expandByPoint(point);
      }
    }
    let end = 0;
    const spans = Array.from(bins.keys())
      .sort((a, b) => a - b)
      .map((key) => {
        const { bounds, indices } = bins.get(key);
        const start = end;
        index.array.set(indices, start);
        end += indices.length;
        return { bounds: bounds.expandByScalar(0.002), start, end };
      });
    bins.clear();
    index.needsUpdate = true;
    const full = () => geometry.setDrawRange(0, index.count);
    mesh.onBeforeShadow = full;
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      if (!camera.isPerspectiveCamera) return full();
      // seaDepth can move an edge by at most |shift| in normalised coordinates.
      matrix.copy(camera.projectionMatrix);
      const widen = 1 + Math.abs(shift.value);
      matrix.elements[0] /= widen;
      matrix.elements[8] /= widen;
      matrix.multiply(camera.matrixWorldInverse).multiply(mesh.matrixWorld);
      frustum.setFromProjectionMatrix(matrix);
      let first = 0,
        last = spans.length - 1;
      while (first <= last && !frustum.intersectsBox(spans[first].bounds)) first++;
      if (first > last) return geometry.setDrawRange(0, 0);
      while (last > first && !frustum.intersectsBox(spans[last].bounds)) last--;
      const start = spans[first].start;
      geometry.setDrawRange(start, spans[last].end - start);
    };
  });
}
