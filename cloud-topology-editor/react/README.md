# Cloud Topology Editor (React)

An interactive cloud architecture and topology editor built with open-source [`@joint/react`](https://www.npmjs.com/package/@joint/react) and [`@joint/core`](https://www.npmjs.com/package/@joint/core) — no commercial license required.

## Highlights

- **Multi-level Grouping & Nesting**: Nested VPCs, Public Subnets, EKS Compute Clusters, and Isolated Data Tiers using native `embeddingMode`, `validateEmbedding`, and automatic `fitToChildren()` resizing.
- **Collapsible Cloud Zones**: Collapse or expand any zone in place with `cellVisibility`, hiding nested children while preserving topology structure.
- **Smart Link Routing**: Switch live between Orthogonal (`linkRoutingOrthogonal`), obstacle-avoiding Manhattan, Smooth Bezier (`linkRoutingSmooth`), and Straight (`linkRoutingStraight`) routing, plus interactive vertex/segment link tools and port-to-port wiring.
- **Dual-Paper Live Minimap**: A second `<Paper id="minimap" />` sharing the same `<GraphProvider>` store.
- **3 Architecture Presets**: Production VPC Topology, Multi-Region Active-Active Mesh, and AI Inference Cluster.

## Run locally

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start Vite dev server
- `npm run build` — Production build
- `npm run typecheck` — Run TypeScript (`tsc -b`)
- `npm run lint` — Run ESLint
