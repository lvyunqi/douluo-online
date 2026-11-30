use serde_json::Value;
use std::{env, fs, path::Path};

fn coord(point: &Value) -> String {
    format!(
        "({}, {})",
        point[0].as_i64().unwrap(),
        point[1].as_i64().unwrap()
    )
}

// Generate one compact offset table for both maps. A circle that straddles
// a cell boundary is included in both spans, so movement reads just one cell.
fn tree_grid(width: usize, height: usize) -> String {
    let sites_path = "../../content/tree-sites.json";
    let growth_path = "../../content/tree-growth.json";
    println!("cargo:rerun-if-changed={sites_path}");
    println!("cargo:rerun-if-changed={growth_path}");
    let read = |path| serde_json::from_str::<Value>(&fs::read_to_string(path).unwrap()).unwrap();
    let sites = read(sites_path);
    let profile = read(growth_path);
    let size = 32;
    let cols = width.div_ceil(size);
    let rows = height.div_ceil(size);
    let mut offsets = vec![0];
    let mut entries = Vec::new();
    for map in sites.as_array().unwrap() {
        let circles: Vec<_> = map
            .as_array()
            .unwrap()
            .iter()
            .map(|site| {
                let age = site[4].as_f64().unwrap() / 100.0;
                let species = site[3].as_str().unwrap();
                let ratio = profile["trunk"][species].as_f64().unwrap();
                let gain = 1.0 + (age - 1.0) * profile["maturity"].as_f64().unwrap();
                let trunk = site[2].as_f64().unwrap() * age * ratio * gain;
                let shoulder = profile["rootShoulder"].as_f64().unwrap();
                let radius = (trunk * shoulder + 3.0).ceil() as i64;
                let x = site[0].as_i64().unwrap();
                let z = site[1].as_i64().unwrap();
                (x, z, radius)
            })
            .collect();
        for row in 0..rows {
            for col in 0..cols {
                let x = (col * size) as i64;
                let z = (row * size) as i64;
                let edge = size as i64;
                for &(cx, cz, r) in &circles {
                    if cx + r >= x && cx - r < x + edge && cz + r >= z && cz - r < z + edge {
                        entries.push((cx, cz, r));
                    }
                }
                offsets.push(entries.len());
            }
        }
    }
    assert!(entries.len() <= u16::MAX as usize);
    format!(
        "const TREE_CELL:usize={size};const TREE_COLS:usize={cols};const TREE_ROWS:usize={rows};\n\
         const TREE_OFFSETS:&[u16]=&{offsets:?};const TREE_CIRCLES:&[(i16,i16,i16)]=&{entries:?};\n"
    )
}

fn main() {
    let path = "../../content/field.json";
    println!("cargo:rerun-if-changed={path}");
    let data: Value = serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap();
    let width = data["width"].as_i64().unwrap();
    let height = data["height"].as_i64().unwrap();
    let mut code = format!(
        "const WIDTH:i16={};const HEIGHT:i16={};pub const HZ:u32={};const JUMP_TICKS:u8={};\n",
        width, height, data["physics"]["hz"], data["physics"]["jumpTicks"]
    );
    for (key, name) in [("spawn", "SPAWN"), ("gate", "GATE")] {
        let coords: Vec<_> = data["maps"]
            .as_array()
            .unwrap()
            .iter()
            .map(|m| coord(&m[key]))
            .collect();
        code += &format!("const {name}:[(i16,i16);2]=[{}];\n", coords.join(","));
    }
    code += &format!(
        "const GUIDE:(i16,i16)={};const BEAST:(i16,i16)={};\n",
        coord(&data["maps"][0]["guide"]),
        coord(&data["maps"][1]["beast"])
    );
    code += "const BLOCKS:[&[(i16,i16,i16,i16)];2]=[";
    for map in data["maps"].as_array().unwrap() {
        code += "&[";
        for prop in map["props"].as_array().unwrap() {
            let n = |i: usize| prop[i].as_i64().unwrap();
            let (x, z, rx, rz) = (n(1), n(2), n(3), n(4));
            if x + rx + 4 >= 8
                && x - rx - 4 < width - 8
                && z + rz + 3 >= 8
                && z - rz - 3 < height - 8
            {
                code += &format!("({x},{z},{rx},{rz}),");
            }
        }
        code += "],";
    }
    code += "];";
    code += &tree_grid(width as usize, height as usize);
    fs::write(
        Path::new(&env::var_os("OUT_DIR").unwrap()).join("field.rs"),
        code,
    )
    .unwrap();
}
