# JointJS+: HDL Schematic Editor (TypeScript) <a href="https://www.jointjs.com/jointjs-plus"><img src="../../jointjs-plus-badge.svg" alt="JointJS+" width="123" align="right" /></a>

HDL Schematic Editor is a JointJS+ demo application that lets you edit a [Yosys](https://yosyshq.net/yosys/) JSON netlist as a schematic diagram.

- Pick one of the example circuits from the **Examples** menu (a counter, an ALU, a traffic light controller, an LFSR, a PWM generator and a parity checker), load a netlist produced by Yosys (e.g. `yosys -p "prep -top top; write_json netlist.json" design.v`, or drop the file on the diagram) or start a new one. A loaded netlist is laid out with ELK (`@joint/layout-elk`).
- Drag ports, constants and cells from the stencil and move them freely. The wires are routed with libavoid (`@joint/router-avoid`) and rerouted while you move the shapes. The wires of a net split at a junction dot, which libavoid moves to the best position (see [Router junctions](#router-junctions-experimental)).
- Add cells from the output and input port menus, insert cells on wires, connect ports by dragging, change cell types (the cell picker is the stencil in a dialog) and parameters in the inspector.
- Click **Auto layout** in the toolbar to arrange the whole diagram with ELK (it can be undone).
- Switch between the light and the dark mode with the button on the right of the toolbar (it starts with the color scheme of the system).
- The Yosys JSON of the module is displayed (and kept in sync) in the collapsible panel at the bottom of the right sidebar (click its header to expand it). Save it to continue in the Yosys flow (e.g. `yosys -p "read_json netlist.json; ..."`). Yosys JSON has no place for the positions, so they are not saved.

## Architecture

The application is built on the same architecture as the [Workflow Builder](../../workflow-builder/ts/) demo:

- `src/system` - the app-agnostic engine. The diagram data (the source of truth, including the node positions) is converted into the JointJS graph every time the data changes. Undo/redo works on the data. The ELK layout runs on demand (`autoLayout: false`).
- `src/yosys` - the conversion between the Yosys JSON and the diagram data. Bit vectors are analyzed to create wires, bus splits, joins and constants (`import.ts`) and net bits are allocated back from the wires (`export.ts`).
- `src/registry` - the cell registry. Every supported Yosys cell type (gates, logic and reduction operators, arithmetic, comparison, `$mux`/`$pmux` and flip-flops/latches) is described by a single definition: its ports, its parameters (named as in Yosys, e.g. `A_WIDTH`, `CLK_POLARITY`) and its shape. To support another cell type, add a definition to `src/registry/index.ts`. Cells without a definition are displayed as generic blocks and exported unchanged.
- `assets/examples` - the example netlists (`appConfig.examples`), synthesized from Verilog with Yosys (`read_verilog; prep -top <top>; write_json`).
- `src/diagram` - the schematic shapes (gates, operators, multiplexers, registers, module ports, constants, bus split/join and generic blocks).
- `src/features/Stencil.ts` - the stencil with all the shapes. A dropped shape becomes a node of the diagram data. The same stencil (without the module ports) is the cell picker of the menus.
- `src/theme` - the `minimal` theme of the JointJS+ components (design tokens, light and dark schemes, Lucide icons), see its [README](./src/theme/README.md). It's loaded in CSS cascade layers (`styles/theme.css`), the styles of the application (`styles/*.scss`, not layered) override it. The application adds its own icons to the tokens (`src/theme/tokens.css`). The colors of the schematic (`src/diagram/theme.ts`) are CSS variables too (`styles/variables.scss`), so the whole application switches the color scheme with the `data-color-scheme` attribute of the root element (`App.setColorScheme()`). The diagram texts use JetBrains Mono (bundled in `assets/fonts`, the shapes are sized for it).
- `src/features/avoid-router.ts` - the wire routing. When an output port drives several wires, the graph builder (`src/system/diagram/builder`) adds a junction for the net (`src/diagram/models/Junction.ts`) and a trunk from the port to the junction (`src/diagram/models/Trunk.ts`); the wires start at the junction. The junctions and the trunks are not part of the diagram data (and of the Yosys JSON), the wires keep their output port in the `netSource` attribute. The wires avoid the names of the cells too: the builder embeds an invisible element (`SystemObstacle`) covering the name in the node, so the router sees it as an obstacle and it moves with the node.

The avoid router depends on `libavoid-js`, a WebAssembly build of libavoid licensed under LGPL-2.1-or-later. The `libavoid.wasm` binary is served as a separate file (see `webpack.config.js`).

## Router junctions (experimental)

The junctions use an experimental option of the avoid router, `experimental_isJunction`, which is not released yet. The demo installs a pre-release build of `@joint/router-avoid` from `vendor/joint-router-avoid-4.3.5-junctions.0.tgz`: version 4.3.5 with the junctions proof of concept ([clientIO/joint#3624](https://github.com/clientIO/joint/pull/3624)). The option name and its behavior will change before it's released, and the demo will then use the released package.

Known limitations:

- A net has a single junction. Where two wires of a net leave the junction along the same path and split later, that split has no dot (libavoid can add junctions on its own, but `libavoid-js` doesn't expose it yet).
- libavoid can crash when it routes between shapes lying on top of each other, so the router is stopped while a netlist is loaded and laid out (all its shapes start at the same position).

## How to download this demo

You can download this demo using our [`@joint/cli` tool](https://www.npmjs.com/package/@joint/cli):

```bash
npx @joint/cli download hdl-schematic-editor/ts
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
npm start
```
