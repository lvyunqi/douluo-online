// SPDX-License-Identifier: AGPL-3.0-only
import { Box3, BufferAttribute, DynamicDrawUsage, Sphere, Vector3, type SkinnedMesh } from "three";
import type { Values } from "./contracts";
import { mblabDeltaScale, mblabGroupAxes, mblabShapeKey, type MorphGroups } from "./mblab-shape-controls";

const recordSize = 8;

export async function loadMblabDeltas(url: string) {
  let response = await fetch(url);
  if (response.status === 204) {
    const uncached = new URL(url, document.baseURI);
    uncached.searchParams.set("format", "gzip");
    response = await fetch(uncached, { cache: "reload" });
  }
  if (!response.ok || response.status === 204) throw new Error(`素体形变文件读取失败 (${response.status})`);
  const bytes = await response.arrayBuffer();
  // A server may send the gzip file as an HTTP-encoded response.
  const signature = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (signature[0] !== 0x1f || signature[1] !== 0x8b) return new DataView(bytes);
  const records = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new DataView(await new Response(records).arrayBuffer());
}

function prepareGroups(groups: MorphGroups, length: number) {
  return Object.entries(groups).map(([group, targets]) => {
    const keys = mblabGroupAxes(group).map(mblabShapeKey);
    const endpoints = Object.entries(targets).map(([signs, [start, count]]) => {
      const from = start * recordSize, until = (start + count) * recordSize;
      const directions = signs.split("-").map(sign => sign === "max" ? 1 : -1);
      if (until > length || directions.length !== keys.length) throw new Error("素体形变文件索引无效");
      return { from, until, directions, weight: 0 };
    });
    return { keys, endpoints, values: new Float64Array(keys.length) };
  });
}

export function createMblabDeformation(
  meshes: readonly SkinnedMesh[], vertexCount: number, groups: MorphGroups, records: DataView,
) {
  const groupList = prepareGroups(groups, records.byteLength);
  const base = new Float32Array(vertexCount * 3);
  const positions = new Float32Array(base.length);
  const normals = new Float32Array(base.length);
  const mapped = new Uint8Array(vertexCount);
  const bounds = new Box3(), sphere = new Sphere(), point = new Vector3();
  const primitives = meshes.map((mesh) => {
    const geometry = mesh.geometry;
    const ids = geometry.getAttribute("_source_vertex");
    const position = geometry.getAttribute("position"), normal = geometry.getAttribute("normal");
    if (!(ids instanceof BufferAttribute) || ids.count !== position.count || !geometry.index ||
        !(position instanceof BufferAttribute) || !(normal instanceof BufferAttribute)) {
      throw new Error("素体网格缺少形变所需的原始顶点编号");
    }
    for (let vertex = 0; vertex < ids.count; vertex++) {
      const id = ids.getX(vertex);
      if (id < 0 || id >= vertexCount || !Number.isInteger(id)) throw new Error("素体顶点编号无效");
      base[id * 3] = position.getX(vertex);
      base[id * 3 + 1] = position.getY(vertex);
      base[id * 3 + 2] = position.getZ(vertex);
      mapped[id] = 1;
    }
    const triangles = Uint32Array.from(geometry.index.array, index => ids.getX(index) * 3);
    position.setUsage(DynamicDrawUsage);
    normal.setUsage(DynamicDrawUsage);
    return { mesh, ids: Uint32Array.from(ids.array, id => id * 3), position, normal, triangles,
      originalNormals: Float32Array.from(normal.array) };
  });

  function recalculateNormals() {
    normals.fill(0);
    for (const { triangles } of primitives) {
      for (let index = 0; index < triangles.length; index += 3) {
        const a = triangles[index], b = triangles[index + 1], c = triangles[index + 2];
        const abx = positions[b] - positions[a], aby = positions[b + 1] - positions[a + 1], abz = positions[b + 2] - positions[a + 2];
        const acx = positions[c] - positions[a], acy = positions[c + 1] - positions[a + 1], acz = positions[c + 2] - positions[a + 2];
        const nx = aby * acz - abz * acy, ny = abz * acx - abx * acz, nz = abx * acy - aby * acx;
        normals[a] += nx; normals[a + 1] += ny; normals[a + 2] += nz;
        normals[b] += nx; normals[b + 1] += ny; normals[b + 2] += nz;
        normals[c] += nx; normals[c + 1] += ny; normals[c + 2] += nz;
      }
    }
    for (let index = 0; index < normals.length; index += 3) {
      const length = Math.hypot(normals[index], normals[index + 1], normals[index + 2]);
      if (length > 0) {
        normals[index] /= length;
        normals[index + 1] /= length;
        normals[index + 2] /= length;
      }
    }
  }

  // MB-Lab's Smart Combo mixes each group's signed corners, with the strongest
  // slider determining the total weight. Zero on every axis gives the base mesh.
  function applyGroup(group: (typeof groupList)[number], settings: Values) {
    const { keys, endpoints, values } = group;
    let sum = 0, peak = 0;
    for (let axis = 0; axis < keys.length; axis++) {
      const value = values[axis] = Number(settings[keys[axis]]);
      sum += Math.abs(value);
      peak = Math.max(peak, Math.abs(value));
    }
    if (!peak) return;
    let total = 0;
    for (const endpoint of endpoints) {
      let strength = 0;
      for (let axis = 0; axis < keys.length; axis++) strength += Math.max(0, values[axis] * endpoint.directions[axis]);
      endpoint.weight = Math.max(0, strength - sum / 1.5);
      total += endpoint.weight;
    }
    for (const { from, until, weight } of endpoints) {
      if (!weight) continue;
      const scale = peak * weight / (total * mblabDeltaScale);
      for (let cursor = from; cursor < until; cursor += recordSize) {
        const index = records.getUint16(cursor, true) * 3;
        positions[index] += records.getInt16(cursor + 2, true) * scale;
        positions[index + 1] += records.getInt16(cursor + 4, true) * scale;
        positions[index + 2] += records.getInt16(cursor + 6, true) * scale;
      }
    }
  }

  return (settings: Values) => {
    positions.set(base);
    for (const group of groupList) applyGroup(group, settings);
    let changedVertices = 0;
    bounds.makeEmpty();
    for (let id = 0; id < vertexCount; id++) {
      if (!mapped[id]) continue;
      const index = id * 3;
      if (positions[index] !== base[index] || positions[index + 1] !== base[index + 1] || positions[index + 2] !== base[index + 2])
        changedVertices++;
      bounds.expandByPoint(point.fromArray(positions, index));
    }
    bounds.getBoundingSphere(sphere);
    if (changedVertices) recalculateNormals();
    for (const { mesh, ids, position, normal, originalNormals } of primitives) {
      for (let i = 0; i < ids.length; i++) {
        const source = ids[i];
        position.setXYZ(i, positions[source], positions[source + 1], positions[source + 2]);
        if (changedVertices && (normals[source] || normals[source + 1] || normals[source + 2])) {
          normal.setXYZ(i, normals[source], normals[source + 1], normals[source + 2]);
        } else {
          normal.setXYZ(i, originalNormals[i * 3], originalNormals[i * 3 + 1], originalNormals[i * 3 + 2]);
        }
      }
      position.needsUpdate = normal.needsUpdate = true;
      mesh.boundingSphere = sphere;
      mesh.boundingBox = bounds;
    }
    return { minY: bounds.min.y, maxY: bounds.max.y, changedVertices };
  };
}
