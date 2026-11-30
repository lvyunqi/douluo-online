use crate::flight::{mix_point, Contact, FlightSpace, Point};
use std::sync::OnceLock;

#[derive(Clone, Copy)]
pub struct FlightBox {
    pub min: Point,
    pub max: Point,
}

impl FlightBox {
    fn around(from: Point, to: Point, radius: f32) -> Self {
        Self {
            min: std::array::from_fn(|i| from[i].min(to[i]) - radius),
            max: std::array::from_fn(|i| from[i].max(to[i]) + radius),
        }
    }

    fn intersects(self, other: Self) -> bool {
        (0..3).all(|i| self.min[i] <= other.max[i] && self.max[i] >= other.min[i])
    }
}

// Preorder layout. A rejected node jumps to the first node outside its subtree.
struct BoxNode {
    bounds: FlightBox,
    after: usize,
    first: usize,
    count: usize,
}

struct BoxIndex {
    ids: Vec<usize>,
    nodes: Vec<BoxNode>,
}

impl BoxIndex {
    fn build(boxes: &[FlightBox]) -> Self {
        let mut index = Self {
            ids: (0..boxes.len()).collect(),
            nodes: Vec::new(),
        };
        index.split(boxes, 0, boxes.len());
        index
    }

    fn split(&mut self, boxes: &[FlightBox], first: usize, count: usize) {
        let ids = &mut self.ids[first..first + count];
        let mut bounds = boxes[ids[0]];
        for &id in ids.iter().skip(1) {
            for axis in 0..3 {
                bounds.min[axis] = bounds.min[axis].min(boxes[id].min[axis]);
                bounds.max[axis] = bounds.max[axis].max(boxes[id].max[axis]);
            }
        }
        let node = self.nodes.len();
        self.nodes.push(BoxNode {
            bounds,
            after: node + 1,
            first,
            count,
        });
        if count > 8 {
            let mut axis = 0;
            for i in 1..3 {
                if bounds.max[i] - bounds.min[i] > bounds.max[axis] - bounds.min[axis] {
                    axis = i;
                }
            }
            let half = count / 2;
            let center = |id: usize| boxes[id].min[axis] * 0.5 + boxes[id].max[axis] * 0.5;
            ids.select_nth_unstable_by(half, |a, b| center(*a).total_cmp(&center(*b)));
            self.nodes[node].count = 0;
            self.split(boxes, first, half);
            self.split(boxes, first + half, count - half);
            self.nodes[node].after = self.nodes.len();
        }
    }

    fn visit(&self, query: FlightBox, mut visit: impl FnMut(usize)) {
        let mut next = 0;
        while let Some(node) = self.nodes.get(next) {
            if !node.bounds.intersects(query) {
                next = node.after;
                continue;
            }
            for &id in &self.ids[node.first..node.first + node.count] {
                visit(id);
            }
            next += 1;
        }
    }
}

/// A finite square heightfield with bilinear samples and explicit 3D obstacles.
pub struct FlightHeightfield {
    heights: Vec<u16>,
    cells: usize,
    origin: [f32; 2],
    spacing: f32,
    base: f32,
    scale: f32,
    boxes: Vec<FlightBox>,
    index: OnceLock<BoxIndex>,
    water: Option<f32>,
}

impl FlightHeightfield {
    pub fn new(
        cells: usize,
        origin: [f32; 2],
        spacing: f32,
        base: f32,
        scale: f32,
        water: Option<f32>,
    ) -> Option<Self> {
        if !(1..=512).contains(&cells)
            || ![origin[0], origin[1], spacing, base, scale]
                .into_iter()
                .all(f32::is_finite)
            || spacing <= 0.0
            || scale < 0.0
            || water.is_some_and(|height| !height.is_finite())
        {
            return None;
        }
        Some(Self {
            heights: vec![0; (cells + 1) * (cells + 1)],
            cells,
            origin,
            spacing,
            base,
            scale,
            boxes: Vec::new(),
            index: OnceLock::new(),
            water,
        })
    }

    pub fn set_height(&mut self, index: usize, value: u16) {
        if let Some(height) = self.heights.get_mut(index) {
            *height = value;
        }
    }

