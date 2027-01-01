# Jo's Portfolio

Personal site of Malvin Jonathan, built on a custom Canvas 2D particle engine in which every particle is a typographic character.

**Live:** https://jos-portfolio.vercel.app

![Characters gathering during the intro](docs/intro.png)

## Highlights

- **No animation library.** Runtime dependencies are Next.js, React and the Geist font. The engine, springs, page curl, drawing physics and lanyard are all written for this site.
- **One engine, five behaviours.** The nav, cards and popups run on the same surface, clock and colour tokens as the intro.
- **A landscape made of type.** Under the quote, a lit mountain range drawn in characters drifts past and rises towards the cursor.
- **Hold it, then throw it.** Press and hold and the quote gathers into a spinning globe with weight. Flick to throw it: it flies, flattens against whichever edge of the window it meets, sprays back, drips and rebuilds itself. Let go without a flick and it bursts in place. A floating tag says so from the first second and leaves once you grab it. Works with mouse, touch and keyboard (hold Space, then an arrow key).
- **The land becomes a face.** Scrolling past the landing lifts the characters off the hills and builds a portrait of me out of my own words. The cursor is the lamp and parts the letters as it moves; they close behind it. A flick or a click scatters them, and hovering a card rewrites it with that card's text. It then shrinks into the photo card, where the cursor opens the photo to show the letters underneath. Keyboard users go straight to the cards.
- **Cards that act out their subject.** WHO I AM fills with sentences that flow around the cursor. WHAT I DO builds a table, a request and the screen it feeds, taken from Tanggap. TECH drops its names as blocks you can push. Each starts from its own printed letters and returns to them, plays once and rests. On touch screens they take turns as they come into view.
- **Every project leaves in its own way.** In Works the picture breaks into about 6,000 letters, and the same letters rebuild as the next project by way of a shape from its subject: Tanggap shakes, cracks and collapses into rubble, Usahain stacks up as a chart, EatBefore spoils from the edges and is recovered, TetunGo spells two Tetun words, SimaOS is scanned and sorted into grades that grow into the skill tree of ADRIFT. It follows the scroll both ways and settles on a real picture as soon as you stop. The cursor opens the picture to the letters underneath.
- **A picture writes its own story.** Opening a project turns its picture into ink, and those letters fly out and write the problem, my part and the result. NEXT PROJECT rewrites the page with the letters already on it. The back button closes the sheet.
- **A notebook where drawing does something.** Every post has the writing on the left and a page to draw on beside it. Your line turns into words from the post and becomes solid: certificates pile up on it until it breaks, a problem rolls along it to its impact, it connects three unrelated things into one idea, and someone runs across it. On the last page you rub out a confident wrong answer. Each page shows itself once, then it is your turn. Works with mouse, pen and touch, and doodles are still there on the next visit.
- **Paper that bends.** Pages curl around a cylinder with their own light and shadow. Scroll, drag a corner, swipe, use the arrow keys or pick a post from the contents, and the pages flip to it. Every post also has its own address, such as `/blogs/keep-moving`.
- **An ending that goes boom.** Pages slip out from under the cover of the notebook, photos from About and Works drift in, and scrolling pulls all of it into the globe from the landing. Half a second of silence, then it explodes into MAKE THE IMPACT and two ID cards drop in. Hold anywhere for another one, longer is bigger. The recordings are real, and the shake and the vibration are read from their loudness, so what you hear, see and feel hits together. Sound stays off until someone turns it on.
- **A visitor pass.** The second card counts what this visitor did here: balls thrown, steps run, lines drawn and booms, with a photo of their own explosion. It can be saved as a picture. The counts never leave the browser.
- **A header that is part of the page.** The five links come apart and rebuild as the title of the section you are in. The line under them is a string: pluck it with the cursor, or throw the globe at it and watch the letters fall off.
- **Up to 2,400 intro particles**, scaled down to 1,600 on tablets and 1,000 on phones.
- **Sleeps when it can.** The landscape runs only while the landing is on screen. Below it, a page at rest requests no animation frames.
- **Readable on any screen.** Type in the notebook follows the size of the book. Below 1024px it shows one page at a time, and a post that is longer than a small page continues on its own.
- **Light first load.** The landing downloads one image (about 10 KB) and, once the intro is over, 28 KB of light data for the portrait. Project images arrive as Works comes near, two ahead at most, as AVIF, and are cached permanently. The code of the finale loads five windows before the end, the recordings (105 KB) only when sound is turned on.
- **Reduced motion support.** Visitors with `prefers-reduced-motion` get a short static wordmark instead of the particle intro, the plain photo and cards instead of the portrait, and the finished end of the page instead of the boom.

