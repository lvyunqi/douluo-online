use serde_json::Value;
use std::{env, fs, path::Path};

fn coord(point: &Value) -> String {
    format!(
        "({}, {})",
        point[0].as_i64().unwrap(),
        point[1].as_i64().unwrap()
    )
}

fn main() {
    let path = "../../content/field.json";
    println!("cargo:rerun-if-changed={path}");
    let data: Value = serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap();
    let mut code = format!(
        "const WIDTH:i16={};const HEIGHT:i16={};\n",
        data["width"], data["height"]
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
            code += &format!("({},{},{},{}),", prop[1], prop[2], prop[3], prop[4]);
        }
        code += "],";
    }
    code += "];";
    fs::write(
        Path::new(&env::var_os("OUT_DIR").unwrap()).join("field.rs"),
        code,
    )
    .unwrap();
}
