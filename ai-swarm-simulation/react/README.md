# JointJS+: AI Swarm Simulation (React) <a href="https://www.jointjs.com/jointjs-plus"><img src="../../jointjs-plus-badge.svg" alt="JointJS+" width="123" align="right" /></a>

AI Swarm Simulation (Foresight) turns a story into a living society of AI agents and lets it rehearse the future: paste a news article, a policy draft or the first chapters of a novel, ask one question, and watch the world map itself, cast its agents, debate in rounds of simulated social media and write a forecast that quotes them. Inspired by [MiroFish](https://github.com/666ghj/MiroFish).

## What this demo shows

- **A world that grows live** — entities and ties stream onto a force-directed canvas while the model is still writing; nodes pulse when they post and tokens travel along the ties they answer
- **A living simulation** — ask the same world another question, add rounds, survey the whole cast, interview any agent, or paste new information that the AI maps onto the right people and ties (with a preview before it lands)
- **As simple or as dense as you like**: sliders set the rounds of debate, the minimum number of nodes and the minimum number of ties. Double-click a slider to type any value, with no upper limit, for a world of thousands. Missing nodes come first from actors the story names, then from the members of the public it implies (residents of its places, members of its organisations). Missing ties link the least-connected nodes first.
- **Built for big worlds**: virtual rendering mounts only what is in view, and zoomed out each node draws a single disc (level of detail). In big worlds the force layout writes positions to the graph in batches every few frames and cools in fewer steps; past 1,500 cells the ties are plain JointJS links, without a React renderer. The camera only zooms when you ask: fit with the button or zoom yourself.
- **Select many at once**: a legend chip selects every node of a kind, and the side panel lists them. Each row opens into the same details a single node shows.
- **Grounded in the real world** — optional tools (fetch pages, web search, Wikipedia and any number of custom MCP servers) let a researcher agent look up the facts behind the story before the world is mapped
- **Forecasts you can keep** — every forecast stays in a list under its question, the world autosaves in the browser and a `.foresight.json` file opens it again later
- **Fast on real models** — parallel calls, streaming and a race between models keep a run on the free default model to well under a minute

## Why build simulation UIs with JointJS+ for React

- **The graph is the source of truth** — the canvas owns the cells; an incremental change stream (`onIncrementalCellsChange`) mirrors them into Redux Toolkit for the rest of the app
- **Large-graph performance** — virtual rendering only mounts what is in view, so big worlds stay smooth
- **Custom React shapes** — entity nodes, animated links, selection, a navigator and a paper scroller, all as React components and hooks
- **Accessible and themeable** — keyboard-reachable controls, light and dark themes driven by CSS variables

## Use cases

- Scenario planning and opinion-dynamics simulations
- Knowledge-graph exploration with live AI agents
- Research tools that combine an LLM, web tools and a graph view

## How to download this demo

You can download this demo using our [`@joint/cli` tool](https://www.npmjs.com/package/@joint/cli):

```bash
npx @joint/cli download ai-swarm-simulation/react
```

Alternatively, you can get the [copy of the repository](https://github.com/clientIO/joint-demos/archive/refs/heads/main.zip) from GitHub as usual.

## Running the application

To run this application you need to have access to JointJS+ package. You can get it by having a JointJS+ license or by starting a [free trial](https://www.jointjs.com/free-trial).

If you are a trial user, you received your access token during the trial sign-up process.
If you are a customer, log in to the customer portal at https://my.jointjs.com to obtain your access token.

This example uses `.npmrc` file to set up access to the JointJS+ private npm registry. By default it uses `JOINTJS_NPM_TOKEN` environment variable to get authentication token. You can set this environment variable in your terminal or CI environment in the following way:

**macOS / Linux**:
```sh
export JOINTJS_NPM_TOKEN="jjs-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

**Windows (PowerShell)**:
```sh
$env:JOINTJS_NPM_TOKEN="jjs-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

Learn more about our [private npm registry here.](https://docs.jointjs.com/learn/help-center/npm-registry)

After setting up access to JointJS+ package, install the dependencies by running:

```bash
npm install
```

And then start the application with:

```bash
npm run dev
```

The app runs with a deterministic built-in engine and needs no key. To let a language model drive it, open the Engine menu (top right) and pick OpenRouter (free models, no credits needed), Anthropic or OpenAI, then paste a key; keys stay in the browser tab's memory and requests go straight from the browser to the provider (demo only: a production app would proxy them).

To run the checks (typecheck, lint and unit tests):

```bash
npm test
```

## Related

- [JointJS for React documentation](https://docs.jointjs.com/react)
- [Other JointJS demos](https://jointjs.com/demos)
