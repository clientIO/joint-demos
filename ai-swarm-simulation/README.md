# JointJS+: AI Swarm Simulation <a href="https://www.jointjs.com/jointjs-plus"><img src="../jointjs-plus-badge.svg" alt="JointJS+" width="123" align="right" /></a>

Turn any story into a living society and let it rehearse the future. Paste a news article, a policy draft or the first chapters of a novel, ask one question, and watch the app map the story into an entity graph, cast every person and organisation as an agent, run rounds of simulated social-media debate, and write a forecast that quotes the agents. The graph is a force-directed JointJS+ canvas that grows, pulses and rewires live: nodes light up when they post, tokens travel along the ties they answer, and new ties appear as agents clash or rally.

The world does not end with the forecast. Ask it another question, give it more rounds, survey the whole cast, interview anyone, or paste new information: the AI maps it onto the right people and ties (with a preview of what changes) and births new nodes beside their neighbours. Every forecast is kept, the world autosaves in the browser, and a `.foresight.json` file opens it again later. A simulation monitor shows each step, model call, fallback and token count as it happens. Inspired by [MiroFish](https://github.com/666ghj/MiroFish).

Built with `@joint/react-plus` (the graph mirrors into Redux Toolkit through `onIncrementalCellsChange`, virtual rendering keeps large worlds smooth) and Tailwind CSS. A deterministic built-in engine runs with no key; connect OpenRouter (free models, with automatic fallback when one is busy), Anthropic or OpenAI to let a language model map the world, write the personas, the posts and the forecast.

## Available Versions

- [React](./react/)

## Screenshot

![screenshot](./screenshot.png)
