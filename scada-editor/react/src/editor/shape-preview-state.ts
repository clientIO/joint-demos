import { propertiesOf, readProperty, writeProperty } from '../plant/properties';
import type { ShapeData } from '../shapes/types';

/*
 * A shape of the palette previewed in the side panel runs as in run mode: switched on and off, its reading going up
 * and down - the state it shows, by its data.
 */

// The electrical parts drawn differently while energized (see `electrical.css`): the others show nothing of it.
const ENERGIZED_KINDS = ['Lamp', 'Switchgear', 'MotorControlCenter', 'Heater'];
// The readings on a scale (0 - 100): a gauge, a thermometer.
const SCALED_KINDS = ['PressureGauge', 'Thermometer'];
// A reading without a value of its own goes up and down around this one.
const DEFAULT_READING = 50;
// A reading on a scale goes between these two values (%).
const SCALE_HIGH = 75;
const SCALE_LOW = 25;
// A reading goes this much (a part of it) above and below the one it shows.
const READING_SWING = 0.1;
const READING_DECIMALS = 1;

/** The shape in the preview, on or off: its data, and the caption of its state (none of a reading: it shows it). */
export interface PreviewState {
    readonly data: ShapeData;
    readonly caption: string | null;
}

/** The data of the shape on or off in the preview, with the caption of its state; `null` if it has no state. */
export function previewStateOf(data: ShapeData, isOn: boolean): PreviewState | null {
    const [property] = propertiesOf(data.kind);
    if (property === 'power') {
        return { data: writeProperty(data, 'power', isOn) ?? data, caption: isOn ? 'Running' : 'Stopped' };
    }
    if (property === 'open') {
        // Switched: open or closed; a control valve: wide open or closed (in %).
        const value = typeof readProperty(data, 'open') === 'number' ? Number(isOn) * 100 : isOn;
        return { data: writeProperty(data, 'open', value) ?? data, caption: isOn ? 'Open' : 'Closed' };
    }
    if (ENERGIZED_KINDS.includes(data.kind)) {
        return { data: { ...data, energized: isOn }, caption: isOn ? 'Energized' : 'Off' };
    }
    if (property === undefined) {
        return null;
    }
    const isScaled = property === 'level' || SCALED_KINDS.includes(data.kind);
    const shown = Number(readProperty(data, property)) || DEFAULT_READING;
    const high = isScaled ? SCALE_HIGH : Number((shown * (1 + READING_SWING)).toFixed(READING_DECIMALS));
    const low = isScaled ? SCALE_LOW : Number((shown * (1 - READING_SWING)).toFixed(READING_DECIMALS));
    return { data: writeProperty(data, property, isOn ? high : low) ?? data, caption: null };
}
