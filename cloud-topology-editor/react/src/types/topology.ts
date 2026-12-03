export type ZoneKind = 'vpc' | 'public-subnet' | 'compute-cluster' | 'data-tier';

export type ServiceKind =
  | 'cdn'
  | 'gateway'
  | 'load-balancer'
  | 'compute'
  | 'worker'
  | 'database'
  | 'cache'
  | 'queue'
  | 'storage'
  | 'firewall'
  | 'monitor';

export type HealthStatus = 'healthy' | 'scaling' | 'degraded';

export type RoutingMode = 'orthogonal' | 'manhattan' | 'smooth' | 'straight';

export type LinkProtocolStyle = 'solid' | 'dashed' | 'encrypted';

export type PresetId = 'production-ecommerce' | 'multi-region-mesh' | 'ai-inference-platform';

export interface ZoneNodeData {
  readonly nodeKind: 'zone';
  readonly zoneKind: ZoneKind;
  readonly title: string;
  readonly cidr: string;
  readonly region: string;
  readonly collapsed: boolean;
  readonly [key: string]: unknown;
}

export interface ServiceNodeData {
  readonly nodeKind: 'service';
  readonly serviceKind: ServiceKind;
  readonly title: string;
  readonly runtime: string;
  readonly tier: string;
  readonly replicas: number;
  readonly status: HealthStatus;
  readonly [key: string]: unknown;
}

export type TopologyNodeData = ZoneNodeData | ServiceNodeData;

export interface TopologyLinkMeta {
  readonly protocol: string;
  readonly port: string;
  readonly lineStyle: LinkProtocolStyle;
}

export function isZoneNode(data: TopologyNodeData): data is ZoneNodeData {
    return data.nodeKind === 'zone';
}

export function isServiceNode(data: TopologyNodeData): data is ServiceNodeData {
    return data.nodeKind === 'service';
}