## How the engine works

```
ticker ──> behaviour or phase ──> springs ──> renderer
(one rAF)     (sets targets)     (integrate)  (blits from atlas)
```

| Part | File | Job |
|---|---|---|
| Ticker | `lib/glyph/ticker.ts` | One shared `requestAnimationFrame` loop. Pauses when the tab is hidden |
| Particles | `lib/glyph/particles.ts` | Struct-of-arrays storage in typed arrays, allocated once |
| Integrator | `lib/glyph/integrator.ts` | Damped springs towards each particle's target |
| Atlas | `lib/glyph/atlas.ts` | Pre-renders every character into one bitmap, cached by font, colour and DPR. Those in the colour of the page are recoloured when the light changes |
| Renderer | `lib/glyph/renderer.ts` | Draws each particle with `drawImage` from the atlas |
| Text mask | `lib/glyph/targets/textMask.ts` | Samples text into points, so particles can land on real headings |
| Horizon | `lib/glyph/horizon.ts` | Heightfield landscape with hidden-surface removal, no WebGL |
| Portrait | `lib/glyph/portrait.ts` | Text laid over a face and lit from the cursor. `public/face.webp` holds brightness (red) and surface direction (green, blue) |
| Print | `lib/glyph/print.ts` | Takes one picture apart into letters and puts them together as the next. Used by the projects and the activity photos |
| Motions | `lib/glyph/motions.ts` | One drawing per project for the letters to pass through, and the order they leave and land in |
| Surface | `lib/glyph/surface.ts` | Runs a behaviour on any canvas |
| Book | `lib/book/book.ts` | Turns the scroll, a drag or a jump into cover and page positions |
| Curl | `lib/book/curl.ts` | Bends a page. `snapshot.ts` draws the live page into a bitmap first |
| Sketch | `lib/sketch/sketch.ts` | Pencil, eraser, words along a line, ripples and endings, shared by every drawing page |
| Scenes | `lib/sketch/scenes/` | One file per post, on top of a small position based physics in `world.ts` |
| Daylight | `lib/daylight.ts` | The switch between dark and light: a line that is pulled over the page, with an edge of letters |
| Finale | `lib/finale/finale.ts` | The end of the page, act by act. `stage.ts` connects it to the cards and the sound |
| Keepsakes | `lib/finale/keepsakes.ts` | Pages, photos and words that drift into the globe, made from what the page has already loaded |
| Score | `lib/finale/score.ts` | How loud both recordings are, 50 times a second. Drives the shake and the vibration |
| Badges | `lib/contacts/badges.ts` | Straps and cards: a rope with a fixed step, collisions and a hard stop when the strap runs out |

### Behaviours

| Behaviour | Used in |
|---|---|
| `decode` | Header, folding between links and section title |
| `prose` | WHO I AM card |
| `build` | WHAT I DO card |
| `pile` | TECH card, with its own small block physics |
| `assemble` | Paper sheet, for the About cards and the project stories |

## Decisions and trade-offs

