import type { ElementPort } from '@joint/react';
import type { ServiceKind, ZoneKind } from '@/types/topology';

export interface ZoneCatalogItem {
  readonly zoneKind: ZoneKind;
  readonly label: string;
  readonly defaultTitle: string;
  readonly defaultCidr: string;
  readonly defaultRegion: string;
  readonly defaultSize: { readonly width: number; readonly height: number };
  readonly badgeLabel: string;
}

export interface ServiceCatalogItem {
  readonly serviceKind: ServiceKind;
  readonly label: string;
  readonly defaultTitle: string;
  readonly defaultRuntime: string;
  readonly defaultTier: string;
  readonly defaultReplicas: number;
  readonly category: 'edge' | 'compute' | 'data';
}

export const SERVICE_PORTS: Readonly<Record<string, ElementPort>> = {
    in: {
        cx: 0,
        cy: 'calc(h/2)',
        width: 11,
        height: 11,
        passive: false,
        color: 'var(--ct-surface)',
    },
    out: {
        cx: 'calc(w)',
        cy: 'calc(h/2)',
        width: 11,
        height: 11,
        passive: false,
        color: 'var(--ct-surface)',
    },
    top: {
        cx: 'calc(w/2)',
        cy: 0,
        width: 11,
        height: 11,
        passive: false,
        color: 'var(--ct-surface)',
    },
    bottom: {
        cx: 'calc(w/2)',
        cy: 'calc(h)',
        width: 11,
        height: 11,
        passive: false,
        color: 'var(--ct-surface)',
    },
};

export const SERVICE_CARD_SIZE = { width: 216, height: 90 } as const;

export const ZONE_CATALOG: ReadonlyArray<ZoneCatalogItem> = [
    {
        zoneKind: 'vpc',
        label: 'VPC Network',
        defaultTitle: 'Production VPC',
        defaultCidr: '10.0.0.0/16',
        defaultRegion: 'us-east-1',
        defaultSize: { width: 520, height: 340 },
        badgeLabel: 'VPC',
    },
    {
        zoneKind: 'public-subnet',
        label: 'Public Subnet',
        defaultTitle: 'Edge Subnet',
        defaultCidr: '10.0.1.0/24',
        defaultRegion: 'us-east-1a',
        defaultSize: { width: 260, height: 240 },
        badgeLabel: 'Public',
    },
    {
        zoneKind: 'compute-cluster',
        label: 'K8s Cluster',
        defaultTitle: 'EKS Compute',
        defaultCidr: '10.0.10.0/24',
        defaultRegion: 'us-east-1b',
        defaultSize: { width: 290, height: 260 },
        badgeLabel: 'Cluster',
    },
    {
        zoneKind: 'data-tier',
        label: 'Data Subnet',
        defaultTitle: 'Isolated Data Tier',
        defaultCidr: '10.0.20.0/24',
        defaultRegion: 'us-east-1c',
        defaultSize: { width: 270, height: 250 },
        badgeLabel: 'Private',
    },
];

export const SERVICE_CATALOG: ReadonlyArray<ServiceCatalogItem> = [
    {
        serviceKind: 'cdn',
        label: 'Edge CDN',
        defaultTitle: 'CloudFront Edge',
        defaultRuntime: 'Anycast PoP',
        defaultTier: 'TLS 1.3',
        defaultReplicas: 12,
        category: 'edge',
    },
    {
        serviceKind: 'firewall',
        label: 'WAF Firewall',
        defaultTitle: 'Edge WAF',
        defaultRuntime: 'OWASP Ruleset',
        defaultTier: 'Managed',
        defaultReplicas: 4,
        category: 'edge',
    },
    {
        serviceKind: 'gateway',
        label: 'API Gateway',
        defaultTitle: 'Envoy Gateway',
        defaultRuntime: 'HTTP/3 Proxy',
        defaultTier: 'c7g.xlarge',
        defaultReplicas: 3,
        category: 'edge',
    },
    {
        serviceKind: 'load-balancer',
        label: 'Load Balancer',
        defaultTitle: 'Internal ALB',
        defaultRuntime: 'L7 Router',
        defaultTier: 'Multi-AZ',
        defaultReplicas: 2,
        category: 'edge',
    },
    {
        serviceKind: 'compute',
        label: 'Microservice',
        defaultTitle: 'Orders Service',
        defaultRuntime: 'Node 22',
        defaultTier: 'm7g.large',
        defaultReplicas: 4,
        category: 'compute',
    },
    {
        serviceKind: 'worker',
        label: 'Async Worker',
        defaultTitle: 'Billing Worker',
        defaultRuntime: 'Go 1.24',
        defaultTier: 'c7g.large',
        defaultReplicas: 3,
        category: 'compute',
    },
    {
        serviceKind: 'queue',
        label: 'Event Bus',
        defaultTitle: 'Kafka Cluster',
        defaultRuntime: 'KRaft 3.8',
        defaultTier: 'm7g.2xlarge',
        defaultReplicas: 3,
        category: 'compute',
    },
    {
        serviceKind: 'database',
        label: 'PostgreSQL',
        defaultTitle: 'Primary Postgres',
        defaultRuntime: 'PG 17',
        defaultTier: 'r7g.2xlarge',
        defaultReplicas: 2,
        category: 'data',
    },
    {
        serviceKind: 'cache',
        label: 'Redis Cache',
        defaultTitle: 'Session Cache',
        defaultRuntime: 'Valkey 8',
        defaultTier: 'r7g.large',
        defaultReplicas: 3,
        category: 'data',
    },
    {
        serviceKind: 'storage',
        label: 'Object Store',
        defaultTitle: 'Media Bucket',
        defaultRuntime: 'S3 Standard',
        defaultTier: '99.999999999%',
        defaultReplicas: 3,
        category: 'data',
    },
    {
        serviceKind: 'monitor',
        label: 'Telemetry',
        defaultTitle: 'OTel Collector',
        defaultRuntime: 'Metrics & Traces',
        defaultTier: 't4g.medium',
        defaultReplicas: 2,
        category: 'compute',
    },
];

export const ZONE_STYLE_TOKENS: Readonly<
  Record<
    ZoneKind,
    { readonly stroke: string; readonly fill: string; readonly header: string; readonly badge: string }
  >
> = {
    vpc: {
        stroke: 'var(--ct-zone-vpc-stroke)',
        fill: 'var(--ct-zone-vpc-fill)',
        header: 'var(--ct-zone-vpc-header)',
        badge: 'VPC',
    },
    'public-subnet': {
        stroke: 'var(--ct-zone-public-stroke)',
        fill: 'var(--ct-zone-public-fill)',
        header: 'var(--ct-zone-public-header)',
        badge: 'Public',
    },
    'compute-cluster': {
        stroke: 'var(--ct-zone-compute-stroke)',
        fill: 'var(--ct-zone-compute-fill)',
        header: 'var(--ct-zone-compute-header)',
        badge: 'Cluster',
    },
    'data-tier': {
        stroke: 'var(--ct-zone-data-stroke)',
        fill: 'var(--ct-zone-data-fill)',
        header: 'var(--ct-zone-data-header)',
        badge: 'Data',
    },
};
