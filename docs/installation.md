# Installing BlueMolDraft

BlueMolDraft is a desktop program of its own on Linux, Windows and macOS: a native window with BlueMolDraft's name and icon,
made with Tauri 2, and a built-in updater that works as BlueMolecule's and BluePlot's do. All downloads are on the
[Releases page](https://github.com/fred4h/BlueMolDraft/releases) once a release is published:

| Download | For |
|---|---|
| `BlueMolDraft_VERSION_amd64.AppImage` | Any 64-bit Linux, Arch included: one file that runs without installing and updates itself |
| `BlueMolDraft_VERSION_amd64.deb` | Ubuntu, Kubuntu, Debian, Linux Mint and other Debian-based Linux |
| `BlueMolDraft_VERSION_x64-setup.exe` | Windows 10 and 11: an installer for your user, no administrator rights needed ([Windows](#windows)) |
| `BlueMolDraft_VERSION_universal.dmg` | macOS 10.15 or later, on Apple silicon and Intel Macs ([macOS](#macos)) |
| `BlueMolDraft.html` | Any computer with a modern browser: the whole program in one offline file |

They all contain the same program. Everything runs on your computer and files are never uploaded. The other files of
a release (`latest.json`, the `.sig` signatures and `BlueMolDraft_universal.app.tar.gz`) are for the built-in updater;
you don't need to download them.

> [!NOTE]
> The downloads are **not code-signed** (that needs paid certificates). Updates are checked against BlueMolDraft's own
> signing key either way ([Updates](#updates)).

## Linux

### The AppImage (any distribution, Arch included)

```bash
chmod +x BlueMolDraft_0.2.0_amd64.AppImage
./BlueMolDraft_0.2.0_amd64.AppImage scheme.cdxml
```

It brings its own libraries and needs nothing installed. Gear Lever or AppImageLauncher add it to the applications
menu. Keep it in a folder of your own (for example `~/Applications`): the built-in updater replaces this file with
the new version, in place.

If it does not start and mentions FUSE, install `fuse2` (`sudo pacman -S fuse2` on Arch) or run it once with
`--appimage-extract-and-run`.

### The .deb package (Ubuntu, Kubuntu, Debian…)

```bash
sudo apt install ./BlueMolDraft_0.2.0_amd64.deb
```

This installs the `bluemoldraft` command, a menu entry, the `.bdraft` file type, and **Open with → BlueMolDraft** for
ChemDraw XML, molfiles, SD, RXN and SMILES files. It needs WebKitGTK 4.1 (`libwebkit2gtk-4.1-0`), which apt installs with
it. A `.deb` installation is updated by installing the new `.deb` (the update dialog offers to open the Releases
page). Remove it with `sudo apt remove blue-mol-draft` (the package name; the command is `bluemoldraft`).

### Build it yourself: the Arch package

`packaging/arch/PKGBUILD` builds a native package from the source:

```bash
sudo pacman -S --needed git base-devel rust python webkit2gtk-4.1
git clone https://github.com/fred4h/BlueMolDraft.git
cd BlueMolDraft/packaging/arch
makepkg -si
```

`makepkg -s` installs any missing build tools, compiles BlueMolDraft (a few minutes the first time: Rust downloads and
builds its libraries) and `-i` installs the package `bluemoldraft`: the program (`/usr/bin/bluemoldraft`), its menu entry,
icons, the `.bdraft` file type and the single page in `/usr/share/bluemoldraft/BlueMolDraft.html`. A package built this way
has no update key, so it does not update itself: `git pull` and `makepkg -si` again (raise `pkgrel` in the PKGBUILD
to rebuild the same version). Remove it with `sudo pacman -R bluemoldraft`.

### Build it yourself: any Linux, for your user only

Install Rust, Python 3 and the WebKitGTK 4.1 development files (the commands for Arch, Debian/Ubuntu and Fedora are
at the top of the script), then

```bash
tools/install-linux.sh              # into ~/.local (bin, menu entry, icons, file type)
tools/install-linux.sh --uninstall
```

## Windows

Download `BlueMolDraft_VERSION_x64-setup.exe` and run it. It installs BlueMolDraft for your user only (no administrator
rights needed) and adds it to the Start menu. `.bdraft` documents open in BlueMolDraft; ChemDraw XML, molfiles, SD,
reaction and SMILES files (`.cdxml`, `.mol`, `.sdf`, `.sd`, `.rxn`, `.smi`) get an *Open with* entry and keep
opening where they did. Uninstall it in Settings › Apps.

The installer is not code-signed, so the first time Windows SmartScreen says that it protected your PC: click
*More info*, then *Run anyway*.

## macOS

Download `BlueMolDraft_VERSION_universal.dmg` (one app for Apple silicon and Intel Macs), open it and drag BlueMolDraft into
Applications.

The app is not notarized by Apple, so macOS refuses to open it the first time:

- macOS 14 and earlier: right-click (or Control-click) BlueMolDraft in Applications, choose *Open*, then *Open* again.
- macOS 15 and later: open it once and close the message, then click *Open Anyway* in System Settings › Privacy &
  Security (near the bottom), and *Open* again.
- If macOS says that BlueMolDraft "is damaged and can't be opened", run this once in Terminal and open it again:

  ```bash
  xattr -cr /Applications/BlueMolDraft.app
  ```

After that it opens normally, updates included.

## Updates

**Help › Check for updates…** (also in **Help › About BlueMolDraft**) asks GitHub for the latest release. If there is a
newer one, BlueMolDraft shows its release notes and, when you agree, downloads it, checks its signature, installs it and
restarts; unsaved work is asked about first. The signature is made with a key that only BlueMolDraft's maintainer holds,
so a damaged or altered download is never installed.

BlueMolDraft also checks a few seconds after it starts, and quietly says when a new version is there. To stop that,
untick **Check for updates when BlueMolDraft starts** in the same dialog; it is on until you do (since 0.2.0, as in
BlueMolecule and BlueMolPlot). BlueMolDraft uses the network for nothing else, except PubChem look-ups when you allow
them in the Build panel.

The AppImage, the Windows installation and the macOS app update themselves. A `.deb` installation is updated by
installing the new `.deb`: the update dialog then offers to open the Releases page instead. Builds from the source (the Arch package,
`tools/install-linux.sh`) and the test builds of the cloud workflows have no update key and say so.

A new release's files appear about twenty minutes after it is published. A check in those minutes says that the
release is still being prepared, or that it has no update for your system yet: try again a little later.

## Without installing

Open `BlueMolDraft.html` (from a release, or `dist/BlueMolDraft.html` built by `python3 tools/build.py`) in a current Chrome,
Edge or Firefox. It works offline, InChI included. Drawings and figures are saved as downloads (Chrome and Edge ask
where to save them); there are no Open-with entries and no updater.

## Troubleshooting

| Problem | What to do |
|---|---|
| The AppImage does not start (FUSE) | `sudo pacman -S fuse2` (Arch) or `sudo apt install libfuse2` (Ubuntu), or run it with `--appimage-extract-and-run`. |
| The window stays blank (Linux, NVIDIA graphics) | BlueMolDraft already sets `WEBKIT_DISABLE_DMABUF_RENDERER=1` when it finds NVIDIA's driver. With other drivers or under Wayland, try starting it with `WEBKIT_DISABLE_DMABUF_RENDERER=1` or `WEBKIT_DISABLE_COMPOSITING_MODE=1` in front of the command. |
| The update check says GitHub could not be reached | Check the internet connection, and any proxy or firewall. |
| The update check says the copy was built without the update key | It was built from the source or by a test workflow: download the AppImage from the Releases page to get updates. |
| `makepkg` stops at `webkit2gtk-4.1` | `sudo pacman -Syu` first: the WebKitGTK package must match the system's other libraries. |
| `cargo build` cannot download crates | It needs internet access the first time; behind a proxy set `HTTPS_PROXY`. |
| Something goes wrong in the program | The desktop app writes its log to `~/.local/share/org.bluemoldraft.BlueMolDraft/logs/bluemoldraft.log` (Linux). Please attach it to an issue on GitHub. |