- **One continuous intro.** Loading block, character field, wordmark and hero are the same particles given new targets, not separate animations. The loading block holds for about five seconds on purpose, as an opening image instead of a progress indicator.
- **Real text underneath.** The hero is a normal `<h1>`. The canvas takes over only on interaction, so the text stays selectable and readable by search engines and screen readers.
- **Canvas 2D over WebGL.** At a few thousand glyphs, an atlas and `drawImage` are enough, with no shader code or 3D library to ship. Far higher particle counts would need WebGL.
- **Typed arrays over particle objects.** Reusing the same buffers avoids per-particle allocation and garbage collection during animation. The cost is less readable indexing.
- **Critically damped springs.** Particles arrive quickly without overshoot, so text settles instead of bouncing.
- **DPR capped at 2.** Higher densities cost fill rate for little visible gain.
- **Stamp once, light many times.** The portrait is about 5,000 letters. While only the light moves they stay on one offscreen sheet and a small light bitmap is composited over it: 3 draws per frame instead of 5,000. They are drawn one by one only in flight.
- **The photo is the fallback.** If the light data fails to load, or the browser hides canvas pixels, the section stays a photo and four cards.
- **The clock leads, not the frames.** The boom is timed by the clock, as the recording is. A slow computer skips frames, but the picture never falls behind the sound. Wireless speakers play late, so the sound leaves early by as much as the browser reports.
- **One flash.** The screen brightens once and fades. Nothing flickers.
- **The card is made from real ones.** The plastic, the clip and the webbing are renders modelled after photos of real badges, measured in millimetres and lit by a photographed studio. The print on them is ordinary text.
- **Less sharp before less smooth.** On a slow device the finale first draws at a lower resolution, then with fewer letters.
- **Two materials, two lights.** `--ink` and `--paper` never change, so a notebook page is paper and a cover is ink in either light. `--bg` and `--fg` are what the page is printed on and in, and trade places in daylight. Everything else is mixed from those four in `styles/tokens.css`. Daylight is a little darker than paper, or the notebook and the cards would disappear into it.
- **Letters are recoloured, not redrawn.** Every letter comes from sheets drawn in advance. When the light changes, those sheets take the other colour in place, so nothing has to be measured or laid out again. The portrait turns its light around, because ink has to lie where a face is dark.
- **The switch is the line.** The ribbon in the header pulls the other light down over the page (`lib/daylight.ts`). The browser holds a picture of the old light and shows the live page in the new one above it, through a clip path that follows the hand. Older browsers and reduced motion switch at once. The choice is applied before the first paint, so a page in daylight never flashes dark.
- **Gold is a reaction.** Letters take it when a visitor moves them and lose it as they slow down. At rest it only marks what to press, one sentence a post and the end of the progress line. It is never text on paper, where its contrast is too low.
- **Foil, not a gradient.** `lib/foil.ts` lights a grainy, slightly folded sheet pixel by pixel from wherever the cursor is, with tones measured from photos of real foil. It draws only while the light moves. The white words on it carry a thin shadow, which is what keeps them apart from the brightest gold.
- **A letter is gold or it is not.** Letters change one by one, from sheets that are drawn in advance, instead of being blended. That costs no extra draw calls. Each picks one of three tones by where it is and how it is turned, so it glints as it flies.
- **Pixels over draw calls.** Drawing 6,000 moving letters one by one took 22 ms a frame. Writing them into one pixel buffer and drawing that once takes under 2 ms, shapes included.
- **Shapes are drawings.** Each shape is a few lines of ordinary canvas drawing. The engine reads where there is ink and sends every letter to the nearest spot, so a new project needs a drawing, not a new animation.
- **The page is real until it moves.** Notebook pages are ordinary HTML. Only the one in the air is a drawing, made when it leaves and dropped when it lands.
- **Bend a strip, not a page.** Slicing the whole page into a curve ran at 8 fps on a slow computer. Only the curved strip is sliced now and the flat parts are filled in one go. If frames still take too long, the moving page gets less sharp before it gets less smooth.
- **Every picture gets its moment.** However fast the scroll, a picture stays whole for at least 420 ms, and projects scrolled past are skipped instead of flickering by.
- **A list where the stage does not fit.** On very short screens, with reduced motion or without JavaScript, the projects are a plain list with the same content.
- **Frame rate before detail.** The landscape draws at about 30 fps and widens its columns on slower devices instead of dropping frames.
- **Content separate from layout.** Text lives in `lib/*/content.ts`. Adding a project or post needs no component changes. A post without a scene in `lib/sketch/scenes/index.ts` gets a plain page and a pencil. A project without an entry in `lib/glyph/motions.ts` changes with the plain movement. A project image goes in `public/works/`, ideally 1600px wide, and is imported at the top of `lib/works/content.ts`, so a missing file fails the build instead of the page.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm run typecheck
npm run build
```

The intro plays once per browser session. To replay it, clear `jo:intro:v1` from session storage. The visitor pass and the choice for sound live in local storage under `jo:visit:v1`, `jo:steps:v1` and `jo:sound:v1`.

## Structure

```
app/          Layout, metadata, global styles
components/   One folder per section
lib/glyph/    Particle engine, behaviours and targets
lib/finale/   The end of the page: acts, sound and what drifts in
lib/*/        Section content and data
lib/*.ts      Cached design tokens, media queries, fonts, text scramble
public/       Images, renders of the cards (`badge/`) and recordings (`sound/`)
```

## Stack

Next.js 15, React 19, TypeScript, Canvas 2D, plain CSS, Geist Sans and Mono. Deployed on Vercel.

## Credits

Everything below is free to use without credit (CC0). Credit is given anyway.

- **The boom:** [20120202 Bangkok Thunderstorm](https://freesound.org/people/kijjaz/sounds/144891/) by kijjaz and [Fireworks - explode and fizz](https://freesound.org/people/soundmary/sounds/117615/) by soundmary, taken from [ESC-50](https://github.com/karolpiczak/ESC-50), on two concert bass drums of the [Versilian Community Sample Library](https://github.com/sgossner/VCSL).
- **The roll:** a concert bass drum of the same library.
- **The light on the cards:** the studio panorama that comes with Blender, by Greg Zaal, [Poly Haven](https://polyhaven.com).
