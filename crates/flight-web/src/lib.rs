use std::cell::RefCell;

use engine_core::flight::{Flight, FlightInput, FlightTuning};
use engine_core::flight_path::{plan_landing, ApproachStatus, LandingApproach, LandingPoint};
use engine_core::flight_space::{FlightBox, FlightHeightfield};

const STEP: f32 = 1.0 / 60.0;

struct Session {
    world: FlightHeightfield,
    flight: Flight,
    tuning: FlightTuning,
    approach: Option<LandingApproach>,
    mode: u8,
    boost_held: bool,
    pose: [f32; 13],
}

impl Session {
    fn output(&mut self) -> *const f32 {
        let f = &self.flight;
        self.pose = [
            f.position[0],
            f.position[1],
            f.position[2],
            f.yaw,
            f.pitch,
            f.roll,
            f.speed,
            f.energy,
            f.clearance,
            f.pull_up,
            f.impact,
            f32::from(self.mode),
            self.approach
                .as_ref()
                .map_or(0.0, LandingApproach::remaining),
        ];
        self.pose.as_ptr()
    }
}

thread_local! {
    static SESSION: RefCell<Option<Session>> = const { RefCell::new(None) };
}

#[no_mangle]
pub extern "C" fn flight_world(
    cells: usize,
    x: f32,
    z: f32,
    step: f32,
    base: f32,
    scale: f32,
    water: f32,
) -> bool {
    let Some(world) = FlightHeightfield::new(
        cells,
        [x, z],
        step,
        base,
        scale,
        water.is_finite().then_some(water),
    ) else {
        return false;
    };
    SESSION.replace(Some(Session {
        world,
        flight: Flight::new([x, base + 4.0, z], 0.0, 16.0),
        tuning: FlightTuning::default(),
        approach: None,
        mode: 0,
        boost_held: false,
        pose: [0.0; 13],
    }));
    true
}

#[no_mangle]
pub extern "C" fn flight_height(index: usize, value: u16) {
    SESSION.with_borrow_mut(|session| {
        if let Some(s) = session {
            s.world.set_height(index, value);
        }
    });
}

#[no_mangle]
pub extern "C" fn flight_box(x: f32, y: f32, z: f32, xx: f32, yy: f32, zz: f32) {
    SESSION.with_borrow_mut(|session| {
        if let Some(s) = session {
            s.world.add_box(FlightBox {
                min: [x, y, z],
                max: [xx, yy, zz],
            });
        }
    });
}

#[no_mangle]
pub extern "C" fn flight_reset(x: f32, y: f32, z: f32, yaw: f32) -> *const f32 {
    SESSION.with_borrow_mut(|session| {
        session.as_mut().map_or(std::ptr::null(), |s| {
            if !yaw.is_finite() || !s.world.can_occupy([x, y, z], s.tuning.radius) {
                return std::ptr::null();
            }
            s.flight = Flight::new([x, y, z], yaw, s.tuning.cruise);
            s.flight.refresh_clearance(&s.world);
            s.approach = None;
            s.mode = 0;
            s.boost_held = false;
            s.output()
        })
    })
}

#[no_mangle]
pub extern "C" fn flight_land(x: f32, y: f32, z: f32, yaw: f32) -> bool {
    SESSION.with_borrow_mut(|session| {
        let Some(s) = session.as_mut() else {
            return false;
        };
        if s.mode != 0 || !yaw.is_finite() || !s.world.can_occupy([x, y, z], s.tuning.radius) {
            return false;
        }
        let pad = LandingPoint {
            position: [x, y, z],
            yaw,
        };
        let Some(path) = plan_landing(&s.flight, pad, s.tuning.radius, &s.world) else {
            return false;
        };
        s.approach = Some(LandingApproach::new(path));
        s.mode = 1;
        // Input devices may report the landing action and throttle in the same tick.
        // Consume the current press; releasing arms the next cancellation.
        s.boost_held = true;
        true
    })
}

#[no_mangle]
pub extern "C" fn flight_launch() -> bool {
    SESSION.with_borrow_mut(|session| {
        let Some(s) = session.as_mut() else {
            return false;
        };
        if s.mode != 2 {
            return false;
        }
        s.mode = 0;
        let home = s.flight.position;
        let energy = s.flight.energy;
        s.flight = Flight::new(home, s.flight.yaw, 8.0);
        s.flight.energy = energy;
        s.flight.pitch = 0.28;
        true
    })
}

#[no_mangle]
pub extern "C" fn flight_step(turn: f32, pitch: f32, flags: u32) -> *const f32 {
    SESSION.with_borrow_mut(|session| {
        session.as_mut().map_or(std::ptr::null(), |s| {
            s.tuning.assist = flags & 4 == 0;
            let boost = flags & 1 != 0;
            let boost_pressed = boost && !s.boost_held;
            s.boost_held = boost;
            if let Some(approach) = &mut s.approach {
                let status = if boost_pressed || turn.abs() > 0.6 || pitch.abs() > 0.6 {
                    ApproachStatus::Blocked
                } else {
                    approach.step(&mut s.flight, STEP, s.tuning.radius, &s.world)
                };
                if status != ApproachStatus::Active {
                    s.approach = None;
                    s.mode = u8::from(status == ApproachStatus::Arrived) * 2;
                }
            } else if s.mode == 0 {
                let input = FlightInput {
                    turn,
                    pitch,
                    boost,
                    brake: flags & 2 != 0,
                };
                s.flight.step(STEP, input, s.tuning, &s.world);
            }
            s.output()
        })
    })
}
