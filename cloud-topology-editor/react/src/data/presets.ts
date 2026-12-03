import type { CellRecord, LinkRecord } from '@joint/react';
import type { LinkProtocolStyle, PresetId, TopologyLinkMeta, TopologyNodeData } from '@/types/topology';
import { SERVICE_CARD_SIZE, SERVICE_PORTS } from './catalog';

export interface TopologyPreset {
  readonly id: PresetId;
  readonly name: string;
  readonly summary: string;
  readonly cells: ReadonlyArray<CellRecord<TopologyNodeData>>;
}

export function buildLinkStyle(lineStyle: LinkProtocolStyle = 'solid'): LinkRecord['style'] {
    const dasharray = lineStyle === 'dashed' ? '6 4' : lineStyle === 'encrypted' ? '10 3' : undefined;
    return {
        color: lineStyle === 'encrypted' ? 'var(--ct-accent)' : 'var(--ct-link)',
        width: lineStyle === 'encrypted' ? 2 : 1.75,
        dasharray,
        targetMarker: 'arrow',
    };
}

export function buildLinkLabel(protocol: string, port: string) {
    const text = port ? `${protocol} ${port}` : protocol;
    return {
        text,
        color: 'var(--ct-ink-secondary)',
        fontSize: 10,
        fontFamily: 'var(--ct-font-mono)',
        backgroundShape: 'rect' as const,
        backgroundColor: 'var(--ct-link-label-bg)',
        backgroundOutline: 'var(--ct-link-label-border)',
        backgroundOutlineWidth: 1,
        backgroundBorderRadius: 5,
        backgroundOpacity: 1,
        backgroundPadding: { horizontal: 7, vertical: 3.5 },
        position: 0.5,
    };
}

function makeLink(
    id: string,
    source: { id: string; port?: string },
    target: { id: string; port?: string },
    meta: TopologyLinkMeta,
    z = 12
): CellRecord<TopologyNodeData> {
    return {
        id,
        type: 'link',
        source,
        target,
        z,
        style: buildLinkStyle(meta.lineStyle),
        labelMap: {
            protocol: buildLinkLabel(meta.protocol, meta.port),
        },
        data: meta as unknown as TopologyNodeData,
    };
}

// ---------------------------------------------------------------------------
// Preset 1: Production Cloud E-Commerce (Multi-level VPC -> Subnets -> Services)
// ---------------------------------------------------------------------------