    pub fn add_box(&mut self, solid: FlightBox) {
        if (0..3).all(|i| {
            solid.min[i].is_finite() && solid.max[i].is_finite() && solid.min[i] < solid.max[i]
        }) {
            self.boxes.push(solid);
            self.index.take();
        }
    }

    fn visit_boxes(&self, query: FlightBox, mut visit: impl FnMut(usize)) {
        if self.boxes.len() <= 16 {
            (0..self.boxes.len()).for_each(visit);
        } else {
            self.index
                .get_or_init(|| BoxIndex::build(&self.boxes))
                .visit(query, |id| {
                    if self.boxes[id].intersects(query) {
                        visit(id);
                    }
                });
        }
    }

    fn grid(&self, value: f32, axis: usize) -> f32 {
        ((value - self.origin[axis]) / self.spacing).clamp(0.0, self.cells as f32)
    }

    fn corners(&self, x: usize, z: usize) -> [f32; 4] {
        let stride = self.cells + 1;
        let i = z * stride + x;
        [i, i + 1, i + stride, i + stride + 1]
            .map(|index| self.base + f32::from(self.heights[index]) * self.scale)
    }

    fn cell(&self, x: f32, z: f32) -> (usize, usize, f32, f32) {
        let x = self.grid(x, 0);
        let z = self.grid(z, 1);
        let i = (x as usize).min(self.cells - 1);
        let j = (z as usize).min(self.cells - 1);
        (i, j, x - i as f32, z - j as f32)
    }

    pub fn height(&self, x: f32, z: f32) -> f32 {
        let (i, j, u, v) = self.cell(x, z);
        let [a, b, c, d] = self.corners(i, j);
        let first = a + (b - a) * u;
        first + (c + (d - c) * u - first) * v
    }

    /// Use the same vertical clearance and expanded boxes as a flight sweep.
    /// Tangency is a valid resting position.
    pub fn can_occupy(&self, position: Point, radius: f32) -> bool {
        let [x, y, z] = position;
        let width = self.spacing * self.cells as f32;
        if !position.into_iter().all(f32::is_finite)
            || !radius.is_finite()
            || radius < 0.0
            || x < self.origin[0] + radius
            || x > self.origin[0] + width - radius
            || z < self.origin[1] + radius
            || z > self.origin[1] + width - radius
            || y < self.floor(x, z) + radius
        {
            return false;
        }
        let mut blocked = false;
        self.visit_boxes(FlightBox::around(position, position, radius), |id| {
            let solid = self.boxes[id];
            blocked |= (0..3).all(|i| {
                position[i] > solid.min[i] - radius && position[i] < solid.max[i] + radius
            });
        });
        !blocked
    }

    fn normal(&self, x: f32, z: f32) -> Point {
        let (i, j, u, v) = self.cell(x, z);
        let [a, b, c, d] = self.corners(i, j);
        let dx = (b - a + (a - b - c + d) * v) / self.spacing;
        let dz = (c - a + (a - b - c + d) * u) / self.spacing;
        let length = dx.hypot(dz).hypot(1.0);
        [-dx / length, 1.0 / length, -dz / length]
    }

