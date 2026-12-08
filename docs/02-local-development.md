# 02 — Local Development Environment

> **Phase 1** installs and verifies the tools (§1–13). **Phase 2** adds §14, running the
> database and the API. **Phase 3** adds §15, the web dashboard. Phase 4 adds the mobile app.

## Environment labels used in every guide

| Label | What it is | Prompt looks like |
|---|---|---|
| **[Windows PowerShell]** | PowerShell on your Windows 11 machine, opened in `C:\SecureGate` | `PS C:\SecureGate>` |
| **[Windows PowerShell (Admin)]** | Same, but started with *Run as administrator* | `PS C:\WINDOWS\system32>` |
| **[WSL Ubuntu]** | The Ubuntu 24.04 shell inside WSL 2 (`wsl` from PowerShell, or the Ubuntu app) | `you@PC:~$` |
| **[VPS]** | The remote Ubuntu server over SSH (Phase 8) | `deploy@securegate-vps:~$` |
| **[Container]** | A shell inside a Docker container | `root@3f2a…:/#` or `/app $` |

They are **not interchangeable**. `localhost` means a different machine in each one, file
paths differ (`C:\SecureGate` is `/mnt/c/SecureGate` inside WSL), and installed tools differ.

## Where things run during development

```text
Windows 11
├── Node 24 + pnpm  → runs API (:4000), Next.js (:3000), Expo/Metro (:8081)   ← you edit code here
├── Docker Desktop  → runs a hidden Linux VM (WSL 2) that runs containers
│                     └── postgres:18 container, port 5432 published to 127.0.0.1 only
├── WSL 2 Ubuntu    → Linux practice: bash, ssh, scripts, PM2 exercise
└── Phone (Expo Go) → same Wi-Fi, connects to Metro and to http://<PC-LAN-IP>:4000
```

The code stays on the Windows filesystem (`C:\SecureGate`). Node, pnpm, Expo and VS Code run
natively on Windows, which is the smoothest path for Expo + phone. WSL is your Linux learning
environment and the engine under Docker Desktop.

---

## 1. What these tools are

| Tool | Version | One-line description |
|---|---|---|
| Node.js | 24 LTS | JavaScript runtime that runs the API, the Next.js dev server, and Expo's CLI and Metro bundler |
| pnpm | 10.34.5 | Package manager with workspace support, which installs dependencies for all four packages from one lockfile |
| Git | 2.47+ | Version control |
| WSL 2 + Ubuntu 24.04 | — | A real Linux kernel in a lightweight VM, integrated with Windows |
| Docker Desktop | current | Docker Engine + CLI + Compose, running inside a WSL 2 VM |
| Expo Go | supports SDK 58 | A phone app that loads your JavaScript bundle from Metro over Wi-Fi |
| VS Code + extensions | — | Editor with ESLint, Prettier, Prisma, Tailwind and Expo support |
| `curl.exe` | built into Windows | Command-line HTTP client for testing the API |

## 2. Why we are using them

- **Node 24**, because Expo SDK 58, Vitest 5 and Prisma 7 all require a newer Node than
  your current v20.17.0. Node 20 is also past end-of-life. Using the same major version
  locally, in Docker and on the VPS removes a whole class of "works on my machine" bugs.
- **pnpm workspaces** for one `pnpm install` for the whole monorepo, strict dependency
  isolation, and catalogs that keep React identical in web and mobile.
- **WSL 2** because the production server is Ubuntu. You'll practise bash, SSH, permissions
  and PM2 on the same OS before touching a real server. Docker Desktop also needs it.
- **Docker Desktop** to run PostgreSQL now (Phase 2) and the full stack later (Phase 7),
  without installing Postgres on Windows.
- **Expo Go** to run the mobile app on a real phone without Android Studio or Xcode.

## 3. How it fits into SecureGate

