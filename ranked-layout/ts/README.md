# JointJS: Ranked Layout (TypeScript)

Elements are assigned to ranks given in advance. The layout keeps every element in the column of its rank and orders the elements within each rank so that linked elements line up and links cross as little as possible. Links may jump over ranks or go back to an earlier rank, and a rank may be empty. A swimlane is drawn behind every rank. A seeded generator creates random graphs of any size.

This demo is also available online at [demos.jointjs.com](https://demos.jointjs.com/ranked-layout/).

![screenshot](../screenshot.png)

<a href="https://stackblitz.com/github/clientio/joint-demos/tree/main/ranked-layout/ts" target="_blank">
  <img
    alt="Open in StackBlitz"
    src="https://developer.stackblitz.com/img/open_in_stackblitz.svg"
  />
</a>

## How It Works

1. Every element stores its `rank`. `layoutRanked()` (`src/layout.ts`) runs `DirectedGraph.layout()` left to right with `ranker: 'fixed'`, which takes the rank of every element from `exportElement()`. The layout still orders the elements within each rank (fewer crossings) and positions them.
2. A rank without elements is kept. It is as large as `rankSep`; *Empty rank size* (`emptyRankSize`) adds more room.
3. `DirectedGraph.layout()` returns the bounding box with the `ranks` of the layout on it: where each rank starts and ends, and whether it is empty. The swimlanes and the rank headers are plain SVG drawn from them into the back layer of the paper. The headers stay at the top of the paper and keep their size at any scale, unless the lanes get too narrow for them.
4. Links that jump over ranks with elements are left out of the layout by default and drawn as a plain `curve` from source to target. (A link over empty ranks only connects two neighboring columns, so it always takes part.) With *Room for jump links* they take part in the layout: it keeps room for them in every rank they cross, and `setVertices` turns its route into vertices (simplified).
5. Backward links (to an earlier rank) are dashed and drawn below the other links, from the left side of the source to the right side of the target. The layout treats them like the forward links: those that jump over ranks take part only with *Room for jump links*.
6. *Center ranks* (`centerRanks()`) keeps the order the layout gave each rank but spaces its elements evenly around the middle of the diagram. The layout's vertices no longer fit and are removed.

## How to download this demo

You can download this demo using our [`@joint/cli` tool](https://www.npmjs.com/package/@joint/cli):

```bash
npx @joint/cli download ranked-layout/ts
```

Alternatively, you can get the [copy of the repository](https://github.com/clientIO/joint-demos/archive/refs/heads/main.zip) from GitHub as usual.

## Running the application

Install the dependencies by running:

```bash
npm install
```

And then start the application with:

```bash
npm run dev
```