    /// Visit grid intervals in parameter order. Height along a line in each
    /// bilinear cell is quadratic, so its interior extremum is checked too.
    fn sweep_ground(&self, from: Point, to: Point, radius: f32, end: f32) -> Option<Contact> {
        let delta: Point = std::array::from_fn(|i| to[i] - from[i]);
        let grid = [self.grid(from[0], 0), self.grid(from[2], 1)];
        let mut next = [f32::INFINITY; 2];
        let mut stride = next;
        for (axis, step) in [delta[0], delta[2]].into_iter().enumerate() {
            if step != 0.0 {
                let edge = if step > 0.0 {
                    grid[axis].floor() + 1.0
                } else {
                    grid[axis].ceil() - 1.0
                };
                next[axis] = (edge - grid[axis]) * self.spacing / step;
                stride[axis] = (self.spacing / step).abs();
            }
        }
        let clearance = |t: f32| {
            let [x, y, z] = mix_point(from, to, t);
            y - radius - self.height(x, z)
        };
        let mut start = 0.0;
        let mut h0 = clearance(start);
        for _ in 0..=2 * self.cells {
            let stop = next[0].min(next[1]).min(end);
            let hm = clearance((start + stop) * 0.5);
            let h1 = clearance(stop);
            let a = 2.0 * (h0 + h1 - 2.0 * hm);
            let b = h1 - h0 - a;
            let extremum = if a > 0.0 {
                (-b / (2.0 * a)).clamp(0.0, 1.0)
            } else {
                1.0
            };
            let inside = start + (stop - start) * extremum;
            let lower = if (a * extremum + b) * extremum + h0 < -1e-5 {
                Some(inside)
            } else if h1 < -1e-5 {
                Some(stop)
            } else {
                None
            };
            if let Some(mut hi) = lower {
                let mut lo = start;
                for _ in 0..10 {
                    let mid = (lo + hi) * 0.5;
                    if clearance(mid) >= 0.0 {
                        lo = mid;
                    } else {
                        hi = mid;
                    }
                }
                let p = mix_point(from, to, lo);
                return Some(Contact {
                    time: lo,
                    normal: self.normal(p[0], p[2]),
                });
            }
            if stop >= end {
                break;
            }
            for axis in 0..2 {
                if next[axis] <= stop {
                    next[axis] += stride[axis];
                }
            }
            start = stop;
            h0 = h1;
        }
        None
    }
}

fn hit_box(solid: FlightBox, from: Point, to: Point, radius: f32) -> Option<Contact> {
    let mut enter = 0.0_f32;
    let mut exit = 1.0_f32;
    let mut normal = [0.0; 3];
    let mut escape = (f32::INFINITY, normal);
    let mut overlaps = true;
    for i in 0..3 {
        let low = solid.min[i] - radius;
        let high = solid.max[i] + radius;
        let start = from[i];
        let step = to[i] - start;
        overlaps &= start > low && start < high;
        let (depth, sign) = if start - low < high - start {
            (start - low, -1.0)
        } else {
            (high - start, 1.0)
        };
        if depth < escape.0 {
            escape = (depth, [0.0; 3]);
            escape.1[i] = sign;
        }
        if step.abs() <= f32::EPSILON {
            if start <= low || start >= high {
                return None;
            }
            continue;
        }
        let a = (low - start) / step;
        let b = (high - start) / step;
        let near = a.min(b);
        if near >= enter {
            enter = near;
            normal = [0.0; 3];
            normal[i] = -step.signum();
        }
        exit = exit.min(a.max(b));
        if exit <= enter {
            return None;
        }
    }
    if overlaps {
        let leaving = (0..3).any(|i| (to[i] - from[i]) * escape.1[i] > 0.0);
        return (!leaving).then_some(Contact {
            time: 0.0,
            normal: escape.1,
        });
    }
    (normal != [0.0; 3]).then_some(Contact {
        time: enter,
        normal,
    })
}

impl FlightSpace for FlightHeightfield {
    fn floor(&self, x: f32, z: f32) -> f32 {
        self.height(x, z)
            .max(self.water.unwrap_or(f32::NEG_INFINITY))
    }

