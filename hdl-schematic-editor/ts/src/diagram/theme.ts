/**
 * Theme constants for the HDL schematic diagram.
 * The colors are CSS variables (defined in `styles/variables.scss`), so the diagram
 * follows the color scheme of the application (light or dark) without being re-rendered.
 */
const Theme = {

    /** Background color of the paper */
    PaperColor: 'var(--app-paper)',

    /** Color of the grid dots */
    GridColor: 'var(--app-grid)',

    /** Size of the paper grid. The shapes and their pins are aligned to it. */
    GridSize: 10,

    /** Color of single-bit wires and junctions */
    WireColor: 'var(--app-wire)',

    /** Color of multi-bit wires (buses) */
    BusColor: 'var(--app-bus)',

    /** Width of single-bit wires */
    WireWidth: 1.5,

    /** Width of multi-bit wires (buses) */
    BusWidth: 2.5,

    /** Radius of the junction dots of single-bit wires */
    JunctionRadius: 3,

    /** Radius of the junction dots of buses (wider wires) */
    BusJunctionRadius: 4.5,

    /** Color used to highlight wires during preview (e.g., when dragging a new connection) */
    WirePreviewColor: 'var(--app-selection)',

    /** Color of wires connecting ports of different widths */
    ErrorColor: 'var(--app-error)',

    /** Outline color of the symbols */
    SymbolColor: 'var(--app-symbol-color)',

    /** Fill color of the symbols */
    SymbolFillColor: 'var(--app-symbol-fill)',

    /** Stroke width of the symbol outline */
    SymbolStrokeWidth: 1.5,

    /** Color of the pins */
    PinColor: 'var(--app-pin)',

    /** Color of the pin names */
    PinNameColor: 'var(--app-pin-name)',

    /** Color of the cell names */
    ReferenceColor: 'var(--app-reference)',

    /** Color of the module ports */
    ModulePortColor: 'var(--app-module-port)',

    /** Fill color of the module ports */
    ModulePortFillColor: 'var(--app-module-port-fill)',

    /** Color of the constants */
    ConstantColor: 'var(--app-constant)',

    /** Fill color of the constants */
    ConstantFillColor: 'var(--app-constant-fill)',

    /** Font family used for all the diagram texts */
    FontFamily: 'var(--app-mono-font)',

    /** Average width of a character of the diagram font (used to size the shapes) */
    CharWidth: 6.7,

    /** Default font size */
    FontSize: 11,

    /** Size of the menu tool */
    NodeToolSize: 20,

    /** Margin around the icon inside the menu tool. */
    NodeToolPadding: 0,

    /** Insert tool background color */
    ToolBackgroundColor: 'var(--background)',

    /** Insert tool border color */
    ToolBorderColor: 'var(--app-symbol-color)',
};

export default Theme;

/** Attributes for the symbol body */
export const symbolBodyAttributes = {
    fill: Theme.SymbolFillColor,
    stroke: Theme.SymbolColor,
    strokeWidth: Theme.SymbolStrokeWidth,
    strokeLinejoin: 'round',
};

/** Attributes for the symbol decorations (e.g. inverting bubbles) */
export const symbolLineAttributes = {
    fill: 'none',
    stroke: Theme.SymbolColor,
    strokeWidth: Theme.SymbolStrokeWidth,
    strokeLinejoin: 'round',
};

/** Attributes for the text inside a symbol */
export const symbolTextAttributes = {
    fontFamily: Theme.FontFamily,
    fontSize: Theme.FontSize,
    fill: Theme.SymbolColor,
    textAnchor: 'middle',
    textVerticalAnchor: 'middle',
    pointerEvents: 'none',
};

/** Attributes for the name displayed below the cell */
export const nodeLabelAttributes = {
    fontFamily: Theme.FontFamily,
    fontSize: 10,
    fill: Theme.ReferenceColor,
    textAnchor: 'middle',
    textVerticalAnchor: 'top',
    pointerEvents: 'none',
};

/** Attributes for the pin line */
export const pinAttributes = {
    fill: 'none',
    stroke: Theme.PinColor,
    strokeWidth: Theme.SymbolStrokeWidth,
    strokeLinecap: 'round',
};

/** Attributes for the pin name */
export const pinNameAttributes = {
    fontFamily: Theme.FontFamily,
    fontSize: 9,
    fill: Theme.PinNameColor,
    textVerticalAnchor: 'middle',
    pointerEvents: 'none',
};

/** Attributes for the port body (the connection hit area) */
export const portBodyAttributes = {
    magnet: true,
    r: 5,
    fill: 'transparent',
    stroke: 'none',
    cursor: 'crosshair',
};

/** Insert tool body attributes */
export const insertToolBodyAttributes = {
    fill: Theme.ToolBackgroundColor,
    stroke: Theme.ToolBorderColor,
    strokeWidth: 1,
    r: 8,
};

/** Insert tool icon attributes */
export const insertToolIconAttributes = {
    pointerEvents: 'none',
    stroke: Theme.ToolBorderColor,
    strokeWidth: 2,
    d: 'M -4 0 4 0 M 0 -4 0 4',
};
