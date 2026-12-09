//! "Send to Weave": exports the open design as `<name>.step` into the folder Weave watches.

wit_bindgen::generate!({ path: "../plugin.wit", world: "command-plugin" });

use craft::plugin::commands;
use craft::plugin::types::{FieldFailure, PluginError};
use exports::craft::plugin::entry::Guest;

/// The design name as a safe file name: no folders, no leading dot, no control characters.
fn file_stem(name: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| if c.is_control() || "/\\:*?\"<>|".contains(c) { '-' } else { c })
        .take(80)
        .collect();
    let clean = clean.trim().trim_start_matches('.').trim();
    if clean.is_empty() { "design".into() } else { clean.into() }
}

/// A component that holds bodies of its own: one file in the inbox.
#[derive(Debug, PartialEq)]
struct Part {
    id: u64,
    name: String,
    bodies: Vec<String>,
}

/// The parts of an assembly, from `component.list`, and whether the design has any placed components.
fn parts(list: &serde_json::Value) -> (Vec<Part>, bool) {
    let components = list["components"].as_array().cloned().unwrap_or_default();
    let placed = components.iter().any(|c| c["id"] == 0 && c["children"].as_array().is_some_and(|k| !k.is_empty()));
    let found = components
        .iter()
        .filter_map(|c| {
            let bodies: Vec<String> = c["bodies"].as_array()?.iter().filter_map(|b| b.as_str().map(String::from)).collect();
            (!bodies.is_empty()).then(|| Part { id: c["id"].as_u64().unwrap_or(0), name: c["name"].as_str().unwrap_or("").into(), bodies })
        })
        .collect();
    (found, placed)
}

const MAX_PARTS: usize = 200;

fn invalid(field: &str, reason: &str) -> PluginError {
    PluginError::InvalidInput(FieldFailure { field: field.into(), reason: reason.into() })
}

struct Plugin;

impl Guest for Plugin {
    fn execute(_entry: String, _params: String) -> Result<String, PluginError> {
        let info = commands::run("document.inspect", "{}")?;
        let info: serde_json::Value = serde_json::from_str(&info).map_err(|e| invalid("document", &e.to_string()))?;
        let stem = file_stem(info["name"].as_str().unwrap_or(""));
        let list = commands::run("component.list", "{}")?;
        let list: serde_json::Value = serde_json::from_str(&list).map_err(|e| invalid("components", &e.to_string()))?;
        let (parts, placed) = parts(&list);

        if !placed {
            let file = format!("{stem}.step");
            commands::run("file.export", &serde_json::json!({ "path": format!("grant:inbox/{file}") }).to_string())?;
            return Ok(serde_json::json!({ "sent": file }).to_string());
        }
        if parts.len() > MAX_PARTS {
            return Err(invalid("parts", "an assembly of more than 200 parts is too large to send"));
        }
        // `~` marks an assembly file: <design>~<component id>~<part name>.step, one per part. The whole assembly
        // comes last as <design>~assembly.step, so Weave never sees an assembly with parts still missing.
        for part in &parts {
            let file = format!("{stem}~{}~{}.step", part.id, file_stem(&part.name).replace('~', "-"));
            let args = serde_json::json!({ "path": format!("grant:inbox/{file}"), "format": "step", "bodies": part.bodies });
            commands::run("file.export", &args.to_string())?;
        }
        let whole = serde_json::json!({ "path": format!("grant:inbox/{stem}~assembly.step"), "format": "step" });
        commands::run("file.export", &whole.to_string())?;
        Ok(serde_json::json!({ "sent": stem, "parts": parts.len() }).to_string())
    }
}

export!(Plugin);

#[cfg(test)]
mod tests {
    use super::{file_stem, parts, Part};

    #[test]
    fn keeps_a_normal_name() {
        assert_eq!(file_stem("Sol braket v2"), "Sol braket v2");
    }

    #[test]
    fn cannot_leave_the_folder_or_hide() {
        assert_eq!(file_stem("../../x"), "-..-x");
        assert_eq!(file_stem(".hidden"), "hidden");
        assert_eq!(file_stem("  "), "design");
    }

    #[test]
    fn finds_the_parts_of_an_assembly() {
        let list = serde_json::json!({ "components": [
            { "id": 0, "name": "Untitled", "bodies": [], "children": [{ "id": 2 }, { "id": 5 }] },
            { "id": 1, "name": "Plate", "bodies": ["b1"], "children": [] },
            { "id": 4, "name": "Plate", "bodies": ["b2"], "children": [] },
            { "id": 7, "name": "Empty", "bodies": [], "children": [] },
        ]});
        let (found, placed) = parts(&list);
        assert!(placed);
        assert_eq!(found, vec![
            Part { id: 1, name: "Plate".into(), bodies: vec!["b1".into()] },
            Part { id: 4, name: "Plate".into(), bodies: vec!["b2".into()] },
        ]);
    }

    #[test]
    fn a_single_part_design_is_not_an_assembly() {
        let list = serde_json::json!({ "components": [{ "id": 0, "name": "x", "bodies": ["b"], "children": [] }] });
        let (found, placed) = parts(&list);
        assert!(!placed);
        assert_eq!(found.len(), 1);
    }
}
