# Free code-quality tools

This setup targets the public `ArgelioVigoa/Data-Analyzer` repository and the
`architecture/modular-refactor` branch. It does not change `main`.

## 1. Superpowers (Claude Code)

Superpowers is an MIT-licensed, open-source workflow/skills plugin for coding
agents. Install it in Claude Code, not in the Data Analyzer web application:

```text
/plugin install superpowers@claude-plugins-official
```

Run that command in a Claude Code session, then restart/reopen the session if
the plugin does not appear. Superpowers itself is free; it does not make the
Claude model or Claude Code subscription/API usage free.

Project: https://github.com/obra/superpowers

## 2. SonarQube Community Build (local)

The repository includes a Docker Compose definition and scanner configuration.
You need Docker Desktop (or Docker Engine + Compose) and the SonarScanner CLI.

From the repository root:

```powershell
docker compose -f tools/sonarqube/compose.yaml up -d
```

Open http://localhost:9000. On first login, use the initial credentials
`admin` / `admin` and immediately set a new password. Create a local project
named `data-analyzer` and generate an analysis token.

Set the token only in your current terminal session; never commit it or paste
it into source files:

```powershell
$env:SONAR_TOKEN = "YOUR_LOCAL_TOKEN"
sonar-scanner
```

The root `sonar-project.properties` file defines the source and test paths.
If the scanner is not installed, install the official SonarScanner CLI first:
https://docs.sonarsource.com/sonarqube-community-build/analyzing-source-code/scanners/sonarscanner/

To stop the local server without deleting its data:

```powershell
docker compose -f tools/sonarqube/compose.yaml down
```

To start it again, run the `up -d` command. Do not use `down -v` unless you
intentionally want to delete the stored SonarQube data.

Community Build is free and self-managed under LGPL-3.0. It has no per-scan
subscription quota, but it uses your computer's CPU, RAM, disk and electricity.
It is not a hosted cloud service. Use it locally; do not expose port 9000 to
the public internet without securing the deployment.

## 3. GitHub Actions (already configured)

The repository already has `.github/workflows/ci.yml`, which runs frontend
checks and backend tests on pushes to `main` and `architecture/**`, and on
pull requests targeting `main`. No extra installation is needed.

GitHub currently lists Actions minutes as free for public repositories. This
does not mean unlimited compute capacity: platform limits, concurrency,
abuse-prevention and runner availability still apply.

## Scope and safety

- Keep all development and quality-tool changes on
  `architecture/modular-refactor`.
- Do not commit SonarQube tokens, passwords, database URLs or other secrets.
- SonarQube analysis is an additional quality signal; it does not replace
  tests, code review, dependency updates or security review.