const PRODUCTION_ECOMMERCE_CELLS: ReadonlyArray<CellRecord<TopologyNodeData>> = [
    // External Edge Node (aligned with Edge WAF row for a clean horizontal ingress route)
    {
        id: 'svc-cdn',
        type: 'element',
        position: { x: 32, y: 182 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 10,
        data: {
            nodeKind: 'service',
            serviceKind: 'cdn',
            title: 'Global Edge CDN',
            runtime: 'Anycast PoP',
            tier: 'TLS 1.3',
            replicas: 24,
            status: 'healthy',
        },
    },

    // Outer VPC Container
    {
        id: 'zone-vpc-prod',
        type: 'element',
        position: { x: 344, y: 40 },
        size: { width: 1108, height: 624 },
        z: 1,
        data: {
            nodeKind: 'zone',
            zoneKind: 'vpc',
            title: 'Production VPC',
            cidr: '10.0.0.0/16',
            region: 'us-east-1',
            collapsed: false,
        },
    },

    // Nested Zone 1: Public Edge Subnet
    {
        id: 'zone-public',
        type: 'element',
        parent: 'zone-vpc-prod',
        position: { x: 380, y: 106 },
        size: { width: 276, height: 526 },
        z: 3,
        data: {
            nodeKind: 'zone',
            zoneKind: 'public-subnet',
            title: 'Public Edge',
            cidr: '10.0.1.0/24',
            region: 'us-east-1a',
            collapsed: false,
        },
    },

    // Nested Zone 2: Private Compute Cluster (EKS)
    {
        id: 'zone-compute',
        type: 'element',
        parent: 'zone-vpc-prod',
        position: { x: 760, y: 106 },
        size: { width: 276, height: 526 },
        z: 3,
        data: {
            nodeKind: 'zone',
            zoneKind: 'compute-cluster',
            title: 'EKS Compute',
            cidr: '10.0.10.0/24',
            region: 'us-east-1b',
            collapsed: false,
        },
    },

    // Nested Zone 3: Isolated Data Tier
    {
        id: 'zone-data',
        type: 'element',
        parent: 'zone-vpc-prod',
        position: { x: 1140, y: 106 },
        size: { width: 276, height: 526 },
        z: 3,
        data: {
            nodeKind: 'zone',
            zoneKind: 'data-tier',
            title: 'Data Tier',
            cidr: '10.0.20.0/24',
            region: 'us-east-1c',
            collapsed: false,
        },
    },

    // Services inside Public Edge Subnet (symmetric 36px top/bottom, 72px row gap)
    {
        id: 'svc-waf',
        type: 'element',
        parent: 'zone-public',
        position: { x: 410, y: 182 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'firewall',
            title: 'Edge WAF',
            runtime: 'OWASP 4.0',
            tier: 'Managed',
            replicas: 4,
            status: 'healthy',
        },
    },
    {
        id: 'svc-gateway',
        type: 'element',
        parent: 'zone-public',
        position: { x: 410, y: 344 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'gateway',
            title: 'API Gateway',
            runtime: 'Envoy HTTP/3',
            tier: 'c7g.xlarge',
            replicas: 3,
            status: 'healthy',
        },
    },
    {
        id: 'svc-alb',
        type: 'element',
        parent: 'zone-public',
        position: { x: 410, y: 506 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'load-balancer',
            title: 'Internal ALB',
            runtime: 'L7 Ingress',
            tier: 'Multi-AZ',
            replicas: 2,
            status: 'healthy',
        },
    },

    // Services inside EKS Compute Cluster
    {
        id: 'svc-auth',
        type: 'element',
        parent: 'zone-compute',
        position: { x: 790, y: 182 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'compute',
            title: 'Auth Service',
            runtime: 'Go 1.24',
            tier: 'm7g.large',
            replicas: 4,
            status: 'healthy',
        },
    },
    {
        id: 'svc-orders',
        type: 'element',
        parent: 'zone-compute',
        position: { x: 790, y: 344 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'compute',
            title: 'Orders API',
            runtime: 'Node 22 LTS',
            tier: 'm7g.xlarge',
            replicas: 6,
            status: 'scaling',
        },
    },
    {
        id: 'svc-kafka',
        type: 'element',
        parent: 'zone-compute',
        position: { x: 790, y: 506 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'queue',
            title: 'Event Stream',
            runtime: 'Kafka KRaft',
            tier: 'm7g.2xlarge',
            replicas: 3,
            status: 'healthy',
        },
    },

    // Services inside Isolated Data Tier
    {
        id: 'svc-redis',
        type: 'element',
        parent: 'zone-data',
        position: { x: 1170, y: 182 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'cache',
            title: 'Session Cache',
            runtime: 'Valkey 8',
            tier: 'r7g.large',
            replicas: 3,
            status: 'healthy',
        },
    },
    {
        id: 'svc-postgres',
        type: 'element',
        parent: 'zone-data',
        position: { x: 1170, y: 344 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'database',
            title: 'Primary Postgres',
            runtime: 'PostgreSQL 17',
            tier: 'r7g.2xlarge',
            replicas: 2,
            status: 'healthy',
        },
    },
    {
        id: 'svc-s3',
        type: 'element',
        parent: 'zone-data',
        position: { x: 1170, y: 506 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'storage',
            title: 'Audit Archive',
            runtime: 'S3 Standard',
            tier: 'Cross-Region',
            replicas: 3,
            status: 'healthy',
        },
    },

    // Links
    makeLink('lnk-cdn-waf', { id: 'svc-cdn', port: 'out' }, { id: 'svc-waf', port: 'in' }, {
        protocol: 'HTTPS',
        port: '443',
        lineStyle: 'encrypted',
    }),
    makeLink('lnk-waf-gw', { id: 'svc-waf', port: 'bottom' }, { id: 'svc-gateway', port: 'top' }, {
        protocol: 'TLS',
        port: '8443',
        lineStyle: 'encrypted',
    }),
    makeLink('lnk-gw-alb', { id: 'svc-gateway', port: 'bottom' }, { id: 'svc-alb', port: 'top' }, {
        protocol: 'HTTP/2',
        port: '8080',
        lineStyle: 'solid',
    }),
    makeLink('lnk-gw-auth', { id: 'svc-gateway', port: 'out' }, { id: 'svc-auth', port: 'in' }, {
        protocol: 'gRPC',
        port: 'mTLS',
        lineStyle: 'encrypted',
    }),
    makeLink('lnk-alb-orders', { id: 'svc-alb', port: 'out' }, { id: 'svc-orders', port: 'in' }, {
        protocol: 'gRPC',
        port: '9090',
        lineStyle: 'solid',
    }),
    makeLink('lnk-orders-kafka', { id: 'svc-orders', port: 'bottom' }, { id: 'svc-kafka', port: 'top' }, {
        protocol: 'Async',
        port: '9092',
        lineStyle: 'dashed',
    }),
    makeLink('lnk-auth-redis', { id: 'svc-auth', port: 'out' }, { id: 'svc-redis', port: 'in' }, {
        protocol: 'RESP',
        port: '6379',
        lineStyle: 'solid',
    }),
    makeLink('lnk-orders-pg', { id: 'svc-orders', port: 'out' }, { id: 'svc-postgres', port: 'in' }, {
        protocol: 'SQL',
        port: '5432',
        lineStyle: 'encrypted',
    }),
    makeLink('lnk-kafka-s3', { id: 'svc-kafka', port: 'out' }, { id: 'svc-s3', port: 'in' }, {
        protocol: 'Parquet',
        port: 'Batch',
        lineStyle: 'dashed',
    }),
];

// ---------------------------------------------------------------------------
// Preset 2: Multi-Region Active-Active Mesh
// ---------------------------------------------------------------------------

const MULTI_REGION_CELLS: ReadonlyArray<CellRecord<TopologyNodeData>> = [
    {
        id: 'mr-edge',
        type: 'element',
        position: { x: 460, y: 36 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 10,
        data: {
            nodeKind: 'service',
            serviceKind: 'cdn',
            title: 'Global DNS Router',
            runtime: 'Geo-Latency',
            tier: 'Anycast',
            replicas: 16,
            status: 'healthy',
        },
    },
    {
        id: 'mr-zone-us',
        type: 'element',
        position: { x: 60, y: 196 },
        size: { width: 470, height: 390 },
        z: 2,
        data: {
            nodeKind: 'zone',
            zoneKind: 'vpc',
            title: 'US-East Primary',
            cidr: '10.10.0.0/16',
            region: 'us-east-1',
            collapsed: false,
        },
    },
    {
        id: 'mr-zone-eu',
        type: 'element',
        position: { x: 600, y: 196 },
        size: { width: 470, height: 390 },
        z: 2,
        data: {
            nodeKind: 'zone',
            zoneKind: 'vpc',
            title: 'EU-Central Active',
            cidr: '10.20.0.0/16',
            region: 'eu-central-1',
            collapsed: false,
        },
    },
    {
        id: 'mr-us-gw',
        type: 'element',
        parent: 'mr-zone-us',
        position: { x: 96, y: 274 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'gateway',
            title: 'US Ingress Mesh',
            runtime: 'Envoy 1.32',
            tier: 'c7g.xlarge',
            replicas: 4,
            status: 'healthy',
        },
    },
    {
        id: 'mr-us-api',
        type: 'element',
        parent: 'mr-zone-us',
        position: { x: 312, y: 274 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'compute',
            title: 'Core API (US)',
            runtime: 'Rust Axum',
            tier: 'm7g.xlarge',
            replicas: 8,
            status: 'healthy',
        },
    },
    {
        id: 'mr-us-db',
        type: 'element',
        parent: 'mr-zone-us',
        position: { x: 204, y: 446 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'database',
            title: 'CockroachDB US',
            runtime: 'CRDB 24.3',
            tier: 'r7g.2xlarge',
            replicas: 3,
            status: 'healthy',
        },
    },
    {
        id: 'mr-eu-gw',
        type: 'element',
        parent: 'mr-zone-eu',
        position: { x: 636, y: 274 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'gateway',
            title: 'EU Ingress Mesh',
            runtime: 'Envoy 1.32',
            tier: 'c7g.xlarge',
            replicas: 4,
            status: 'healthy',
        },
    },
    {
        id: 'mr-eu-api',
        type: 'element',
        parent: 'mr-zone-eu',
        position: { x: 852, y: 274 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'compute',
            title: 'Core API (EU)',
            runtime: 'Rust Axum',
            tier: 'm7g.xlarge',
            replicas: 6,
            status: 'scaling',
        },
    },
    {
        id: 'mr-eu-db',
        type: 'element',
        parent: 'mr-zone-eu',
        position: { x: 744, y: 446 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'database',
            title: 'CockroachDB EU',
            runtime: 'CRDB 24.3',
            tier: 'r7g.2xlarge',
            replicas: 3,
            status: 'healthy',
        },
    },
    makeLink('mr-l1', { id: 'mr-edge', port: 'in' }, { id: 'mr-us-gw', port: 'top' }, {
        protocol: 'HTTPS',
        port: '443',
        lineStyle: 'encrypted',
    }),
    makeLink('mr-l2', { id: 'mr-edge', port: 'out' }, { id: 'mr-eu-gw', port: 'top' }, {
        protocol: 'HTTPS',
        port: '443',
        lineStyle: 'encrypted',
    }),
    makeLink('mr-l3', { id: 'mr-us-gw', port: 'out' }, { id: 'mr-us-api', port: 'in' }, {
        protocol: 'mTLS',
        port: '8443',
        lineStyle: 'solid',
    }),
    makeLink('mr-l4', { id: 'mr-eu-gw', port: 'out' }, { id: 'mr-eu-api', port: 'in' }, {
        protocol: 'mTLS',
        port: '8443',
        lineStyle: 'solid',
    }),
    makeLink('mr-l5', { id: 'mr-us-api', port: 'bottom' }, { id: 'mr-us-db', port: 'top' }, {
        protocol: 'SQL',
        port: '26257',
        lineStyle: 'solid',
    }),
    makeLink('mr-l6', { id: 'mr-eu-api', port: 'bottom' }, { id: 'mr-eu-db', port: 'top' }, {
        protocol: 'SQL',
        port: '26257',
        lineStyle: 'solid',
    }),
    makeLink('mr-l7', { id: 'mr-us-db', port: 'out' }, { id: 'mr-eu-db', port: 'in' }, {
        protocol: 'Raft Sync',
        port: 'PrivateLink',
        lineStyle: 'dashed',
    }),
];

// ---------------------------------------------------------------------------
// Preset 3: AI Inference Platform
// ---------------------------------------------------------------------------

const AI_INFERENCE_CELLS: ReadonlyArray<CellRecord<TopologyNodeData>> = [
    {
        id: 'ai-zone-vpc',
        type: 'element',
        position: { x: 60, y: 40 },
        size: { width: 1080, height: 540 },
        z: 1,
        data: {
            nodeKind: 'zone',
            zoneKind: 'vpc',
            title: 'AI Platform VPC',
            cidr: '172.16.0.0/16',
            region: 'us-west-2',
            collapsed: false,
        },
    },
    {
        id: 'ai-zone-ingress',
        type: 'element',
        parent: 'ai-zone-vpc',
        position: { x: 96, y: 110 },
        size: { width: 260, height: 420 },
        z: 3,
        data: {
            nodeKind: 'zone',
            zoneKind: 'public-subnet',
            title: 'Inference Ingress',
            cidr: '172.16.1.0/24',
            region: 'us-west-2a',
            collapsed: false,
        },
    },
    {
        id: 'ai-zone-gpu',
        type: 'element',
        parent: 'ai-zone-vpc',
        position: { x: 404, y: 110 },
        size: { width: 324, height: 420 },
        z: 3,
        data: {
            nodeKind: 'zone',
            zoneKind: 'compute-cluster',
            title: 'GPU Serving Pool',
            cidr: '172.16.10.0/24',
            region: 'us-west-2b',
            collapsed: false,
        },
    },
    {
        id: 'ai-zone-store',
        type: 'element',
        parent: 'ai-zone-vpc',
        position: { x: 776, y: 110 },
        size: { width: 324, height: 420 },
        z: 3,
        data: {
            nodeKind: 'zone',
            zoneKind: 'data-tier',
            title: 'Vector & Weights',
            cidr: '172.16.20.0/24',
            region: 'us-west-2c',
            collapsed: false,
        },
    },
    {
        id: 'ai-gw',
        type: 'element',
        parent: 'ai-zone-ingress',
        position: { x: 128, y: 204 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'gateway',
            title: 'Token Gateway',
            runtime: 'Rate Limiter',
            tier: 'c7g.2xlarge',
            replicas: 4,
            status: 'healthy',
        },
    },
    {
        id: 'ai-router',
        type: 'element',
        parent: 'ai-zone-ingress',
        position: { x: 128, y: 368 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'monitor',
            title: 'Eval Telemetry',
            runtime: 'OTel + Traces',
            tier: 'm7g.large',
            replicas: 2,
            status: 'healthy',
        },
    },
    {
        id: 'ai-vllm',
        type: 'element',
        parent: 'ai-zone-gpu',
        position: { x: 468, y: 204 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'compute',
            title: 'vLLM Workers',
            runtime: 'CUDA 12.6',
            tier: 'p5.48xlarge',
            replicas: 8,
            status: 'scaling',
        },
    },
    {
        id: 'ai-embed',
        type: 'element',
        parent: 'ai-zone-gpu',
        position: { x: 468, y: 368 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'worker',
            title: 'Embedder Pool',
            runtime: 'ONNX TensorRT',
            tier: 'g6.4xlarge',
            replicas: 4,
            status: 'healthy',
        },
    },
    {
        id: 'ai-kv',
        type: 'element',
        parent: 'ai-zone-store',
        position: { x: 840, y: 204 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'cache',
            title: 'KV Prompt Cache',
            runtime: 'Redis Cluster',
            tier: 'r7g.4xlarge',
            replicas: 6,
            status: 'healthy',
        },
    },
    {
        id: 'ai-vec',
        type: 'element',
        parent: 'ai-zone-store',
        position: { x: 840, y: 368 },
        size: SERVICE_CARD_SIZE,
        portMap: SERVICE_PORTS,
        z: 6,
        data: {
            nodeKind: 'service',
            serviceKind: 'database',
            title: 'Vector Index',
            runtime: 'pgvector HNSW',
            tier: 'r7g.2xlarge',
            replicas: 3,
            status: 'healthy',
        },
    },
    makeLink('ai-l1', { id: 'ai-gw', port: 'out' }, { id: 'ai-vllm', port: 'in' }, {
        protocol: 'SSE',
        port: '8000',
        lineStyle: 'encrypted',
    }),
    makeLink('ai-l2', { id: 'ai-gw', port: 'bottom' }, { id: 'ai-router', port: 'top' }, {
        protocol: 'OTLP',
        port: '4317',
        lineStyle: 'dashed',
    }),
    makeLink('ai-l3', { id: 'ai-vllm', port: 'bottom' }, { id: 'ai-embed', port: 'top' }, {
        protocol: 'gRPC',
        port: '50051',
        lineStyle: 'solid',
    }),
    makeLink('ai-l4', { id: 'ai-vllm', port: 'out' }, { id: 'ai-kv', port: 'in' }, {
        protocol: 'RDMA',
        port: '6379',
        lineStyle: 'solid',
    }),
    makeLink('ai-l5', { id: 'ai-embed', port: 'out' }, { id: 'ai-vec', port: 'in' }, {
        protocol: 'SQL',
        port: '5432',
        lineStyle: 'encrypted',
    }),
];

export const TOPOLOGY_PRESETS: ReadonlyArray<TopologyPreset> = [
    {
        id: 'production-ecommerce',
        name: 'Production VPC Topology',
        summary: '3-tier AWS-style VPC with Public Edge, EKS Compute, and Isolated Data Tier',
        cells: PRODUCTION_ECOMMERCE_CELLS,
    },
    {
        id: 'multi-region-mesh',
        name: 'Multi-Region Active-Active',
        summary: 'Cross-region US/EU VPC peering with global DNS routing and Raft sync',
        cells: MULTI_REGION_CELLS,
    },
    {
        id: 'ai-inference-platform',
        name: 'AI Inference Cluster',
        summary: 'GPU serving pool, KV prompt cache, vector store, and OTel telemetry',
        cells: AI_INFERENCE_CELLS,
    },
];

export function getPresetById(id: PresetId): TopologyPreset {
    return TOPOLOGY_PRESETS.find((preset) => preset.id === id) ?? TOPOLOGY_PRESETS[0];
}
