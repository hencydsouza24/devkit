use super::Error;
#[cfg(test)]
use std::collections::HashMap;
use std::io::Write;
use std::process::{Command, Stdio};
#[cfg(test)]
use std::sync::Mutex;

pub trait Vault: Send + Sync {
    fn get(&self, key: &str) -> Result<String, Error>;
    fn set(&self, key: &str, value: &str) -> Result<(), Error>;
    fn delete(&self, key: &str) -> Result<(), Error>;
}

#[cfg(test)]
#[derive(Default)]
pub struct MemoryVault(Mutex<HashMap<String, String>>);

#[cfg(test)]
impl Vault for MemoryVault {
    // Deleting is how tests simulate a Keychain item that has gone missing.
    fn get(&self, key: &str) -> Result<String, Error> {
        let map = self.0.lock().unwrap();
        map.get(key)
            .cloned()
            .ok_or_else(|| Error::Failed(format!("no secret {key}")))
    }
    fn set(&self, key: &str, value: &str) -> Result<(), Error> {
        self.0.lock().unwrap().insert(key.into(), value.into());
        Ok(())
    }
    fn delete(&self, key: &str) -> Result<(), Error> {
        self.0.lock().unwrap().remove(key);
        Ok(())
    }
}

/// Goes through /usr/bin/security rather than the Security framework: devkit is ad-hoc signed, so
/// its own identity changes with every update and macOS would prompt again each time.
pub struct Keychain {
    service: String,
}

impl Keychain {
    pub fn new(service: &str) -> Self {
        Self {
            service: service.into(),
        }
    }
}

impl Vault for Keychain {
    fn get(&self, key: &str) -> Result<String, Error> {
        let out = Command::new("/usr/bin/security")
            .args([
                "find-generic-password",
                "-s",
                &self.service,
                "-a",
                key,
                "-w",
            ])
            .output()?;
        if !out.status.success() {
            return Err(Error::Failed(format!("no saved secret for {key}")));
        }
        decode(String::from_utf8_lossy(&out.stdout).trim())
            .ok_or_else(|| Error::Failed(format!("the saved secret for {key} is unreadable")))
    }

    fn set(&self, key: &str, value: &str) -> Result<(), Error> {
        if key.contains(['"', '\\', '\n']) {
            return Err(Error::Invalid(format!("invalid secret name: {key}")));
        }
        // On stdin so the value is never in argv, and hex so it needs no quoting.
        let mut child = Command::new("/usr/bin/security")
            .arg("-i")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()?;
        if let Some(mut stdin) = child.stdin.take() {
            writeln!(
                stdin,
                "add-generic-password -U -s \"{}\" -a \"{key}\" -w {}",
                self.service,
                encode(value)
            )?;
        }
        child.wait()?;
        // `security -i` exits 0 even when a command in it failed.
        if self.get(key).ok().as_deref() != Some(value) {
            return Err(Error::Failed(
                "the secret could not be saved to the Keychain".into(),
            ));
        }
        Ok(())
    }

    fn delete(&self, key: &str) -> Result<(), Error> {
        Command::new("/usr/bin/security")
            .args(["delete-generic-password", "-s", &self.service, "-a", key])
            .output()?;
        Ok(())
    }
}

fn encode(value: &str) -> String {
    value.bytes().map(|b| format!("{b:02x}")).collect()
}

fn decode(hex: &str) -> Option<String> {
    let bytes = (0..hex.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(hex.get(i..i + 2)?, 16).ok())
        .collect::<Option<Vec<u8>>>()?;
    String::from_utf8(bytes).ok()
}

fn percent_decode(text: &str) -> String {
    let bytes = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        let escaped = (bytes[i] == b'%')
            .then(|| text.get(i + 1..i + 3))
            .flatten()
            .and_then(|h| u8::from_str_radix(h, 16).ok());
        match escaped {
            Some(b) => {
                out.push(b);
                i += 3;
            }
            None => {
                out.push(bytes[i]);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Masks every secret in `text`, plus the password on its own when a secret is a URI.
pub fn redact(text: &str, secrets: &[String]) -> String {
    let mut needles = Vec::new();
    for secret in secrets {
        needles.push(secret.clone());
        if let Some((_, rest)) = secret.split_once("://") {
            let authority = rest.split(['/', '?']).next().unwrap_or(rest);
            if let Some((userinfo, _)) = authority.rsplit_once('@')
                && let Some((_, password)) = userinfo.split_once(':')
            {
                needles.push(password.to_string());
                needles.push(percent_decode(password));
            }
        }
    }
    // Longest first, so a whole URI goes before the password inside it.
    needles.sort_by_key(|n| std::cmp::Reverse(n.len()));
    needles
        .iter()
        .filter(|n| n.len() >= 3)
        .fold(text.to_string(), |out, n| out.replace(n.as_str(), "***"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redacts_password_taken_out_of_a_uri() {
        let secrets = vec!["mongodb://admin:p%40ss-word@db.example:27017/?x=1".to_string()];
        assert_eq!(
            redact("auth failed for p%40ss-word", &secrets),
            "auth failed for ***"
        );
        assert_eq!(
            redact("auth failed for p@ss-word!", &secrets),
            "auth failed for ***!"
        );
        assert_eq!(
            redact(
                "dial mongodb://admin:p%40ss-word@db.example:27017/?x=1 refused",
                &secrets
            ),
            "dial *** refused"
        );
    }

    #[test]
    fn leaves_text_alone_without_secrets() {
        assert_eq!(redact("12 documents", &[String::new()]), "12 documents");
    }

    /// Touches the real login Keychain, under a test-only service name.
    #[test]
    #[ignore]
    fn live_keychain_round_trip() {
        let vault = Keychain::new("com.devkit.databases.test");
        let value = "p\"ass \\ word\nsecond line";
        vault.set("k", value).unwrap();
        assert_eq!(vault.get("k").unwrap(), value);
        vault.set("k", "replaced").unwrap();
        assert_eq!(vault.get("k").unwrap(), "replaced");
        vault.delete("k").unwrap();
        assert!(vault.get("k").is_err());
    }
}