    fn sweep(&self, from: Point, to: Point, radius: f32) -> Option<Contact> {
        let mut hit: Option<Contact> = None;
        let mut record = |contact: Contact| {
            if hit.is_none_or(|other| contact.time < other.time) {
                hit = Some(contact);
            }
        };
        for (axis, coord) in [0, 2].into_iter().enumerate() {
            let low = self.origin[axis] + radius;
            let high = self.origin[axis] + self.spacing * self.cells as f32 - radius;
            let edge = if to[coord] < low {
                Some((low, 1.0))
            } else if to[coord] > high {
                Some((high, -1.0))
            } else {
                None
            };
            if let Some((edge, sign)) = edge {
                let delta = to[coord] - from[coord];
                if delta * sign < 0.0 {
                    let mut normal = [0.0; 3];
                    normal[coord] = sign;
                    record(Contact {
                        time: ((edge - from[coord]) / delta).clamp(0.0, 1.0),
                        normal,
                    });
                }
            }
        }
        if let Some(water) = self.water {
            let floor = water + radius;
            if to[1] < floor && to[1] < from[1] {
                record(Contact {
                    time: ((from[1] - floor) / (from[1] - to[1])).clamp(0.0, 1.0),
                    normal: [0.0, 1.0, 0.0],
                });
            }
        }
        // Preserve insertion-order ties when two walls are hit on the same tick.
        let mut nearest: Option<(Contact, usize)> = None;
        self.visit_boxes(FlightBox::around(from, to, radius), |id| {
            let Some(contact) = hit_box(self.boxes[id], from, to, radius) else {
                return;
            };
            if nearest.is_none_or(|(old, index)| {
                contact.time < old.time || (contact.time == old.time && id < index)
            }) {
                nearest = Some((contact, id));
            }
        });
        if let Some((contact, _)) = nearest {
            record(contact);
        }
        self.sweep_ground(from, to, radius, hit.map_or(1.0, |contact| contact.time))
            .or(hit)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn obstacle_index_preserves_contacts_and_rebuilds_after_insert() {
        for count in [7, 100, 1000] {
            let mut field = FlightHeightfield::new(64, [0.0, 0.0], 1.0, 0.0, 0.0, None).unwrap();
            for id in 0..count {
                let x = (id % 30) as f32 * 2.0;
                let z = (id / 30) as f32 * 2.0;
                field.add_box(FlightBox {
                    min: [x, 1.0, z],
                    max: [x + 1.0, 3.0, z + 1.0],
                });
            }
            let from = [1.4, 2.0, 0.5];
            let to = [5.0, 2.0, 0.5];
            let mut candidates = 0;
            field.visit_boxes(FlightBox::around(from, to, 0.2), |_| candidates += 1);
            assert!(candidates <= 7);
            let original = field.sweep(from, to, 0.2).unwrap();
            assert!((original.time - 0.4 / 3.6).abs() < 1e-5);
            field.add_box(FlightBox {
                min: [1.72, 1.0, 0.25],
                max: [1.95, 3.0, 0.75],
            });
            assert!(field.sweep(from, to, 0.2).unwrap().time < original.time);
        }
    }

    #[test]
    fn resting_body_may_touch_but_not_overlap_world_surfaces() {
        let mut field = FlightHeightfield::new(4, [-2.0, -2.0], 1.0, 0.0, 0.1, Some(1.0)).unwrap();
        field.add_box(FlightBox {
            min: [0.5, 2.0, 0.5],
            max: [1.0, 3.0, 1.0],
        });
        assert!(field.can_occupy([-1.5, 1.5, 0.0], 0.5));
        assert!(!field.can_occupy([-1.51, 1.5, 0.0], 0.5));
        assert!(!field.can_occupy([0.0, 1.49, 0.0], 0.5));
        assert!(field.can_occupy([0.0, 2.5, 0.75], 0.5));
        assert!(!field.can_occupy([0.01, 2.5, 0.75], 0.5));
        field.set_height(12, 30);
        assert!(!field.can_occupy([0.0, 3.49, 0.0], 0.5));
        assert!(field.can_occupy([0.0, 3.5, 0.0], 0.5));
    }

    #[test]
    fn sweeps_thin_walls_and_allows_escape_on_contact() {
        let mut field = FlightHeightfield::new(8, [0.0, 0.0], 1.0, 0.0, 0.01, None).unwrap();
        field.add_box(FlightBox {
            min: [3.0, 0.0, 2.0],
            max: [3.01, 4.0, 4.0],
        });
        let hit = field.sweep([1.0, 2.0, 3.0], [7.0, 2.0, 3.0], 0.25).unwrap();
        assert!((hit.time - 1.75 / 6.0).abs() < 1e-5);
        assert_eq!(hit.normal, [-1.0, 0.0, 0.0]);
        assert!(field
            .sweep([2.75, 2.0, 3.0], [1.0, 2.0, 3.0], 0.25)
            .is_none());
    }

    #[test]
    fn catches_interior_bilinear_ridge_and_multiple_cells() {
        let mut field = FlightHeightfield::new(2, [0.0, 0.0], 1.0, 0.0, 0.01, None).unwrap();
        field.set_height(1, 400);
        field.set_height(3, 400);
        let hit = field.sweep([0.1, 1.5, 0.1], [1.8, 1.5, 1.8], 0.1).unwrap();
        assert!(hit.time < 0.25);
    }
}
