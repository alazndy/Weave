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

struct Plugin;

impl Guest for Plugin {
    fn execute(_entry: String, _params: String) -> Result<String, PluginError> {
        let info = commands::run("document.inspect", "{}")?;
        let info: serde_json::Value = serde_json::from_str(&info).map_err(|e| {
            PluginError::InvalidInput(FieldFailure { field: "document".into(), reason: e.to_string() })
        })?;
        let file = format!("{}.step", file_stem(info["name"].as_str().unwrap_or("")));
        let args = serde_json::json!({ "path": format!("grant:inbox/{file}") });
        commands::run("file.export", &args.to_string())?;
        Ok(serde_json::json!({ "sent": file }).to_string())
    }
}

export!(Plugin);

#[cfg(test)]
mod tests {
    use super::file_stem;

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
}
