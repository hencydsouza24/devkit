use super::Error;
use serde::Deserialize;
use std::collections::BTreeMap;
use std::path::PathBuf;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Op {
    Test,
    List,
    Backup,
    /// Runs before each restore and may fail, for example when the database already exists.
    Prepare,
    Restore,
    Verify,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Tool {
    pub bin: String,
    pub install: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Field {
    pub key: String,
    pub label: String,
    #[serde(default)]
    pub secret: bool,
    #[serde(default)]
    pub default: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
struct Step {
    run: Vec<String>,
    #[serde(default)]
    env: BTreeMap<String, String>,
    #[serde(default)]
    files: BTreeMap<String, String>,
    #[serde(default)]
    stdin: Option<String>,
    #[serde(default)]
    stdout: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Recipe {
    pub name: String,
    #[serde(default)]
    pub tools: Vec<Tool>,
    #[serde(default)]
    pub fields: Vec<Field>,
    pub artifact: String,
    #[serde(default)]
    pub failure_pattern: Option<String>,
    #[serde(default)]
    drop: Vec<String>,
    /// The restore tool cannot add to existing data, so restoring requires "drop first".
    #[serde(default)]
    pub always_replaces: bool,
    ops: BTreeMap<Op, Step>,
    #[serde(skip)]
    source: String,
}

pub struct Ctx {
    pub fields: BTreeMap<String, String>,
    pub unit: Option<String>,
    pub dir: PathBuf,
    pub tmp: PathBuf,
    pub drop: bool,
}

#[derive(Debug)]
pub struct Invocation {
    pub argv: Vec<String>,
    pub env: BTreeMap<String, String>,
    pub files: Vec<(PathBuf, String)>,
    pub stdin: Option<PathBuf>,
    pub stdout: Option<PathBuf>,
}

/// Unit names come from a server, so they must not be able to become a path or a flag.
pub fn valid_unit(name: &str) -> bool {
    !(name.is_empty()
        || name == "."
        || name == ".."
        || name.starts_with('-')
        || name.contains(['/', '\0', '\n']))
}

fn invalid(message: impl Into<String>) -> Error {
    Error::Invalid(message.into())
}

/// Replaces every `{{name}}` and `{{name|json}}` in one pass, so a value is never re-read as a template.
fn fill(template: &str, get: impl Fn(&str) -> Option<String>) -> Result<String, Error> {
    let mut out = String::new();
    let mut rest = template;
    while let Some(start) = rest.find("{{") {
        out.push_str(&rest[..start]);
        let after = &rest[start + 2..];
        let end = after
            .find("}}")
            .ok_or_else(|| invalid(format!("unclosed placeholder in: {template}")))?;
        let (name, json) = match after[..end].split_once('|') {
            None => (&after[..end], false),
            Some((name, "json")) => (name, true),
            Some((_, filter)) => return Err(invalid(format!("unknown filter: {filter}"))),
        };
        let value = get(name).ok_or_else(|| invalid(format!("unknown placeholder: {name}")))?;
        if json {
            out.push_str(&serde_json::Value::String(value).to_string());
        } else {
            out.push_str(&value);
        }
        rest = &after[end + 2..];
    }
    out.push_str(rest);
    Ok(out)
}

const DROP: &str = "{{drop}}";

impl Recipe {
    pub fn parse(yaml: &str) -> Result<Self, Error> {
        let mut recipe: Recipe =
            serde_yaml_ng::from_str(yaml).map_err(|e| invalid(e.to_string()))?;
        recipe.source = yaml.to_string();
        for op in [Op::Test, Op::Backup, Op::Restore] {
            if !recipe.ops.contains_key(&op) {
                return Err(invalid(
                    format!("the recipe has no `{op:?}` command").to_lowercase(),
                ));
            }
        }
        if let Some(pattern) = &recipe.failure_pattern {
            regex::Regex::new(pattern).map_err(|e| invalid(e.to_string()))?;
        }
        // Render everything once with stand-in values, so a typo fails at save time.
        let probe = Ctx {
            fields: recipe
                .fields
                .iter()
                .map(|f| (f.key.clone(), "x".to_string()))
                .collect(),
            unit: Some("x".into()),
            dir: "/x".into(),
            tmp: "/x".into(),
            drop: true,
        };
        for (op, step) in &recipe.ops {
            if step
                .stdout
                .as_deref()
                .is_some_and(|path| path != "{{artifact}}")
            {
                return Err(invalid("stdout can only be `{{artifact}}`"));
            }
            recipe.render(*op, &probe)?;
        }
        recipe.artifact_for("x", &probe.fields)?;
        Ok(recipe)
    }

    pub fn has(&self, op: Op) -> bool {
        self.ops.contains_key(&op)
    }

    pub fn source(&self) -> &str {
        &self.source
    }

    pub fn hash(&self) -> String {
        use sha2::Digest;
        sha2::Sha256::digest(self.source.as_bytes())
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect()
    }

    /// Every argv template, for showing a person what a recipe will run.
    #[cfg(test)]
    pub fn commands(&self) -> Vec<(Op, Vec<String>)> {
        self.ops
            .iter()
            .map(|(op, s)| (*op, s.run.clone()))
            .collect()
    }

    /// Everything a recipe does when it runs, for the approval dialog.
    pub fn describe(&self) -> String {
        let mut out = Vec::new();
        for (op, step) in &self.ops {
            let mut lines = vec![format!("{op:?}: {}", step.run.join(" "))];
            for (key, value) in &step.env {
                lines.push(format!("  env {key}={value}"));
            }
            for (name, content) in &step.files {
                lines.push(format!("  file {name}: {content}"));
            }
            if let Some(path) = &step.stdin {
                lines.push(format!("  input from {path}"));
            }
            if let Some(path) = &step.stdout {
                lines.push(format!("  output to {path}"));
            }
            out.push(lines.join("\n"));
        }
        if !self.drop.is_empty() {
            out.push(format!("With \"drop first\": {}", self.drop.join(" ")));
        }
        out.join("\n\n")
    }

    /// Where a unit's data lives, relative to the snapshot directory.
    pub fn artifact_for(
        &self,
        unit: &str,
        fields: &BTreeMap<String, String>,
    ) -> Result<PathBuf, Error> {
        let path = PathBuf::from(fill(&self.artifact, |name| match name {
            "unit" => Some(unit.to_string()),
            key => fields.get(key).cloned(),
        })?);
        if !path
            .components()
            .all(|c| matches!(c, std::path::Component::Normal(_)))
        {
            return Err(invalid("artifact must stay inside the snapshot"));
        }
        Ok(path)
    }

    pub fn render(&self, op: Op, ctx: &Ctx) -> Result<Invocation, Error> {
        let step = self
            .ops
            .get(&op)
            .ok_or_else(|| invalid(format!("the recipe has no {op:?} command")))?;
        let get = |name: &str| match name {
            "unit" => ctx.unit.clone(),
            "dir" => Some(ctx.dir.display().to_string()),
            "artifact" => {
                let relative = self.artifact_for(ctx.unit.as_deref()?, &ctx.fields).ok()?;
                Some(ctx.dir.join(relative).display().to_string())
            }
            "tmp" => Some(ctx.tmp.display().to_string()),
            key => ctx.fields.get(key).cloned(),
        };
        let mut argv = Vec::new();
        for template in &step.run {
            if template == DROP {
                if ctx.drop {
                    argv.extend(self.drop.iter().cloned());
                }
                continue;
            }
            let arg = fill(template, get)?;
            if template.starts_with("{{") && arg.starts_with('-') {
                return Err(invalid(format!(
                    "a value may not start with `-` here: {template}"
                )));
            }
            argv.push(arg);
        }
        if argv.is_empty() {
            return Err(invalid(format!("the {op:?} command is empty")));
        }
        let env = step
            .env
            .iter()
            .map(|(k, v)| Ok((k.clone(), fill(v, get)?)))
            .collect::<Result<_, Error>>()?;
        let files = step
            .files
            .iter()
            .map(|(name, content)| {
                let mut parts = std::path::Path::new(name).components();
                if !matches!(
                    (parts.next(), parts.next()),
                    (Some(std::path::Component::Normal(_)), None)
                ) {
                    return Err(invalid(format!("not a plain file name: {name}")));
                }
                Ok((ctx.tmp.join(name), fill(content, get)?))
            })
            .collect::<Result<_, Error>>()?;
        let path = |t: &Option<String>| -> Result<Option<PathBuf>, Error> {
            t.as_ref()
                .map(|t| fill(t, get).map(PathBuf::from))
                .transpose()
        };
        Ok(Invocation {
            argv,
            env,
            files,
            stdin: path(&step.stdin)?,
            stdout: path(&step.stdout)?,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const YAML: &str = r#"
name: Fake
fields:
  - { key: host, label: Host }
  - { key: password, label: Password, secret: true }
artifact: "{{unit}}.dump"
drop: [--clean, --if-exists]
ops:
  test: { run: ["true"] }
  backup:
    run: [dump, "{{host}}", "--out={{dir}}/{{unit}}.dump"]
    env: { PW: "{{password}}" }
  restore:
    run: [load, "{{drop}}", "{{unit}}"]
    files: { cfg: "pw: {{password|json}}" }
"#;

    fn ctx(drop: bool) -> Ctx {
        Ctx {
            fields: [("host", "my server"), ("password", "a\"b")]
                .map(|(k, v)| (k.to_string(), v.to_string()))
                .into(),
            unit: Some("users".into()),
            dir: "/snap dir".into(),
            tmp: "/tmp/x".into(),
            drop,
        }
    }

    #[test]
    fn substitutes_a_value_with_spaces_as_one_argument() {
        let call = Recipe::parse(YAML)
            .unwrap()
            .render(Op::Backup, &ctx(false))
            .unwrap();
        assert_eq!(
            call.argv,
            ["dump", "my server", "--out=/snap dir/users.dump"]
        );
        assert_eq!(call.env["PW"], "a\"b");
    }

    #[test]
    fn drop_token_expands_only_when_requested() {
        let r = Recipe::parse(YAML).unwrap();
        assert_eq!(
            r.render(Op::Restore, &ctx(false)).unwrap().argv,
            ["load", "users"]
        );
        assert_eq!(
            r.render(Op::Restore, &ctx(true)).unwrap().argv,
            ["load", "--clean", "--if-exists", "users"]
        );
    }

    #[test]
    fn files_land_in_tmp_and_json_filter_escapes() {
        let call = Recipe::parse(YAML)
            .unwrap()
            .render(Op::Restore, &ctx(false))
            .unwrap();
        assert_eq!(
            call.files,
            [(PathBuf::from("/tmp/x/cfg"), "pw: \"a\\\"b\"".to_string())]
        );
    }

    #[test]
    fn unknown_placeholder_is_an_error() {
        let bad = YAML.replace("{{host}}", "{{hots}}");
        assert!(Recipe::parse(&bad).is_err());
    }

    #[test]
    fn missing_required_op_is_an_error() {
        let bad = YAML.replace("  test: { run: [\"true\"] }\n", "");
        assert!(Recipe::parse(&bad).is_err());
    }

    #[test]
    fn a_value_cannot_turn_into_a_flag() {
        let mut c = ctx(false);
        c.fields.insert("host".into(), "--eval=evil".into());
        assert!(Recipe::parse(YAML).unwrap().render(Op::Backup, &c).is_err());
    }

    #[test]
    fn stdout_cannot_leave_the_snapshot() {
        for bad in ["/Users/me/.zshrc", "{{dir}}/../escaped", "{{host}}"] {
            let yaml = YAML.replace(
                "    env: { PW: \"{{password}}\" }",
                &format!("    stdout: \"{bad}\""),
            );
            assert!(Recipe::parse(&yaml).is_err(), "{bad}");
        }
        let fine = YAML.replace(
            "    env: { PW: \"{{password}}\" }",
            "    stdout: \"{{artifact}}\"",
        );
        Recipe::parse(&fine).unwrap();
    }

    #[test]
    fn mysql_restores_without_client_commands() {
        let recipe = Recipe::parse(include_str!("recipes/mysql.yaml")).unwrap();
        let restore = recipe
            .commands()
            .into_iter()
            .find(|(op, _)| *op == Op::Restore)
            .unwrap()
            .1;
        assert!(restore.contains(&"--binary-mode".to_string()));
    }

    #[test]
    fn a_file_name_cannot_leave_tmp() {
        let bad = YAML.replace("cfg:", "../cfg:");
        assert!(Recipe::parse(&bad).is_err());
    }

    #[test]
    fn unit_names_that_escape_are_invalid() {
        for bad in ["../x", "a/b", "-rf", "", "..", ".", "a\0b"] {
            assert!(!valid_unit(bad), "{bad}");
        }
        for ok in ["users", "AB12_CD34", "my app"] {
            assert!(valid_unit(ok), "{ok}");
        }
    }

    #[test]
    fn bundled_recipes_parse() {
        Recipe::parse(include_str!("recipes/mongodb.yaml")).unwrap();
    }
}
