# krsche's personal website

Built using astro and hosted on vercel.

## TODO

- Add requirements to Readme
- a nice green instead of purple
- add build step in ci to make build issues visible in gh
- add lighthouse check in ci
- improve lighthouse scores
- TIL section

## NPM Commands

All commands are run from the root of the project, from a terminal:

| Command                     | Action                                                                 |
| :-------------------------- | :--------------------------------------------------------------------- |
| `npm install`               | Installs dependencies                                                  |
| `npm run dev`               | Starts local dev server at `localhost:4321`                            |
| `npm run build`             | Build your production site to `./dist/`                                |
| `npm run preview`           | Preview your build locally, before deploying                           |
| `npm run astro ...`         | Run CLI commands like `astro add`, `astro check`                       |
| `npm run astro -- --help`   | Get help using the Astro CLI                                           |
| `npm run rm-image-metadata` | Strips metadata from the staged images (what the pre-commit hook does) |

## Image metadata (pre-commit hook)

A git pre-commit hook strips metadata (EXIF incl. GPS position, camera model/serial, timestamps, XMP, comments, ...)
from every staged `jpg`/`jpeg`/`png`/`gif`/`webp` image before it is committed. It uses
[exiftool](https://exiftool.org/), which does not re-encode the image; the colour profile and orientation are kept.
It works with Git LFS and with partially staged files (it strips the staged version). If exiftool is missing or
fails, the commit is aborted instead of committing the image unchanged.

Setup, once per clone (worktrees share the hook):

1. Install exiftool so that `exiftool -ver` works:
   - macOS: `brew install exiftool`
   - Debian/Ubuntu: `sudo apt install libimage-exiftool-perl`
   - Windows: see <https://exiftool.org/install.html> (commit from Git Bash)
2. Install the hook (from the repo root; keeps the Git LFS hooks):

   ```bash
   cp scripts/pre-commit-hook.sh "$(git rev-parse --git-path hooks)/pre-commit"
   ```

   This replaces the hook of the former `pre-commit` npm package. It only calls
   `scripts/strip-staged-image-metadata.sh` of the checked-out branch, so it never needs to be reinstalled.

Verify: `git hook run pre-commit && echo ok` prints `ok`; committing an image prints
`strip-image-metadata: stripped metadata from '<file>'`, and `exiftool -a -G1 <file>` shows no GPS/camera/date tags.
GUI git clients use the same hook; `/opt/homebrew/bin` and `/usr/local/bin` are searched for exiftool as well.

To strip images that are already committed (e.g. in `src/content`):

```bash
exiftool -r -all= --icc_profile:all -tagsfromfile @ -Orientation -overwrite_original \
  -ext jpg -ext jpeg -ext png -ext gif -ext webp src/content public
```

## Deploy

To vercel, via vercel CLI (initially, see below).  
Vercel is set up to watch the GitHub repo and deploy everything thats on the main branch to `prod`.
`prod` here is set up to be the `me.kf-it.com` domain for now. But all this config is set in vercels project settings
through the UI.

Initially I ran:

```bash
npm install -g vercel
vercel
```

## Design notes

- Screen Width
  - Design Minimum: 320px
  - Breakpoints: 400px (xxs), 520px (xs), 640px (sm), 768px (md), 1024px (lg), 1280px (xl), 1536px (2xl)
  - Breakpoint strategy: Default design to smallest width and modify for larger screens ("mx-2 xs:mx-4")
  - Refer to: <https://tailwindcss.com/docs/responsive-design>
- Design System
  - Use [HeadlessUI](https://headlessui.com/) unstyled components whereever possible
  - Use [TailwindCSS](https://tailwindcss.com/) instead of raw CSS for styling whereever possible
  - Design in black/white first, add color later
  - Avoid client-side javascript as much as possible