| Phase | Tools used |
|---|---|
| 2 | Node + pnpm (API), Docker (Postgres via `docker-compose.dev.yml`), `curl.exe` |
| 3 | Node + pnpm (Next.js) |
| 4 | Node + pnpm + Expo CLI, Expo Go on the phone |
| 7 | Docker Desktop (build images, Compose) |
| 8–9 | WSL (SSH keys, scripts), then the VPS |

## 4. Prerequisites

- Windows 11 (you have Windows 11 Home, which is fine for WSL 2 and Docker Desktop).
- **Hardware virtualisation enabled.** Check: Task Manager → Performance → CPU →
  "Virtualization: Enabled". If it says Disabled, enable Intel VT-x / AMD-V (SVM) in your
  BIOS/UEFI settings.
- Roughly 15 GB of free disk space (WSL distro + Docker images).
- Administrator rights on the PC.
- A smartphone (Android or iOS) on the same Wi-Fi as the PC. **Not** a guest network,
  because those usually block device-to-device traffic.

## 5–9. Step-by-step installation, with commands, expected output and verification

### Step 1: Upgrade Node.js to 24 LTS

**Why not just `winget install OpenJS.NodeJS.LTS`?** Node 26 became the "Active LTS" line in
October 2026, so the generic LTS package may give you 26. We want 24 specifically.

1. Open <https://nodejs.org/en/download>, choose **v24 (LTS)**, **Windows Installer (.msi)**,
   **x64**. At the time of writing that is v24.23.0.
2. Run the installer. It upgrades the existing v20 installation in
   `C:\Program Files\nodejs`. Leave "Automatically install the necessary tools" **unchecked**:
   argon2 ships prebuilt binaries, so no compiler is needed.
3. **Close every terminal and VS Code window**, then reopen them. Running shells keep the old
   `PATH`.

**[Windows PowerShell]**
```powershell
node --version
npm --version
pnpm --version
```
**Expected:**
```
v24.23.0      # any v24.x.x ≥ 24.3 is fine
11.x.x        # npm major bundled with Node 24
10.34.5
```
If `pnpm` is missing after the upgrade, reinstall it:
`npm install -g pnpm@10.34.5`.

### Step 2: Configure Git

**[Windows PowerShell]**
```powershell
git config --global user.name "Your Name"
git config --global user.email "you@example.com"
git config --global init.defaultBranch main
git config --global core.autocrlf false   # .gitattributes controls line endings instead
git config --global --list
```
**Expected:** the last command prints the values you just set.

Then initialise the repository and make the first commit (this is your Phase 1 commit):

**[Windows PowerShell]** in `C:\SecureGate`
```powershell
git init
git add .
git status          # check: no .env file listed, only the files from Phase 1
git commit -m "chore: phase 1 – requirements, architecture and workspace setup"
git log --oneline
```
**Expected:** `Initialized empty Git repository in C:/SecureGate/.git/`, then one commit in
the log.

### Step 3: Install WSL 2 with Ubuntu 24.04

**[Windows PowerShell (Admin)]**
```powershell
wsl --install -d Ubuntu-24.04
```
**Expected:** downloads the WSL components and the Ubuntu image, then asks you to **reboot**.
After the reboot, an Ubuntu window opens and asks for a **new Linux username and password**.
These are separate from your Windows account. Remember the password, because `sudo` will ask
for it.

**[Windows PowerShell]** to verify
```powershell
wsl --status
wsl -l -v
```
**Expected:**
```
  NAME            STATE           VERSION
* Ubuntu-24.04    Running         2
```
`VERSION 2` is what matters.

**[WSL Ubuntu]** first-time housekeeping
```bash
sudo apt update && sudo apt upgrade -y
lsb_release -a          # Expect: Ubuntu 24.04.x LTS
uname -r                # Expect: a kernel string ending in -microsoft-standard-WSL2
ls /mnt/c/SecureGate    # Your Windows project folder, seen from Linux
```

### Step 4: Install Docker Desktop

