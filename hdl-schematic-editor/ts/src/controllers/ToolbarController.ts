import { Controller } from '../system/controllers';
// Actions
import { downloadYosysJSON, openFileDialog, resetDiagram, layoutDiagram } from '../actions/diagram-actions';
import { openExampleMenu } from '../actions/menu-actions';

import type { App } from '../app';

/**
 * ToolbarController manages user interactions with the toolbar.
 */
export default class ToolbarController extends Controller<[App]> {

    startListening() {
        const { toolbar } = this.context;

        this.listenTo(toolbar, {
            'save:pointerclick': onSavePointerClick,
            'load:pointerclick': onLoadPointerClick,
            'new:pointerclick': onNewPointerClick,
            'example:pointerclick': onExamplePointerClick,
            'layout:pointerclick': onLayoutPointerClick,
            'color-scheme:pointerclick': onColorSchemePointerClick,
            'diagram-name:change': onDiagramNameChange,
        });
    }
}

function onSavePointerClick(app: App) {

    downloadYosysJSON(app, `${app.getModuleName()}.json`);
}

function onLoadPointerClick(app: App) {

    openFileDialog(app);
}

function onNewPointerClick(app: App) {

    resetDiagram(app);
}

function onExamplePointerClick(app: App, evt: MouseEvent) {

    openExampleMenu(app, evt.currentTarget as HTMLElement);
}

function onLayoutPointerClick(app: App) {

    layoutDiagram(app);
}

function onColorSchemePointerClick(app: App) {

    app.setColorScheme(app.getColorScheme() === 'dark' ? 'light' : 'dark');
}

function onDiagramNameChange(app: App, value: string) {

    app.setModuleName(value);
}
