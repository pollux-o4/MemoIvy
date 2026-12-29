<h1 align="center"><img src="integration/memoivy.svg" width="64" height="64" alt=""><br>MemoIvy</h1>

<p align="center"><strong>Sticky notes for your desktop, and a canvas that connects them</strong><br>From small notes to connected thoughts.</p>

<p align="center"><sub>Free · Open source (MIT) · Windows · Linux</sub></p>

<p align="center"><sub><a href="README.md">한국어</a> · English</sub></p>

<p align="center">
<a href="https://apps.microsoft.com/detail/9P4QJZCXFDJV"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/ms-store-dark.svg"><img src=".github/readme/ms-store-light.svg" alt="Get MemoIvy for Windows (Microsoft Store)" height="48"></picture></a>&nbsp;
<a href="https://snapcraft.io/memoivy"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/snap-store-dark.svg"><img src=".github/readme/snap-store-light.svg" alt="Get MemoIvy for Linux (Snap Store)" height="48"></picture></a>&nbsp;
<a href="https://buymeacoffee.com/oneulCreator"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/coffee-dark.svg"><img src=".github/readme/coffee-light.svg" alt="Support on Buy Me a Coffee" height="48"></picture></a>
</p>

<p align="center"><img src="distribution/snap/visuals/screenshots/04.png" alt="A note window that formats headings, checklists, links and pictures as you type" width="100%"></p>

<table>
<tr>
<td width="33%" valign="top"><img src="distribution/snap/visuals/screenshots/01.png" alt="The library, where one search finds titles and to-dos"><br><b>Find</b><br>Search titles and to-dos at once</td>
<td width="33%" valign="top"><img src="distribution/snap/visuals/screenshots/02.png" alt="Related notes grouped into one project card"><br><b>Group</b><br>Gather notes into a project</td>
<td width="33%" valign="top"><img src="distribution/snap/visuals/screenshots/03.png" alt="The canvas, where notes are linked and progress is shown"><br><b>Connect</b><br>Link notes into a plan</td>
</tr>
</table>

<sub>The screenshots show the Korean interface. MemoIvy shows English when your operating system language is not Korean.</sub>

## Features

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/features-en-dark.svg"><img src=".github/readme/features-en-light.svg" alt="Features. 01 A window per note: keep only the notes you need open, and everything saves as you type. 02 Free and open source: every feature with no ads or subscriptions, MIT license. 03 No account, your PC: saved locally with no sign-up or server, and works without the internet." width="100%"></picture>

## Install

- **Windows**: install from the [Microsoft Store](https://apps.microsoft.com/detail/9P4QJZCXFDJV).
- **Linux**: install from the [Snap Store](https://snapcraft.io/memoivy), or run this in a terminal.

```bash
sudo snap install memoivy
```

<details>
<summary>If you see an “unknown to the store” error</summary>

This happens when you installed a local `.snap`. Switch to the Store release once.

```bash
sudo snap refresh memoivy --amend --channel=stable
```

</details>

<picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/tips-en-dark.svg"><img src=".github/readme/tips-en-light.svg" alt="Updates are automatic: if the app is open, they apply after you quit. To update right away, use Get updates in the Windows Store library, or run sudo snap refresh memoivy on Linux. For shortcuts and formatting, press F1 or the question mark (?) button below the canvas to see animated examples." width="100%"></picture>

For where your data lives and how to back it up, see **Backup and restore** (OPS-002) in `docs`.

## Development

Electron · React · Rust · SQLite. **mise** keeps the Node and Rust versions in step.

```bash
mise install && npm ci && mise run dev
```

<details>
<summary>Build and check commands</summary>

| Task | Command |
| --- | --- |
| View each screen state | `mise run storybook` |
| Install to the app menu and desktop | `mise run install` |
| Type-check the UI | `npm run typecheck` |
| Check the storage engine | `mise run test:engine` |
| Release build | `mise run build` |
| Turn on secret scanning for commits and pushes | `mise run hooks:install` |

For more, see **Install** (OPS-001), **Development checks** (OPS-003) and the **architecture** notes in `docs`. The docs are written in Korean.

</details>

## Support

<a href="https://buymeacoffee.com/oneulCreator"><picture><source media="(prefers-color-scheme: dark)" srcset=".github/readme/support-en-dark.svg"><img src=".github/readme/support-en-light.svg" alt="If MemoIvy helps you, cheer on the next feature on Buy Me a Coffee" width="100%"></picture></a>

[Report a bug or suggest a feature](https://github.com/pollux-o4/MemoIvy/issues) · [MIT License](LICENSE)