**Licence note:** Docker Desktop is free for personal use, education, non-commercial open
source, and small businesses (fewer than 250 employees *and* under USD 10M annual revenue).
A personal learning project qualifies. Larger organisations need a paid subscription.

1. Download Docker Desktop for Windows from <https://www.docker.com/products/docker-desktop/>,
   or run **[Windows PowerShell (Admin)]** `winget install -e --id Docker.DockerDesktop`.
2. During setup, keep **"Use WSL 2 instead of Hyper-V"** checked.
3. Start Docker Desktop and wait until the whale icon says *Engine running*.
4. Settings → Resources → **WSL integration** → enable **Ubuntu-24.04**. This lets you use
   the `docker` CLI from WSL as well.

**[Windows PowerShell]**
```powershell
docker version
docker compose version
docker run --rm hello-world
```
**Expected:** `docker version` shows both a **Client** and a **Server** section. If only Client
appears, the engine isn't running. Compose prints `Docker Compose version v2.x` or newer.
`hello-world` prints `Hello from Docker!` and a short explanation of the steps it just took.

**[WSL Ubuntu]**
```bash
docker run --rm hello-world
```
**Expected:** the same output. Both CLIs talk to the same engine.

### Step 5: Install Expo Go on your phone

- Android: Google Play → "Expo Go". iOS: App Store → "Expo Go".
- Update it if it is already installed. Store builds of Expo Go support only the **latest**
  SDK, and we use SDK 58.
- **Verify** at the start of Phase 4: Expo Go's settings/profile screen lists the supported
  SDK version.

### Step 6: VS Code extensions

Open the repository with **[Windows PowerShell]** `code C:\SecureGate`. Install these from the
Extensions view (Ctrl+Shift+X):

| Extension | Purpose |
|---|---|
| ESLint (`dbaeumer.vscode-eslint`) | Lint errors inline |
| Prettier (`esbenp.prettier-vscode`) | Formatting |
| Prisma (`Prisma.prisma`) | Schema syntax, formatting, go-to-definition |
| Tailwind CSS IntelliSense (`bradlc.vscode-tailwindcss`) | Class autocomplete |
| EditorConfig (`EditorConfig.EditorConfig`) | Respects `.editorconfig` (LF, 2 spaces) |
| Expo Tools (`expo.vscode-expo-tools`) | `app.json` IntelliSense, debugging |
| WSL (`ms-vscode-remote.remote-wsl`) | Open folders inside WSL |
| Remote - SSH (`ms-vscode-remote.remote-ssh`) | Edit files on the VPS (Phase 8) |
| Docker / Container Tools (search "Docker") | Browse containers, images, logs |

### Step 7: API testing tool

**`curl.exe` is already on Windows 11.** Important: in Windows PowerShell 5.1, `curl` is an
**alias for `Invoke-WebRequest`**, which takes different arguments. Always type `curl.exe`.

**[Windows PowerShell]**
```powershell
curl.exe --version
curl.exe -sI https://nodejs.org/en
```
**Expected:** a version banner, then response headers starting with `HTTP/1.1 200 OK` or
`HTTP/2 200`. `-I` asks for headers only; `-s` hides the progress bar.

