/**
 * Calls `onDrop` with the file dropped on the given element.
 * The element has the `drop-zone` class while a file is dragged over it.
 */
export function enableFileDrop(el: HTMLElement, onDrop: (file: File) => void) {
    const setDropZone = (evt: DragEvent, active: boolean) => {
        evt.preventDefault();
        el.classList.toggle('drop-zone', active);
    };
    el.addEventListener('dragover', evt => setDropZone(evt, true));
    el.addEventListener('dragleave', evt => setDropZone(evt, false));
    el.addEventListener('drop', (evt) => {
        setDropZone(evt, false);
        const file = evt.dataTransfer?.files[0];
        if (file) onDrop(file);
    });
}
