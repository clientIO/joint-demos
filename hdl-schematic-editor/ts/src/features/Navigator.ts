import { ui } from '@joint/plus';
import { Zoom } from '../configs/app-config';

import type { dia } from '@joint/plus';

const tooltip = (text: string) => ({ button: { 'data-tooltip': text }});

/**
 * A minimap and a compact toolbar (full screen, zoom to fit, zoom slider, minimap toggle)
 * for the diagram navigation. The icons of the buttons are set in `navigator.scss`.
 */
export function createNavigator(paperScroller: ui.PaperScroller, containerEl: HTMLElement, paperOptions: dia.Paper.Options) {

    const minimap = new ui.Navigator({
        paperScroller,
        width: 340,
        height: 180,
        padding: 10,
        zoom: false,
        useContentBBox: { useModelGeometry: true },
        dynamicZoom: true,
        paperOptions: {
            ...paperOptions,
            async: true,
            autoFreeze: true,
            overflow: true,
            viewManagement: true,
            background: { color: 'transparent' },
            defaultConnectionPoint: { name: 'rectangle', args: { useModelGeometry: true }},
            defaultAnchor: { name: 'perpendicular', args: { useModelGeometry: true }}
        }
    });
    // Render the minimap only while it is visible (after the show / hide transition)
    minimap.el.addEventListener('transitionend', () => {
        minimap.updateCurrentView();
        if (minimap.el.classList.contains('hidden')) {
            minimap.freeze();
        } else {
            minimap.unfreeze();
        }
    });
    minimap.render();

    const toolbar = new ui.Toolbar({
        references: { paperScroller },
        tools: [
            { type: 'fullscreen', attrs: tooltip('Toggle full screen') },
            {
                type: 'zoomToFit',
                min: Zoom.Min,
                max: Zoom.Max,
                useModelGeometry: true,
                attrs: tooltip('Fit to screen')
            },
            {
                type: 'zoomSlider',
                min: Zoom.Min * 100,
                max: Zoom.Max * 100,
                step: Zoom.Step,
                attrs: { input: { 'data-tooltip': 'Slide to zoom' }}
            },
            { type: 'separator' },
            { type: 'button', name: 'minimap', attrs: tooltip('Toggle the minimap') }
        ]
    });
    toolbar.render();
    const minimapButton = toolbar.getWidgetByName('minimap').el;
    minimapButton.classList.add('active');
    toolbar.on('minimap:pointerclick', () => {
        const hidden = minimap.el.classList.toggle('hidden');
        minimapButton.classList.toggle('active', !hidden);
    });

    const el = document.createElement('div');
    el.classList.add('navigator');
    el.appendChild(toolbar.el);
    containerEl.append(minimap.el, el);
}