Optional GUI: [Bruno](https://www.usebruno.com/) is free and open source, and it stores
request collections as plain files that can live in the repo. Postman and Insomnia also work.
The guides always show the `curl.exe` form.

### Step 8: SSH client check (used in Phase 8)

**[Windows PowerShell]**
```powershell
ssh -V
```
**[WSL Ubuntu]**
```bash
ssh -V
```
**Expected:** `OpenSSH_for_Windows_9.x…` and `OpenSSH_9.x…`. These are two separate clients
with two separate `~/.ssh` folders. Phase 8 explains which one to use.

## 10. Common errors and troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `node --version` still says v20 | The terminal was opened before the install, or VS Code's integrated terminal kept the old PATH | Close **all** terminals **and VS Code**, then reopen. Check `(Get-Command node).Source`. |
| `pnpm : File ...pnpm.ps1 cannot be loaded because running scripts is disabled` | PowerShell execution policy | `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` |
| `wsl --install` says "virtualization not enabled" / error `0x80370102` | VT-x/SVM is off in the BIOS | Enable virtualisation in the BIOS/UEFI. Also confirm the Windows feature "Virtual Machine Platform" is on. |
| `wsl -l -v` shows `VERSION 1` | An old WSL default | `wsl --set-version Ubuntu-24.04 2` |
| Docker: `error during connect ... pipe/dockerDesktopLinuxEngine` | Docker Desktop isn't running | Start Docker Desktop and wait for *Engine running* |
| `docker` not found inside WSL | WSL integration is off | Docker Desktop → Settings → Resources → WSL integration |
| `curl` gives a strange PowerShell error about `-H` or `-d` | You used the `Invoke-WebRequest` alias | Type `curl.exe` |
| Expo Go: "Project is incompatible with this version of Expo Go" | Expo Go and the SDK don't match | Update Expo Go from the store |

## 11. What happens internally

- **Node MSI install.** The installer replaces the files in `C:\Program Files\nodejs` and
  updates the system `PATH`. Globally installed npm packages (like pnpm) live separately in
  `%AppData%\npm`, so they survive the upgrade. They run on whichever `node.exe` is first on
  `PATH`.
- **`wsl --install`.** Enables the *Virtual Machine Platform* feature, installs the WSL
  kernel, and downloads an Ubuntu root filesystem into a virtual disk (`ext4.vhdx`). WSL 2 runs
  every distro inside one lightweight Hyper-V utility VM with a real Linux kernel. Windows and
  Linux share files over the 9P protocol, which is why `/mnt/c/...` access from Linux is slower
  than Linux-native paths.
- **Docker Desktop.** Creates its own internal WSL distro and runs `dockerd` (the Docker
  Engine) there. The `docker` CLI on Windows is only a client: `docker run` sends an API
  request over a named pipe to that engine. The engine pulls the image layers, creates a
  container (namespaces + cgroups inside the Linux VM), and streams the output back.
  **Containers are Linux processes.** Windows never runs them directly.
- **`docker run hello-world`.** Look up the image locally, pull `hello-world:latest` from
  Docker Hub if it's missing, create a container, run its single binary, print, and exit.
  `--rm` deletes the stopped container afterwards.
- **Expo Go.** On the phone, Expo Go is a prebuilt native app that contains the React Native
  runtime and a fixed set of native modules. Your code is only JavaScript. Metro (on your PC)
  bundles it and serves it over HTTP, and Expo Go downloads and executes that bundle. That is
  why the phone needs network access to your PC.

## 12. Hands-on exercise

1. **[WSL Ubuntu]** Run `cat /etc/os-release`. **[Windows PowerShell]** Run
   `docker run --rm ubuntu:24.04 cat /etc/os-release`. Compare them: both say Ubuntu 24.04.
   Now run `docker run --rm ubuntu:24.04 ps aux` and `ps aux` in WSL. Why does the container
   show almost no processes?
2. **[Windows PowerShell]** Run `docker run --rm node:24-trixie-slim node --version`. You just
   ran Node 24 without it being installed on Windows. Where did it come from?
3. **[Windows PowerShell]** Run `docker images`, then `docker ps -a`. Explain why the
   `hello-world` *image* is listed but no `hello-world` *container* is.
4. **[WSL Ubuntu]** Run `echo "hello" > /mnt/c/SecureGate/wsl-test.txt`. Open the file in VS
   Code on Windows, then delete it. You now know how the two filesystems map onto each other.

## 13. Questions you should be able to answer

1. Why did we pick Node **24** specifically, and what would break on Node 20.17?
2. What does `localhost` refer to in Windows PowerShell, in WSL, inside a container, and on
   your phone?
3. Is Docker Desktop running containers on Windows? Where does `dockerd` actually run?
4. What's the difference between `curl` and `curl.exe` in Windows PowerShell?
5. Why does the repository force LF line endings, and what error would CRLF cause in a shell
   script?
6. What is the difference between a Docker **image** and a **container**, based on exercise 3?
7. Why does Expo Go need to be on the same Wi-Fi network as your PC?

---

## 14. Running the database and the API (Phase 2)

Your daily routine, once the setup in [03 §3](03-database-and-migrations.md#3-daily-commands)
has been done one time:

**[Windows PowerShell]** in `C:\SecureGate`
```powershell
# Make sure Docker Desktop is running (whale icon: "Engine running"), then:
pnpm db:up                 # PostgreSQL 18 in Docker on 127.0.0.1:5433
pnpm dev:api               # API on http://localhost:4000/api/v1, restarts on every save
```

| URL | What |
|---|---|
| <http://localhost:4000/api/v1/health/ready> | `{"data":{"status":"ok","database":"up"}}` |
| <http://localhost:4000/api/docs> | Swagger UI: every endpoint, with a "Try it out" button |
| <http://localhost:4000/api/v1/openapi.json> | The OpenAPI document (machine-readable) |

Other commands you'll use:

| What | Command |
|---|---|
| Run all checks | `pnpm lint`, `pnpm typecheck`, `pnpm test` |
| API tests only | `pnpm --filter @securegate/api test` (needs the database running) |
| Stop the database (keeps data) | `pnpm db:down` |

**One `.env` file** in the repo root configures both Docker Compose and the API. It is
explained in [03 §2](03-database-and-migrations.md#2-the-env-file-one-file-for-everything).
Never commit it.

**Port note:** this PC also runs a native PostgreSQL 17 Windows service on 5432. SecureGate's
Docker database deliberately uses **5433**, so the two never collide.

Deeper guides: [03 — Database & migrations](03-database-and-migrations.md) and
[04 — REST API & authentication](04-rest-api-and-authentication.md).

---

## 15. Running the web dashboard (Phase 3)

**Start here: what happens when Sarah opens the dashboard.** She types
`http://localhost:3000/my-visits`. The Next.js server first runs
[`src/proxy.ts`](../apps/web/src/proxy.ts). Her browser has no `sg_session` cookie yet, so
she is sent to `/login`. She logs in, the API sets two cookies, and the app shows **My
visits**, a list it loads from the API **through the same address**:
`http://localhost:3000/api/v1/visits` is forwarded to `http://localhost:4000/api/v1/visits`.

### Run it

You need **two terminals**: the API and the website are separate programs.

**[Windows PowerShell]** terminal 1 (database must be up: `pnpm db:up`)
```powershell
pnpm dev:api
```
**[Windows PowerShell]** terminal 2
```powershell
pnpm dev:web
```
**What you'll see:** `▲ Next.js 16.5.1 (Turbopack)` and `Local: http://localhost:3000`.
Open <http://localhost:3000>. You'll land on the login page.

Log in with any seeded account (password `SecureGate-dev-2026`, see
[03 §5](03-database-and-migrations.md#5-seed-data)):

| Log in as | You land on | You can |
|---|---|---|
| `admin@securegate.test` | Dashboard | Everything: users, properties/units/checkpoints, all visits and visitors |
| `daniel.tan@securegate.test` (guard) | Dashboard | Read visits, visitors and properties of **HBT only**. No Users page. |
| `sarah.lim@securegate.test` (resident) | My visits | See and cancel her own guests, and invite new ones |

Production-style run: `pnpm --filter @securegate/web build`, then
`pnpm --filter @securegate/web start`. The build prints every route. `○` = a static shell,
`◐` = partially prerendered (the URL-dependent part streams in).

### How the code is organised

```text
apps/web/src/
├── proxy.ts                    runs on the server before every page: no sg_session cookie → /login
├── app/
│   ├── layout.tsx              <html>, fonts, <Providers> (TanStack Query + auth + toasts)
│   ├── (auth)/login/           the login page        ← "(auth)" is a ROUTE GROUP: it groups files
│   └── (app)/                  everything after login   without adding to the URL
│       ├── layout.tsx          sidebar shell; ALWAYS renders the page ({children})
│       ├── dashboard/  visits/  visitors/[id]/  properties/[id]/  users/
│       └── my-visits/  my-visits/new/                (residents)
├── components/
│   ├── ui/                     shadcn/ui components (copied into the repo, edit freely)
│   ├── auth/AuthProvider.tsx   who is logged in; login(), logout(), silent session restore
│   └── common/ layout/ visits/ users/ properties/   app-specific building blocks
└── lib/
    ├── api/client.ts           THE only place that calls fetch(): tokens, refresh, errors
    ├── api/queries.ts          one TanStack Query hook per endpoint (useVisits, useCreateUser…)
    ├── nav.ts                  sidebar items per role
    └── format.ts               dates, labels
```

- **All signed-in pages are client components** (`"use client"`) that fetch through
  TanStack Query. If you know Next.js mostly from server components, this is deliberate: the
  access token lives only in browser memory, so the Next.js *server* never has it and cannot
  call the API on the user's behalf. Server rendering gives a fast shell; the data loads in
  the browser.
- **TanStack Query** = `useEffect` + `fetch` + `useState`, done properly. It handles caching,
  loading and error states, retries, and refetching after a change. `useVisits({ status:
  'EXPECTED' })` returns `{ data, isPending, isError, refetch }`. After a successful
  "Cancel visit", the hook *invalidates* every `['visits', …]` query, and they refetch on
  their own.
- **Forms** use react-hook-form with the **same Zod schemas the API uses**, imported from
  `@securegate/shared`. A rule like "phone must look like a phone" is written once.
- **Next.js 16 specifics you'll notice:** `proxy.ts` replaces `middleware.ts`. Turbopack is
  the default bundler. `next lint` is gone (we run `eslint .`). With **Cache Components** on,
  hooks that read the URL (`usePathname`, `useParams`, `useSearchParams`) must sit inside
  `<Suspense>`. The build fails with a clear message if they don't (we hit this once; see
  `(app)/layout.tsx`). And a **layout must always render `{children}`**: put "loading" and
  "not allowed" states *inside* the page (our `RoleGate` does this), never instead of it.
  Otherwise `next dev` prints *"Could not validate that a segment in your UI has instant
  navigation"* for every page. We hit this one too: the production build does **not** catch
  it, only dev mode does.

### Common errors

| Symptom | Cause | Fix |
|---|---|---|
| Every page bounces to `/login` | API not running, so the session can't be restored | Start `pnpm dev:api` |
| Login says *"The SecureGate API is not responding"*; the web terminal shows `Failed to proxy http://localhost:4000/... ECONNREFUSED` | The API isn't running. The website forwards `/api/*` to port 4000 and nobody answers there. | Start it in a second terminal: `pnpm dev:api`. Both terminals must stay open. |
| `Port 3000 is in use` | Another dev server (any Next.js/React project) | Close it, or `pnpm --filter @securegate/web dev -- -p 3001` (then also add that origin to `CORS_ORIGINS`) |
| Build error "Next.js encountered URL data … outside of `<Suspense>`" | A URL hook in a page outside the `(app)` Suspense boundary | Wrap that component in `<Suspense>` |
| `Module not found: Can't resolve 'tslib'` | `node_modules` out of sync with the lockfile | `pnpm install` at the repo root |
| Dev terminal: `Error: Route "/…": Could not validate that a segment in your UI has instant navigation` | A layout rendered something *instead of* `{children}` (e.g. a loading screen) | Always render `{children}`; show loading states inside the page. See the Next.js message `instant-unrendered-segment`. |
