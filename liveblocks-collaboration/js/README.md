# JointJS: Real-Time Collaboration with Liveblocks (JavaScript)

Edit one diagram together in real time. Everyone in the room sees the tiles move, change color, appear and disappear, sees the links the others connect, and sees their cursors. The changes and the cursors are synced by [Liveblocks](https://liveblocks.io).

The demo is the example of the [Liveblocks integration guide](https://docs.jointjs.com/learn/integration/liveblocks/), and it is available online at [demos.jointjs.com](https://demos.jointjs.com/liveblocks-collaboration/).

## How to download this demo

You can download this demo using our [`@joint/cli` tool](https://www.npmjs.com/package/@joint/cli):

```bash
npx @joint/cli download liveblocks-collaboration/js
```

Alternatively, you can get the [copy of the repository](https://github.com/clientIO/joint-demos/archive/refs/heads/main.zip) from GitHub as usual.

## Liveblocks key

The demo needs the public key of a Liveblocks project. A free account is enough:

1. Sign in at [liveblocks.io](https://liveblocks.io) and open (or create) a project.
2. Copy its public key (`pk_dev_...` or `pk_prod_...`) from *API keys*. Never use the secret key: the public key ends up in the browser bundle by design and only lets a browser enter that project's rooms.
3. Copy `.env.example` to `.env.local` (gitignored) and set `VITE_LIVEBLOCKS_PUBLIC_KEY`.

## How it is built

- `src/diagram.js` draws the diagram: the tile and link shapes, the paper, and the buttons shown on hover. It knows nothing about Liveblocks.
- `src/collaboration.js` connects the diagram to a Liveblocks room: it draws the diagram from the room's storage, writes what the user changes back to it, and shares the cursors.
- `src/main.js` reads the room and who you are from the URL, and starts both.

## Running the application

Install the dependencies by running:

```bash
npm install
```

And then start the application with:

```bash
npm run dev
```

The page joins the room given in the URL, as whoever the URL names: `?room=my-room&name=Alice&color=6366f1`. Without a room, it creates one and writes it to the URL. Open the same URL in a second window to collaborate.

## Dependencies

- [`@joint/core`](https://www.npmjs.com/package/@joint/core) (MPL-2.0)
- [`@liveblocks/client`](https://www.npmjs.com/package/@liveblocks/client) (Apache-2.0), with a [Liveblocks](https://liveblocks.io) account (the free plan is enough)
- Icons from [Lucide](https://lucide.dev) (ISC), copied into `src/diagram.js`

## Related

- [Liveblocks integration guide](https://docs.jointjs.com/learn/integration/liveblocks/)
- [Liveblocks documentation](https://liveblocks.io/docs)
- [Other JointJS demos](https://jointjs.com/demos)
