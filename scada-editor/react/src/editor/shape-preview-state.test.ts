import { describe, expect, it } from 'vitest';
import { previewStateOf } from './shape-preview-state';

describe('the preview of a palette shape', () => {
    it('runs and stops a running shape', () => {
        expect(previewStateOf({ kind: 'Pump' }, true)).toEqual({ data: { kind: 'Pump', plant: { power: 1 } }, caption: 'Running' });
        expect(previewStateOf({ kind: 'Pump', plant: { power: 1 } }, false)).toEqual({ data: { kind: 'Pump', plant: { power: 0 } }, caption: 'Stopped' });
    });

    it('opens and closes a valve, a control valve wide open', () => {
        expect(previewStateOf({ kind: 'BallValve' }, false)).toEqual({ data: { kind: 'BallValve', plant: { open: false } }, caption: 'Closed' });
        expect(previewStateOf({ kind: 'ControlValve', plant: { open: 0.75 } }, true)).toEqual({ data: { kind: 'ControlValve', plant: { open: 1 } }, caption: 'Open' });
        expect(previewStateOf({ kind: 'ControlValve', plant: { open: 0.75 } }, false)?.data.plant?.open).toBe(0);
    });

    it('energizes an electrical part', () => {
        expect(previewStateOf({ kind: 'Lamp' }, true)).toEqual({ data: { kind: 'Lamp', energized: true }, caption: 'Energized' });
        expect(previewStateOf({ kind: 'Lamp' }, false)?.caption).toBe('Off');
    });

    it('moves a reading on a scale between two values, without a caption', () => {
        expect(previewStateOf({ kind: 'PressureGauge', plant: { value: 40 } }, true)).toEqual({ data: { kind: 'PressureGauge', plant: { value: 75 } }, caption: null });
        expect(previewStateOf({ kind: 'Panel', plant: { level: 60 } }, false)?.data.plant?.level).toBe(25);
    });

    it('moves a reading around the one it shows', () => {
        expect(previewStateOf({ kind: 'Display', plant: { value: 42.7 } }, true)?.data.plant?.value).toBe(47);
        expect(previewStateOf({ kind: 'Display', plant: { value: 42.7 } }, false)?.data.plant?.value).toBe(38.4);
        expect(previewStateOf({ kind: 'FlowMeter' }, true)?.data.plant?.value).toBe(55);
    });

    it('leaves a shape with no state still', () => {
        expect(previewStateOf({ kind: 'Stack' }, true)).toBeNull();
        expect(previewStateOf({ kind: 'Label' }, false)).toBeNull();
    });
});
