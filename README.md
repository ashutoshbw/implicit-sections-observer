# Implicit Sections Observer

`implicit-sections-observer` is a tiny [(1.1kB minified + gzipped)](https://bundlephobia.com/package/implicit-sections-observer) tool that infers sections from your page's headings and reports how each one intersects the viewport whenever the user scrolls or resizes the page.

I built it to precisely highlight a table of contents (a.k.a. scrollspy), but the observation data is yours to use however you like.

It's framework-agnostic: anywhere you can use the browser's native Intersection Observer API, you can use this too.

<details>
  <summary>Why not use the native Intersection Observer API or modern CSS?</summary>

By "implicit sections", I mean the imaginary wrappers you subconsciously draw around content in your head when reading an article. Those wrappers don't exist in HTML, so the native Intersection Observer API can't observe them, and CSS can't target them either. This tool looks at the positions of the headings to make sense of these implicit sections, much like you do in your head.
</details>

<details>
  <summary>Why not wrap sections in explicit `<section>` elements?</summary>

You can, but it's often painful. You'd most likely need extra tooling to transform your content, and that tooling is usually experimental or doesn't exist yet.
</details>

<details>
  <summary>How does it work?</summary>

- It listens to the `scroll` event to track the user's position.
- It uses `ResizeObserver` to detect page resizes.
- It also listens to the `resize` event of the visual viewport (`window.visualViewport`).
- On each scroll, instead of looping over every heading, it checks only the minimum number of headings needed, which keeps it fast.

It is open source. Check the [source code on Github](https://github.com/ashutoshbw/implicit-sections-observer/blob/main/src/index.ts) for further details.

</details>

## Installation

```bash
npm i implicit-sections-observer
# or
pnpm add implicit-sections-observer
# or
yarn add implicit-sections-observer
```

## Quick start

Suppose your awesome article's HTML structure looks like this:

```html
<article>
  <h2>What is fire?</h2>
  <p>…</p>
  <h2>How firefly glows?</h2>
  <p>…</p>
  <!-- and so on -->
</article>
```

You can use the following JS to log the observation data on the browser console.

```js
import { implicitSectionsObserver } from 'implicit-sections-observer';

const observer = implicitSectionsObserver(
  {
    // Grab the headings within the `<article>` to infer the implicit sections
    headings: document.querySelectorAll('article :is(h1, h2, h3, h4, h5, h6)'),
    contentContainer: document.querySelector('article'), // needed for correct last-section height
  },
  (data) => {
    // The callback
    console.log(data);
  },
);

// To start observing call the `start` method
observer.start();

// To stop observing call the `stop` method
// observer.stop();
```

`contentContainer` defaults to `document.body`. Passing the actual content container ensures the last implicit section gets the correct height.

> **Limitation:** Nested scroll containers are not supported. It is designed for the common case of page-level scrolling.

## API

### Inputs

The first parameter of `implicitSectionsObserver` function expects an object argument of following shape:

```ts
interface Inputs {
  // Heading elements that define the start of each implicit section
  headings: NodeListOf<HTMLHeadingElement> | HTMLHeadingElement[];

  // Element that contains all the content (used to calculate the height of the
  // last implicit section). Defaults to `document.body`.
  contentContainer?: HTMLElement | null;

  // Extra space at the top of the viewport. Default: 0
  // It allows you to make the tool behave as if the viewport starts keeping this space from the top of the actual viewport.
  marginTop?: number;

  // Extra space at the bottom of the viewport. Default: 0
  // It allows you to make the tool behave as if the viewport starts keeping this space from the bottom of the actual viewport.
  marginBottom?: number;
}
```

### Callback data

On the initial observation or on scroll changes or when the page resizes the callback is called with an object having roughly of the following shape:

```ts
interface ObservationData {
  // Entries in document order. Currently intersecting sections come first.
  // Sections that just left the viewport are listed at the end.
  entries: Array<{
    // The heading that starts this implicit section
    target: HTMLHeadingElement;

    // How much of the section is currently visible
    intersectionRatio: number;

    // Whether the section intersects the viewport
    isIntersecting: boolean;

    // Fraction of this section height that is currently above the viewport.
    // e.g. `0.5` means the top half of the section is out of view.
    topOutOfViewRatio: number;

    // Fraction of this section height that is currently below the viewport.
    // e.g. `0.5` means the bottom half of the section is out of view.
    bottomOutOfViewRatio: number;
  }>;

  // Current `scrollY`
  scrollTop: number;

  // Scroll delta since the previous observation
  scrollDiff: number;

  // `performance.now()` at the moment of this observation
  timestamp: number;

  // Milliseconds since the previous observation
  timeDiff: number;
}
```

See the actual type definition file included with this package for stricter type definitions.

### Methods

```ts
// Begin observing
observer.start();

// Stop observing
observer.stop();

// Useful for replacing stale observation data with fresh data (e.g., after an accordion opens inside an intersecting implicit section).
observer.refresh();
```
