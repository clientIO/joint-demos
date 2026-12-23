/**
 * The name of the layout batch.
 */
export const LAYOUT_BATCH_NAME = 'layout';

/**
 * Attributes used in system shapes and node data.
 */
export const Attribute = {
    /**
     * If set to true, the element has a custom position and is not part of the automatic diagram layout.
     */
    CustomPosition: 'customPosition',
    /**
     * If set to true, the element can only be a source of links, not a target.
     */
    SourceOnly: 'sourceOnly',
    /**
     * The index of the link among all outgoing links from the source node.
    */
    SourceIndex: 'sourceIndex',
    /**
     * If set, the name of the partition this element belongs to.
     */
    PartitionIndex: 'partitionIndex',
    /**
     * The node port the edge comes from in the diagram data (`{ id, port }`).
     * An edge of a port with several edges starts at the junction of the port instead.
     */
    NetSource: 'netSource',
} as const;
